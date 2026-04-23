import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import z from 'zod';
import {
  LocationContext,
  ScoreCard,
  ScoreCardSchema,
} from '../types/score.types';
import { capitalizeFirstLetter } from '../utils/score.helpers';

const PlaceSchema = z.object({
  displayName: z
    .object({
      text: z.string(),
    })
    .optional(),
  rating: z.number().optional(),
  userRatingCount: z.number().optional(),
  types: z.array(z.string()).optional(),
  formattedAddress: z.string().optional(),
  googleMapsUri: z.string().optional(),
});

const NearbySearchResponseSchema = z.object({
  places: z.array(PlaceSchema).optional(),
});

type Place = z.infer<typeof PlaceSchema>;

@Injectable()
export class AmenitiesScoreService {
  async score(location: LocationContext): Promise<ScoreCard> {
    const places = await this.fetchNearbyAmenities(location);
    const score = this.rankAmenitiesScore(places);
    const grade = this.rankGrade(score);
    const summary = this.buildSummary(location, places, score);

    return ScoreCardSchema.parse({
      score,
      grade,
      summary,
      metadata: JSON.stringify({
        placeCount: places.length,
        categories: this.countAmenityCategories(places),
        samplePlaces: places
          .slice(0, 5)
          .map((place) => place.displayName?.text)
          .filter(Boolean),
      }),
    });
  }

  private async fetchNearbyAmenities(
    location: LocationContext,
  ): Promise<Place[]> {
    const apiKey =
      process.env.GOOGLE_PLACES_API_KEY ?? process.env.GOOGLE_GEOCODING_API_KEY;

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Missing GOOGLE_PLACES_API_KEY environment variable',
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
            'places.displayName,places.rating,places.userRatingCount,places.types,places.formattedAddress,places.googleMapsUri',
        },
        body: JSON.stringify({
          includedTypes: [
            'grocery_store',
            'supermarket',
            'school',
            'university',
            'park',
            'pharmacy',
            'restaurant',
            'cafe',
          ],
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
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
        `Google Places request failed with status ${response.status}`,
      );
    }

    const payload = NearbySearchResponseSchema.parse(await response.json());
    return payload.places ?? [];
  }

  private rankAmenitiesScore(places: Place[]): number {
    const categoryCounts = this.countAmenityCategories(places);
    const uniqueCategoryCount = Object.values(categoryCounts).filter(
      (count) => count > 0,
    ).length;
    const highlyRatedCount = places.filter(
      (place) =>
        (place.rating ?? 0) >= 4.2 && (place.userRatingCount ?? 0) >= 20,
    ).length;

    const weighted =
      Math.min(places.length, 20) * 0.22 +
      uniqueCategoryCount * 0.9 +
      highlyRatedCount * 0.35;

    return Math.max(1, Math.min(10, Math.round(weighted * 10) / 10));
  }

  private rankGrade(score: number): string {
    if (score >= 9) {
      return 'A';
    }
    if (score >= 8) {
      return 'B';
    }
    if (score >= 6.5) {
      return 'C';
    }
    if (score >= 5) {
      return 'D';
    }

    return 'F';
  }

  private buildSummary(
    location: LocationContext,
    places: Place[],
    score: number,
  ) {
    const categories = this.countAmenityCategories(places);
    const topCategories = Object.entries(categories)
      .filter(([, count]) => count > 0)
      .sort((left, right) => right[1] - left[1])
      .slice(0, 3)
      .map(([name]) => name.replace(/_/g, ' '))
      .join(', ');

    const qualityDescriptor =
      score >= 8.5
        ? 'feels richly supplied for daily life'
        : score >= 6.5
          ? 'offers a workable everyday mix'
          : 'looks thin on everyday convenience';

    return {
      summary: `${location.formattedAddress} ${qualityDescriptor}, with Google Places surfacing ${places.length} nearby essentials within roughly a mile. The strongest amenity clusters here are ${topCategories || 'limited and uneven'}, so this address should feel most comfortable for someone who values quick errands, casual food options, and nearby green space.`,
      headling: capitalizeFirstLetter(qualityDescriptor),
    };
  }

  private countAmenityCategories(places: Place[]) {
    return {
      groceries: places.filter((place) =>
        this.hasAnyType(place, ['grocery_store', 'supermarket']),
      ).length,
      education: places.filter((place) =>
        this.hasAnyType(place, ['school', 'university']),
      ).length,
      parks: places.filter((place) => this.hasAnyType(place, ['park'])).length,
      pharmacy: places.filter((place) => this.hasAnyType(place, ['pharmacy']))
        .length,
      food_and_drink: places.filter((place) =>
        this.hasAnyType(place, ['restaurant', 'cafe']),
      ).length,
    };
  }

  private hasAnyType(place: Place, desiredTypes: string[]): boolean {
    const types = place.types ?? [];
    return desiredTypes.some((type) => types.includes(type));
  }
}
