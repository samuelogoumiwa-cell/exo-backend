import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.constants';
import type { CreateOfferDto } from './dto/create-offer.dto';
import type { UpdateOfferDto } from './dto/update-offer.dto';
import type { CreateTaskDto } from './dto/create-task.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';

export type OfferStatus = 'draft' | 'published' | 'cancelled';
export type TaskLevel = 'beginner' | 'intermediate' | 'confirmed' | 'expert';
export interface SkillRecord { id: string; name: string; }
interface OfferRow extends QueryResultRow {
  id: string; owner_user_id: string; name: string; description: string; currency: string;
  budget_min: string | number; budget_max: string | number; status: OfferStatus; created_at: Date; updated_at: Date;
  owner_first_name?: string; owner_last_name?: string; owner_profession?: string; task_count?: number; total_count?: string;
}
interface TaskRow extends QueryResultRow {
  id: string; offer_id: string; offer_name: string; owner_user_id: string; name: string; description: string;
  deadline: Date | string; required_level: TaskLevel | null; currency: string;
  budget_min: string | number | null; budget_max: string | number | null; slots: number;
  status: string; created_at: Date; updated_at: Date; owner_first_name?: string;
  owner_last_name?: string; owner_profession?: string; slots_available?: number;
  total_count?: string;
}
interface TaskSkillRow extends QueryResultRow { skill_id: string; name: string; }
export interface ApplicationRow extends QueryResultRow {
  id: string; task_id: string; collaborator_id: string; motivation: string; status: string; created_at: Date;
  task_name: string; offer_id: string; offer_name: string; deadline: Date | string;
}

function isoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
function toOffer(row: OfferRow) {
  return {
    id: row.id, ownerUserId: row.owner_user_id, name: row.name, description: row.description,
    currency: row.currency, budgetMin: Number(row.budget_min), budgetMax: Number(row.budget_max),
    status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
    ...(row.task_count === undefined ? {} : { taskCount: Number(row.task_count) }),
  };
}
function toTask(row: TaskRow) {
  return {
    id: row.id, offerId: row.offer_id, offerName: row.offer_name,
    name: row.name, description: row.description, deadline: isoDate(row.deadline),
    requiredLevel: row.required_level, currency: row.currency,
    budgetMin: row.budget_min == null ? null : Number(row.budget_min),
    budgetMax: row.budget_max == null ? null : Number(row.budget_max),
    slots: row.slots, status: row.status, createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

@Injectable()
export class OffersRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async listSkills(): Promise<SkillRecord[]> {
    const result = await this.pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM offer.skills WHERE active = TRUE ORDER BY name',
    );
    return result.rows;
  }

  async createOffer(ownerUserId: string, dto: CreateOfferDto) {
    const result = await this.pool.query<OfferRow>(
      `INSERT INTO offer.offers (owner_user_id, name, description, currency, budget_min, budget_max)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, owner_user_id, name, description, currency, budget_min, budget_max,
                 status, created_at, updated_at`,
      [ownerUserId, dto.name, dto.description ?? '', dto.currency ?? 'XOF', dto.budgetMin, dto.budgetMax],
    );
    return toOffer(result.rows[0]);
  }

  async listMyOffers(ownerUserId: string, options: { page: number; pageSize: number; search?: string; status?: OfferStatus }) {
    const values = [ownerUserId, options.search?.trim() ?? '', options.status ?? null, options.pageSize, (options.page - 1) * options.pageSize];
    const result = await this.pool.query<OfferRow>(
      `SELECT o.id, o.owner_user_id, o.name, o.description, o.currency, o.budget_min, o.budget_max,
              o.status, o.created_at, o.updated_at,
              (SELECT COUNT(*)::int FROM offer.tasks t WHERE t.offer_id = o.id) AS task_count,
              COUNT(*) OVER()::text AS total_count
       FROM offer.offers o
       WHERE o.owner_user_id = $1
         AND ($2 = '' OR offer.normalize_search(o.name || ' ' || o.description) LIKE '%' || offer.normalize_search($2) || '%')
         AND ($3::text IS NULL OR o.status = $3)
       ORDER BY o.created_at DESC
       LIMIT $4 OFFSET $5`, values,
    );
    return {
      items: result.rows.map(toOffer),
      page: options.page,
      pageSize: options.pageSize,
      total: Number(result.rows[0]?.total_count ?? 0),
    };
  }

  async listPublicOffers(options: { page: number; pageSize: number; search?: string; skillIds: string[] }) {
    const result = await this.pool.query<OfferRow>(
      `SELECT o.id, o.owner_user_id, o.name, o.description, o.currency, o.budget_min, o.budget_max,
              o.status, o.created_at, o.updated_at,
              COUNT(DISTINCT t.id)::int AS task_count,
              COUNT(*) OVER()::text AS total_count
       FROM offer.offers o
       JOIN offer.tasks t ON t.offer_id = o.id AND t.status = 'published' AND t.deadline >= CURRENT_DATE
       WHERE o.status = 'published'
         AND t.slots > (SELECT COUNT(*) FROM offer.applications a WHERE a.task_id = t.id AND a.status = 'accepted')
         AND ($1 = '' OR offer.normalize_search(o.name || ' ' || o.description) LIKE '%' || offer.normalize_search($1) || '%'
              OR EXISTS (
                SELECT 1 FROM offer.tasks st
                JOIN offer.task_skills ts ON ts.task_id = st.id
                JOIN offer.skills sk ON sk.id = ts.skill_id
                WHERE st.offer_id = o.id AND st.status = 'published'
                  AND offer.normalize_search(sk.name) LIKE '%' || offer.normalize_search($1) || '%'
              ))
         AND (cardinality($2::uuid[]) = 0 OR EXISTS (
              SELECT 1 FROM offer.tasks ft JOIN offer.task_skills fts ON fts.task_id = ft.id
              WHERE ft.offer_id = o.id AND ft.status = 'published' AND fts.skill_id = ANY($2::uuid[])
         ))
       GROUP BY o.id
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [options.search?.trim() ?? '', options.skillIds, options.pageSize, (options.page - 1) * options.pageSize],
    );
    return { items: result.rows.map(toOffer), page: options.page, pageSize: options.pageSize, total: Number(result.rows[0]?.total_count ?? 0) };
  }

  async getOffer(offerId: string, requesterId: string) {
    const result = await this.pool.query<OfferRow>(
      `SELECT o.id, o.owner_user_id, o.name, o.description, o.currency, o.budget_min, o.budget_max,
              o.status, o.created_at, o.updated_at
       FROM offer.offers o WHERE o.id = $1`, [offerId],
    );
    const offer = result.rows[0];
    if (!offer || (offer.status !== 'published' && offer.owner_user_id !== requesterId)) {
      throw new NotFoundException('Offre introuvable.');
    }
    const publicView = offer.owner_user_id !== requesterId;
    const tasks = await this.pool.query<TaskRow>(
      `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
              t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at
       FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.offer_id = $1 AND ($2::boolean = FALSE OR t.status = 'published')
       ORDER BY t.created_at`, [offerId, publicView],
    );
    const withSkills = await Promise.all(tasks.rows.map(async (task) => ({
      ...toTask(task), skills: await this.getTaskSkills(task.id),
    })));
    return { ...toOffer(offer), tasks: withSkills };
  }

  async updateOffer(ownerUserId: string, offerId: string, dto: UpdateOfferDto) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await this.requireDraftOffer(client, ownerUserId, offerId, true);
      const budgetMin = dto.budgetMin ?? Number(current.budget_min);
      const budgetMax = dto.budgetMax ?? Number(current.budget_max);
      if (budgetMin >= budgetMax) throw new BadRequestException('Le budget minimum doit être inférieur au maximum.');
      const result = await client.query<OfferRow>(
        `UPDATE offer.offers SET name = COALESCE($3, name), description = COALESCE($4, description),
           currency = COALESCE($5, currency), budget_min = $6, budget_max = $7, updated_at = NOW()
         WHERE id = $1 AND owner_user_id = $2
         RETURNING id, owner_user_id, name, description, currency, budget_min, budget_max, status, created_at, updated_at`,
        [offerId, ownerUserId, dto.name ?? null, dto.description ?? null, dto.currency ?? null, budgetMin, budgetMax],
      );
      if (dto.currency) await client.query("UPDATE offer.tasks SET currency = $2, updated_at = NOW() WHERE offer_id = $1 AND status = 'draft'", [offerId, dto.currency]);
      await client.query('COMMIT');
      return toOffer(result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async createTask(ownerUserId: string, offerId: string, dto: CreateTaskDto) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const offer = await this.requireDraftOffer(client, ownerUserId, offerId, true);
      const count = await client.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM offer.tasks WHERE offer_id = $1', [offerId]);
      if (Number(count.rows[0].count) >= 10) throw new BadRequestException('Une offre ne peut pas contenir plus de 10 tâches.');
      this.validateFutureDeadline(dto.deadline);
      const result = await client.query<TaskRow>(
        `INSERT INTO offer.tasks (offer_id, name, description, deadline, currency, slots)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, offer_id, $7::text AS offer_name, $8::uuid AS owner_user_id,
                   name, description, deadline, required_level, currency, budget_min, budget_max,
                   slots, status, created_at, updated_at`,
        [offerId, dto.name, dto.description, dto.deadline, offer.currency, dto.slots ?? 1, offer.name, ownerUserId],
      );
      await client.query('COMMIT');
      return { ...toTask(result.rows[0]), skills: [] };
    } catch (error) {
      await client.query('ROLLBACK');
      this.translateUniqueTaskName(error);
    } finally { client.release(); }
  }

  async updateTask(ownerUserId: string, offerId: string, taskId: string, dto: UpdateTaskDto) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.requireDraftOffer(client, ownerUserId, offerId, true);
      const currentResult = await client.query<TaskRow>(
        `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
                t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at
         FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND t.offer_id = $2 FOR UPDATE OF t`, [taskId, offerId],
      );
      const current = currentResult.rows[0];
      if (!current) throw new NotFoundException('Tâche introuvable dans cette offre.');
      if (current.status !== 'draft') throw new ConflictException('Une tâche publiée ne peut plus être modifiée.');
      if (dto.deadline) this.validateFutureDeadline(dto.deadline);
      const min = dto.budgetMin ?? (current.budget_min == null ? null : Number(current.budget_min));
      const max = dto.budgetMax ?? (current.budget_max == null ? null : Number(current.budget_max));
      if ((min === null) !== (max === null)) throw new BadRequestException('Les budgets minimum et maximum doivent être renseignés ensemble.');
      if (min !== null && max !== null && min >= max) throw new BadRequestException('Le budget minimum doit être inférieur au maximum.');
      if (dto.skillIds) {
        const skills = await client.query<{ count: string }>(
          'SELECT COUNT(*)::text AS count FROM offer.skills WHERE active = TRUE AND id = ANY($1::uuid[])', [dto.skillIds],
        );
        if (Number(skills.rows[0]?.count ?? 0) !== new Set(dto.skillIds).size || new Set(dto.skillIds).size !== dto.skillIds.length) {
          throw new BadRequestException('Une ou plusieurs compétences sont inconnues ou répétées.');
        }
        await client.query('DELETE FROM offer.task_skills WHERE task_id = $1', [taskId]);
        for (const skillId of dto.skillIds) await client.query('INSERT INTO offer.task_skills (task_id, skill_id) VALUES ($1, $2)', [taskId, skillId]);
      }
      const result = await client.query<TaskRow>(
        `UPDATE offer.tasks SET name = COALESCE($3, name), description = COALESCE($4, description),
           deadline = COALESCE($5::date, deadline), required_level = COALESCE($6, required_level),
           budget_min = $7, budget_max = $8, slots = COALESCE($9, slots), updated_at = NOW()
         WHERE id = $1 AND offer_id = $2
         RETURNING id, offer_id, $10::text AS offer_name, $11::uuid AS owner_user_id,
                   name, description, deadline, required_level, currency, budget_min, budget_max,
                   slots, status, created_at, updated_at`,
        [taskId, offerId, dto.name ?? null, dto.description ?? null, dto.deadline ?? null,
          dto.requiredLevel ?? null, min, max, dto.slots ?? null, current.offer_name, ownerUserId],
      );
      await client.query('COMMIT');
      return { ...toTask(result.rows[0]), skills: await this.getTaskSkills(taskId) };
    } catch (error) {
      await client.query('ROLLBACK');
      this.translateUniqueTaskName(error);
    } finally { client.release(); }
  }

  async publishTask(ownerUserId: string, offerId: string, taskId: string) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const offer = await this.requireDraftOffer(client, ownerUserId, offerId, true);
      const result = await client.query<TaskRow>(
        `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
                t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at
         FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 AND t.offer_id = $2 FOR UPDATE OF t`, [taskId, offerId],
      );
      const task = result.rows[0];
      if (!task) throw new NotFoundException('Tâche introuvable dans cette offre.');
      if (task.status !== 'draft') throw new ConflictException('Cette tâche n’est plus un brouillon.');
      if (task.name.trim().length < 5 || task.description.trim().length < 30 || !task.required_level
        || task.budget_min == null || task.budget_max == null) {
        throw new BadRequestException('La tâche doit avoir un titre, une description, un niveau et une fourchette de budget.');
      }
      this.validateFutureDeadline(isoDate(task.deadline));
      if (task.currency !== offer.currency) throw new BadRequestException('La devise de la tâche doit correspondre à celle de l’offre.');
      const skills = await client.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM offer.task_skills WHERE task_id = $1', [taskId]);
      if (Number(skills.rows[0]?.count ?? 0) < 1) throw new BadRequestException('Ajoutez au moins une compétence à la tâche.');
      const sums = await client.query<{ total_max: string | null }>(
        `SELECT SUM(budget_max)::text AS total_max FROM offer.tasks
         WHERE offer_id = $1 AND id <> $2 AND status IN ('draft', 'published')`, [offerId, taskId],
      );
      const budgetWarning = Number(sums.rows[0]?.total_max ?? 0) + Number(task.budget_max) > Number(offer.budget_max);
      const published = await client.query<TaskRow>(
        `UPDATE offer.tasks SET status = 'published', updated_at = NOW() WHERE id = $1
         RETURNING id, offer_id, $2::text AS offer_name, $3::uuid AS owner_user_id,
                   name, description, deadline, required_level, currency, budget_min, budget_max,
                   slots, status, created_at, updated_at`, [taskId, offer.name, ownerUserId],
      );
      await client.query("UPDATE offer.offers SET status = 'published', updated_at = NOW() WHERE id = $1", [offerId]);
      await client.query('COMMIT');
      return { task: { ...toTask(published.rows[0]), skills: await this.getTaskSkills(taskId) }, budgetWarning };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async listOpenTasks(options: { page: number; pageSize: number; search?: string; skillIds: string[] }) {
    const result = await this.pool.query<TaskRow>(
      `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
              t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at,
              u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.profession AS owner_profession,
              (t.slots - (SELECT COUNT(*)::int FROM offer.applications a WHERE a.task_id = t.id AND a.status = 'accepted'))::int AS slots_available,
              COUNT(*) OVER()::text AS total_count
       FROM offer.tasks t
       JOIN offer.offers o ON o.id = t.offer_id
       JOIN identity.users u ON u.id = o.owner_user_id
       WHERE o.status = 'published' AND t.status = 'published' AND t.deadline >= CURRENT_DATE
         AND t.slots > (SELECT COUNT(*) FROM offer.applications a WHERE a.task_id = t.id AND a.status = 'accepted')
         AND ($1 = '' OR offer.normalize_search(o.name || ' ' || t.name || ' ' || t.description) LIKE '%' || offer.normalize_search($1) || '%'
              OR EXISTS (SELECT 1 FROM offer.task_skills ts JOIN offer.skills sk ON sk.id = ts.skill_id
                         WHERE ts.task_id = t.id AND offer.normalize_search(sk.name) LIKE '%' || offer.normalize_search($1) || '%'))
         AND (cardinality($2::uuid[]) = 0 OR EXISTS (
              SELECT 1 FROM offer.task_skills ts WHERE ts.task_id = t.id AND ts.skill_id = ANY($2::uuid[])
         ))
       ORDER BY t.created_at DESC LIMIT $3 OFFSET $4`,
      [options.search?.trim() ?? '', options.skillIds, options.pageSize, (options.page - 1) * options.pageSize],
    );
    const items = await Promise.all(result.rows.map(async (row) => ({
      ...toTask(row), slotsAvailable: row.slots_available,
      offer: { id: row.offer_id, name: row.offer_name },
      delegator: { firstName: row.owner_first_name, lastName: row.owner_last_name, profession: row.owner_profession },
      skills: await this.getTaskSkills(row.id),
    })));
    return { items, page: options.page, pageSize: options.pageSize, total: Number(result.rows[0]?.total_count ?? 0) };
  }

  async getTask(taskId: string, requesterId: string) {
    const result = await this.pool.query<TaskRow>(
      `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
              t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at,
              u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.profession AS owner_profession,
              (t.slots - (SELECT COUNT(*)::int FROM offer.applications a WHERE a.task_id = t.id AND a.status = 'accepted'))::int AS slots_available
       FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
       JOIN identity.users u ON u.id = o.owner_user_id WHERE t.id = $1`, [taskId],
    );
    const task = result.rows[0];
    if (!task || (task.status !== 'published' && task.owner_user_id !== requesterId)
      || (task.status === 'published' && task.owner_user_id !== requesterId
        && new Date(`${isoDate(task.deadline)}T00:00:00.000Z`) < new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'))) {
      throw new NotFoundException('Tâche introuvable.');
    }
    const [skills, existing] = await Promise.all([
      this.getTaskSkills(taskId),
      this.pool.query<{ id: string; status: string }>(
        'SELECT id, status FROM offer.applications WHERE task_id = $1 AND collaborator_id = $2', [taskId, requesterId],
      ),
    ]);
    return {
      ...toTask(task), slotsAvailable: task.slots_available,
      offer: { id: task.offer_id, name: task.offer_name },
      delegator: { firstName: task.owner_first_name, lastName: task.owner_last_name, profession: task.owner_profession },
      skills,
      myApplication: existing.rows[0] ?? null,
    };
  }

  async listTaskApplications(ownerUserId: string, taskId: string, options: { page: number; pageSize: number; includeWithdrawn: boolean }) {
    const task = await this.pool.query<{ owner_user_id: string }>(
      `SELECT o.owner_user_id FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id WHERE t.id = $1`, [taskId],
    );
    if (!task.rows[0]) throw new NotFoundException('Tâche introuvable.');
    if (task.rows[0].owner_user_id !== ownerUserId) throw new ForbiddenException('Vous ne pouvez pas consulter les candidatures de cette tâche.');
    const result = await this.pool.query<QueryResultRow & {
      application_id: string; status: string; motivation: string; applied_at: Date;
      user_id: string; username: string; first_name: string; last_name: string;
      profession: string; avatar_url: string | null; profile_title: string | null; total_count: string;
    }>(
      `SELECT a.id AS application_id, a.status, a.motivation, a.created_at AS applied_at,
              u.id AS user_id, u.username, u.first_name, u.last_name, u.profession, u.avatar_url,
              (SELECT pp.title FROM identity.professional_profiles pp
               WHERE pp.user_id = u.id ORDER BY pp.position, pp.created_at LIMIT 1) AS profile_title,
              COUNT(*) OVER()::text AS total_count
       FROM offer.applications a
       JOIN offer.tasks t ON t.id = a.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       JOIN identity.users u ON u.id = a.collaborator_id
       WHERE a.task_id = $1 AND o.owner_user_id = $2
         AND ($3::boolean OR a.status <> 'withdrawn')
       ORDER BY a.created_at DESC LIMIT $4 OFFSET $5`,
      [taskId, ownerUserId, options.includeWithdrawn, options.pageSize, (options.page - 1) * options.pageSize],
    );
    return {
      items: result.rows.map((row) => ({
        id: row.application_id, status: row.status, motivation: row.motivation,
        createdAt: row.applied_at.toISOString(),
        candidate: {
          id: row.user_id, username: row.username, firstName: row.first_name,
          lastName: row.last_name, profession: row.profession,
          title: row.profile_title ?? row.profession, avatarUrl: row.avatar_url,
        },
      })),
      page: options.page, pageSize: options.pageSize,
      total: Number(result.rows[0]?.total_count ?? 0),
    };
  }

  async createApplication(collaboratorId: string, taskId: string, motivation: string) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const taskResult = await client.query<TaskRow>(
        `SELECT t.id, t.offer_id, o.name AS offer_name, o.owner_user_id, t.name, t.description, t.deadline,
                t.required_level, t.currency, t.budget_min, t.budget_max, t.slots, t.status, t.created_at, t.updated_at
         FROM offer.tasks t JOIN offer.offers o ON o.id = t.offer_id
         WHERE t.id = $1 FOR UPDATE OF t`, [taskId],
      );
      const task = taskResult.rows[0];
      if (!task || task.status !== 'published'
        || new Date(`${isoDate(task.deadline)}T00:00:00.000Z`) < new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z')) {
        throw new NotFoundException('Tâche indisponible.');
      }
      if (task.owner_user_id === collaboratorId) throw new ForbiddenException('Vous ne pouvez pas postuler à votre propre tâche.');
      const role = await client.query<{ role: string }>('SELECT role FROM identity.users WHERE id = $1', [collaboratorId]);
      if (role.rows[0]?.role !== 'collaborator') throw new ForbiddenException('Seul un collaborateur peut postuler.');
      const profile = await client.query<{ complete: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM identity.professional_profiles pp WHERE pp.user_id = $1)
           AND EXISTS (SELECT 1 FROM identity.user_cvs cv WHERE cv.user_id = $1)
           AND EXISTS (SELECT 1 FROM identity.cv_experiences e WHERE e.user_id = $1)
           AND EXISTS (SELECT 1 FROM identity.cv_skills s WHERE s.user_id = $1) AS complete`, [collaboratorId],
      );
      if (!profile.rows[0]?.complete) throw new ForbiddenException('Complétez votre profil et votre CV avant de postuler.');
      const availability = await client.query<{ available: boolean }>(
        `SELECT $2::int > COUNT(*)::int AS available FROM offer.applications
         WHERE task_id = $1 AND status = 'accepted'`, [taskId, task.slots],
      );
      if (!availability.rows[0]?.available) throw new ConflictException('Toutes les places de cette tâche sont attribuées.');
      const result = await client.query<ApplicationRow>(
        `INSERT INTO offer.applications (task_id, collaborator_id, motivation)
         VALUES ($1, $2, $3)
         RETURNING id, task_id, collaborator_id, motivation, status, created_at`,
        [taskId, collaboratorId, motivation],
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      if (typeof error === 'object' && error !== null && 'code' in error
        && (error as { code?: string }).code === '23505') {
        throw new ConflictException('Vous avez déjà postulé à cette tâche.');
      }
      throw error;
    } finally { client.release(); }
  }

  async withdrawApplication(collaboratorId: string, taskId: string) {
    const result = await this.pool.query<ApplicationRow>(
      `UPDATE offer.applications SET status = 'withdrawn', updated_at = NOW()
       WHERE task_id = $1 AND collaborator_id = $2 AND status = 'pending'
       RETURNING id, task_id, collaborator_id, motivation, status, created_at`, [taskId, collaboratorId],
    );
    if (result.rows[0]) return result.rows[0];
    const existing = await this.pool.query<{ status: string }>(
      'SELECT status FROM offer.applications WHERE task_id = $1 AND collaborator_id = $2', [taskId, collaboratorId],
    );
    if (!existing.rows[0]) throw new NotFoundException('Candidature introuvable.');
    throw new ConflictException('Cette candidature ne peut plus être retirée.');
  }

  async listMyApplications(collaboratorId: string) {
    const result = await this.pool.query<ApplicationRow>(
      `SELECT a.id, a.task_id, a.collaborator_id, a.motivation, a.status, a.created_at,
              t.name AS task_name, o.id AS offer_id, o.name AS offer_name, t.deadline
       FROM offer.applications a JOIN offer.tasks t ON t.id = a.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE a.collaborator_id = $1 ORDER BY a.created_at DESC`, [collaboratorId],
    );
    return result.rows.map((row) => ({
      id: row.id, taskId: row.task_id, taskName: row.task_name, offerId: row.offer_id,
      offerName: row.offer_name, motivation: row.motivation, status: row.status,
      deadline: isoDate(row.deadline), createdAt: row.created_at.toISOString(),
    }));
  }

  private async getTaskSkills(taskId: string): Promise<SkillRecord[]> {
    const result = await this.pool.query<TaskSkillRow>(
      `SELECT skill.id AS skill_id, skill.name FROM offer.task_skills AS task_skill
       JOIN offer.skills AS skill ON skill.id = task_skill.skill_id
       WHERE task_skill.task_id = $1 ORDER BY skill.name`, [taskId],
    );
    return result.rows.map((row) => ({ id: row.skill_id, name: row.name }));
  }

  private async requireDraftOffer(client: PoolClient, ownerUserId: string, offerId: string, lock = false): Promise<OfferRow> {
    const result = await client.query<OfferRow>(
      `SELECT id, owner_user_id, name, description, currency, budget_min, budget_max, status, created_at, updated_at
       FROM offer.offers WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [offerId],
    );
    const offer = result.rows[0];
    if (!offer) throw new NotFoundException('Offre introuvable.');
    if (offer.owner_user_id !== ownerUserId) throw new ForbiddenException('Cette offre ne vous appartient pas.');
    if (offer.status !== 'draft') throw new ConflictException('Seule une offre brouillon peut être modifiée.');
    return offer;
  }

  private validateFutureDeadline(deadline: string): void {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const minimum = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    if (new Date(`${deadline}T00:00:00.000Z`) < minimum) {
      throw new BadRequestException('La date limite doit être au moins demain.');
    }
  }

  private translateUniqueTaskName(error: unknown): never {
    if (typeof error === 'object' && error !== null && 'constraint' in error
      && (error as { constraint?: string }).constraint === 'tasks_offer_name_lower_unique') {
      throw new ConflictException('Une tâche porte déjà ce nom dans cette offre.');
    }
    throw error;
  }
}
