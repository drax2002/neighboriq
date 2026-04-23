import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import { bulkReadS3Csv } from 'src/utils';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

@Injectable()
export class CrimeScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const crimeCSVData = (await bulkReadS3Csv('worcester-crime-grade')).map(
      (d) => d.data,
    );
    const crimeGradeUrl = `https://crimegrade.org/safest-places-in-worcester-ma/`;

    const response = await claude.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [
        {
          role: 'user',
          content: `You are analyzing crime safety for the address: ${location.formattedAddress}.

          Use the web_search tool to:
          1. Visit ${crimeGradeUrl} and extract the crime grade & relevant information for this area
          2. Search "${location.formattedAddress} crime safety" for any recent reports

          Also use this 5-year police interaction CSV data to assess safety street by street
          (e.g. Vernon St may differ from Beaver St in Worcester MA):
          ${crimeCSVData.join('\n').slice(0, 8000)}

          After researching, return ONLY a raw JSON object with no markdown, no backticks:
          { "score": 0-10, "grade": "A/B/C/D/F", "summary": "Summary of crime bracket (maximum 7-8 words, example response: Very high safety, low incidents reported)" }`,
        },
      ],
    });

    const textBlock = response.content
      .filter((block) => block.type === 'text')
      .at(-1);

    const result = ScoreCardSchema.parse(JSON.parse(textBlock?.text || '{}'));

    return result;
  }
}
