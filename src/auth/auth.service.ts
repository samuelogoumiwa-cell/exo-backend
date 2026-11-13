import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { AuthRepository } from './auth.repository';
import { MailerService } from './mailer.service';
import type { PublicUser, StoredUser } from './auth.types';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

export interface AuthResult {
  user: PublicUser;
  sessionToken: string;
  expiresAt: Date;
  emailVerificationSent?: boolean;
}

@Injectable()
export class AuthService {
  private readonly dummyPasswordHash = argon2.hash('taskd-invalid-account-password', { type: argon2.argon2id });
  readonly cookieName: string;
  readonly cookieSecure: boolean;
  readonly cookieDomain?: string;

  constructor(
    private readonly repository: AuthRepository,
    private readonly mailer: MailerService,
    config: ConfigService,
  ) {
    this.cookieSecure = config.get('COOKIE_SECURE', 'true') === 'true';
    this.cookieName = this.cookieSecure ? '__Host-taskd_session' : 'taskd_session';
    this.cookieDomain = config.get<string>('COOKIE_DOMAIN') || undefined;
  }

  async register(dto: RegisterDto): Promise<AuthResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedPhone = dto.phone.trim();
    const cleanDto = {
      ...dto,
      firstName: dto.firstName.trim(),
      lastName: dto.lastName.trim(),
      phone: normalizedPhone,
      email: normalizedEmail,
      profession: dto.profession.trim(),
    };
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const token = randomBytes(32).toString('base64url');
    const verificationToken = randomBytes(32).toString('base64url');
    const expiresAt = this.sessionExpiry();
    const username = this.makeUsername(cleanDto.firstName, cleanDto.lastName);
    const user = await this.repository.register(
      cleanDto,
      passwordHash,
      username,
      this.hash(token),
      expiresAt,
      this.hash(verificationToken),
    );
    const emailVerificationSent = await this.mailer.sendVerificationEmail(user.email, verificationToken);
    return { user, sessionToken: token, expiresAt, emailVerificationSent };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const identifier = dto.identifier.trim().toLowerCase();
    const user = await this.repository.findByIdentifier(identifier);
    const lockKey = this.hash(user ? `user:${user.id}` : `identifier:${identifier}`);
    const activeLock = await this.repository.getActiveLock(lockKey);
    if (activeLock) {
      throw new HttpException({
        statusCode: 429,
        message: 'Trop de tentatives. Votre compte est temporairement bloqué pendant 15 minutes.',
        retryAt: activeLock.toISOString(),
      }, HttpStatus.TOO_MANY_REQUESTS);
    }

    const passwordHash = user?.passwordHash ?? await this.dummyPasswordHash;
    const passwordIsValid = await argon2.verify(passwordHash, dto.password);
    if (!user || !passwordIsValid) {
      await this.repository.recordFailedLogin(lockKey);
      const lockCreated = await this.repository.getActiveLock(lockKey);
      if (lockCreated) {
        throw new HttpException({
          statusCode: 429,
          message: 'Trop de tentatives. Votre compte est temporairement bloqué pendant 15 minutes.',
          retryAt: lockCreated.toISOString(),
        }, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException('Identifiants incorrects.');
    }
    if (user.status === 'suspended') {
      throw new ForbiddenException('Votre compte est suspendu.');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.sessionExpiry();
    await this.repository.createSession(user.id, this.hash(token), expiresAt, lockKey);
    return { user: this.publicUser(user), sessionToken: token, expiresAt };
  }

  async resolveSession(token: string) {
    return this.repository.loadAndTouchSession(this.hash(token));
  }

  async confirmEmail(token: string): Promise<void> {
    const confirmed = await this.repository.confirmEmail(this.hash(token));
    if (!confirmed) {
      throw new BadRequestException('Lien de confirmation invalide, expiré ou déjà utilisé.');
    }
  }

  async logout(token?: string): Promise<void> {
    if (token) await this.repository.revokeSession(this.hash(token));
  }

  private sessionExpiry(): Date {
    return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private makeUsername(firstName: string, lastName: string): string {
    const base = `${firstName}.${lastName}`
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '.')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 62) || 'taskd-user';
    return `${base}.${randomBytes(4).toString('hex')}`;
  }

  private publicUser(user: StoredUser): PublicUser {
    const { passwordHash: _passwordHash, ...publicUser } = user;
    return publicUser;
  }
}
