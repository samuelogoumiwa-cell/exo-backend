import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { OffersService } from './offers.service';

@ApiTags('skills')
@ApiCookieAuth('__Host-taskd_session')
@Controller('skills')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('collaborator', 'delegator')
export class SkillsController {
  constructor(private readonly offersService: OffersService) {}

  @Get()
  @ApiOperation({ summary: 'Lister le référentiel de compétences actif' })
  list() { return this.offersService.listSkills(); }
}
