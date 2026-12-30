import { Logger, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ClaudeService } from './claude.service';
import { AlertService } from './alert.service';

const alerts = { notify: jest.fn() };

const params = {
  model: 'claude-haiku-4-5',
  max_tokens: 256,
  messages: [{ role: 'user' as const, content: 'score this' }],
};

function serviceWith(create: jest.Mock) {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const service = new ClaudeService(alerts as unknown as AlertService);
  (service as unknown as { client: unknown }).client = { messages: { create } };
  return service;
}

function loggedEvents(spy: jest.SpyInstance) {
  return spy.mock.calls.map(([line]) => JSON.parse(line as string));
}

describe('ClaudeService', () => {
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    alerts.notify.mockClear();
    delete process.env.ANTHROPIC_API_KEY;
  });

  it('returns the JSON object from the last text block, ignoring prose around it', async () => {
    const create = jest.fn().mockResolvedValue({
      content: [
        { type: 'text', text: 'thinking out loud' },
        {
          type: 'text',
          text: 'Here you go: {"score": 7, "grade": "B", "summary": "ok"} done',
        },
      ],
    });

    await expect(
      serviceWith(create).createJson('crime', params),
    ).resolves.toEqual({
      score: 7,
      grade: 'B',
      summary: 'ok',
    });
  });

  it('turns an out-of-credits error into a 503 and logs credit_balance_too_low', async () => {
    const create = jest.fn().mockRejectedValue(
      new Anthropic.APIError(
        400,
        {
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message:
              'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.',
          },
        },
        undefined,
        new Headers(),
      ),
    );

    await expect(
      serviceWith(create).createJson('crime', params),
    ).rejects.toThrow(
      new ServiceUnavailableException(
        'Crime insight is temporarily unavailable',
      ),
    );
    expect(loggedEvents(errorSpy)).toEqual([
      expect.objectContaining({
        event: 'claude_call_failed',
        feature: 'crime',
        status: 400,
        reason: 'credit_balance_too_low',
      }),
    ]);
    expect(alerts.notify).toHaveBeenCalledWith(
      'claude:credit_balance_too_low',
      expect.stringContaining('credit balance'),
      expect.objectContaining({ feature: 'crime' }),
    );
  });

  it('labels a bad API key as invalid_api_key', async () => {
    const create = jest
      .fn()
      .mockRejectedValue(
        new Anthropic.APIError(
          401,
          { type: 'error' },
          'invalid x-api-key',
          new Headers(),
        ),
      );

    await expect(
      serviceWith(create).createJson('disaster', params),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(loggedEvents(errorSpy)[0]).toMatchObject({
      reason: 'invalid_api_key',
    });
  });

  it('returns a 503 when Claude answers without JSON', async () => {
    const create = jest.fn().mockResolvedValue({
      content: [{ type: 'text', text: 'I cannot score that.' }],
    });

    await expect(
      serviceWith(create).createJson('nightlife', params),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(loggedEvents(errorSpy)[0]).toMatchObject({
      event: 'claude_bad_response',
    });
  });

  it('does not call Claude when no API key is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const service = new ClaudeService(alerts as unknown as AlertService);

    expect(service.enabled).toBe(false);
    await expect(
      service.createJson('community', params),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(loggedEvents(warnSpy)).toEqual([
      { event: 'claude_disabled', feature: 'community' },
    ]);
  });
});
