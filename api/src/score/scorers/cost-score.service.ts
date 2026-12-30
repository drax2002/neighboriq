import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import z from 'zod';
import { LocationContext, ScoreCard } from '../types/score.types';
import { clampScore, gradeFor } from '../utils/score.helpers';

// [[header...], [medianRent, zip]]
const CensusResponseSchema = z.array(z.array(z.string().nullable())).min(2);

const ACS_YEAR = '2023';

/**
 * Scores cost of living from the US Census Bureau's median gross rent
 * (American Community Survey, 5-year estimates) for the address's ZIP code.
 * The Census API is free and works without an account or key.
 */
@Injectable()
export class CostScoreService {
  private readonly logger = new Logger('CostScore');

  async score(location: LocationContext): Promise<ScoreCard> {
    const zip = this.extractZip(location.formattedAddress);
    if (!zip) {
      throw new ServiceUnavailableException(
        'Rent data is unavailable for this address',
      );
    }

    const rent = await this.fetchMedianRent(zip);
    const score = this.rate(rent);

    return {
      score,
      grade: gradeFor(score),
      summary: this.buildSummary(score, rent),
      metadata: {
        source: `US Census ACS ${ACS_YEAR} 5-year, median gross rent`,
        zip,
        medianRent: rent,
      },
    };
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
      this.logger.error(
        JSON.stringify({ event: 'census_failed', status: response.status }),
      );
      throw new ServiceUnavailableException(
        'Rent data is temporarily unavailable',
      );
    }

    const parsed = CensusResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    const rent = parsed.success ? Number(parsed.data[1][0]) : NaN;

    // The Census uses large negative numbers for "no estimate".
    if (!Number.isFinite(rent) || rent <= 0) {
      throw new ServiceUnavailableException(
        'Rent data is unavailable for this address',
      );
    }

    return rent;
  }

  private buildSummary(score: number, rent: number): string {
    const dollars = `$${Math.round(rent).toLocaleString('en-US')}/mo`;
    if (score >= 8) return `Affordable, median rent here is ${dollars}`;
    if (score >= 6) return `Average cost, median rent here is ${dollars}`;
    if (score >= 4) return `Above average cost, median rent ${dollars}`;
    return `Expensive area, median rent here is ${dollars}`;
  }
}
