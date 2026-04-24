import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';

const WalkScoreTransitSchema = z.object({
  score: z.number(),
  description: z.string(),
  summary: z.string().optional(),
});

const WalkScoreBikeSchema = z.object({
  score: z.number(),
  description: z.string(),
});

const WalkScoreResponseSchema = z.object({
  status: z.number(),
  walkscore: z.number(),
  description: z.string(),
  updated: z.string().optional(),
  ws_link: z.string().optional(),
  transit: WalkScoreTransitSchema.optional(),
  bike: WalkScoreBikeSchema.optional(),
});

type WalkScoreResponse = z.infer<typeof WalkScoreResponseSchema>;

@Injectable()
export class TransitScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const walkScoreData = await this.fetchWalkScore(location);
    const score = this.rankTransitScore(walkScoreData);
    const grade = this.rankGrade(score);
    const summary = this.buildSummary(walkScoreData);

    return ScoreCardSchema.parse({
      score,
      grade,
      summary,
      metadata: walkScoreData,
    });
  }

  private async fetchWalkScore(
    location: LocationContext,
  ): Promise<WalkScoreResponse> {
    const apiKey = process.env.WALKSCORE_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Missing WALKSCORE_API_KEY environment variable',
      );
    }

    const params = new URLSearchParams({
      format: 'json',
      address: location.formattedAddress,
      lat: String(location.latitude),
      lon: String(location.longitude),
      transit: '1',
      bike: '1',
      wsapikey: apiKey,
    });

    const response = await fetch(
      `https://api.walkscore.com/score?${params.toString()}`,
    );

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Walk Score request failed with status ${response.status}`,
      );
    }

    const payload = WalkScoreResponseSchema.parse(await response.json());

    if (payload.status !== 1) {
      throw new ServiceUnavailableException(
        `Walk Score API returned non-success status ${payload.status}`,
      );
    }

    return payload;
  }

  private rankTransitScore(payload: WalkScoreResponse): number {
    const weighted =
      payload.walkscore * 0.45 +
      (payload.transit?.score ?? payload.walkscore) * 0.35 +
      (payload.bike?.score ?? payload.walkscore) * 0.2;

    return Math.round((weighted / 10) * 10) / 10;
  }

  private rankGrade(score: number): string {
    if (score >= 9) {
      return 'A';
    }
    if (score >= 8) {
      return 'B';
    }
    if (score >= 6.5) {
      return 'C';
    }
    if (score >= 5) {
      return 'D';
    }

    return 'F';
  }

  private buildSummary(payload: WalkScoreResponse): string {
    const walk = payload.walkscore;
    const transit = payload.transit?.score ?? 0;
    const bike = payload.bike?.score ?? 0;

    // --- Walk insight ---
    let walkPhrase: string;

    if (walk >= 90) {
      walkPhrase = 'Walk everywhere, no car needed';
    } else if (walk >= 70) {
      walkPhrase = 'Great walking area, errands easily done';
    } else if (walk >= 50) {
      walkPhrase = 'Somewhat walkable, car still useful';
    } else {
      walkPhrase = 'Car required for most daily errands';
    }

    // --- Transit modifier ---
    let transitPhrase = '';

    if (transit >= 70) {
      transitPhrase = ', strong transit access';
    } else if (transit > 0 && transit < 40) {
      transitPhrase = ', weak public transit options';
    }

    // --- Bike modifier ---
    let bikePhrase = '';

    if (bike >= 70) {
      bikePhrase = ', cyclist-friendly neighborhood';
    } else if (bike > 0 && bike < 40) {
      bikePhrase = ', limited bike infrastructure';
    }

    const summary = `${walkPhrase}${transitPhrase}${bikePhrase}`
      .trim()
      .replace(/,+$/, '');

    return summary.split(' ').slice(0, 10).join(' ').replace(/,+$/, '');
  }
}
