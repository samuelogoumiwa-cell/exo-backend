import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { ProfilesModule } from './profiles/profiles.module';
import { OffersModule } from './offers/offers.module';
import { HealthModule } from './health/health.module';
import { OriginGuardMiddleware } from './common/origin-guard.middleware';

function validateEnvironment(environment: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv = String(environment.NODE_ENV ?? 'development');
  const port = Number(environment.PORT ?? 3000);
  const databaseUrl = environment.DATABASE_URL;
  const frontendOrigin = environment.FRONTEND_ORIGIN;
  const cookieSecure = String(environment.COOKIE_SECURE ?? 'true');
  const cookieDomain = String(environment.COOKIE_DOMAIN ?? '').trim();

  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV doit valoir development, test ou production.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT doit être un port valide.');
  }
  if (typeof databaseUrl !== 'string' || !databaseUrl.startsWith('postgres')) {
    throw new Error('DATABASE_URL doit pointer vers PostgreSQL.');
  }
  if (typeof frontendOrigin !== 'string' || !URL.canParse(frontendOrigin)) {
    throw new Error('FRONTEND_ORIGIN doit être une URL HTTP ou HTTPS valide.');
  }
  const parsedFrontendOrigin = new URL(frontendOrigin);
  if (!['http:', 'https:'].includes(parsedFrontendOrigin.protocol)
    || parsedFrontendOrigin.origin !== frontendOrigin) {
    throw new Error('FRONTEND_ORIGIN doit contenir uniquement l’origine du frontend, sans chemin.');
  }
  if (nodeEnv === 'production' && parsedFrontendOrigin.protocol !== 'https:') {
    throw new Error('FRONTEND_ORIGIN doit utiliser HTTPS en production.');
  }
  if (nodeEnv === 'production' && (!environment.SMTP_URL || !environment.EMAIL_FROM)) {
    throw new Error('SMTP_URL et EMAIL_FROM sont obligatoires en production pour les emails de confirmation.');
  }
  if (!['true', 'false'].includes(cookieSecure)) {
    throw new Error('COOKIE_SECURE doit valoir true ou false.');
  }
  if (nodeEnv === 'production' && cookieSecure !== 'true') {
    throw new Error('COOKIE_SECURE doit être true en production.');
  }
  if (cookieSecure === 'true' && cookieDomain) {
    throw new Error('COOKIE_DOMAIN doit rester vide avec un cookie __Host-.');
  }
  return environment;
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    DatabaseModule,
    AuthModule,
    ProfilesModule,
    OffersModule,
    HealthModule,
  ],
  providers: [OriginGuardMiddleware],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginGuardMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
