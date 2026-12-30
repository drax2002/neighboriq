import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';

/** How long to wait before emailing about the same problem again. */
const COOLDOWN_MS = 6 * 60 * 60 * 1000;

/**
 * Emails the owner when an outside service starts failing, at most once per
 * problem every 6 hours. Works on any host: it needs only ALERT_EMAIL and a
 * Resend key (MAIL_API_KEY). Without them, alerts are logged and skipped.
 */
@Injectable()
export class AlertService {
  private readonly logger = new Logger('Alert');
  private readonly lastSent = new Map<string, number>();
  private readonly to = process.env.ALERT_EMAIL;
  private readonly resend =
    process.env.MAIL_API_KEY && process.env.ALERT_EMAIL
      ? new Resend(process.env.MAIL_API_KEY)
      : null;

  /** Fire-and-forget: never throws, never delays the request that triggered it. */
  notify(key: string, subject: string, details: Record<string, unknown>): void {
    const now = Date.now();
    const last = this.lastSent.get(key);
    if (last !== undefined && now - last < COOLDOWN_MS) return;
    this.lastSent.set(key, now);

    if (!this.resend || !this.to) {
      this.logger.warn(
        JSON.stringify({
          event: 'alert_not_sent',
          key,
          reason: 'ALERT_EMAIL or MAIL_API_KEY not set',
        }),
      );
      return;
    }

    const body = Object.entries(details)
      .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join('\n');

    this.resend.emails
      .send({
        from: process.env.MAIL_FROM || 'onboarding@resend.dev',
        to: this.to,
        subject: `[neighborIQ] ${subject}`,
        text: `${body}\n\nYou won't get another email about this for 6 hours.`,
      })
      .then(({ error }) => {
        if (error) throw new Error(error.message);
        this.logger.log(JSON.stringify({ event: 'alert_sent', key }));
      })
      .catch((err: Error) =>
        this.logger.error(
          JSON.stringify({ event: 'alert_failed', key, message: err.message }),
        ),
      );
  }
}
