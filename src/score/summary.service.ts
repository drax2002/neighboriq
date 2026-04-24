import { Injectable } from '@nestjs/common';
import { LocationContext, ScoreCards } from './types/score.types';

@Injectable()
export class SummaryService {
  summarizeNeighborhood(
    location: LocationContext,
    cards: ScoreCards,
    overallLabel: string,
  ): string {
    const strongestCategory = Object.entries(cards).sort(
      (left, right) => right[1].score - left[1].score,
    )[0];
    const weakestCategory = Object.entries(cards).sort(
      (left, right) => left[1].score - right[1].score,
    )[0];

    const strongest = strongestCategory?.[0] ?? 'amenities';
    const weakest = weakestCategory?.[0] ?? 'cost';

    return `${location.formattedAddress} currently reads as a ${overallLabel.toLowerCase()} neighborhood overall. The strongest signal is ${strongest}, while ${weakest} needs the closest review before this address becomes a confident recommendation.`;
  }
}
