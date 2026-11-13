import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService, type AuthResult } from './auth.service';
import type { AuthenticatedRequest, PublicUser } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { SessionAuthGuard } from './session-auth.guard';
import { ConfirmEmailDto } from './dto/confirm-email.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookieSecure: boolean;
  private readonly cookieName: string;
  private readonly cookieDomain?: string;

  constructor(
    private readonly authService: AuthService,
    config: ConfigService,
  ) {
    this.cookieSecure = config.get('COOKIE_SECURE', 'true') === 'true';
    this.cookieName = authService.cookieName;
    this.cookieDomain = config.get<string>('COOKIE_DOMAIN') || undefined;
  }

  @Post('register')
  @ApiOperation({ summary: 'Créer un compte et ouvrir une session' })
  @ApiCreatedResponse({ description: 'Compte créé; la session est placée dans un cookie HttpOnly.' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: PublicUser; emailVerificationSent: boolean }> {
    const result = await this.authService.register(dto);
    this.setSessionCookie(response, result);
    return { user: result.user, emailVerificationSent: result.emailVerificationSent ?? false };
  }

  @Post('email-verification/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirmer son adresse email' })
  @ApiOkResponse({ description: 'Le jeton est à usage unique et expire après 24 heures.' })
  async confirmEmail(@Body() dto: ConfirmEmailDto): Promise<{ emailVerified: true }> {
    await this.authService.confirmEmail(dto.token);
    return { emailVerified: true };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Se connecter par email ou nom d’utilisateur' })
  @ApiOkResponse({ description: 'Session ouverte dans un cookie HttpOnly.' })
  @ApiUnauthorizedResponse({ description: 'Identifiants incorrects.' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: PublicUser }> {
    const result = await this.authService.login(dto);
    this.setSessionCookie(response, result);
    return { user: result.user };
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  @ApiCookieAuth('__Host-taskd_session')
  @ApiOperation({ summary: 'Lire le compte associé à la session courante' })
  @ApiOkResponse({ description: 'Informations publiques du compte.' })
  async me(@Req() request: AuthenticatedRequest): Promise<{ user: PublicUser }> {
    return { user: request.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Révoquer la session courante' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = request.cookies?.[this.cookieName];
    await this.authService.logout(typeof token === 'string' ? token : undefined);
    response.clearCookie(this.cookieName, this.cookieOptions());
  }

  private setSessionCookie(response: Response, result: AuthResult): void {
    response.cookie(this.cookieName, result.sessionToken, {
      ...this.cookieOptions(),
      expires: result.expiresAt,
    });
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax' as const,
      path: '/',
      ...(this.cookieDomain ? { domain: this.cookieDomain } : {}),
    };
  }
}
