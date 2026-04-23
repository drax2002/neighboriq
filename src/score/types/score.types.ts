import z from 'zod';

export const ScoreCardSchema = z.object({
  score: z.number(),
  grade: z.string(),
  summary: z.string(),
  metadata: z.string().optional(),
});

export type ScoreCard = z.infer<typeof ScoreCardSchema>;

export type LocationContext = {
  inputAddress: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  placeId?: string;
  geocodingSource: 'google-geocoding' | 'fallback-address-normalizer';
  city: string;
  stateCode: string;
};

export type ScoreCategory =
  | 'crime'
  | 'amenities'
  | 'transit'
  | 'cost'
  | 'community'
  | 'disaster'
  | 'nightlife';

export type ScoreCards = Record<ScoreCategory, ScoreCard>;

export type AggregateScoreResponse = {
  address: string;
  location: LocationContext;
  overallScore: number;
  overallLabel: string;
  summary: string;
  cards: ScoreCards;
};

export type CategoryScoreResponse = {
  address: string;
  location: LocationContext;
  category: ScoreCategory;
  card: ScoreCard;
};
