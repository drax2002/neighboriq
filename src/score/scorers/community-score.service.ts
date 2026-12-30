import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import z from 'zod';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MetadataInnerSchema = z.object({
  themes: z.string(),

  sentiment: z
    .object({
      positive: z.number().int().min(0).max(100),
      neutral: z.number().int().min(0).max(100),
      negative: z.number().int().min(0).max(100),
    })
    .refine((val) => val.positive + val.neutral + val.negative === 100, {
      message: 'Sentiment percentages must add up to 100',
    }),

  verdict: z.enum(['Leaning positive', 'Leaning neutral', 'Leaning negative']),
});

@Injectable()
export class CommunityScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    let response;
    try {
      response = await claude.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 1200,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [
          {
            role: 'user',
            content: `
          You are analyzing community sentiment, neighborhood vibe, and local social feel for this address:

          ${location.formattedAddress}

          Use the web_search tool to research:

          1. Reddit discussions about this neighborhood or nearby area
          2. Local forum posts, community threads, or neighborhood discussions
          3. Public commentary about safety perception, friendliness, noise, student presence, family feel, and overall vibe
          4. Any recurring themes residents mention about what it feels like to live there

          Your job is to estimate the lived-experience quality of the neighborhood, not just amenities or crime.

          Scoring guidance:

          10 = Exceptional community feel, strong positive sentiment, highly livable vibe
          8-9 = Strong local sentiment, welcoming, stable, and desirable
          6-7 = Mixed but generally positive community feel
          4-5 = Noticeably mixed sentiment or recurring concerns
          1-3 = Poor neighborhood sentiment or strong repeated negative themes

          Grade guidance:
          A = Outstanding
          B = Strong
          C = Mixed / average
          D = Weak
          F = Poor

          Return ONLY a raw JSON object. No markdown, no backticks, no extra text. The metadata field must be a nested object (not a string):

          {
            "score": 7,
            "grade": "B",
            "summary": "Friendly, walkable neighborhood with mixed reviews (8-10 words summary)",
            "metadata": {
              "themes": "Residents highlight walkability and local parks. Some concerns about noise on weekends.",
              "sentiment": { "positive": 55, "neutral": 25, "negative": 20 },
              "verdict": "Leaning positive"
            }
          }

          Rules:
          - sentiment percentages must be integers that add up to exactly 100
          - verdict must be exactly one of: "Leaning positive", "Leaning neutral", "Leaning negative"
          - metadata is a nested JSON object, NOT a string
          `,
          },
        ],
      });
    } catch (err) {
      new Logger('CommunityScore').error(`Claude call failed: ${err.message}`);
      throw new ServiceUnavailableException('Community insight is temporarily unavailable');
    }

    const textBlock = response.content
      .filter((block) => block.type === 'text')
      .at(-1);

    if (!textBlock) {
      throw new Error('');
    }
    // Extract JSON object even if Claude added prose around it
    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(
        `Could not extract JSON from response: ${textBlock.text.slice(0, 300)}`,
      );
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      score: number;
      grade: string;
      summary: string;
      metadata: unknown;
    };

    const metadataParsed = MetadataInnerSchema.safeParse(parsed.metadata);

    const result = ScoreCardSchema.parse({
      ...parsed,
      metadata: metadataParsed.success ? metadataParsed.data : {},
    });

    return result;
  }
}
