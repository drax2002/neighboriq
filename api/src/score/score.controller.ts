import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { ScoreAddressDto } from './dto/score-address.dto';
import { ScoreService } from './score.service';

@Controller('score')
export class ScoreController {
  constructor(private readonly scoreService: ScoreService) {}

  @Post()
  scoreAddress(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreAddress(dto);
  }

  @Post('alternatives')
  async scoreAlternatives(@Body() dto: ScoreAddressDto) {
    if (!dto.address || dto.address.trim().length < 5) {
      throw new BadRequestException('address is required');
    }
    return this.scoreService.getAlternatives(dto.address.trim());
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
  async scoreCrime(@Body() dto: ScoreAddressDto) {
    const { score, summary } = await this.scoreService.getCategoryScore(
      'crime',
      dto.address,
    );
    return { score, summary };
  }

  @Post('amenities')
  async scoreAmenities(@Body() dto: ScoreAddressDto) {
    const { score, summary } = await this.scoreService.getCategoryScore(
      'amenities',
      dto.address,
    );
    return { score, summary };
  }

  @Post('transit')
  async scoreTransit(@Body() dto: ScoreAddressDto) {
    const { score, summary } = await this.scoreService.getCategoryScore(
      'transit',
      dto.address,
    );
    return { score, summary };
  }

  @Post('cost')
  async scoreCost(@Body() dto: ScoreAddressDto) {
    const { score, summary, metadata } =
      await this.scoreService.getCategoryScore('cost', dto.address);
    const meta = (metadata ?? {}) as Record<string, unknown>;
    return {
      score,
      summary,
      rent: meta.rent ?? null,
      rentRangeLow: meta.rentRangeLow ?? null,
      rentRangeHigh: meta.rentRangeHigh ?? null,
      comparables: meta.comparables ?? [],
      subjectProperty: meta.subjectProperty ?? null,
    };
  }

  @Post('community')
  async scoreCommunity(@Body() dto: ScoreAddressDto) {
    return this.scoreService.getCategoryScore('community', dto.address);
  }

  @Post('disaster')
  async scoreDisaster(@Body() dto: ScoreAddressDto) {
    const { score, summary } = await this.scoreService.getCategoryScore(
      'disaster',
      dto.address,
    );
    return { score, summary };
  }

  @Post('nightlife')
  async scoreNightlife(@Body() dto: ScoreAddressDto) {
    const { score, summary } = await this.scoreService.getCategoryScore(
      'nightlife',
      dto.address,
    );
    return { score, summary };
  }
}
