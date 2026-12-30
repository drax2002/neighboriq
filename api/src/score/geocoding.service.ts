import { Injectable, InternalServerErrorException } from '@nestjs/common';
import z from 'zod';
import { LocationContext, LocationPicture } from './types/score.types';
import {
  AddressComponent,
  GeocodeResponseSchema,
} from './types/geocoding.types';

const StreetViewMetadataSchema = z.object({
  status: z.enum([
    'OK',
    'ZERO_RESULTS',
    'NOT_FOUND',
    'REQUEST_DENIED',
    'INVALID_REQUEST',
  ]),
  copyright: z.string().optional(),
  date: z.string().optional(),
  pano_id: z.string().optional(),
  location: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .optional(),
});

const PlaceDetailsResponseSchema = z.object({
  status: z.enum([
    'OK',
    'ZERO_RESULTS',
    'NOT_FOUND',
    'INVALID_REQUEST',
    'INVALID_DETAIL_LEVELS',
    'REQUEST_DENIED',
    'OVER_QUERY_LIMIT',
    'UNKNOWN_ERROR',
  ]),
  result: z
    .object({
      photos: z
        .array(
          z.object({
            photo_reference: z.string(),
            html_attributions: z.array(z.string()),
            height: z.number().optional(),
            width: z.number().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

@Injectable()
export class GeocodingService {
  private readonly geocodeCache = new Map<string, LocationContext>();

  async geocodeAddress(address: string): Promise<LocationContext> {
    const cacheKey = address.trim().toLowerCase();
    const cached = this.geocodeCache.get(cacheKey);
    if (cached) return cached;
    const apiKey = z.string().parse(process.env.GOOGLE_GEOCODING_API_KEY);

    const params = new URLSearchParams({
      address,
      key: apiKey,
    });

    const response = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
    );

    if (!response.ok) {
      throw new Error('Geolocation service is down');
    }

    const parsed = GeocodeResponseSchema.parse(await response.json());

    const body = parsed;

    const firstResult = body.results?.[0];

    if (body.status !== 'OK' || !firstResult) {
      throw new Error('Geolocation service is down');
    }

    const { city, stateCode } = this.extractCityAndState(
      firstResult.address_components,
    );

    if (!city || !stateCode) {
      throw new InternalServerErrorException();
    }

    const { lat, lng } = firstResult.geometry.location;
    const placeId = firstResult.place_id;

    const pictures = await this.fetchLocationPictures(
      apiKey,
      lat,
      lng,
      placeId,
    );

    const result: LocationContext = {
      inputAddress: address,
      formattedAddress: firstResult.formatted_address,
      latitude: firstResult.geometry.location.lat,
      longitude: firstResult.geometry.location.lng,
      placeId: firstResult.place_id,
      geocodingSource: 'google-geocoding',
      city,
      stateCode,
      pictures,
    };

    this.geocodeCache.set(cacheKey, result);
    return result;
  }

  private extractCityAndState(components: AddressComponent[]): {
    city: string | null;
    stateCode: string | null;
  } {
    let city: string | null = null;
    let stateCode: string | null = null;

    for (const component of components) {
      const types = component.types;

      // Primary city
      if (types.includes('locality')) {
        city = component.long_name;
      }

      // Fallback city options
      if (!city && types.includes('sublocality')) {
        city = component.long_name;
      }

      if (!city && types.includes('administrative_area_level_2')) {
        city = component.long_name;
      }

      // State
      if (types.includes('administrative_area_level_1')) {
        stateCode = component.short_name;
      }
    }

    return {
      city,
      stateCode,
    };
  }

  private async fetchLocationPictures(
    apiKey: string,
    lat: number,
    lng: number,
    placeId: string,
  ): Promise<LocationPicture[]> {
    const streetViewParams = new URLSearchParams({
      size: '640x480',
      location: `${lat},${lng}`,
      fov: '90',
      heading: '0',
      pitch: '0',
      key: apiKey,
    });
    const streetViewUrl = `https://maps.googleapis.com/maps/api/streetview?${streetViewParams.toString()}`;

    const svMetaParams = new URLSearchParams({
      location: `${lat},${lng}`,
      key: apiKey,
    });
    const placeDetailsParams = new URLSearchParams({
      place_id: placeId,
      fields: 'photos',
      key: apiKey,
    });

    const [svMetaResponse, placeDetailsResponse] = await Promise.all([
      fetch(
        `https://maps.googleapis.com/maps/api/streetview/metadata?${svMetaParams.toString()}`,
      ),
      fetch(
        `https://maps.googleapis.com/maps/api/place/details/json?${placeDetailsParams.toString()}`,
      ),
    ]);

    const pictures: LocationPicture[] = [];

    const svMeta = StreetViewMetadataSchema.parse(await svMetaResponse.json());
    if (svMeta.status === 'OK') {
      pictures.push({
        url: streetViewUrl,
        source: 'street-view',
        attribution: '© Google Street View',
      });
    }

    if (placeDetailsResponse.ok) {
      const placeDetails = PlaceDetailsResponseSchema.parse(
        await placeDetailsResponse.json(),
      );
      for (const photo of (placeDetails.result?.photos ?? []).slice(0, 3)) {
        const photoParams = new URLSearchParams({
          maxwidth: '800',
          photo_reference: photo.photo_reference,
          key: apiKey,
        });
        pictures.push({
          url: `https://maps.googleapis.com/maps/api/place/photo?${photoParams.toString()}`,
          source: 'places',
          attribution: photo.html_attributions?.[0] ?? '© Google Maps',
        });
      }
    }

    return pictures;
  }
}
