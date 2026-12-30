import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import { LocationContext, ScoreCard } from '../types/score.types';
import { clampScore, gradeFor } from '../utils/score.helpers';

const PlaceSchema = z.object({
  displayName: z.object({ text: z.string() }).optional(),
  rating: z.number().optional(),
  userRatingCount: z.number().optional(),
  types: z.array(z.string()).optional(),
  priceLevel: z.string().optional(),
});

const NearbySearchResponseSchema = z.object({
  places: z.array(PlaceSchema).optional(),
});

type Place = z.infer<typeof PlaceSchema>;

/**
 * Scores nightlife from bars and clubs within a mile, using the same
 * Google Places key as the amenities card. No AI and no paid Yelp plan.
 */
@Injectable()
export class NightlifeScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const venues = await this.fetchVenues(location);
    const score = this.rate(venues);

    return {
      score,
      grade: gradeFor(score),
      summary: this.buildSummary(score, venues.length),
      metadata: {
        source: 'Google Places',
        venueCount: venues.length,
        venues: venues.map((venue) => ({
          name: venue.displayName?.text,
          rating: venue.rating,
          reviews: venue.userRatingCount,
        })),
      },
    };
  }

  /** 20 venues (the API's page size) with many well-rated ones reaches 10. */
  rate(venues: Place[]): number {
    if (venues.length === 0) return 1;
    const wellRated = venues.filter(
      (venue) =>
        (venue.rating ?? 0) >= 4.2 && (venue.userRatingCount ?? 0) >= 50,
    ).length;
    const hasClubs = venues.some((venue) =>
      venue.types?.includes('night_club'),
    );
    return clampScore(
      1 + venues.length * 0.3 + wellRated * 0.12 + (hasClubs ? 0.6 : 0),
    );
  }

  private async fetchVenues(location: LocationContext): Promise<Place[]> {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Nightlife data is temporarily unavailable',
      );
    }

    const response = await fetch(
      'https://places.googleapis.com/v1/places:searchNearby',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.displayName,places.rating,places.userRatingCount,places.types,places.priceLevel',
        },
        body: JSON.stringify({
          includedTypes: ['bar', 'night_club'],
          maxResultCount: 20,
          locationRestriction: {
            circle: {
              center: {
                latitude: location.latitude,
                longitude: location.longitude,
              },
              radius: 1600,
            },
          },
        }),
      },
    );

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Nightlife data is temporarily unavailable',
      );
    }

    return NearbySearchResponseSchema.parse(await response.json()).places ?? [];
  }

  private buildSummary(score: number, count: number): string {
    if (count === 0) return 'Quiet area with no bars nearby';
    if (score >= 8) return `Lively nightlife, ${count}+ bars and clubs nearby`;
    if (score >= 5) return `Decent nightlife, ${count} bars within a mile`;
    return `Quiet evenings, only ${count} bars within a mile`;
  }
}
