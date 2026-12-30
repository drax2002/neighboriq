import { Injectable } from '@nestjs/common';
import { ClaudeService } from '../claude.service';
import z from 'zod';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';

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
  constructor(private readonly claude: ClaudeService) {}

  async score(location: LocationContext): Promise<ScoreCard> {
    const declarations = await this.fetchDisasterDeclarations(location);

    const parsed = await this.claude.createJson('disaster', {
      model: 'claude-haiku-4-5',
      max_tokens: 256,
      messages: [
        {
          role: 'user',
          content: `Analyze natural disaster risk for: ${location.formattedAddress}

          FEMA disaster declaration history for this area:
          ${JSON.stringify(declarations).slice(0, 6000)}

          Also apply your knowledge of recurring hazards (flood, winter storms, tornado, etc.) for this region.

          Scoring guidance:
          10 = Very low disaster risk
          8-9 = Low risk
          6-7 = Moderate but manageable
          4-5 = Elevated risk
          1-3 = High recurring disaster risk

          Return ONLY raw JSON, no markdown, no extra text:
          {
            "score": number (0-10),
            "grade": "A/B/C/D/F",
            "summary": "8-10 word summary of disaster risk"
          }`,
        },
      ],
    });

    const card = ScoreCardSchema.parse(parsed);

    return {
      ...card,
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
