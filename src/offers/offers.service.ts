import { BadRequestException, Injectable } from '@nestjs/common';
import type { CreateOfferDto } from './dto/create-offer.dto';
import type { UpdateOfferDto } from './dto/update-offer.dto';
import type { CreateTaskDto } from './dto/create-task.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';
import type { CreateApplicationDto } from './dto/create-application.dto';
import { OffersRepository, type OfferStatus } from './offers.repository';

@Injectable()
export class OffersService {
  constructor(private readonly repository: OffersRepository) {}

  listSkills() { return this.repository.listSkills(); }

  createOffer(ownerId: string, dto: CreateOfferDto) {
    if (dto.budgetMin >= dto.budgetMax) throw new BadRequestException('Le budget minimum doit être inférieur au maximum.');
    return this.repository.createOffer(ownerId, dto);
  }

  listMyOffers(ownerId: string, query: { page?: string; pageSize?: string; search?: string; status?: string }) {
    const page = this.positiveInteger(query.page, 1, 100000, 'page');
    const pageSize = this.positiveInteger(query.pageSize, 5, 50, 'pageSize');
    const status = query.status as OfferStatus | undefined;
    if (status && !['draft', 'published', 'cancelled'].includes(status)) throw new BadRequestException('Statut d’offre invalide.');
    if (query.search && query.search.trim().length === 1) throw new BadRequestException('La recherche doit contenir au moins 2 caractères.');
    return this.repository.listMyOffers(ownerId, { page, pageSize, search: query.search, status });
  }

  listPublicOffers(query: { page?: string; pageSize?: string; search?: string; skillIds?: string[] }) {
    return this.repository.listPublicOffers({
      page: this.positiveInteger(query.page, 1, 100000, 'page'),
      pageSize: this.positiveInteger(query.pageSize, 10, 50, 'pageSize'),
      search: query.search,
      skillIds: this.skillIds(query.skillIds),
    });
  }

  getOffer(offerId: string, requesterId: string) { return this.repository.getOffer(offerId, requesterId); }

  updateOffer(ownerId: string, offerId: string, dto: UpdateOfferDto) {
    if (Object.keys(dto).length === 0) throw new BadRequestException('Indiquez au moins un champ à modifier.');
    if (dto.budgetMin !== undefined && dto.budgetMax !== undefined && dto.budgetMin >= dto.budgetMax) {
      throw new BadRequestException('Le budget minimum doit être inférieur au maximum.');
    }
    return this.repository.updateOffer(ownerId, offerId, dto);
  }

  createTask(ownerId: string, offerId: string, dto: CreateTaskDto) {
    return this.repository.createTask(ownerId, offerId, dto);
  }

  updateTask(ownerId: string, offerId: string, taskId: string, dto: UpdateTaskDto) {
    if (Object.keys(dto).length === 0) throw new BadRequestException('Indiquez au moins un champ à modifier.');
    return this.repository.updateTask(ownerId, offerId, taskId, dto);
  }

  publishTask(ownerId: string, offerId: string, taskId: string) {
    return this.repository.publishTask(ownerId, offerId, taskId);
  }

  listOpenTasks(query: { page?: string; pageSize?: string; search?: string; skillIds?: string[] }) {
    return this.repository.listOpenTasks({
      page: this.positiveInteger(query.page, 1, 100000, 'page'),
      pageSize: this.positiveInteger(query.pageSize, 10, 50, 'pageSize'),
      search: query.search,
      skillIds: this.skillIds(query.skillIds),
    });
  }

  getTask(taskId: string, requesterId: string) { return this.repository.getTask(taskId, requesterId); }

  listTaskApplications(ownerId: string, taskId: string, query: { page?: string; pageSize?: string; includeWithdrawn?: string }) {
    if (query.includeWithdrawn !== undefined && !['true', 'false'].includes(query.includeWithdrawn)) {
      throw new BadRequestException('includeWithdrawn doit valoir true ou false.');
    }
    return this.repository.listTaskApplications(ownerId, taskId, {
      page: this.positiveInteger(query.page, 1, 100000, 'page'),
      pageSize: this.positiveInteger(query.pageSize, 10, 50, 'pageSize'),
      includeWithdrawn: query.includeWithdrawn === 'true',
    });
  }

  createApplication(collaboratorId: string, taskId: string, dto: CreateApplicationDto) {
    return this.repository.createApplication(collaboratorId, taskId, dto.motivation ?? '');
  }

  withdrawApplication(collaboratorId: string, taskId: string) {
    return this.repository.withdrawApplication(collaboratorId, taskId);
  }

  listMyApplications(collaboratorId: string) { return this.repository.listMyApplications(collaboratorId); }

  private skillIds(value?: string[]): string[] {
    const ids = value?.flatMap((part) => part.split(',').map((item) => item.trim()).filter(Boolean)) ?? [];
    if (ids.length > 8) throw new BadRequestException('Au maximum 8 filtres de compétence sont autorisés.');
    for (const id of ids) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        throw new BadRequestException('Identifiant de compétence invalide.');
      }
    }
    return [...new Set(ids)];
  }

  private positiveInteger(value: string | undefined, fallback: number, max: number, label: string): number {
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(value)) throw new BadRequestException(`${label} doit être un entier positif.`);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new BadRequestException(`${label} est hors limites.`);
    return parsed;
  }
}
