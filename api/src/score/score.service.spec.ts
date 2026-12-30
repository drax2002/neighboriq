import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ScoreService } from './score.service';
import { ScoreResult } from './entities/score-result.entity';
import { AlternativesService } from './alternatives.service';
import { GeocodingService } from './geocoding.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { LocationContext } from './types/score.types';

const location: LocationContext = {
  inputAddress: '17 Atwood Ave, Norwood, MA',
  formattedAddress: '17 Atwood Ave, Norwood, MA 02062, USA',
  latitude: 42.178,
  longitude: -71.207,
  placeId: 'place-123',
  geocodingSource: 'google-geocoding',
  city: 'Norwood',
  stateCode: 'MA',
  pictures: [],
};

describe('ScoreService', () => {
  let service: ScoreService;
  let repo: { findOne: jest.Mock; find: jest.Mock; upsert: jest.Mock };
  let geocoding: { geocodeAddress: jest.Mock };
  let crime: { score: jest.Mock };

  beforeEach(async () => {
    repo = { findOne: jest.fn(), find: jest.fn(), upsert: jest.fn() };
    geocoding = { geocodeAddress: jest.fn().mockResolvedValue(location) };
    crime = { score: jest.fn() };
    const unused = { score: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ScoreService,
        { provide: getRepositoryToken(ScoreResult), useValue: repo },
        { provide: GeocodingService, useValue: geocoding },
        { provide: AlternativesService, useValue: {} },
        { provide: CrimeScoreService, useValue: crime },
        { provide: AmenitiesScoreService, useValue: unused },
        { provide: TransitScoreService, useValue: unused },
        { provide: CostScoreService, useValue: unused },
        { provide: CommunityScoreService, useValue: unused },
        { provide: DisasterScoreService, useValue: unused },
        { provide: NightlifeScoreService, useValue: unused },
      ],
    }).compile();

    service = moduleRef.get(ScoreService);
  });

  it('serves a cached score without calling the scorer (so no Claude call)', async () => {
    repo.findOne.mockResolvedValue({
      score: '6.5',
      scoreSummary: 'Average safety',
      scoreMetadata: {},
    });

    await expect(
      service.getCategoryScore('crime', location.inputAddress),
    ).resolves.toEqual({
      score: 6.5,
      summary: 'Average safety',
      metadata: {},
    });
    expect(crime.score).not.toHaveBeenCalled();
    expect(repo.findOne).toHaveBeenCalledWith({
      where: expect.objectContaining({
        category: 'crime',
        placeId: 'place-123',
      }),
    });
  });

  it('scores and saves one row per address and category on a cache miss', async () => {
    repo.findOne.mockResolvedValue(null);
    crime.score.mockResolvedValue({
      score: 8,
      grade: 'B',
      summary: 'Safe',
      metadata: {},
    });

    await expect(
      service.getCategoryScore('crime', location.inputAddress),
    ).resolves.toMatchObject({
      score: 8,
      summary: 'Safe',
    });
    expect(repo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        placeId: 'place-123',
        category: 'crime',
        score: 8,
      }),
      ['placeId', 'category'],
    );
  });

  it('does not cache a failed AI score, so it is retried next time', async () => {
    repo.findOne.mockResolvedValue(null);
    crime.score.mockRejectedValue(
      new ServiceUnavailableException(
        'Crime insight is temporarily unavailable',
      ),
    );

    await expect(
      service.getCategoryScore('crime', location.inputAddress),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  it('does not cache when the address has no place ID', async () => {
    geocoding.geocodeAddress.mockResolvedValue({
      ...location,
      placeId: undefined,
    });
    crime.score.mockResolvedValue({
      score: 8,
      grade: 'B',
      summary: 'Safe',
      metadata: {},
    });

    await service.getCategoryScore('crime', location.inputAddress);

    expect(repo.findOne).not.toHaveBeenCalled();
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  it('reports how many categories the overall score is based on', async () => {
    repo.find.mockResolvedValue([
      { category: 'amenities', score: '10.0', scoreSummary: 'Well supplied' },
      { category: 'transit', score: '6.0', scoreSummary: 'Some buses' },
    ]);

    await expect(
      service.scoreAddress({ address: location.inputAddress }),
    ).resolves.toMatchObject({
      score: 8,
      categoriesScored: 2,
      summary: ['Well supplied', 'Some buses'],
    });
  });
});
