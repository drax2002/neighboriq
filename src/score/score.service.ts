import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ScoreAddressDto } from './dto/score-address.dto';
import Anthropic from '@anthropic-ai/sdk';
import { ScoreResult } from './entities/score-result.entity';
import { GeocodingService } from './geocoding.service';
import { AmenitiesScoreService } from './scorers/amenities-score.service';
import { CommunityScoreService } from './scorers/community-score.service';
import { CostScoreService } from './scorers/cost-score.service';
import { CrimeScoreService } from './scorers/crime-score.service';
import { DisasterScoreService } from './scorers/disaster-score.service';
import { NightlifeScoreService } from './scorers/nightlife-score.service';
import { TransitScoreService } from './scorers/transit-score.service';
import {
  CategoryScoreResponse,
  LocationContext,
  ScoreCategory,
} from './types/score.types';

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
@Injectable()
export class ScoreService {
  constructor(
    @InjectRepository(ScoreResult)
    private readonly scoreResultsRepository: Repository<ScoreResult>,
    private readonly geocodingService: GeocodingService,
    private readonly crimeScoreService: CrimeScoreService,
    private readonly amenitiesScoreService: AmenitiesScoreService,
    private readonly transitScoreService: TransitScoreService,
    private readonly costScoreService: CostScoreService,
    private readonly communityScoreService: CommunityScoreService,
    private readonly disasterScoreService: DisasterScoreService,
    private readonly nightlifeScoreService: NightlifeScoreService,
  ) {}

  async scoreAddress(dto: ScoreAddressDto, ipAddress: string) {
    const location = await this.geocodingService.geocodeAddress(dto.address);

    const scoreResultsResponse = await this.scoreResultsRepository.find({
      where: {
        ipAddress,
        placeId: location.placeId,
      },
    });

    const scoreResults = scoreResultsResponse.map((res) => {
      return {
        category: res.category,
        score: res.score,
        summary: res.scoreSummary,
      };
    });

    if (!scoreResults.length) {
      throw new BadRequestException('Error');
    }

    const response = await claude.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [
        {
          role: 'user',
          content: `You are analyzing overall safety for the address: ${location.formattedAddress}.

          All seven categories have been analyzed through AI previously and saved in the database. Now I want this model to calculate the following:
            Your tasks:
            1. Calculate the average of all 7 scores (${JSON.stringify(scoreResults)}). Sometimes some categories API may face outage, so sometimes it might be less than 7 scores.
            2. Return the final overall score out of 10.
            3. Round the result to 1 decimal places. (for eg if score is 5.1, round to 5)
          Also return a generalized description based on the summary from ${JSON.stringify(scoreResults)}

          Output TS interface: (No markdown / No analysis text / No explanations.)
          {
            "score": number,
            "summary: string
          }`,
        },
      ],
    });

    const textBlock = response.content
      .filter((block) => block.type === 'text')
      .at(-1);

    if (!textBlock) {
      throw new Error('');
    }
    // Extract JSON object even if Claude added prose around it
    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      throw new Error(
        `Could not extract JSON from response: ${textBlock.text.slice(0, 300)}`,
      );
    }

    const jsonResult = JSON.parse(jsonMatch[0]) as {
      score: number;
      summary: string;
    };

    return {
      ...jsonResult,
      address: location,
    };
  }

  async checkCategoryCache(
    category: ScoreCategory,
    location: LocationContext,
    ipAddress: string,
  ) {
    const res = await this.scoreResultsRepository.findOne({
      where: {
        category,
        ipAddress,
        placeId: location.placeId,
      },
    });

    if (res) {
      return {
        score: res.score,
        summary: res.scoreSummary,
      };
    }

    return null;
  }

  async scoreCategory(
    category: ScoreCategory,
    location: LocationContext,
    ipAddress: string,
  ): Promise<CategoryScoreResponse> {
    const card = await this.scoreSingleCategory(category, location);

    await this.persistScoreResult(ipAddress, location, category, card);

    return {
      address: location.inputAddress,
      location,
      category,
      card,
    };
  }

  private async scoreSingleCategory(
    category: ScoreCategory,
    location: LocationContext,
  ) {
    switch (category) {
      case 'crime':
        return this.crimeScoreService.score(location);
      case 'amenities':
        return this.amenitiesScoreService.score(location);
      case 'transit':
        return this.transitScoreService.score(location);
      case 'cost':
        return this.costScoreService.score(location);
      case 'community':
        return this.communityScoreService.score(location);
      case 'disaster':
        return this.disasterScoreService.score(location);
      case 'nightlife':
        return this.nightlifeScoreService.score(location);
    }
  }

  private async persistScoreResult(
    ipAddress: string,
    location: LocationContext,
    category: ScoreCategory,
    card: {
      score: number;
      grade: string;
      summary: string;
      metadata?: string;
    },
  ) {
    const metadata = this.parseMetadata(card.metadata);

    const record = this.scoreResultsRepository.create({
      ipAddress,
      placeId: location.placeId ?? 'unknown-place-id',
      category,
      scoreMetadata: metadata,
      score: card.score,
      scoreSummary: card.summary,
    });

    await this.scoreResultsRepository.save(record);
  }

  private parseMetadata(metadata?: string): unknown {
    if (!metadata) {
      return null;
    }

    try {
      return JSON.parse(metadata);
    } catch {
      return metadata;
    }
  }
}
