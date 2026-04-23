import { Injectable, InternalServerErrorException } from '@nestjs/common';
import z from 'zod';
import { LocationContext } from './types/score.types';
import {
  AddressComponent,
  GeocodeResponseSchema,
} from './types/geocoding.types';

@Injectable()
export class GeocodingService {
  async geocodeAddress(address: string): Promise<LocationContext> {
    const params = new URLSearchParams({
      address,
      key: z.string().parse(process.env.GOOGLE_GEOCODING_API_KEY),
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

    return {
      inputAddress: address,
      formattedAddress: firstResult.formatted_address,
      latitude: firstResult.geometry.location.lat,
      longitude: firstResult.geometry.location.lng,
      placeId: firstResult.place_id,
      geocodingSource: 'google-geocoding',
      city,
      stateCode,
    };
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
}
