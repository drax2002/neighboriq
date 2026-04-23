import { Injectable } from '@nestjs/common';
import { ScoreAddressDto } from './dto/score-address.dto';
import { GeocodingService } from './geocoding.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import { SummaryService } from './summary.service';
import {
  AggregateScoreResponse,
  CategoryScoreResponse,
  LocationContext,
  ScoreCategory,
} from './types/score.types';
import { buildOverallLabel, buildOverallScore } from './utils/score.helpers';

@Injectable()
export class ScoreService {
  constructor(
    private readonly geocodingService: GeocodingService,
    private readonly crimeScoreService: CrimeScoreService,
    private readonly amenitiesScoreService: AmenitiesScoreService,
    private readonly transitScoreService: TransitScoreService,
    private readonly costScoreService: CostScoreService,
    private readonly communityScoreService: CommunityScoreService,
    private readonly disasterScoreService: DisasterScoreService,
    private readonly nightlifeScoreService: NightlifeScoreService,
    private readonly summaryService: SummaryService,
  ) {}

  async scoreAddress(dto: ScoreAddressDto): Promise<AggregateScoreResponse> {
    // const location = await this.geocodingService.geocodeAddress(dto.address);

    const location: LocationContext = {
      inputAddress: '130 Connecticut St, Fort Myers Beach, FL 33931',
      formattedAddress: '130 Connecticut St, Fort Myers Beach, FL 33931, USA',
      latitude: 26.4429715,
      longitude: -81.929884,
      placeId: 'ChIJ0e_4hKBx44kRrNe6PktPwaA',
      geocodingSource: 'google-geocoding',
      city: 'Fort Myers Beach',
      stateCode: 'FL',
    };

    const [crime, amenities, transit, cost, community, disaster, nightlife] =
      await Promise.all([
        this.crimeScoreService.score(location),
        this.amenitiesScoreService.score(location),
        this.transitScoreService.score(location),
        this.costScoreService.score(location),
        this.communityScoreService.score(location),
        this.disasterScoreService.score(location),
        this.nightlifeScoreService.score(location),
      ]);

    const cards = {
      crime,
      amenities,
      transit,
      cost,
      community,
      disaster,
      nightlife,
    };

    const overallScore = buildOverallScore(Object.values(cards));
    const overallLabel = buildOverallLabel(overallScore);
    const summary = this.summaryService.summarizeNeighborhood(
      location,
      cards,
      overallLabel,
    );

    return {
      address: dto.address,
      location,
      overallScore,
      overallLabel,
      summary,
      cards,
    };
  }

  async scoreCategory(
    category: ScoreCategory,
    dto: ScoreAddressDto,
  ): Promise<CategoryScoreResponse> {
    const aggregate = await this.scoreAddress(dto);

    return {
      address: aggregate.address,
      location: aggregate.location,
      category,
      card: aggregate.cards[category],
    };
  }
}
