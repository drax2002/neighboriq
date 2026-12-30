import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import z from 'zod';
import Anthropic from '@anthropic-ai/sdk';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const YelpBusinessSchema = z.object({
  name: z.string(),
  rating: z.number(),
  review_count: z.number(),
  categories: z.array(z.object({ title: z.string() })),
  price: z.string().optional(),
});

const YelpResponseSchema = z.object({
  businesses: z.array(YelpBusinessSchema).default([]),
});

@Injectable()
export class NightlifeScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const yelpRes = await fetch(
      `https://api.yelp.com/v3/businesses/search?latitude=${location.latitude}&longitude=${location.longitude}&radius=1000&categories=bars,nightlife,clubs,cocktailbars,divebars,jazzandblues&limit=50&sort_by=rating`,
      { headers: { Authorization: `Bearer ${process.env.YELP_API_KEY}` } },
    );
    const yelpData = YelpResponseSchema.parse(await yelpRes.json());

    const businesses = yelpData.businesses.map((b) => ({
      name: b.name,
      rating: b.rating,
      review_count: b.review_count,
      categories: b.categories.map((c) => c.title),
      price: b.price ?? 'N/A',
    }));

    let response;
    try {
      response = await claude.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 1024,
        messages: [
          {
            role: 'user',
            content: `Analyze the nightlife scene near ${location.formattedAddress} based on these Yelp businesses within 1 mile:
          ${JSON.stringify(businesses)}

          Consider:
          - Total number of venues (more = better)
          - Average Yelp rating across venues
          - Variety of options (bars, clubs, jazz, dive bars, etc)
          - Price diversity ($ to $$$$)
          - If businesses array is empty, score should be very low (1-2)

          Return ONLY raw JSON, no markdown, no backticks:
          {
            "score": 0-10,
            "grade": "A/B/C/D/F",
            "summary": "explanation of the nightlife scene (max 8-10 words, eg. Perfect neighbourhood for a party animal",
            "metadata: "2-3 sentence explanation like: There are {number} restaurants around the area, perfect for outgoing person"
          }

          Output TS interface: (No markdown / No analysis text / No explanations.)
            {
              "score": number,
              "grade": string,
              "summary": string
            }
        `,
          },
        ],
      });
    } catch (err) {
      new Logger('NightlifeScore').error(`Claude call failed: ${err.message}`);
      throw new ServiceUnavailableException('Nightlife insight is temporarily unavailable');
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

    const parsed = ScoreCardSchema.parse(JSON.parse(jsonMatch[0]));

    return {
      ...parsed,
      metadata: yelpData,
    };
  }
}
