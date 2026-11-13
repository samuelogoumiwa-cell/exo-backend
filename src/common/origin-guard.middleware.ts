import { Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';

@Injectable()
export class OriginGuardMiddleware implements NestMiddleware {
  private readonly frontendOrigin: string;

  constructor(config: ConfigService) {
    this.frontendOrigin = config.getOrThrow<string>('FRONTEND_ORIGIN');
  }

  use = (request: Request, response: Response, next: NextFunction): void => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      next();
      return;
    }

    const fetchSite = request.header('sec-fetch-site');
    if (fetchSite === 'cross-site') {
      response.status(403).json({ statusCode: 403, message: 'Origine de la requête refusée.' });
      return;
    }

    const origin = request.header('origin');
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (origin && origin !== this.frontendOrigin && origin !== requestOrigin) {
      response.status(403).json({ statusCode: 403, message: 'Origine de la requête refusée.' });
      return;
    }
    next();
  };
}
