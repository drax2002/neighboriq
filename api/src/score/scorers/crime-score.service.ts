import { Injectable } from '@nestjs/common';
import { ClaudeService } from '../claude.service';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';

@Injectable()
export class CrimeScoreService {
  constructor(private readonly claude: ClaudeService) {}

  async score(location: LocationContext): Promise<ScoreCard> {
    const parsed = await this.claude.createJson('crime', {
      model: 'claude-haiku-4-5',
      max_tokens: 256,
      messages: [
        {
          role: 'user',
          content: `Score the crime safety of this address: ${location.formattedAddress}.

          Use your knowledge of crime patterns by neighborhood in ${location.city}, ${location.stateCode}.
          Consider the specific street and surrounding area (e.g. Vernon St differs from Chandler St).

          Scoring guidelines:
          10 = Very safe, very low incidents
          7–9 = Below average crime, generally safe
          4–6 = Average crime level for ${location.city}
          1–3 = High crime, frequent incidents

          Return ONLY a raw JSON object. No markdown, no explanation, no code fences.
          {
            "score": number (0-10),
            "grade": "A/B/C/D/F",
            "summary": "7-8 word summary, e.g. Very high safety, low incidents reported"
          }`,
        },
      ],
    });

    return ScoreCardSchema.parse({ ...parsed, metadata: {} });
  }
}
