import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { CreateApplicationDto } from './dto/create-application.dto';
import { OffersService } from './offers.service';

@ApiTags('tasks')
@ApiCookieAuth('__Host-taskd_session')
@Controller('tasks')
@UseGuards(SessionAuthGuard)
export class TasksController {
  constructor(private readonly offersService: OffersService) {}

  @Get('open')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Rechercher les tâches publiées encore disponibles' })
  listOpen(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
    @Query('skillId') skillIds?: string | string[],
  ) {
    return this.offersService.listOpenTasks({ page, pageSize, search, skillIds: Array.isArray(skillIds) ? skillIds : skillIds ? [skillIds] : [] });
  }

  @Get('me/applications')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Lister mes candidatures' })
  listMyApplications(@Req() request: AuthenticatedRequest) {
    return this.offersService.listMyApplications(request.user.id);
  }

  @Get(':taskId/applications')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Lister les candidatures reçues sur une tâche propriétaire' })
  listTaskApplications(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('includeWithdrawn') includeWithdrawn?: string,
  ) {
    return this.offersService.listTaskApplications(request.user.id, taskId, { page, pageSize, includeWithdrawn });
  }

  @Get(':taskId')
  @ApiOperation({ summary: 'Consulter une tâche publiée ou son brouillon propriétaire' })
  getOne(@Param('taskId', ParseUUIDPipe) taskId: string, @Req() request: AuthenticatedRequest) {
    return this.offersService.getTask(taskId, request.user.id);
  }

  @Post(':taskId/applications')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Postuler à une tâche publiée' })
  apply(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateApplicationDto,
  ) {
    return this.offersService.createApplication(request.user.id, taskId, dto);
  }

  @Delete(':taskId/applications/me')
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Retirer ma candidature tant qu’elle est en attente' })
  withdraw(@Param('taskId', ParseUUIDPipe) taskId: string, @Req() request: AuthenticatedRequest) {
    return this.offersService.withdrawApplication(request.user.id, taskId);
  }
}
