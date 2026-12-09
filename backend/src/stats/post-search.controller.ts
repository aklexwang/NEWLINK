import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import type { AuthenticatedRequest } from '../auth/telegram-auth.guard';
import { SearchTermsService } from '../analytics/search-terms.service';
import {
  COUNT_CAP,
  POST_SEARCH_MIN_CHARS,
  PostSearchService,
  normalizePostQuery,
  postQueryLength,
} from './post-search.service';

/** 글 검색 (사람 이름·단어). 로그인한 회원만 */
@Controller('search')
export class PostSearchController {
  constructor(
    private readonly posts: PostSearchService,
    private readonly searchTerms: SearchTermsService,
  ) {}

  /** 검색 결과 "글내용" 탭 숫자. 글 내용은 주지 않아 로그인 없이도 보인다 */
  @Get('posts/count')
  async count(@Query('q') q?: string) {
    const query = normalizePostQuery(q ?? '');
    if (postQueryLength(query) < POST_SEARCH_MIN_CHARS)
      return { count: null, cap: COUNT_CAP };
    const check = await this.searchTerms.check(query);
    if (check.blocked) return { count: 0, cap: COUNT_CAP };
    return { count: await this.posts.count(query), cap: COUNT_CAP };
  }

  @Get('posts')
  @UseGuards(TelegramAuthGuard)
  async search(
    @Req() req: AuthenticatedRequest,
    @Query('q') q?: string,
    @Query('before') before?: string,
  ) {
    // 로그인(회원 토큰)으로 들어온 요청만. 미니앱 기본 서명만 있는 비회원은 로그인 안내
    if (req.telegramInitData?.hash !== 'jwt' && !req.adminSession) {
      throw new ForbiddenException({
        code: 'login_required',
        message: '로그인하면 글 검색을 쓸 수 있어요.',
      });
    }
    const query = normalizePostQuery(q ?? '');
    if (postQueryLength(query) < POST_SEARCH_MIN_CHARS) {
      throw new BadRequestException({
        code: 'too_short',
        message: `글 검색은 ${POST_SEARCH_MIN_CHARS}글자 이상 입력해 주세요.`,
      });
    }
    const check = await this.searchTerms.check(query);
    if (check.blocked)
      return { items: [], nextBefore: null, tookMs: 0, blocked: true };
    return this.posts.search(query, before ?? null);
  }
}
