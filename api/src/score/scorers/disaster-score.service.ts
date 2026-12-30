import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import { LocationContext, ScoreCard } from '../types/score.types';
import { clampScore, gradeFor } from '../utils/score.helpers';

const DisasterDeclarationSchema = z.object({
  disasterNumber: z.number(),
  incidentType: z.string().nullable(),
  declarationDate: z.string().nullable(),
  declarationTitle: z.string().nullable(),
  designatedArea: z.string().nullable(),
});

const DisasterDeclarationsResponseSchema = z.object({
  DisasterDeclarationsSummaries: z.array(DisasterDeclarationSchema),
});

type Declaration = z.infer<typeof DisasterDeclarationSchema>;

const YEARS = 10;

/**
 * Scores disaster risk from FEMA's free OpenFEMA API, with no AI.
 * Counts distinct federal disaster declarations for the state over the last
 * 10 years. Quiet states see under 10, the most hazard-prone see 50+.
 */
@Injectable()
export class DisasterScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const declarations = await this.fetchDeclarations(location.stateCode);
    const disasters = this.uniqueDisasters(declarations);
    const score = this.rateFromCount(disasters.length);
    const topHazards = this.topHazards(disasters);

    return {
      score,
      grade: gradeFor(score),
      summary: this.buildSummary(score, topHazards),
      metadata: {
        source: 'OpenFEMA',
        years: YEARS,
        disasterCount: disasters.length,
        topHazards,
        recent: disasters.slice(0, 10),
      },
    };
  }

  rateFromCount(count: number): number {
    return clampScore(10 - count / 6);
  }

  private async fetchDeclarations(stateCode: string): Promise<Declaration[]> {
    if (!/^[A-Z]{2}$/.test(stateCode)) {
      throw new ServiceUnavailableException(
        'Disaster data is unavailable for this address',
      );
    }

    const since = new Date();
    since.setFullYear(since.getFullYear() - YEARS);

    const params = new URLSearchParams({
      $filter: `state eq '${stateCode}' and declarationDate ge '${since.toISOString()}'`,
      $orderby: 'declarationDate desc',
      $top: '1000',
      $select:
        'disasterNumber,incidentType,declarationDate,declarationTitle,designatedArea',
    });

    const response = await fetch(
      `https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries?${params.toString()}`,
    );

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Disaster data is temporarily unavailable',
      );
    }

    const payload = DisasterDeclarationsResponseSchema.safeParse(
      await response.json(),
    );
    if (!payload.success) {
      throw new ServiceUnavailableException(
        'Disaster data is temporarily unavailable',
      );
    }

    return payload.data.DisasterDeclarationsSummaries;
  }

  private uniqueDisasters(declarations: Declaration[]): Declaration[] {
    const seen = new Map<number, Declaration>();
    for (const declaration of declarations) {
      if (!seen.has(declaration.disasterNumber)) {
        seen.set(declaration.disasterNumber, declaration);
      }
    }
    return [...seen.values()];
  }

  private topHazards(disasters: Declaration[]): string[] {
    const counts = new Map<string, number>();
    for (const { incidentType } of disasters) {
      // Pandemic-era declarations cover every state and say nothing about local risk.
      if (!incidentType || incidentType === 'Biological') continue;
      counts.set(incidentType, (counts.get(incidentType) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([type]) => type.toLowerCase());
  }

  private buildSummary(score: number, hazards: string[]): string {
    const level =
      score >= 8
        ? 'Low disaster risk'
        : score >= 6
          ? 'Moderate disaster risk'
          : score >= 4
            ? 'Elevated disaster risk'
            : 'High recurring disaster risk';
    return hazards.length ? `${level}, mainly ${hazards.join(' and ')}` : level;
  }
}
