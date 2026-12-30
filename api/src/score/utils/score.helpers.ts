import {
  LocationContext,
  ScoreCard,
  ScoreCategory,
} from '../types/score.types';

const roundToTenth = (value: number): number =>
  Math.round(Math.max(0, Math.min(10, value)) * 10) / 10;

export const hashString = (value: string): number => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export const seededScore = (
  input: string,
  category: ScoreCategory,
  min: number,
  max: number,
): number => {
  const hash = hashString(`${category}:${input}`);
  const normalized = (hash % 10_000) / 10_000;
  return roundToTenth(min + normalized * (max - min));
};

export const buildScoreLabel = (score: number): string => {
  if (score >= 8.5) {
    return 'Excellent';
  }
  if (score >= 7) {
    return 'Strong';
  }
  if (score >= 5) {
    return 'Average';
  }
  return 'Poor';
};

export const buildOverallLabel = (score: number): string => {
  if (score >= 4.5) {
    return 'Highly Compatible';
  }
  if (score >= 3.5) {
    return 'Good Fit';
  }
  if (score >= 2.5) {
    return 'Potential Fit';
  }
  if (score >= 1.5) {
    return 'Proceed Carefully';
  }
  return 'Low Compatibility';
};

export const buildOverallScore = (cards: ScoreCard[]): number => {
  const average =
    cards.reduce((sum, card) => sum + card.score, 0) / cards.length;

  if (average >= 9) {
    return 5;
  }
  if (average >= 8) {
    return 4.5;
  }
  if (average >= 7) {
    return 4;
  }
  if (average >= 6) {
    return 3.5;
  }
  if (average >= 5) {
    return 3;
  }
  if (average >= 4) {
    return 2.5;
  }
  if (average >= 3) {
    return 2;
  }
  if (average >= 2) {
    return 1.5;
  }
  if (average >= 1) {
    return 1;
  }

  return 0.5;
};

export const summarizeLocation = (location: LocationContext): string =>
  `${location.formattedAddress} (${location.latitude}, ${location.longitude})`;

export function capitalizeFirstLetter(val: string) {
  return String(val).charAt(0).toUpperCase() + String(val).slice(1);
}

export const clampScore = (value: number): number =>
  Math.round(Math.max(1, Math.min(10, value)) * 10) / 10;

export const gradeFor = (score: number): string => {
  if (score >= 9) return 'A';
  if (score >= 8) return 'B';
  if (score >= 6.5) return 'C';
  if (score >= 5) return 'D';
  return 'F';
};
