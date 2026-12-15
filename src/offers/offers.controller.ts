import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { CreateOfferDto } from './dto/create-offer.dto';
import { UpdateOfferDto } from './dto/update-offer.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { OffersService } from './offers.service';

@ApiTags('offers')
@ApiCookieAuth('__Host-taskd_session')
@Controller('offers')
@UseGuards(SessionAuthGuard)
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get('mine')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Lister ses offres de délégueur' })
  listMine(
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.offersService.listMyOffers(request.user.id, { page, pageSize, search, status });
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('collaborator')
  @ApiOperation({ summary: 'Rechercher les offres publiées' })
  listPublic(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
    @Query('skillId') skillIds?: string | string[],
  ) {
    return this.offersService.listPublicOffers({ page, pageSize, search, skillIds: Array.isArray(skillIds) ? skillIds : skillIds ? [skillIds] : [] });
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Créer une offre en brouillon' })
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateOfferDto) {
    return this.offersService.createOffer(request.user.id, dto);
  }

  @Get(':offerId')
  @ApiOperation({ summary: 'Consulter une offre ou son brouillon propriétaire' })
  getOne(@Param('offerId', ParseUUIDPipe) offerId: string, @Req() request: AuthenticatedRequest) {
    return this.offersService.getOffer(offerId, request.user.id);
  }

  @Patch(':offerId')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Modifier une offre brouillon appartenant au délégueur' })
  update(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateOfferDto,
  ) {
    return this.offersService.updateOffer(request.user.id, offerId, dto);
  }

  @Post(':offerId/tasks')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Créer un brouillon de tâche dans une offre' })
  createTask(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateTaskDto,
  ) {
    return this.offersService.createTask(request.user.id, offerId, dto);
  }

  @Patch(':offerId/tasks/:taskId')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Compléter ou modifier une tâche brouillon' })
  updateTask(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.offersService.updateTask(request.user.id, offerId, taskId, dto);
  }

  @Post(':offerId/tasks/:taskId/publish')
  @UseGuards(RolesGuard)
  @Roles('delegator')
  @ApiOperation({ summary: 'Publier une tâche complète' })
  publishTask(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.offersService.publishTask(request.user.id, offerId, taskId);
  }
}
