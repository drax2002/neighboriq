import { BadRequestException, Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ScoreAddressDto } from './dto/score-address.dto';
import { ScoreService } from './score.service';
import { GeocodingService } from './geocoding.service';

@Controller('score')
export class ScoreController {
  constructor(
    private readonly scoreService: ScoreService,
    private readonly geocodingService: GeocodingService,
  ) {}

  @Post()
  scoreAddress(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    return this.scoreService.scoreAddress(dto, this.getIpAddress(req));
  }

  @Post('alternatives')
  async scoreAlternatives(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    if (!dto.address || dto.address.trim().length < 5) {
      throw new BadRequestException('address is required');
    }
    return this.scoreService.getAlternatives(dto.address.trim(), this.getIpAddress(req));
  }
  
  @Get('autocomplete')
autocomplete(@Query('q') q: string) {
  if (!q || q.trim().length < 3) return [];
  return this.scoreService.getAutocomplete(q.trim());
}

  @Get('hoa')
  async scoreHoa(@Query('address') address: string) {
    if (!address || address.trim().length < 5) {
      throw new BadRequestException('address query param required');
    }
    return this.scoreService.getHoaInfo(address.trim());
  }

  @Post('restaurants')
  async nearbyRestaurants(@Body() dto: ScoreAddressDto) {
    if (!dto.address || dto.address.trim().length < 5) {
      throw new BadRequestException('address is required');
    }
    return this.scoreService.getNearbyRestaurants(dto.address.trim());
  }

  @Post('place')
  async geocodePlace(@Body('query') query: string) {
    if (!query || typeof query !== 'string') return { found: false };
    const x = await this.scoreService.geocodePlace(query.trim());
    console.log('Geocoding result:', x);
    return x;
  }

  @Post('crime')
  async scoreCrime(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);
    const ipV4 = this.getIpAddress(req);
    const cachedResult = await this.scoreService.checkCategoryCache(
      'crime',
      location,
      ipV4,
    );

    if (cachedResult) {
      return cachedResult;
    }

    const res = await this.scoreService.scoreCategory(
      'crime',
      location,
      this.getIpAddress(req),
    );

    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }
  @Post('amenities')
  async scoreAmenities(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);

    const res = await this.scoreService.scoreCategory(
      'amenities',
      location,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('transit')
  async scoreTransit(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);

    const res = await this.scoreService.scoreCategory(
      'transit',
      location,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('cost')
  async scoreCost(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);
    const ipV4 = this.getIpAddress(req);
    const cachedResult = await this.scoreService.checkCategoryCache(
      'cost',
      location,
      ipV4,
    );

    if (cachedResult) {
      const meta = (cachedResult.metadata ?? {}) as Record<string, unknown>;
      return {
        score: cachedResult.score,
        summary: cachedResult.summary,
        rent: meta.rent ?? null,
        rentRangeLow: meta.rentRangeLow ?? null,
        rentRangeHigh: meta.rentRangeHigh ?? null,
        comparables: meta.comparables ?? [],
        subjectProperty: meta.subjectProperty ?? null,
      };
    }

    const res = await this.scoreService.scoreCategory(
      'cost',
      location,
      this.getIpAddress(req),
    );
    const meta = (res.card.metadata ?? {}) as Record<string, unknown>;
    return {
      score: res.card.score,
      summary: res.card.summary,
      rent: meta.rent ?? null,
      rentRangeLow: meta.rentRangeLow ?? null,
      rentRangeHigh: meta.rentRangeHigh ?? null,
      comparables: meta.comparables ?? [],
      subjectProperty: meta.subjectProperty ?? null,
    };
  }

  @Post('community')
  async scoreCommunity(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);
    const ipV4 = this.getIpAddress(req);
    const cachedResult = await this.scoreService.checkCategoryCache(
      'community',
      location,
      ipV4,
    );

    if (cachedResult) {
      return cachedResult;
    }

    const res = await this.scoreService.scoreCategory(
      'community',
      location,
      this.getIpAddress(req),
    );
    return res.card;
  }

  @Post('disaster')
  async scoreDisaster(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);
    const ipV4 = this.getIpAddress(req);
    const cachedResult = await this.scoreService.checkCategoryCache(
      'disaster',
      location,
      ipV4,
    );

    if (cachedResult) {
      return cachedResult;
    }

    const res = await this.scoreService.scoreCategory(
      'disaster',
      location,
      this.getIpAddress(req),
    );
    return {
      score: res.card.score,
      summary: res.card.summary,
    };
  }

  @Post('nightlife')
  async scoreNightlife(@Body() dto: ScoreAddressDto, @Req() req: Request) {
    const location = await this.geocodingService.geocodeAddress(dto.address);

    const res = await this.scoreService.scoreCategory(
      'nightlife',
      location,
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
