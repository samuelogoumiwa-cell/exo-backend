import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import { SessionAuthGuard } from './session-auth.guard';
import { RolesGuard } from './roles.guard';
import { MailerService } from './mailer.service';

@Module({
  controllers: [AuthController],
  providers: [AuthRepository, AuthService, SessionAuthGuard, RolesGuard, MailerService],
  exports: [AuthService, SessionAuthGuard, RolesGuard],
})
export class AuthModule {}
