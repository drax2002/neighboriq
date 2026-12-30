import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Raw, Repository } from 'typeorm';
import { ScoreAddressDto } from './dto/score-address.dto';
import { ScoreResult } from './entities/score-result.entity';
import { AlternativesService } from './alternatives.service';
import { GeocodingService } from './geocoding.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import {
  CategoryScoreResponse,
  LocationContext,
  ScoreCategory,
} from './types/score.types';

/** The categories that count towards the overall score ('hoa' is stored in the same table but has no score). */
const SCORED_CATEGORIES: ScoreCategory[] = [
  'crime',
  'amenities',
  'transit',
  'cost',
  'community',
  'disaster',
  'nightlife',
];

/** Cached results older than this are fetched again. Uses the database clock. */
const isFresh = () =>
  Raw((updatedAt) => `${updatedAt} > now() - interval '30 days'`);

@Injectable()
export class ScoreService {
  constructor(
    @InjectRepository(ScoreResult)
    private readonly scoreResultsRepository: Repository<ScoreResult>,
    private readonly geocodingService: GeocodingService,
    private readonly alternativesService: AlternativesService,
    private readonly crimeScoreService: CrimeScoreService,
    private readonly amenitiesScoreService: AmenitiesScoreService,
    private readonly transitScoreService: TransitScoreService,
    private readonly costScoreService: CostScoreService,
    private readonly communityScoreService: CommunityScoreService,
    private readonly disasterScoreService: DisasterScoreService,
    private readonly nightlifeScoreService: NightlifeScoreService,
  ) {}

  async scoreAddress(dto: ScoreAddressDto) {
    const location = await this.geocodingService.geocodeAddress(dto.address);
    const scoreResults = await this.findFreshScores(location.placeId);

    if (!scoreResults.length) {
      throw new BadRequestException('No scores are saved for this address');
    }

    const overallScore = Math.round(
      scoreResults.reduce((sum, r) => sum + Number(r.score), 0) /
        scoreResults.length,
    );

    return {
      score: overallScore,
      categoriesScored: scoreResults.length,
      summary: scoreResults.map((r) => r.scoreSummary),
      address: location,
    };
  }

  async getAlternatives(address: string) {
    const location = await this.geocodingService.geocodeAddress(address);
    const scoreResults = await this.findFreshScores(location.placeId);

    const crimeScore = Number(
      scoreResults.find((r) => r.category === 'crime')?.score ?? 5,
    );
    const costScore = Number(
      scoreResults.find((r) => r.category === 'cost')?.score ?? 5,
    );

    return this.alternativesService.findAlternatives(
      location.latitude,
      location.longitude,
      crimeScore,
      costScore,
      location.city,
    );
  }

  /** Returns the cached score if there is a fresh one, otherwise calculates and saves it. */
  async getCategoryScore(category: ScoreCategory, address: string) {
    const location = await this.geocodingService.geocodeAddress(address);

    const cached = await this.findCached(category, location.placeId);
    if (cached) {
      return {
        score: Number(cached.score),
        summary: cached.scoreSummary,
        metadata: cached.scoreMetadata,
      };
    }

    const { card } = await this.scoreCategory(category, location);
    return {
      score: card.score,
      summary: card.summary,
      metadata: this.parseMetadata(card.metadata),
    };
  }

  async scoreCategory(
    category: ScoreCategory,
    location: LocationContext,
  ): Promise<CategoryScoreResponse> {
    const card = await this.scoreSingleCategory(category, location);

    // Without a place ID we can't tell addresses apart, so don't cache
    if (location.placeId) {
      await this.saveResult({
        placeId: location.placeId,
        category,
        score: card.score,
        scoreSummary: card.summary,
        scoreMetadata: this.parseMetadata(card.metadata),
      });
    }

    return {
      address: location.inputAddress,
      location,
      category,
      card,
    };
  }

  private async findFreshScores(placeId?: string): Promise<ScoreResult[]> {
    // TypeORM ignores undefined filters, which would match every address
    if (!placeId) return [];
    return this.scoreResultsRepository.find({
      where: { placeId, category: In(SCORED_CATEGORIES), updatedAt: isFresh() },
      order: { category: 'ASC' },
    });
  }

  private async findCached(
    category: ScoreCategory,
    placeId?: string | null,
  ): Promise<ScoreResult | null> {
    if (!placeId) return null;
    return this.scoreResultsRepository.findOne({
      where: { category, placeId, updatedAt: isFresh() },
    });
  }

  /** Inserts the result, or updates the existing row for this address and category. */
  private async saveResult(
    result: Pick<
      ScoreResult,
      'placeId' | 'category' | 'score' | 'scoreSummary' | 'scoreMetadata'
    >,
  ) {
    await this.scoreResultsRepository.upsert(
      {
        ...result,
        scoreMetadata: result.scoreMetadata as object,
        ipAddress: 'global',
        updatedAt: () => 'now()',
      },
      ['placeId', 'category'],
    );
  }

  async getAutocomplete(q: string): Promise<string[]> {
    const ua = process.env.NOMINATIM_USER_AGENT || 'NeighborIQ/1.0';
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', q);
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '8');
      url.searchParams.set('countrycodes', 'us');
      url.searchParams.set('addressdetails', '1');

      const r = await fetch(url.toString(), {
        headers: { 'User-Agent': ua },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) return [];

      const data = (await r.json()) as any[];
      const seen = new Set<string>();
      const lines: string[] = [];

      for (const item of data) {
        const a = item.address || {};
        const hn = a.house_number || '';
        const st = a.road || '';
        const line1 = [hn, st].filter(Boolean).join(' ').trim();
        const city = a.city || a.town || a.village || a.suburb || '';
        const state = a.state || '';
        const pc = a.postcode || '';
        const right = [city, state, pc].filter(Boolean).join(', ');
        const full =
          line1 && right ? `${line1}, ${right}` : right || item.display_name;
        if (!full || seen.has(full)) continue;
        seen.add(full);
        lines.push(full);
      }
      return lines;
    } catch {
      return [];
    }
  }

  async getHoaInfo(address: string): Promise<{
    ok: boolean;
    hasHoa: boolean | null;
    hoaFee: number | null;
    hoaFeeFrequency: string | null;
    propertyType: string | null;
    source: string;
  }> {
    type HoaResult = {
      ok: boolean;
      hasHoa: boolean | null;
      hoaFee: number | null;
      hoaFeeFrequency: string | null;
      propertyType: string | null;
      source: string;
    };

    // Geocode to get a stable placeId for cache keying
    let placeId: string | null = null;
    try {
      const location = await this.geocodingService.geocodeAddress(address);
      placeId = location.placeId ?? null;
    } catch {
      // proceed without cache if geocoding fails
    }

    const cached = await this.findCached('hoa', placeId);
    if (cached?.scoreMetadata) {
      return cached.scoreMetadata as HoaResult;
    }

    const apiKey = process.env.RENTCAST_API_KEY;
    if (!apiKey) {
      return {
        ok: true,
        hasHoa: null,
        hoaFee: null,
        hoaFeeFrequency: null,
        propertyType: null,
        source: 'unavailable',
      };
    }

    const url = new URL('https://api.rentcast.io/v1/properties');
    url.searchParams.set('address', address);
    url.searchParams.set('limit', '1');

    let res: Response;
    try {
      res = await fetch(url.toString(), {
        headers: { 'X-Api-Key': apiKey },
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      console.log('Error fetching from Rentcast API', error);
      return {
        ok: true,
        hasHoa: null,
        hoaFee: null,
        hoaFeeFrequency: null,
        propertyType: null,
        source: 'error',
      };
    }

    if (!res.ok) {
      console.log('Non-OK response from Rentcast API', await res.json());
      return {
        ok: true,
        hasHoa: null,
        hoaFee: null,
        hoaFeeFrequency: null,
        propertyType: null,
        source: 'error',
      };
    }

    const data = await res.json();
    const listing = Array.isArray(data) ? data[0] : null;

    let result: HoaResult;
    if (!listing) {
      result = {
        ok: true,
        hasHoa: false,
        hoaFee: null,
        hoaFeeFrequency: null,
        propertyType: null,
        source: 'rentcast',
      };
    } else {
      const hoa = listing.hoa ?? null;
      const hasHoa = Boolean(hoa && hoa.fee > 0);
      result = {
        ok: true,
        hasHoa,
        hoaFee: hasHoa ? hoa.fee : null,
        hoaFeeFrequency: hasHoa ? (hoa.frequency ?? 'Monthly') : null,
        propertyType: listing.propertyType ?? null,
        source: 'rentcast',
      };
    }

    if (placeId) {
      const summary = result.hasHoa
        ? `HOA: $${result.hoaFee}/${result.hoaFeeFrequency}`
        : 'No HOA fee';
      await this.saveResult({
        placeId,
        category: 'hoa',
        score: 0,
        scoreSummary: summary,
        scoreMetadata: result,
      }).catch(() => undefined);
    }

    return result;
  }

  async geocodePlace(
    query: string,
  ): Promise<
    { found: true; lat: number; lon: number; name: string } | { found: false }
  > {
    try {
      const location = await this.geocodingService.geocodeAddress(query);
      return {
        found: true,
        lat: location.latitude,
        lon: location.longitude,
        name: location.formattedAddress,
      };
    } catch {
      return { found: false };
    }
  }

  async getNearbyRestaurants(address: string): Promise<{
    restaurants: {
      name: string;
      cuisine: string;
      rating: number | null;
      priceLevel: number | null;
      distance: string;
      vicinity: string;
    }[];
  }> {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY;
    if (!apiKey) return { restaurants: [] };

    const location = await this.geocodingService.geocodeAddress(address);
    const { latitude: lat, longitude: lng } = location;

    const params = new URLSearchParams({
      location: `${lat},${lng}`,
      radius: '1600',
      type: 'restaurant',
      rankby: 'prominence',
      key: apiKey,
    });

    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/nearbysearch/json?${params.toString()}`,
    );
    if (!res.ok) return { restaurants: [] };

    const data = (await res.json()) as {
      status: string;
      results?: {
        name: string;
        types?: string[];
        rating?: number;
        price_level?: number;
        vicinity?: string;
        geometry: { location: { lat: number; lng: number } };
      }[];
    };

    if (data.status !== 'OK' || !data.results?.length)
      return { restaurants: [] };

    const restaurants = data.results.slice(0, 8).map((r) => {
      const rawType = r.types?.[0] ?? 'restaurant';
      const cuisine = rawType.replace(/_/g, ' ');

      const dLat = (r.geometry.location.lat - lat) * (Math.PI / 180);
      const dLng = (r.geometry.location.lng - lng) * (Math.PI / 180);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat * (Math.PI / 180)) *
          Math.cos(r.geometry.location.lat * (Math.PI / 180)) *
          Math.sin(dLng / 2) ** 2;
      const distMiles = 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

      return {
        name: r.name,
        cuisine,
        rating: r.rating ?? null,
        priceLevel: r.price_level ?? null,
        distance: `${distMiles.toFixed(1)} mi`,
        vicinity: r.vicinity ?? '',
      };
    });

    return { restaurants };
  }

  private async scoreSingleCategory(
    category: ScoreCategory,
    location: LocationContext,
  ) {
    switch (category) {
      case 'crime':
        return this.crimeScoreService.score(location);
      case 'amenities':
        return this.amenitiesScoreService.score(location);
      case 'transit':
        return this.transitScoreService.score(location);
      case 'cost':
        return this.costScoreService.score(location);
      case 'community':
        return this.communityScoreService.score(location);
      case 'disaster':
        return this.disasterScoreService.score(location);
      case 'nightlife':
        return this.nightlifeScoreService.score(location);
      default:
        throw new Error(
          `Category ${category} cannot be scored via scoreCategory`,
        );
    }
  }

  private parseMetadata(metadata?: unknown): unknown {
    if (metadata === null || metadata === undefined) return null;
    if (typeof metadata !== 'string') return metadata;
    try {
      return JSON.parse(metadata);
    } catch {
      return metadata;
    }
  }
}
