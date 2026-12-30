import { Injectable } from '@nestjs/common';
import z from 'zod';
import { Alternative, AlternativeReason } from './types/score.types';

// Minimal schema for reverse geocode responses
const ReverseGeocodeResultSchema = z.object({
  formatted_address: z.string(),
  geometry: z.object({
    location: z.object({ lat: z.number(), lng: z.number() }),
  }),
  address_components: z.array(
    z.object({
      long_name: z.string(),
      short_name: z.string(),
      types: z.array(z.string()),
    }),
  ),
});

const ReverseGeocodeResponseSchema = z.object({
  status: z.string(),
  results: z.array(ReverseGeocodeResultSchema).default([]),
});

const NearbysearchResultSchema = z.object({
  name: z.string(),
  place_id: z.string(),
  geometry: z.object({
    location: z.object({ lat: z.number(), lng: z.number() }),
  }),
});

const NearbysearchResponseSchema = z.object({
  status: z.string(),
  results: z.array(NearbysearchResultSchema).default([]),
});

const PlacesNearbyResponseSchema = z.object({
  places: z
    .array(
      z.object({
        rating: z.number().optional(),
        userRatingCount: z.number().optional(),
      }),
    )
    .optional(),
});

const RentEstimateSchema = z.object({ rent: z.number() }).partial();

type NeighborhoodCandidate = { name: string; lat: number; lng: number };

// 1° lat ≈ 111 km; 1° lng at 42°N ≈ 82.5 km
// Offsets below place sample points at roughly 0.5 and 1.0 mile distances
const LAT_MILE = 0.01449; // degrees per mile (latitude)
const LNG_MILE = 0.0195; // degrees per mile (longitude at ~42°N)

const SAMPLE_OFFSETS: [number, number][] = [
  [0.5 * LAT_MILE, 0],
  [-0.5 * LAT_MILE, 0],
  [0, 0.5 * LNG_MILE],
  [0, -0.5 * LNG_MILE],
  [0.7 * LAT_MILE, 0.7 * LNG_MILE],
  [-0.7 * LAT_MILE, -0.7 * LNG_MILE],
  [0.7 * LAT_MILE, -0.7 * LNG_MILE],
  [-0.7 * LAT_MILE, 0.7 * LNG_MILE],
  [LAT_MILE, 0],
  [-LAT_MILE, 0],
  [0, LNG_MILE],
  [0, -LNG_MILE],
];

// A candidate qualifies if it scores this many points better in at least one dimension
const IMPROVEMENT_THRESHOLD = 0.5;

@Injectable()
export class AlternativesService {
  async findAlternatives(
    mainLat: number,
    mainLng: number,
    mainCrimeScore: number,
    mainCostScore: number,
    city: string,
  ): Promise<Alternative[]> {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY;
    const rentCastKey = process.env.RENTCAST_API_KEY;

    if (!apiKey) return [];

    const [candidates, mainRent] = await Promise.all([
      this.fetchNearbyNeighborhoods(mainLat, mainLng, apiKey),
      rentCastKey
        ? this.fetchRentEstimate(mainLat, mainLng, rentCastKey)
        : Promise.resolve(null),
    ]);

    console.log(
      `[AlternativesService] ${candidates.length} candidate(s) found near (${mainLat}, ${mainLng}):`,
      candidates.map((c) => c.name),
    );

    if (!candidates.length) return [];

    // Affordability scale: higher = cheaper (inverted from the main cost scorer)
    const mainAffordability =
      mainRent !== null
        ? this.rentToAffordabilityScore(mainRent)
        : 11 - mainCostScore;

    const scored = await Promise.all(
      candidates
        .slice(0, 3)
        .map(async (candidate): Promise<[Alternative, number] | null> => {
          const distMiles = this.haversineDistanceMiles(
            mainLat,
            mainLng,
            candidate.lat,
            candidate.lng,
          );
          if (distMiles > 2.0) {
            console.log(
              `[AlternativesService] "${candidate.name}" skipped (${distMiles.toFixed(2)} mi > 2.0 mi)`,
            );
            return null;
          }

          const [crimeScore, altRent] = await Promise.all([
            this.computeLightweightCrimeScore(
              candidate.lat,
              candidate.lng,
              apiKey,
            ),
            rentCastKey
              ? this.fetchRentEstimate(
                  candidate.lat,
                  candidate.lng,
                  rentCastKey,
                )
              : Promise.resolve(null),
          ]);

          const altAffordability =
            altRent !== null ? this.rentToAffordabilityScore(altRent) : null;

          const crimeDelta = crimeScore - mainCrimeScore;
          const costDelta =
            altAffordability !== null
              ? altAffordability - mainAffordability
              : -Infinity;

          console.log(
            `[AlternativesService] "${candidate.name}" @ ${distMiles.toFixed(2)} mi —`,
            `crime: ${crimeScore} (Δ${crimeDelta.toFixed(2)}),`,
            `affordability: ${altAffordability ?? 'n/a'} (Δ${costDelta === -Infinity ? 'n/a' : costDelta.toFixed(2)})`,
          );

          if (
            crimeDelta < IMPROVEMENT_THRESHOLD &&
            costDelta < IMPROVEMENT_THRESHOLD
          )
            return null;

          const reason: AlternativeReason =
            crimeDelta >= costDelta ? 'safer' : 'cheaper';
          const distStr = `${distMiles.toFixed(1)} miles away`;
          let highlight: string;

          if (reason === 'safer') {
            highlight = `${distStr} — lower crime index`;
          } else if (mainRent !== null && altRent !== null) {
            const pct = Math.round(((mainRent - altRent) / mainRent) * 100);
            highlight = `${distStr} — rents ~${pct}% lower`;
          } else {
            highlight = `${distStr} — more affordable rent estimates`;
          }

          const delta = Math.max(
            crimeDelta,
            costDelta === -Infinity ? 0 : costDelta,
          );

          return [
            {
              name: `${candidate.name}, ${city}`,
              reason,
              highlight,
              scores: {
                crime: Math.round(crimeScore * 10) / 10,
                cost:
                  Math.round((altAffordability ?? mainAffordability) * 10) / 10,
              },
            },
            delta,
          ];
        }),
    );

    const results = scored
      .filter((entry): entry is [Alternative, number] => entry !== null)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([alt]) => alt);

    console.log(
      `[AlternativesService] Returning ${results.length} alternative(s)`,
    );
    return results;
  }

  // Primary: reverse-geocode sample points at ~0.5–1 mile offsets and extract
  // neighborhood names from address_components. Google exposes US neighborhood
  // data reliably this way even when the Places nearbysearch returns nothing.
  private async fetchNearbyNeighborhoods(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<NeighborhoodCandidate[]> {
    const candidates = await this.fetchByReverseGeocode(lat, lng, apiKey);
    if (candidates.length > 0) return candidates;

    console.log(
      '[AlternativesService] Reverse geocode found no neighborhoods — trying Places nearbysearch',
    );
    return this.fetchByPlacesNearbysearch(lat, lng, apiKey);
  }

  private async fetchByReverseGeocode(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<NeighborhoodCandidate[]> {
    const results = await Promise.all(
      SAMPLE_OFFSETS.map(([dLat, dLng]) =>
        this.reverseGeocodeNeighborhood(lat + dLat, lng + dLng, apiKey),
      ),
    );

    const seen = new Set<string>();
    const candidates: NeighborhoodCandidate[] = [];

    for (const r of results) {
      if (r && !seen.has(r.name)) {
        seen.add(r.name);
        candidates.push(r);
      }
    }

    console.log(
      `[AlternativesService] Reverse geocode found: ${candidates.map((c) => c.name).join(', ') || 'none'}`,
    );
    return candidates;
  }

  private async reverseGeocodeNeighborhood(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<NeighborhoodCandidate | null> {
    const params = new URLSearchParams({
      latlng: `${lat},${lng}`,
      result_type: 'neighborhood',
      key: apiKey,
    });

    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
      );
      if (!response.ok) return null;

      const data = ReverseGeocodeResponseSchema.parse(await response.json());
      if (data.status !== 'OK' || !data.results.length) return null;

      const first = data.results[0];
      const neighborhoodComp = first.address_components.find((c) =>
        c.types.includes('neighborhood'),
      );
      if (!neighborhoodComp) return null;

      return {
        name: neighborhoodComp.long_name,
        lat: first.geometry.location.lat,
        lng: first.geometry.location.lng,
      };
    } catch {
      return null;
    }
  }

  // Fallback: try Places Nearby Search with progressively broader types
  private async fetchByPlacesNearbysearch(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<NeighborhoodCandidate[]> {
    for (const type of ['neighborhood', 'sublocality', 'locality'] as const) {
      const params = new URLSearchParams({
        location: `${lat},${lng}`,
        radius: '3200',
        type,
        key: apiKey,
      });

      try {
        const response = await fetch(
          `https://maps.googleapis.com/maps/api/place/nearbysearch/json?${params.toString()}`,
        );
        if (!response.ok) continue;

        const raw = await response.json();
        console.log(
          `[AlternativesService] Places nearbysearch type=${type}: status=${raw.status}, results=${raw.results?.length ?? 0}`,
        );

        const data = NearbysearchResponseSchema.parse(raw);
        if (data.status !== 'OK' || !data.results.length) continue;

        return data.results.map((r) => ({
          name: r.name,
          lat: r.geometry.location.lat,
          lng: r.geometry.location.lng,
        }));
      } catch {
        continue;
      }
    }

    return [];
  }

  // Uses Google Places New API with safety-indicative place types as a crime proxy.
  // Reuses the same weighted formula as AmenitiesScoreService.
  private async computeLightweightCrimeScore(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<number> {
    try {
      const response = await fetch(
        'https://places.googleapis.com/v1/places:searchNearby',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.rating,places.userRatingCount',
          },
          body: JSON.stringify({
            includedTypes: ['park', 'school', 'hospital', 'pharmacy'],
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: 1600,
              },
            },
          }),
        },
      );

      if (!response.ok) return 5;

      const data = PlacesNearbyResponseSchema.parse(await response.json());
      const places = data.places ?? [];

      const highlyRated = places.filter(
        (p) => (p.rating ?? 0) >= 4.2 && (p.userRatingCount ?? 0) >= 20,
      ).length;

      const weighted = Math.min(places.length, 20) * 0.22 + highlyRated * 0.35;
      return Math.max(1, Math.min(10, Math.round(weighted * 10) / 10));
    } catch {
      return 5;
    }
  }

  private async fetchRentEstimate(
    lat: number,
    lng: number,
    apiKey: string,
  ): Promise<number | null> {
    try {
      const url = `https://api.rentcast.io/v1/avm/rent/long-term?latitude=${lat}&longitude=${lng}`;
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'X-Api-Key': apiKey },
      });
      if (!response.ok) return null;

      const data = RentEstimateSchema.parse(await response.json());
      return data.rent ?? null;
    } catch {
      return null;
    }
  }

  // $800/mo → score 10 (very affordable), $2800/mo → score 1 (very expensive)
  private rentToAffordabilityScore(rent: number): number {
    return Math.max(1, Math.min(10, 10 - (rent - 800) / 200));
  }

  private haversineDistanceMiles(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    const R = 3958.8;
    const dLat = this.toRad(lat2 - lat1);
    const dLng = this.toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this.toRad(lat1)) *
        Math.cos(this.toRad(lat2)) *
        Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private toRad(deg: number): number {
    return (deg * Math.PI) / 180;
  }
}
