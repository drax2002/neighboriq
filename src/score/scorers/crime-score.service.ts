import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

@Injectable()
export class CrimeScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    let response;
    try {
      response = await claude.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 256,
        messages: [
          {
            role: 'user',
            content: `Score the crime safety of this address: ${location.formattedAddress}.

          Use your knowledge of crime patterns by neighborhood in Worcester, MA.
          Consider the specific street and surrounding area (e.g. Vernon St differs from Chandler St).

          Scoring guidelines:
          10 = Very safe, very low incidents
          7–9 = Below average crime, generally safe
          4–6 = Average crime level for Worcester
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
    } catch (err) {
      new Logger('CrimeScore').error(`Claude call failed: ${err.message}`);
      throw new ServiceUnavailableException('Crime insight is temporarily unavailable');
    }

    const textBlock = response.content.filter((b) => b.type === 'text').at(-1);
    if (!textBlock) throw new Error('No text block in crime score response');

    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(`Could not extract JSON: ${textBlock.text.slice(0, 300)}`);
    }

    return ScoreCardSchema.parse({ ...JSON.parse(jsonMatch[0]), metadata: {} });
  }
}
