import { Body, Controller, Get, Param, Patch, Put, Req, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { ReplaceProfessionalProfilesDto } from './dto/replace-professional-profiles.dto';
import { SaveCvDto } from './dto/save-cv.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ProfilesService } from './profiles.service';

@ApiTags('profiles')
@ApiCookieAuth('__Host-taskd_session')
@Controller('profiles')
@UseGuards(SessionAuthGuard)
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Get('me')
  @ApiOperation({ summary: 'Consulter son profil privé' })
  getMe(@Req() request: AuthenticatedRequest) {
    return this.profilesService.getOwnProfile(request.user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Modifier les informations de son profil' })
  updateMe(@Req() request: AuthenticatedRequest, @Body() dto: UpdateProfileDto) {
    return this.profilesService.updateOwnProfile(request.user.id, dto);
  }

  @Get('me/completion')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Vérifier les éléments manquants du profil collaborateur' })
  getCompletion(@Req() request: AuthenticatedRequest) {
    return this.profilesService.getCompletion(request.user.id);
  }

  @Put('me/professional-profiles')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Remplacer la liste de profils métier (maximum 5)' })
  replaceProfessionalProfiles(@Req() request: AuthenticatedRequest, @Body() dto: ReplaceProfessionalProfilesDto) {
    return this.profilesService.replaceProfessionalProfiles(request.user.id, dto);
  }

  @Get('me/cv')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Consulter son CV' })
  getCv(@Req() request: AuthenticatedRequest) {
    return this.profilesService.getOwnProfile(request.user.id).then((profile) => ({ cv: profile.cv }));
  }

  @Put('me/cv')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Créer ou remplacer son CV' })
  saveCv(@Req() request: AuthenticatedRequest, @Body() dto: SaveCvDto) {
    return this.profilesService.saveCv(request.user.id, dto);
  }

  @Get(':userId')
  @ApiOperation({ summary: 'Consulter le profil public d’un collaborateur' })
  getPublic(@Param('userId', ParseUUIDPipe) userId: string, @Req() request: AuthenticatedRequest) {
    return this.profilesService.getPublicProfile(userId, request);
  }
}
