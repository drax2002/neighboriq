import { Injectable } from '@nestjs/common';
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
});

const RentCastRentEstimateResponseSchema = z.object({
  rent: z.number(),
  rentRangeLow: z.number(),
  rentRangeHigh: z.number(),
  subjectProperty: SubjectPropertySchema.nullable(),
  comparables: z.array(SubjectPropertySchema),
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

    const rentData = RentCastRentEstimateResponseSchema.parse(
      await rentResponse.json(),
    );

    const response = await claude.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [
        {
          role: 'user',
          content: `
          You are analyzing rental strength for the property:

          ${location.formattedAddress}

          Use the web_search tool to:

          1. Find the average rent for ${rentData.subjectProperty?.bedrooms}-bedroom apartments in Worcester MA
          2. Find the average rent for ${rentData.subjectProperty?.bedrooms}-bedroom apartments in whole USA
          3. If ${rentData.subjectProperty?.bedrooms} is undefined, just use the average rent for ${rentData.comparables[0]?.bedrooms}-bedroom apartment
          2. Identify the general rental trend (rising, stable, declining)
          3. Verify if the estimated rent aligns with the local market

          Here is the RentCast rent valuation data:

          ${JSON.stringify(rentData).slice(0, 12000)}

          Instructions:

          Evaluate:

          - Estimated rent vs Worcester market average
          - Comparable rental prices
          - Similarity correlations
          - Rent range confidence
          - Market competitiveness

          Scoring Guidelines:

          10 = Exceptional rent potential (well above market)
          8–9 = Above average
          6–7 = Average market-level rent
          4–5 = Below average
          1–3 = Weak rental performance

          After analysis, return ONLY raw JSON:

          {
            "score": number (0-10),
            "label": "Excellent | Strong | Average | Below Average | Weak",
            "summary": "Explanation of rental strength relative to Worcester market as well as USA market (maximum 7-8 words, example response: Affordable, perfect for a single family)"
          }
        `,
        },
      ],
    });

    const textBlock = response.content
      .filter((block) => block.type === 'text')
      .at(-1);

    return ScoreCardSchema.parse(JSON.parse(textBlock?.text || '{}'));
  }
}
