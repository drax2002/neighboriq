import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import Anthropic from '@anthropic-ai/sdk';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SubjectPropertySchema = z.object({
  id: z.string(),
  formattedAddress: z.string(),
  addressLine1: z.string(),
  addressLine2: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  stateFips: z.string(),
  zipCode: z.string(),
  county: z.string(),
  countyFips: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  bedrooms: z.number(),
  bathrooms: z.number(),
  squareFootage: z.number(),
  lotSize: z.number().nullable(),
  yearBuilt: z.number().nullable(),
  lastSaleDate: z.string().nullable(),
  lastSalePrice: z.number().nullable(),
  price: z.number().optional(),
});

const RentCastRentEstimateResponseSchema = z.object({
  rent: z.number(),
  rentRangeLow: z.number(),
  rentRangeHigh: z.number(),
  subjectProperty: SubjectPropertySchema.partial().nullable(),
  comparables: z.array(SubjectPropertySchema.partial()),
});

@Injectable()
export class CostScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const url = `https://api.rentcast.io/v1/avm/rent/long-term?address=${encodeURIComponent(
      location.formattedAddress,
    )}&compCount=5`;

    const rentResponse = await fetch(url, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'X-Api-Key': process.env.RENTCAST_API_KEY!,
      },
    });

    if (!rentResponse.ok) {
      new Logger('CostScore').error(`Rentcast call failed: ${rentResponse.status}`);
      throw new ServiceUnavailableException('Rent data is temporarily unavailable');
    }

    const rentData = RentCastRentEstimateResponseSchema.parse(
      await rentResponse.json(),
    );

    let response;
    try {
      response = await claude.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 256,
        messages: [
          {
            role: 'user',
            content: `Analyze rental affordability for: ${location.formattedAddress}

          RentCast valuation data:
          ${JSON.stringify(rentData).slice(0, 6000)}

          Evaluate the estimated rent vs Worcester MA market and US averages using your knowledge of typical rents in the area.

          Scoring guidelines:
          10 = Exceptionally affordable (well below market)
          8–9 = Below average cost, good value
          6–7 = Average market-level rent
          4–5 = Slightly above average
          1–3 = Expensive relative to market

          Return ONLY raw JSON, no markdown, no extra text:
          {
            "score": number (0-10),
            "grade": "A/B/C/D/F",
            "summary": "7-8 word summary, e.g. Affordable, perfect for a single family"
          }`,
          },
        ],
      });
    } catch (err) {
      new Logger('CostScore').error(`Claude call failed: ${err.message}`);
      throw new ServiceUnavailableException('Cost insight is temporarily unavailable');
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
      metadata: rentData,
    };
  }
}
