import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: unknown }>();
    const response = context.switchToHttp().getResponse<Response>();
    const cookieName = this.authService.cookieName;
    const token = request.cookies?.[cookieName];
    if (typeof token !== 'string' || token.length < 40) {
      throw new UnauthorizedException('Session absente ou expirée.');
    }

    const session = await this.authService.resolveSession(token);
    if (!session) throw new UnauthorizedException('Session absente ou expirée.');
    response.cookie(cookieName, token, {
      httpOnly: true,
      secure: this.authService.cookieSecure,
      sameSite: 'lax',
      path: '/',
      expires: session.expiresAt,
      ...(this.authService.cookieDomain ? { domain: this.authService.cookieDomain } : {}),
    });
    request.user = session.user;
    return true;
  }
}
