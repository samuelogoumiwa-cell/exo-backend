import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);
  const isProduction = config.get('NODE_ENV') === 'production';
  const frontendOrigin = config.get<string>('FRONTEND_ORIGIN');

  app.use(helmet({
    hsts: isProduction ? undefined : false,
    contentSecurityPolicy: isProduction ? {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    } : false,
  }));
  app.use(cookieParser());
  app.enableCors({
    origin: frontendOrigin ? [frontendOrigin] : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
  });
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('TaskD User API')
      .setDescription('Comptes, profils, CV, offres et tâches TaskD.')
      .setVersion('1.0.0')
      .addCookieAuth('__Host-taskd_session', { type: 'apiKey', in: 'cookie' })
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swaggerConfig));
  }

  const port = Number(config.get('PORT', '3000'));
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
