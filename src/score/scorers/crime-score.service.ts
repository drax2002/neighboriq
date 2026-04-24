import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import { bulkReadS3Csv } from '../../utils';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
@Injectable()
export class CrimeScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const crimeCSV = await bulkReadS3Csv('worcester-crime-grade');
    const crimeCSVData = crimeCSV.map((d) => d.data);
    const crimeGradeUrl = `https://crimegrade.org/safest-places-in-worcester-ma/`;

    const response = await claude.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [
        {
          role: 'user',
          content: `You are analyzing crime safety for the address: ${location.formattedAddress}.

          Use the web_search tool to:
          1. Visit ${crimeGradeUrl} and extract the crime grade & relevant information for this area
          2. Search "${location.formattedAddress} crime safety" for any recent reports
            IMPORTANT: Search by street name only (without house number).
            For example, if the address is "33 Russell St, Worcester, MA", search for "Russell St, Worcester, MA crime safety" — not "33 Russell St".
          3. For eg, if input address is 51 Chandler st, Worcester, MA, use crime events from all houses/apartments/restaurants in Chandler St to give crime verdict

          Also use this 5-year police interaction CSV data to assess safety street by street
          (e.g. Vernon St may differ from Beaver St in Worcester MA):
          ${crimeCSVData.join('\n').slice(0, 8000)}

          After researching, return ONLY a raw JSON object with no markdown, no backticks:
          { "score": 0-10, "grade": "A/B/C/D/F", "summary": "Summary of crime bracket (maximum 7-8 words, example response: Very high safety, low incidents reported)" }
          Return ONLY valid JSON.
          Do not include explanations, markdown, or text before or after the JSON.

         Respond ONLY with a valid JSON object. No markdown, no explanation, no preamble. The response must start with { and end with }.
          {
            "score": number,
            "grade": string,
            "summary": string
          }`,
        },
      ],
    });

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

    const result = ScoreCardSchema.parse({
      ...JSON.parse(jsonMatch[0]),
      metadata: {},
    });

    return result;
  }
}
