import {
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
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { TelegramUserParam } from '../auth/telegram-user.decorator';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { StarDraftService } from './star-draft.service';
import { SettleBotService } from './settle-bot.service';
import { StarsService } from './stars.service';
import { UmbraOnlyGuard } from './umbra-only.guard';

/** 회원용 달 (umbra 주소에서만) */
@Controller('stars')
@UseGuards(UmbraOnlyGuard, TelegramAuthGuard)
export class StarsController {
  constructor(private readonly stars: StarsService) {}

  /** 앱에 들어올 때 호출 — 오늘치 달을 아직 안 받았으면 준다 (텔레그램 로그인만 하면 받는다) */
  @Post('check-in')
  checkIn(@TelegramUserParam() user: TelegramUser) {
    return this.stars.checkIn(user.id);
  }

  @Get('me')
  me(@TelegramUserParam() user: TelegramUser) {
    return this.stars.me(user.id);
  }

  @Get('history')
  history(@TelegramUserParam() user: TelegramUser) {
    return this.stars.history(user.id);
  }

  @Get('predictions')
  predictions(@TelegramUserParam() user: TelegramUser) {
    return this.stars.listPredictions(user.id).then((items) => ({ items }));
  }

  @Post('predictions/:id/bet')
  bet(
    @TelegramUserParam() user: TelegramUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { side?: string; amount?: number },
  ) {
    return this.stars.bet(user.id, id, body?.side ?? '', body?.amount ?? 0);
  }

  @Post('gift-request')
  giftRequest(@TelegramUserParam() user: TelegramUser) {
    return this.stars.requestGift(user.id);
  }
}

/** 어드민용 달 설정·관리 */
@Controller('admin/stars')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminStarsController {
  constructor(
    private readonly stars: StarsService,
    private readonly drafts: StarDraftService,
    private readonly settleBot: SettleBotService,
  ) {}

  /** 정산 봇이 토니에게 보낼 준비가 됐는지 (12/31) */
  @Get('settle-bot')
  settleBotStatus() {
    return this.settleBot.status();
  }

  // ---- 가져온 예감 거리 (대기함) 12/30 ----

  @Get('drafts')
  listDrafts(@Query('status') status?: string) {
    return this.drafts.list(status || 'new').then((items) => ({ items }));
  }

  /** 지금 바로 가져오기 */
  @Post('drafts/refresh')
  async refreshDrafts() {
    const r = await this.drafts.refresh();
    await this.drafts.checkResolved();
    return r;
  }

  /** 대기함의 것을 우리 말로 고쳐서 예감으로 올린다 */
  @Post('drafts/:id/publish')
  async publishDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: { question: string; options: string[]; closesAt: string },
  ) {
    const created = await this.stars.createPrediction(body);
    await this.drafts.markUsed(id, created.id);
    return created;
  }

  @Post('drafts/:id/hide')
  hideDraft(@Param('id', ParseUUIDPipe) id: string) {
    return this.drafts.hide(id).then(() => ({ ok: true }));
  }

  @Get('settings')
  settings() {
    return this.stars.getSettings();
  }

  @Patch('settings')
  saveSettings(@Body() body: Record<string, unknown>) {
    return this.stars.saveSettings(body);
  }

  @Get('members')
  members(@Query('q') q?: string) {
    return this.stars.listMembers(q).then((items) => ({ items }));
  }

  @Post('grant')
  grant(
    @Body() body: { telegramId?: number | string; amount?: number; memo?: string },
  ) {
    // 12/31: 숫자 ID 도 되고 @아이디 도 된다
    return this.stars.grant(
      body?.telegramId ?? '',
      Number(body?.amount),
      body?.memo,
    );
  }

  /** 회원 명부에 없는 유령 달 계정 지우기 (12/31) */
  @Delete('accounts/:telegramId')
  removeGhost(@Param('telegramId') telegramId: string) {
    return this.stars.deleteGhostAccount(Number(telegramId));
  }

  /** 회수한 달 (12/31) */
  @Get('collected')
  collected() {
    return this.stars.listCollected();
  }

  @Get('predictions')
  async predictions() {
    const items = await this.stars.listPredictions(null, true);
    // 12/31: 폴리마켓에서 받아 둔 정답을 같이 보내 준다 (정산은 사람이 누른다)
    const found = await this.drafts.resolvedForPredictions(
      items.map((i) => i.id),
    );
    return {
      items: items.map((i) => ({
        ...i,
        sourceAnswer: found.has(i.id) ? found.get(i.id) : null,
      })),
    };
  }

  @Post('predictions')
  create(
    @Body()
    body: {
      question: string;
      options?: string[];
      optionA?: string;
      optionB?: string;
      closesAt: string;
    },
  ) {
    return this.stars.createPrediction(body);
  }

  @Patch('predictions/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, string>,
  ) {
    return this.stars.updatePrediction(id, body);
  }

  /** 이 예감에 달을 건 회원들 */
  @Get('predictions/:id/bets')
  bets(@Param('id', ParseUUIDPipe) id: string) {
    return this.stars.listBets(id);
  }

  @Post('predictions/:id/settle')
  settle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { answer?: number | string },
  ) {
    const raw = body?.answer;
    const index = raw === 'a' ? 0 : raw === 'b' ? 1 : Number(raw);
    return this.stars.settle(id, index);
  }

  @Post('predictions/:id/void')
  voidOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.stars.voidPrediction(id);
  }

  /** 예감 지우기 (12/30) — 취소했거나 정산한 예감을 목록에서 아주 없앤다 */
  @Delete('predictions/:id')
  removeOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.stars.deletePrediction(id);
  }

  @Delete('predictions/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.stars.removePrediction(id);
  }

  @Get('gift-requests')
  gifts(@Query('status') status?: string) {
    return this.stars
      .listGiftRequests(status || 'pending')
      .then((items) => ({ items }));
  }

  @Post('gift-requests/:id/done')
  giftDone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { memo?: string },
  ) {
    return this.stars.handleGift(id, 'done', body?.memo);
  }

  @Post('gift-requests/:id/reject')
  giftReject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { memo?: string },
  ) {
    return this.stars.handleGift(id, 'rejected', body?.memo);
  }
}
