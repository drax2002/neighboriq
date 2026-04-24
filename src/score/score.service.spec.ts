import { Test, TestingModule } from '@nestjs/testing';
import { ScoreService } from './score.service';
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

  it('returns a full compatibility response for an address', async () => {
    const result = await service.scoreAddress({
      address: '7 Richard St, Worcester, MA 01602',
    }, '127.0.0.1');

    expect(result.address).toBe('7 Richard St, Worcester, MA 01602');
    expect(result.location.formattedAddress).toBeTruthy();
    expect(result.overallScore).toBeGreaterThanOrEqual(0.5);
    expect(result.overallScore).toBeLessThanOrEqual(5);
    expect(Object.keys(result.cards)).toEqual([
      'crime',
      'amenities',
      'transit',
      'cost',
      'community',
      'disaster',
      'nightlife',
    ]);
    expect(result.summary).toContain(result.location.formattedAddress);
  });

  it('returns a single category breakdown', async () => {
    const result = await service.scoreCategory('disaster', {
      address: '7 Richard St, Worcester, MA 01602',
    }, '127.0.0.1');

    expect(result.category).toBe('disaster');
    expect(result.card.score).toBeGreaterThanOrEqual(0);
    expect(result.card.score).toBeLessThanOrEqual(10);
    expect(result.card.grade).toBeTruthy();
  });
});
