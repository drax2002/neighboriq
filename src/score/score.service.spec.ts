import { Test, TestingModule } from '@nestjs/testing';
import { ScoreService } from './score.service';
import { AlternativesService } from './alternatives.service';
import { GeocodingService } from './geocoding.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { SummaryService } from './summary.service';

describe('ScoreService', () => {
  let service: ScoreService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoreService,
        AlternativesService,
        GeocodingService,
        CrimeScoreService,
        AmenitiesScoreService,
        TransitScoreService,
        CostScoreService,
        CommunityScoreService,
        DisasterScoreService,
        NightlifeScoreService,
        SummaryService,
      ],
    }).compile();

    service = module.get<ScoreService>(ScoreService);
  });

  it('returns a full score response for an address', async () => {
    const result = await service.scoreAddress({
      address: '7 Richard St, Worcester, MA 01602',
    }, '127.0.0.1');

    expect(result.address.formattedAddress).toBeTruthy();
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(10);
    expect(result.summary).toBeTruthy();
    expect(Array.isArray(result.alternatives)).toBe(true);
  });

  it('returns a single category breakdown', async () => {
    const result = await service.scoreCategory('disaster', {
      inputAddress: '7 Richard St, Worcester, MA 01602',
      formattedAddress: '7 Richard St, Worcester, MA 01602',
      latitude: 42.259,
      longitude: -71.793,
      geocodingSource: 'google-geocoding',
      city: 'Worcester',
      stateCode: 'MA',
      pictures: [],
    }, '127.0.0.1');

    expect(result.category).toBe('disaster');
    expect(result.card.score).toBeGreaterThanOrEqual(0);
    expect(result.card.score).toBeLessThanOrEqual(10);
    expect(result.card.grade).toBeTruthy();
  });
});
