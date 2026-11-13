import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import { SessionAuthGuard } from './session-auth.guard';
import { OriginGuardMiddleware } from '../common/origin-guard.middleware';
import { MailerService } from './mailer.service';

@Module({
  controllers: [AuthController],
  providers: [AuthRepository, AuthService, SessionAuthGuard, OriginGuardMiddleware, MailerService],
  exports: [AuthService],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(OriginGuardMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
