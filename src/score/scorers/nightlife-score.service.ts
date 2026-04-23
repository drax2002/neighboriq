import { Injectable } from '@nestjs/common';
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

    const response = await claude.messages.create({
      model: 'claude-sonnet-4-6',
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
          }`,
        },
      ],
    });

    const textBlock = response.content.filter((b) => b.type === 'text').at(-1);
    const result = ScoreCardSchema.parse(JSON.parse(textBlock?.text || '{}'));

    return result;
  }
}
