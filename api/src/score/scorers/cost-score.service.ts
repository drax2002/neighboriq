import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import z from 'zod';
import { ClaudeService } from '../claude.service';
import { LocationContext, ScoreCard } from '../types/score.types';
import { clampScore, gradeFor } from '../utils/score.helpers';

// [[header...], [medianRent, zip]]
const CensusResponseSchema = z.array(z.array(z.string().nullable())).min(2);

const ACS_YEAR = '2023';

const RentEstimateSchema = z.object({ rent: z.number().positive() });

type RentResult = { rent: number; source: string; zip?: string };

/**
 * Scores cost of living from the US Census Bureau's median gross rent
 * (American Community Survey, 5-year estimates) for the address's ZIP code.
 * The Census API is free and works without an account or key.
 */
@Injectable()
export class CostScoreService {
  private readonly logger = new Logger('CostScore');

  constructor(private readonly claude: ClaudeService) {}

  async score(location: LocationContext): Promise<ScoreCard> {
    const { rent, source, zip } = await this.findRent(location);
    const score = this.rate(rent);
    const estimated = source !== 'census';

    return {
      score,
      grade: gradeFor(score),
      summary: this.buildSummary(score, rent, estimated),
      metadata: {
        source: estimated
          ? 'AI estimate (Census data unavailable)'
          : `US Census ACS ${ACS_YEAR} 5-year, median gross rent`,
        zip,
        medianRent: rent,
      },
    };
  }

  /** Census median rent for the ZIP; if that fails, a Claude estimate. */
  private async findRent(location: LocationContext): Promise<RentResult> {
    const zip = this.extractZip(location.formattedAddress);
    if (zip) {
      try {
        return { rent: await this.fetchMedianRent(zip), source: 'census', zip };
      } catch (err) {
        this.logger.warn(
          JSON.stringify({
            event: 'census_fallback',
            zip,
            reason: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    } else {
      this.logger.warn(
        JSON.stringify({
          event: 'census_fallback',
          reason: 'no_zip',
          address: location.formattedAddress,
        }),
      );
    }

    const estimate = RentEstimateSchema.safeParse(
      await this.claude.createJson('cost', {
        model: 'claude-haiku-4-5',
        max_tokens: 100,
        messages: [
          {
            role: 'user',
            content: `Estimate the typical monthly rent for a 2-bedroom apartment near ${location.formattedAddress}, in US dollars. Return ONLY raw JSON: {"rent": number}`,
          },
        ],
      }),
    );
    if (!estimate.success) {
      throw new ServiceUnavailableException(
        'Rent data is temporarily unavailable',
      );
    }
    return { rent: estimate.data.rent, source: 'claude', zip };
  }

  /**
   * Monthly rent to a 1-10 affordability score. About $800 scores 10,
   * the US median (about $1,400) scores 7.6, and $3,000 or more scores 1.
   */
  rate(rent: number): number {
    return clampScore(10 - Math.max(0, rent - 800) / 250);
  }

  extractZip(address: string): string | undefined {
    return address.match(/\b[A-Z]{2} (\d{5})(?:-\d{4})?\b/)?.[1];
  }

  private async fetchMedianRent(zip: string): Promise<number> {
    const params = new URLSearchParams({
      get: 'B25064_001E',
      for: `zip code tabulation area:${zip}`,
    });
    const key = process.env.CENSUS_API_KEY;
    if (key) params.set('key', key);

    const response = await fetch(
      `https://api.census.gov/data/${ACS_YEAR}/acs/acs5?${params.toString()}`,
    );

    if (!response.ok) {
      throw new Error(`census_status_${response.status}`);
    }

    const body = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error(`census_not_json: ${body.slice(0, 120)}`);
    }
    const parsed = CensusResponseSchema.safeParse(json);
    const rent = parsed.success ? Number(parsed.data[1][0]) : NaN;

    // The Census uses large negative numbers for "no estimate".
    if (!Number.isFinite(rent) || rent <= 0) {
      throw new Error('census_no_estimate');
    }

    return rent;
  }

  private buildSummary(
    score: number,
    rent: number,
    estimated: boolean,
  ): string {
    const dollars = `${estimated ? '~' : ''}$${Math.round(rent).toLocaleString('en-US')}/mo`;
    const label = estimated ? 'estimated rent' : 'median rent';
    if (score >= 8) return `Affordable, ${label} ${dollars}`;
    if (score >= 6) return `Average cost, ${label} ${dollars}`;
    if (score >= 4) return `Above average cost, ${label} ${dollars}`;
    return `Expensive area, ${label} ${dollars}`;
  }
}
