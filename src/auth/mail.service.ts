import { Injectable } from '@nestjs/common';
import 'dotenv/config';
import { Resend } from 'resend';

@Injectable()
export class MailService {
  private resend = new Resend(process.env.MAIL_API_KEY);

  async sendConfirmationEmail(email: string, token: string) {
    const confirmationUrl =
      `${process.env.FRONTEND_URL}` + `/auth/confirm-email?token=${token}`;

    await this.resend.emails.send({
      from: process.env.MAIL_FROM || 'no-reply@myapp.com',
      to: email,
      subject: 'Confirm your email',
      html: `
        <h2>Confirm Your Email</h2>

        <p>
          Click below to confirm your email:
        </p>

        <a href="${confirmationUrl}">
          Confirm Email
        </a>
      `,
    });
  }
}
