import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import z from 'zod';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const DisasterDeclarationSchema = z.object({
  disasterNumber: z.number(),
  state: z.string(),
  designatedArea: z.string(),
  incidentType: z.string().nullable(),
  declarationDate: z.string().nullable(),
  incidentBeginDate: z.string().nullable(),
  incidentEndDate: z.string().nullable(),
  declarationTitle: z.string().nullable(),
});

const DisasterDeclarationsResponseSchema = z.object({
  DisasterDeclarationsSummaries: z.array(DisasterDeclarationSchema),
});

type ParsedAddress = {
  city: string;
  stateCode: string;
};

@Injectable()
export class DisasterScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const declarations = await this.fetchDisasterDeclarations(location);

    const response = await claude.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [
        {
          role: 'user',
          content: `
          You are analyzing natural disaster risk for the address:

          ${location.formattedAddress}

          The FEMA OpenFEMA API provides the following disaster declaration history for the matching area:

          ${JSON.stringify(declarations).slice(0, 12000)}

          Use the web_search tool to:

          1. Verify the area's FEMA National Risk Index context for ${location.formattedAddress}
          2. Check whether the area is mainly exposed to flood, winter weather, hurricane, wildfire, tornado, or other recurring hazards
          3. Check how many disaster incidents have been ocurred nearby to ${location.formattedAddress} (compare proximity to designatedArea field from dataset)
          3. Cross-check whether the recent FEMA declaration history suggests elevated or moderate hazard exposure

          Scoring guidance:

          10 = Very low disaster risk / strong resilience
          8-9 = Low risk
          6-7 = Moderate but manageable risk
          4-5 = Elevated risk
          1-3 = High recurring disaster risk

          After analysis, return ONLY raw JSON:

          {
            "score": number (0-10),
            "grade": "A/B/C/D/F",
            "summary": "Explanation of natural disaster risk using FEMA data and hazard context (maximum 8-10 words)",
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
      metadata: declarations,
    };
  }

  private async fetchDisasterDeclarations(parsedAddress: ParsedAddress) {
    const params = new URLSearchParams({
      $filter: `state eq '${parsedAddress.stateCode}'`,
      $orderby: 'incidentBeginDate desc',
      $top: '25',
      $select:
        'disasterNumber,state,designatedArea,incidentType,declarationDate,incidentBeginDate,incidentEndDate,declarationTitle',
    });

    const response = await fetch(
      `https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries?${params.toString()}`,
    );

    if (!response.ok) {
      return [];
    }

    const payload = DisasterDeclarationsResponseSchema.safeParse(
      await response.json(),
    );

    if (!payload.success) {
      return [];
    }

    return payload.data.DisasterDeclarationsSummaries;
  }
}
