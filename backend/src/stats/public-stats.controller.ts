import { recordRum } from '../common/rum.monitor';
import { Controller, Get, Query, Post, Body, HttpCode } from '@nestjs/common';
import {
  CompareStatsQueryDto,
  HomeFeedQueryDto,
  WeeklyStatsQueryDto,
} from './dto/public-stats.dto';
import { PublicStatsService } from './public-stats.service';
import { getSeoulWeather } from './seoul-weather';

@Controller('stats')
export class PublicStatsController {
  /** 회원 화면 체감 속도·오류 기록 (응답은 기다리지 않아도 됨) */
  @Post('rum')
  @HttpCode(204)
  rum(@Body() body: unknown) {
    const items = Array.isArray(body) ? body.slice(0, 20) : [body];
    for (const item of items)
      if (item && typeof item === 'object')
        recordRum(item as Parameters<typeof recordRum>[0]);
  }

  constructor(private readonly publicStatsService: PublicStatsService) {}

  /** 서울 현재 날씨 (카테고리 줄 장식: 비·눈·맑음 등). 15분 캐시 */
  @Get('weather')
  async weather() {
    return { weather: await getSeoulWeather() };
  }

  @Get('home')
  home() {
    return this.publicStatsService.getHome();
  }

  @Get('feed')
  feed(@Query() query: HomeFeedQueryDto) {
    return this.publicStatsService.getFeed(query);
  }

  @Get('weekly')
  weekly(@Query() query: WeeklyStatsQueryDto) {
    return this.publicStatsService.getWeekly(query.week);
  }

  /** 목록 카드 요약 (ids=쉼표로 구분, 최대 30개) */
  @Get('summaries')
  summaries(@Query('ids') ids: string) {
    return this.publicStatsService.channelSummaries(ids ?? '');
  }

  @Get('compare')
  compare(@Query() query: CompareStatsQueryDto) {
    return this.publicStatsService.compare(query.ids);
  }
}
