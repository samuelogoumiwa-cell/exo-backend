import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.constants';
import type { PublicUser, UserRole, UserStatus } from '../auth/auth.types';
import type { UpdateProfileDto } from './dto/update-profile.dto';
import type { ReplaceProfessionalProfilesDto } from './dto/replace-professional-profiles.dto';
import type { SaveCvDto } from './dto/save-cv.dto';

interface ProfileUserRow extends QueryResultRow {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  profession: string;
  avatar_url: string | null;
  email_verified_at: Date | null;
  role: UserRole;
  status: UserStatus;
  created_at: Date;
}
interface ProfessionalProfileRow extends QueryResultRow { id: string; title: string; position: number; }
interface ExperienceRow extends QueryResultRow {
  id: string; name: string; start_month: number; start_year: number;
  end_month: number | null; end_year: number | null; activity: string;
}
interface CvSkillRow extends QueryResultRow { skill_id: string; name: string; context: string; }
interface CvRow extends QueryResultRow { function_title: string; biography: string; updated_at: Date; }

export interface ExperienceRecord {
  id: string; name: string; startMonth: number; startYear: number;
  endMonth: number | null; endYear: number | null; activity: string;
}
export interface CvSkillRecord { skillId: string; name: string; context: string; }
export interface CvRecord {
  functionTitle: string; biography: string; updatedAt: string;
  experiences: ExperienceRecord[]; skills: CvSkillRecord[];
}
export interface UserProfileRecord {
  user: PublicUser & { avatarUrl: string | null };
  professionalProfiles: Array<{ id: string; title: string; position: number }>;
  cv: CvRecord | null;
}

function mapPublicUser(row: ProfileUserRow): PublicUser & { avatarUrl: string | null } {
  return {
    id: row.id, username: row.username, firstName: row.first_name,
    lastName: row.last_name, phone: row.phone, email: row.email,
    profession: row.profession, avatarUrl: row.avatar_url,
    emailVerified: row.email_verified_at !== null, role: row.role,
    status: row.status, createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class ProfilesRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async getProfile(userId: string): Promise<UserProfileRecord> {
    const result = await this.pool.query<ProfileUserRow>(
      `SELECT id, username, first_name, last_name, phone, email, profession,
              avatar_url, email_verified_at, role, status, created_at
       FROM identity.users WHERE id = $1`, [userId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Profil introuvable.');

    const [profiles, cv] = await Promise.all([
      this.pool.query<ProfessionalProfileRow>(
        `SELECT id, title, position FROM identity.professional_profiles
         WHERE user_id = $1 ORDER BY position, created_at`, [userId],
      ),
      this.getCv(userId),
    ]);
    return {
      user: mapPublicUser(row),
      professionalProfiles: profiles.rows.map((profile) => ({
        id: profile.id, title: profile.title, position: profile.position,
      })),
      cv,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserProfileRecord> {
    const avatarProvided = dto.avatarUrl !== undefined;
    await this.pool.query(
      `UPDATE identity.users SET
         first_name = COALESCE($2, first_name),
         last_name = COALESCE($3, last_name),
         phone = COALESCE($4, phone),
         profession = COALESCE($5, profession),
         avatar_url = CASE WHEN $6 THEN $7 ELSE avatar_url END,
         updated_at = NOW()
       WHERE id = $1`,
      [userId, dto.firstName ?? null, dto.lastName ?? null, dto.phone ?? null,
        dto.profession ?? null, avatarProvided, dto.avatarUrl ?? null],
    );
    return this.getProfile(userId);
  }

  async replaceProfessionalProfiles(
    userId: string,
    dto: ReplaceProfessionalProfilesDto,
  ): Promise<Array<{ id: string; title: string; position: number }>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM identity.professional_profiles WHERE user_id = $1', [userId]);
      for (const [position, profile] of dto.profiles.entries()) {
        await client.query(
          `INSERT INTO identity.professional_profiles (user_id, title, position)
           VALUES ($1, $2, $3)`, [userId, profile.title, position],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const result = await this.pool.query<ProfessionalProfileRow>(
      `SELECT id, title, position FROM identity.professional_profiles
       WHERE user_id = $1 ORDER BY position, created_at`, [userId],
    );
    return result.rows.map(({ id, title, position }) => ({ id, title, position }));
  }

  async getCv(userId: string): Promise<CvRecord | null> {
    const result = await this.pool.query<CvRow>(
      `SELECT function_title, biography, updated_at FROM identity.user_cvs WHERE user_id = $1`, [userId],
    );
    const cv = result.rows[0];
    if (!cv) return null;
    const [experiences, skills] = await Promise.all([
      this.pool.query<ExperienceRow>(
        `SELECT id, name, start_month, start_year, end_month, end_year, activity
         FROM identity.cv_experiences WHERE user_id = $1
         ORDER BY start_year DESC, start_month DESC, position`, [userId],
      ),
      this.pool.query<CvSkillRow>(
        `SELECT skill.id AS skill_id, skill.name, cv_skill.context
         FROM identity.cv_skills AS cv_skill
         JOIN offer.skills AS skill ON skill.id = cv_skill.skill_id
         WHERE cv_skill.user_id = $1 ORDER BY cv_skill.position, skill.name`, [userId],
      ),
    ]);
    return {
      functionTitle: cv.function_title,
      biography: cv.biography,
      updatedAt: cv.updated_at.toISOString(),
      experiences: experiences.rows.map((item) => ({
        id: item.id, name: item.name, startMonth: item.start_month, startYear: item.start_year,
        endMonth: item.end_month, endYear: item.end_year, activity: item.activity,
      })),
      skills: skills.rows.map((item) => ({ skillId: item.skill_id, name: item.name, context: item.context })),
    };
  }

  async saveCv(userId: string, dto: SaveCvDto): Promise<CvRecord> {
    const skillIds = dto.skills.map((skill) => skill.skillId);
    if (new Set(skillIds).size !== skillIds.length) {
      throw new BadRequestException('Une compétence ne peut apparaître qu’une seule fois dans le CV.');
    }
    const foundSkills = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM offer.skills WHERE active = TRUE AND id = ANY($1::uuid[])`, [skillIds],
    );
    if (Number(foundSkills.rows[0]?.count ?? 0) !== skillIds.length) {
      throw new BadRequestException('Une ou plusieurs compétences sont inconnues ou désactivées.');
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO identity.user_cvs (user_id, function_title, biography, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           function_title = EXCLUDED.function_title,
           biography = EXCLUDED.biography,
           updated_at = NOW()`,
        [userId, dto.functionTitle, dto.biography ?? ''],
      );
      await client.query('DELETE FROM identity.cv_experiences WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM identity.cv_skills WHERE user_id = $1', [userId]);
      for (const [position, experience] of dto.experiences.entries()) {
        await client.query(
          `INSERT INTO identity.cv_experiences
            (user_id, name, start_month, start_year, end_month, end_year, activity, position)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [userId, experience.name, experience.startMonth, experience.startYear,
            experience.endMonth ?? null, experience.endYear ?? null, experience.activity ?? '', position],
        );
      }
      for (const [position, skill] of dto.skills.entries()) {
        await client.query(
          `INSERT INTO identity.cv_skills (user_id, skill_id, context, position)
           VALUES ($1, $2, $3, $4)`, [userId, skill.skillId, skill.context, position],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const savedCv = await this.getCv(userId);
    if (!savedCv) throw new NotFoundException('CV introuvable après enregistrement.');
    return savedCv;
  }

  async mayViewContact(targetUserId: string, requesterUserId: string): Promise<boolean> {
    if (targetUserId === requesterUserId) return true;
    const result = await this.pool.query<{ allowed: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM offer.applications AS application
         JOIN offer.tasks AS task ON task.id = application.task_id
         JOIN offer.offers AS offer_record ON offer_record.id = task.offer_id
         WHERE application.collaborator_id = $1
           AND offer_record.owner_user_id = $2
           AND application.status <> 'withdrawn'
       ) AS allowed`, [targetUserId, requesterUserId],
    );
    return result.rows[0]?.allowed ?? false;
  }

  async getProfileRole(userId: string): Promise<UserRole | null> {
    const result = await this.pool.query<{ role: UserRole }>('SELECT role FROM identity.users WHERE id = $1', [userId]);
    return result.rows[0]?.role ?? null;
  }
}
