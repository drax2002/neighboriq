import { Body, Controller, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ScoreAddressDto } from './dto/score-address.dto';
import { ScoreService } from './score.service';

@Controller('score')
export class ScoreController {
  constructor(private readonly scoreService: ScoreService) {}

  @Post()
  scoreAddress(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    return this.scoreService.scoreAddress(dto, this.getIpAddress(req));
  }

  @Post('crime')
  async scoreCrime(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'crime',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }
  @Post('amenities')
  async scoreAmenities(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'amenities',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('transit')
  async scoreTransit(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'transit',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('cost')
  async scoreCost(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'cost',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('community')
  async scoreCommunity(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'community',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('disaster')
  async scoreDisaster(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'disaster',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('nightlife')
  async scoreNightlife(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const res = await this.scoreService.scoreCategory(
      'nightlife',
      dto,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  private getIpAddress(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0]?.trim() || req.ip || 'unknown';
    }

    return req.ip || 'unknown';
  }
}
