import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OffersController } from './offers.controller';
import { OffersRepository } from './offers.repository';
import { OffersService } from './offers.service';
import { SkillsController } from './skills.controller';
import { TasksController } from './tasks.controller';

@Module({
  imports: [AuthModule],
  controllers: [OffersController, TasksController, SkillsController],
  providers: [OffersRepository, OffersService],
  exports: [OffersService],
})
export class OffersModule {}
