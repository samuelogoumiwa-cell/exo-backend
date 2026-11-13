import { ConflictException, Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.constants';
import type { PublicUser, StoredUser, UserRole, UserStatus } from './auth.types';
import type { RegisterDto } from './dto/register.dto';

interface UserRow extends QueryResultRow {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  profession: string;
  password_hash: string;
  email_verified_at: Date | null;
  role: UserRole;
  status: UserStatus;
  created_at: Date;
}

export interface TouchedSession {
  user: PublicUser;
  expiresAt: Date;
}

function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    email: row.email,
    profession: row.profession,
    emailVerified: row.email_verified_at !== null,
    role: row.role,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

function toStoredUser(row: UserRow): StoredUser {
  return { ...toPublicUser(row), passwordHash: row.password_hash };
}

@Injectable()
export class AuthRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async register(
    dto: RegisterDto,
    passwordHash: string,
    username: string,
    tokenHash: string,
    sessionExpiresAt: Date,
    verificationTokenHash: string,
  ): Promise<PublicUser> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<UserRow>(
        `INSERT INTO identity.users
          (username, first_name, last_name, phone, email, profession, password_hash, role, terms_accepted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
         RETURNING id, username, first_name, last_name, phone, email, profession,
                   password_hash, email_verified_at, role, status, created_at`,
        [username, dto.firstName, dto.lastName, dto.phone, dto.email.toLowerCase(), dto.profession, passwordHash, dto.role],
      );
      const user = result.rows[0];
      await this.insertSession(client, user.id, tokenHash, sessionExpiresAt);
      await client.query(
        `INSERT INTO identity.email_verification_tokens (token_hash, user_id, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '24 hours')`,
        [verificationTokenHash, user.id],
      );
      await client.query('COMMIT');
      return toPublicUser(user);
    } catch (error) {
      await client.query('ROLLBACK');
      if (this.isUniqueViolation(error, 'users_email_unique')) {
        throw new ConflictException('Cet email est déjà associé à un compte.');
      }
      if (this.isUniqueViolation(error, 'users_username_unique')) {
        throw new ConflictException('Impossible de générer un nom d’utilisateur. Réessayez.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async findByIdentifier(identifier: string): Promise<StoredUser | null> {
    const result = await this.pool.query<UserRow>(
      `SELECT id, username, first_name, last_name, phone, email, profession,
              password_hash, email_verified_at, role, status, created_at
       FROM identity.users
       WHERE LOWER(email) = $1 OR LOWER(username) = $1
       LIMIT 1`,
      [identifier],
    );
    return result.rows[0] ? toStoredUser(result.rows[0]) : null;
  }

  async getActiveLock(keyHash: string): Promise<Date | null> {
    const result = await this.pool.query<{ locked_until: Date | null }>(
      `SELECT locked_until FROM identity.login_attempts
       WHERE key_hash = $1 AND locked_until > NOW()`,
      [keyHash],
    );
    return result.rows[0]?.locked_until ?? null;
  }

  async recordFailedLogin(keyHash: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO identity.login_attempts (key_hash, failed_attempts, window_started_at)
       VALUES ($1, 1, NOW())
       ON CONFLICT (key_hash) DO UPDATE SET
         failed_attempts = CASE
           WHEN identity.login_attempts.window_started_at <= NOW() - INTERVAL '15 minutes' THEN 1
           ELSE identity.login_attempts.failed_attempts + 1
         END,
         window_started_at = CASE
           WHEN identity.login_attempts.window_started_at <= NOW() - INTERVAL '15 minutes' THEN NOW()
           ELSE identity.login_attempts.window_started_at
         END,
         locked_until = CASE
           WHEN identity.login_attempts.window_started_at <= NOW() - INTERVAL '15 minutes' THEN NULL
           WHEN identity.login_attempts.failed_attempts + 1 >= 5 THEN NOW() + INTERVAL '15 minutes'
           ELSE NULL
         END,
         updated_at = NOW()`,
      [keyHash],
    );
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date, keyHash: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.insertSession(client, userId, tokenHash, expiresAt);
      await client.query('DELETE FROM identity.login_attempts WHERE key_hash = $1', [keyHash]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async loadAndTouchSession(tokenHash: string): Promise<TouchedSession | null> {
    const result = await this.pool.query<UserRow & { session_expires_at: Date }>(
      `UPDATE identity.sessions AS session
       SET last_activity_at = NOW(), expires_at = NOW() + INTERVAL '7 days'
       FROM identity.users AS user_record
       WHERE session.user_id = user_record.id
         AND session.token_hash = $1
         AND session.revoked_at IS NULL
         AND session.expires_at > NOW()
         AND user_record.status = 'active'
       RETURNING user_record.id, user_record.username, user_record.first_name,
                 user_record.last_name, user_record.phone, user_record.email,
                 user_record.profession, user_record.password_hash, user_record.email_verified_at, user_record.role,
                 user_record.status, user_record.created_at, session.expires_at AS session_expires_at`,
      [tokenHash],
    );
    return result.rows[0]
      ? { user: toPublicUser(result.rows[0]), expiresAt: result.rows[0].session_expires_at }
      : null;
  }

  async confirmEmail(tokenHash: string): Promise<boolean> {
    const result = await this.pool.query(
      `WITH consumed_token AS (
         UPDATE identity.email_verification_tokens
         SET used_at = NOW()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING user_id
       )
       UPDATE identity.users AS user_record
       SET email_verified_at = COALESCE(user_record.email_verified_at, NOW()), updated_at = NOW()
       FROM consumed_token
       WHERE user_record.id = consumed_token.user_id
       RETURNING user_record.id`,
      [tokenHash],
    );
    return result.rowCount === 1;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.pool.query(
      `UPDATE identity.sessions SET revoked_at = NOW()
       WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash],
    );
  }

  private async insertSession(client: PoolClient, userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await client.query(
      `INSERT INTO identity.sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [userId, tokenHash, expiresAt],
    );
  }

  private isUniqueViolation(error: unknown, constraint: string): boolean {
    if (!error || typeof error !== 'object') return false;
    const databaseError = error as { code?: string; constraint?: string };
    return databaseError.code === '23505' && databaseError.constraint === constraint;
  }
}
