import { Body, Controller, Post } from '@nestjs/common';
import { ScoreAddressDto } from './dto/score-address.dto';
import { ScoreService } from './score.service';
import { Protected } from 'src/auth/decorators/protected.decorator';
import { AmenitiesScoreService } from './scorers/amenities-score.service';

@Controller('score')
export class ScoreController {
  constructor(
    private readonly scoreService: ScoreService,
    private readonly amenitiesScoreService: AmenitiesScoreService,
  ) {}

  @Post()
  scoreAddress(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreAddress(dto);
  }

  @Post('crime')
  scoreCrime(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('crime', dto);
  }

  @Post('amenities')
  scoreAmenities(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('amenities', dto);
  }

  @Post('transit')
  scoreTransit(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('transit', dto);
  }

  @Protected()
  @Post('cost')
  scoreCost(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('cost', dto);
  }

  @Post('community')
  scoreCommunity(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('community', dto);
  }

  @Protected()
  @Post('disaster')
  scoreDisaster(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('disaster', dto);
  }

  @Protected()
  @Post('nightlife')
  scoreNightlife(@Body() dto: ScoreAddressDto) {
    return this.scoreService.scoreCategory('nightlife', dto);
  }
}
