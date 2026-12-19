import {
  Optional,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { parseAnalyticsRange } from '../analytics/analytics-range.logic';
import { SearchInsightsService } from '../analytics/search-insights.service';
import { SearchTermsService } from '../analytics/search-terms.service';
import { PostSearchService } from '../stats/post-search.service';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { SearchTermCreateDto, SearchTermUpdateDto } from './dto/admin.dto';

/** 검색 금지어·예외어 관리와 검색 인사이트(인기·0건·막힌 검색어) */
@Controller('admin/search')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminSearchController {
  constructor(
    private readonly terms: SearchTermsService,
    private readonly insights: SearchInsightsService,
    @Optional() private readonly postSearch?: PostSearchService,
  ) {}

  @Get('terms')
  async listTerms() {
    return { items: await this.terms.list() };
  }

  @Post('terms')
  createTerm(@Body() dto: SearchTermCreateDto) {
    return this.terms.create(dto.kind, dto.term);
  }

  @Patch('terms/:id')
  updateTerm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SearchTermUpdateDto,
  ) {
    return this.terms.update(id, dto);
  }

  @Delete('terms/:id')
  removeTerm(@Param('id', ParseUUIDPipe) id: string) {
    return this.terms.remove(id);
  }

  /** 글 검색(사람 이름·단어) 통계 */
  @Get('post-insights')
  async postInsights(@Query('days') days?: string) {
    if (!this.postSearch) return null;
    return this.postSearch.insights(Number(days) || 7);
  }

  /** 두 글자 검색 색인 상태 */
  @Get('post-bi-index')
  async postBiIndex() {
    if (!this.postSearch) return null;
    return this.postSearch.biStatus();
  }

  /** 두 글자 검색 색인 만들기 시작 (서비스 멈춤 없이 10~30분) */
  @Post('post-bi-index/build')
  async buildPostBiIndex() {
    if (!this.postSearch) return null;
    return this.postSearch.buildBiIndexes();
  }

  /** 글 검색 속도 점검: DB 실행 계획 (읽기만) */
  @Get('post-explain')
  async postExplain(@Query('q') q?: string) {
    if (!this.postSearch) return null;
    return this.postSearch.explain(q ?? '');
  }

  /** 어드민이 글 검색을 직접 시험 (기록 안 남김) */
  @Get('post-test')
  async postTest(@Query('q') q?: string) {
    if (!this.postSearch) return null;
    return this.postSearch.search(q ?? '', null, { log: false });
  }

  @Get('insights')
  getInsights(@Query('range') range?: string) {
    return this.insights.getInsights(parseAnalyticsRange(range));
  }

  /** 이 검색어를 누가 검색했는지 (12/16) */
  @Get('insights/searchers')
  searchers(@Query('q') q?: string, @Query('range') range?: string) {
    return this.insights.searchers(q ?? '', parseAnalyticsRange(range));
  }

  /** 검색 인사이트 초기화 (12/16): 검색어 통계·원본·글 검색 기록 모두 삭제 */
  @Delete('insights')
  async resetInsights() {
    const r = await this.insights.resetAll();
    const posts = this.postSearch ? await this.postSearch.resetLogs() : 0;
    return { ok: true, ...r, posts };
  }
}
