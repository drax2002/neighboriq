import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlternativesService } from './alternatives.service';
import { GeocodingService } from './geocoding.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import { ScoreController } from './score.controller';
import { ScoreService } from './score.service';
import { SummaryService } from './summary.service';
import { ClaudeService } from './claude.service';
import { AlertService } from './alert.service';
import { AuthModule } from '../auth/auth.module';
import { ScoreResult } from './entities/score-result.entity';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([ScoreResult])],
  controllers: [ScoreController],
  providers: [
    AlertService,
    ClaudeService,
    GeocodingService,
    AlternativesService,
    CrimeScoreService,
    AmenitiesScoreService,
    TransitScoreService,
    CostScoreService,
    CommunityScoreService,
    DisasterScoreService,
    NightlifeScoreService,
    SummaryService,
    ScoreService,
  ],
})
export class ScoreModule {}
