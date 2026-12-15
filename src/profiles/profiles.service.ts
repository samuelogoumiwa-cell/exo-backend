import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import type { UpdateProfileDto } from './dto/update-profile.dto';
import type { ReplaceProfessionalProfilesDto } from './dto/replace-professional-profiles.dto';
import type { SaveCvDto } from './dto/save-cv.dto';
import { ProfilesRepository, type UserProfileRecord } from './profiles.repository';

@Injectable()
export class ProfilesService {
  constructor(private readonly repository: ProfilesRepository) {}

  getOwnProfile(userId: string): Promise<UserProfileRecord> {
    return this.repository.getProfile(userId);
  }

  async updateOwnProfile(userId: string, dto: UpdateProfileDto): Promise<UserProfileRecord> {
    if (Object.keys(dto).length === 0) throw new BadRequestException('Indiquez au moins un champ à modifier.');
    return this.repository.updateProfile(userId, dto);
  }

  async replaceProfessionalProfiles(userId: string, dto: ReplaceProfessionalProfilesDto) {
    const titles = dto.profiles.map((profile) => profile.title.normalize('NFKC').toLocaleLowerCase());
    if (new Set(titles).size !== titles.length) {
      throw new BadRequestException('Deux profils métier ne peuvent pas avoir le même intitulé.');
    }
    return { profiles: await this.repository.replaceProfessionalProfiles(userId, dto) };
  }

  async saveCv(userId: string, dto: SaveCvDto) {
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;
    for (const experience of dto.experiences) {
      if ((experience.endMonth == null) !== (experience.endYear == null)) {
        throw new BadRequestException('Le mois et l’année de fin doivent être renseignés ensemble.');
      }
      if (experience.startYear > currentYear || (experience.startYear === currentYear && experience.startMonth > currentMonth)) {
        throw new BadRequestException('La date de début d’une expérience ne peut pas être dans le futur.');
      }
      if (experience.endYear != null && experience.endMonth != null) {
        if (experience.endYear > currentYear || (experience.endYear === currentYear && experience.endMonth > currentMonth)) {
          throw new BadRequestException('La date de fin d’une expérience ne peut pas être dans le futur.');
        }
        if (experience.endYear < experience.startYear
          || (experience.endYear === experience.startYear && experience.endMonth < experience.startMonth)) {
          throw new BadRequestException('La date de fin doit être postérieure ou égale à la date de début.');
        }
      }
    }
    return this.repository.saveCv(userId, dto);
  }

  async getCompletion(userId: string) {
    const profile = await this.repository.getProfile(userId);
    const missing: string[] = [];
    if (profile.professionalProfiles.length === 0) missing.push('professionalProfiles');
    if (!profile.cv) missing.push('cv');
    else {
      if (profile.cv.experiences.length === 0) missing.push('cv.experiences');
      if (profile.cv.skills.length === 0) missing.push('cv.skills');
    }
    return { isComplete: missing.length === 0, missing };
  }

  async getPublicProfile(targetUserId: string, requester: AuthenticatedRequest) {
    const profile = await this.repository.getProfile(targetUserId);
    if (profile.user.role !== 'collaborator' && profile.user.id !== requester.user.id) {
      throw new NotFoundException('Profil public introuvable.');
    }
    const contactVisible = await this.repository.mayViewContact(targetUserId, requester.user.id);
    const user = {
      id: profile.user.id,
      username: profile.user.username,
      firstName: profile.user.firstName,
      lastName: profile.user.lastName,
      title: profile.professionalProfiles[0]?.title ?? profile.user.profession,
      avatarUrl: profile.user.avatarUrl,
      ...(contactVisible ? { email: profile.user.email, phone: profile.user.phone } : {}),
    };
    return { user, professionalProfiles: profile.professionalProfiles, cv: profile.cv, contactVisible };
  }
}
