import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages';
import { AlertService } from './alert.service';

/**
 * The one place the API talks to Claude.
 *
 * Every AI score card goes through `createJson`, so there is exactly one place that:
 * - turns a failed call into a 503 for that card only (the other cards still load),
 * - writes a structured log line and emails an alert (AlertService),
 * - recognises "credit balance too low" so we get a low-balance alert, not just "an error".
 *
 * If ANTHROPIC_API_KEY is not set, AI cards are switched off and report "unavailable".
 */
@Injectable()
export class ClaudeService {
  private readonly logger = new Logger('Claude');
  private readonly client = process.env.ANTHROPIC_API_KEY
    ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    : null;

  constructor(private readonly alerts: AlertService) {}

  get enabled(): boolean {
    return this.client !== null;
  }

  /** Sends one request and returns the JSON object in Claude's last text block. */
  async createJson(
    feature: string,
    params: MessageCreateParamsNonStreaming,
  ): Promise<Record<string, unknown>> {
    if (!this.client) {
      this.logEvent('warn', { event: 'claude_disabled', feature });
      throw this.unavailable(feature);
    }

    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create(params);
    } catch (err) {
      const failure = this.describeError(err);
      this.logEvent('error', {
        event: 'claude_call_failed',
        feature,
        ...failure,
      });
      this.alerts.notify(
        `claude:${failure.reason}`,
        failure.reason === 'credit_balance_too_low'
          ? 'Anthropic credit balance is too low: AI cards are off'
          : `Claude calls are failing (${failure.reason})`,
        { feature, ...failure },
      );
      throw this.unavailable(feature);
    }

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .at(-1)?.text;
    // Extract the JSON object even if Claude added prose around it
    const json = text?.match(/\{[\s\S]*\}/)?.[0];
    try {
      if (!json) throw new Error('no JSON object in response');
      return JSON.parse(json) as Record<string, unknown>;
    } catch (err) {
      this.logEvent('error', {
        event: 'claude_bad_response',
        feature,
        reason: (err as Error).message,
        preview: text?.slice(0, 200) ?? null,
      });
      throw this.unavailable(feature);
    }
  }

  private describeError(err: unknown) {
    if (!(err instanceof Anthropic.APIError)) {
      return {
        status: null,
        reason: 'unknown_error',
        message: String(err).slice(0, 300),
      };
    }
    const message = err.message ?? '';
    let reason = 'api_error';
    if (err.status === undefined) reason = 'network_error';
    // The API's own text lives in the response body (err.error), e.g.
    // {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low..."}}
    else if (
      /credit balance/i.test(`${message} ${JSON.stringify(err.error ?? '')}`)
    )
      reason = 'credit_balance_too_low';
    else if (err.status === 401) reason = 'invalid_api_key';
    else if (err.status === 429) reason = 'rate_limited';
    else if (err.status >= 500) reason = 'anthropic_unavailable';
    return {
      status: err.status ?? null,
      reason,
      requestId: err.requestID ?? null,
      message: message.slice(0, 300),
    };
  }

  /** One JSON object per line, so log-based metrics can filter on `event` and `reason`. */
  private logEvent(level: 'warn' | 'error', fields: Record<string, unknown>) {
    this.logger[level](JSON.stringify(fields));
  }

  private unavailable(feature: string) {
    const label = feature.charAt(0).toUpperCase() + feature.slice(1);
    return new ServiceUnavailableException(
      `${label} insight is temporarily unavailable`,
    );
  }
}
