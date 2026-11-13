import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transporter?: Transporter;
  private readonly emailFrom?: string;
  private readonly verificationUrl: string;

  constructor(config: ConfigService) {
    const smtpUrl = config.get<string>('SMTP_URL');
    this.emailFrom = config.get<string>('EMAIL_FROM') || undefined;
    this.verificationUrl = config.get<string>('EMAIL_VERIFICATION_URL')
      ?? new URL('/verify-email', config.getOrThrow<string>('FRONTEND_ORIGIN')).toString();
    if (smtpUrl) this.transporter = nodemailer.createTransport(smtpUrl);
  }

  async sendVerificationEmail(email: string, token: string): Promise<boolean> {
    if (!this.transporter || !this.emailFrom) return false;

    const link = new URL(this.verificationUrl);
    link.searchParams.set('token', token);
    try {
      await this.transporter.sendMail({
        from: this.emailFrom,
        to: email,
        subject: 'Confirmez votre adresse email TaskD',
        text: `Confirmez votre adresse email en ouvrant ce lien (valable 24 heures) : ${link.toString()}`,
        html: `<p>Confirmez votre adresse email TaskD en ouvrant le lien ci-dessous. Il est valable 24 heures.</p><p><a href="${link.toString()}">Confirmer mon adresse email</a></p>`,
      });
      return true;
    } catch {
      this.logger.warn('Échec de l’envoi d’un email de confirmation.');
      return false;
    }
  }
}
