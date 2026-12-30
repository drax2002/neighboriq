import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import { LocationContext, ScoreCard } from '../types/score.types';
import { clampScore, gradeFor } from '../utils/score.helpers';

const PlaceSchema = z.object({
  displayName: z.object({ text: z.string() }).optional(),
  types: z.array(z.string()).optional(),
});

const NearbySearchResponseSchema = z.object({
  places: z.array(PlaceSchema).optional(),
});

type Place = z.infer<typeof PlaceSchema>;

const RAIL_TYPES = ['subway_station', 'train_station', 'light_rail_station'];

/**
 * Scores transit from stops and stations within about half a mile, using the
 * same Google Places key as the amenities card. Rail counts for more than bus.
 */
@Injectable()
export class TransitScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const stops = await this.fetchStops(location);
    const score = this.rate(stops);
    const rail = stops.filter((stop) => this.isRail(stop)).length;

    return {
      score,
      grade: gradeFor(score),
      summary: this.buildSummary(score, stops.length, rail),
      metadata: {
        source: 'Google Places',
        radiusMeters: 800,
        stopCount: stops.length,
        railCount: rail,
        stops: stops.map((stop) => stop.displayName?.text),
      },
    };
  }

  /** 20 stops (the API's page size) with some rail reaches 10. */
  rate(stops: Place[]): number {
    if (stops.length === 0) return 1;
    const rail = stops.filter((stop) => this.isRail(stop)).length;
    return clampScore(1 + stops.length * 0.35 + Math.min(rail, 4) * 0.6);
  }

  private isRail(stop: Place): boolean {
    return RAIL_TYPES.some((type) => stop.types?.includes(type));
  }

  private async fetchStops(location: LocationContext): Promise<Place[]> {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Transit data is temporarily unavailable',
      );
    }

    const response = await fetch(
      'https://places.googleapis.com/v1/places:searchNearby',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.displayName,places.types',
        },
        body: JSON.stringify({
          includedTypes: [
            'bus_stop',
            'bus_station',
            'transit_station',
            ...RAIL_TYPES,
          ],
          maxResultCount: 20,
          locationRestriction: {
            circle: {
              center: {
                latitude: location.latitude,
                longitude: location.longitude,
              },
              radius: 800,
            },
          },
        }),
      },
    );

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Transit data is temporarily unavailable',
      );
    }

    return NearbySearchResponseSchema.parse(await response.json()).places ?? [];
  }

  private buildSummary(score: number, stops: number, rail: number): string {
    if (stops === 0) return 'Car needed, no transit stops nearby';
    const railNote = rail > 0 ? ' including rail' : '';
    if (score >= 8)
      return `Excellent transit, ${stops}+ stops nearby${railNote}`;
    if (score >= 5)
      return `Decent transit, ${stops} stops within walking distance${railNote}`;
    return `Limited transit, ${stops} stops within walking distance`;
  }
}
