import { Logger } from '@nestjs/common';
import { AlertService } from './alert.service';

describe('AlertService', () => {
  const send = jest.fn().mockResolvedValue({ error: null });

  function service() {
    process.env.MAIL_API_KEY = 're_test';
    process.env.ALERT_EMAIL = 'owner@example.com';
    const alerts = new AlertService();
    (alerts as unknown as { resend: unknown }).resend = { emails: { send } };
    return alerts;
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    send.mockClear();
    delete process.env.MAIL_API_KEY;
    delete process.env.ALERT_EMAIL;
  });

  it('emails once per problem, then stays quiet during the cooldown', () => {
    const alerts = service();

    alerts.notify('claude:credit_balance_too_low', 'Credits ran out', {
      feature: 'crime',
    });
    alerts.notify('claude:credit_balance_too_low', 'Credits ran out', {
      feature: 'cost',
    });
    alerts.notify('claude:invalid_api_key', 'Bad key', { feature: 'crime' });

    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@example.com',
        subject: '[neighborIQ] Credits ran out',
      }),
    );
  });

  it('does nothing but log when ALERT_EMAIL is not set', () => {
    const alerts = new AlertService();

    expect(() => alerts.notify('claude:api_error', 'x', {})).not.toThrow();
  });
});
