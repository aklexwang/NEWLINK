import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, Repository } from 'typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { StarPrediction } from './star.entity';
import { StarsService } from './stars.service';

/** 정산 버튼을 받을 사람 (이 사람이 정산 봇에 [시작]을 눌러야 보낼 수 있다) */
const TARGET_USERNAME = 'ohtesik';
const CHAT_KEY = 'settle.chatId';
const OFFSET_KEY = 'settle.updateOffset';
/** 마감 몇 분 전에 보내는지 */
const AHEAD_MIN = 5;

type Callback = {
  id: string;
  data?: string;
  from?: { id: number; username?: string };
  message?: { message_id: number; chat?: { id: number } };
};

/**
 * 달맞이 정산 봇 (SETTLE_BOT_TOKEN) — 12/31 사장님 지시.
 * 마감 5분 전에 @ohtesik 에게 예감을 보내고, 그가 누른 보기로 정산한다.
 *
 * ⛔ 회원 봇(TELEGRAM_BOT_TOKEN)·알림 봇(ALERT_BOT_TOKEN)과 토큰이 같으면 아예 동작하지 않는다.
 * ⛔ 보내는 곳은 @ohtesik 의 1:1 채팅 하나뿐. 다른 사람·그룹·채널로는 보내지 않는다.
 * ⛔ 누른 사람이 @ohtesik 이 아니면 무시한다.
 */
@Injectable()
export class SettleBotService {
  private readonly logger = new Logger(SettleBotService.name);
  private chatId: string | null = null;
  private offset = 0;
  private offsetLoaded = false;
  private polling = false;

  constructor(
    private readonly config: ConfigService,
    private readonly stars: StarsService,
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    @InjectRepository(StarPrediction)
    private readonly predictions: Repository<StarPrediction>,
  ) {}

  private token(): string | null {
    const token = (this.config.get<string>('SETTLE_BOT_TOKEN') ?? '').trim();
    if (!token) return null;
    for (const other of ['TELEGRAM_BOT_TOKEN', 'ALERT_BOT_TOKEN']) {
      const v = (this.config.get<string>(other) ?? '').trim();
      if (v && v === token) return null; // 다른 봇 토큰이면 쓰지 않는다
    }
    return token;
  }

  isConfigured(): boolean {
    return this.token() != null;
  }

  private async api<T>(
    method: string,
    body: Record<string, unknown>,
  ): Promise<T | null> {
    const token = this.token();
    if (!token) return null;
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;
    if (!json?.ok) throw new Error(json?.description ?? `HTTP ${res.status}`);
    return json.result ?? null;
  }

  private async get(key: string): Promise<string | null> {
    const row = await this.settings.findOne({ where: { key } });
    return row?.value ?? null;
  }

  private async put(key: string, value: string) {
    await this.settings.save({ key, value });
  }

  /** 이 채팅이 @ohtesik 의 1:1 채팅인지 */
  private async isTargetChat(chatId: string): Promise<boolean> {
    try {
      const chat = await this.api<{ type?: string; username?: string }>(
        'getChat',
        { chat_id: chatId },
      );
      return (
        chat?.type === 'private' &&
        (chat.username ?? '').toLowerCase() === TARGET_USERNAME
      );
    } catch {
      return false;
    }
  }

  /** 받는 사람 채팅 번호 (없으면 null — 아직 [시작]을 안 누른 것) */
  async resolveChatId(): Promise<string | null> {
    if (this.chatId) return this.chatId;
    const saved = await this.get(CHAT_KEY);
    if (saved && (await this.isTargetChat(saved))) return (this.chatId = saved);
    return null;
  }

  /** 상태 보기 (어드민에서 확인용) */
  async status() {
    if (!this.isConfigured())
      return { ready: false, reason: 'SETTLE_BOT_TOKEN 이 아직 없어요.' };
    const chatId = await this.resolveChatId();
    if (!chatId)
      return {
        ready: false,
        reason: `@${TARGET_USERNAME} 님이 정산 봇에 [시작]을 아직 안 눌렀어요.`,
      };
    return { ready: true, reason: null };
  }

  private optionsOf(p: StarPrediction): string[] {
    try {
      const parsed: unknown = JSON.parse(p.options ?? '[]');
      if (Array.isArray(parsed)) return parsed.map((x) => String(x));
    } catch {
      /* 아래에서 옛 방식으로 */
    }
    return [p.optionA, p.optionB].filter(Boolean) as string[];
  }

  private totalsOf(p: StarPrediction): number[] {
    try {
      const parsed: unknown = JSON.parse(p.totals ?? '[]');
      if (Array.isArray(parsed)) return parsed.map((x) => Number(x) || 0);
    } catch {
      /* 아래에서 옛 방식으로 */
    }
    return [p.totalA ?? 0, p.totalB ?? 0];
  }

  private when(d: Date): string {
    return new Date(d).toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul',
      hour12: false,
    });
  }

  /** 마감 5분 전 알림 보내기 */
  private async sendFor(p: StarPrediction) {
    const chatId = await this.resolveChatId();
    if (!chatId) return false;
    const options = this.optionsOf(p);
    const totals = this.totalsOf(p);
    const lines = [
      `🌙 달맞이 정산`,
      ``,
      `${p.question}`,
      options.map((o, i) => `${o} ${totals[i] ?? 0}개`).join(' · '),
      `마감 ${this.when(p.closesAt)}`,
      ``,
      `마감 ${AHEAD_MIN}분 전이에요. 결과가 나오면 아래에서 골라 주세요.`,
      `마감 전에 누르면 마감 시각에 맞춰 적용됩니다.`,
    ];
    const keyboard = [
      options.map((o, i) => ({
        text: `정답: ${o}`,
        callback_data: `s:${p.id}:${i}`,
      })),
      [{ text: '취소 (달 돌려주기)', callback_data: `v:${p.id}` }],
    ];
    try {
      await this.api('sendMessage', {
        chat_id: chatId,
        text: lines.join('\n'),
        reply_markup: { inline_keyboard: keyboard },
      });
      return true;
    } catch (err) {
      this.logger.warn(`정산 봇 보내기 실패: ${String(err).slice(0, 120)}`);
      return false;
    }
  }

  /** 1분마다: 마감이 가까운 예감 알리기 + 미리 고른 답 적용하기 */
  @Cron('* * * * *')
  async tick() {
    if (!this.isConfigured()) return;
    try {
      await this.notifySoon();
      await this.applyPending();
    } catch (err) {
      this.logger.warn(`정산 봇 주기 작업 실패: ${String(err).slice(0, 120)}`);
    }
  }

  private async notifySoon() {
    const now = new Date();
    const until = new Date(now.getTime() + AHEAD_MIN * 60_000);
    const rows = await this.predictions.find({
      where: { status: 'open', closesAt: MoreThan(now) },
      take: 50,
    });
    for (const p of rows) {
      if (new Date(p.closesAt) > until) continue;
      const key = `settle.sent:${p.id}`;
      if (await this.get(key)) continue;
      const sent = await this.sendFor(p);
      if (sent) await this.put(key, new Date().toISOString());
    }
  }

  /** 마감 전에 눌러 둔 답을, 마감이 지나면 적용한다 */
  private async applyPending() {
    const now = new Date();
    const rows = await this.predictions.find({
      where: { status: 'open', closesAt: LessThanOrEqual(now) },
      take: 50,
    });
    for (const p of rows) {
      const choice = await this.get(`settle.pending:${p.id}`);
      if (!choice) continue;
      await this.runChoice(p.id, choice);
      await this.settings.delete({ key: `settle.pending:${p.id}` });
    }
  }

  /** choice: 보기 번호 또는 'void' */
  private async runChoice(predictionId: string, choice: string) {
    if (choice === 'void') {
      await this.stars.voidPrediction(predictionId);
      return '취소하고 달을 돌려줬어요';
    }
    await this.stars.settle(predictionId, Number(choice));
    return '정산했어요';
  }

  /** 15초마다 텔레그램에서 버튼 눌림을 받아 온다 */
  @Interval(15_000)
  async poll() {
    if (!this.isConfigured() || this.polling) return;
    this.polling = true;
    try {
      if (!this.offsetLoaded) {
        this.offset = Number((await this.get(OFFSET_KEY)) ?? 0) || 0;
        this.offsetLoaded = true;
      }
      const updates = await this.api<
        Array<{
          update_id: number;
          message?: { chat?: { id: number; type: string; username?: string } };
          callback_query?: Callback;
        }>
      >('getUpdates', {
        offset: this.offset ? this.offset + 1 : undefined,
        timeout: 0,
        limit: 50,
        allowed_updates: ['message', 'callback_query'],
      });
      for (const u of updates ?? []) {
        this.offset = Math.max(this.offset, u.update_id);
        // [시작] 을 누르면 채팅 번호를 기억한다 (@ohtesik 만)
        const chat = u.message?.chat;
        if (
          chat?.type === 'private' &&
          (chat.username ?? '').toLowerCase() === TARGET_USERNAME
        ) {
          this.chatId = String(chat.id);
          await this.put(CHAT_KEY, this.chatId);
        }
        if (u.callback_query) await this.onButton(u.callback_query);
      }
      if (updates?.length) await this.put(OFFSET_KEY, String(this.offset));
    } catch (err) {
      this.logger.warn(`정산 봇 받기 실패: ${String(err).slice(0, 120)}`);
    } finally {
      this.polling = false;
    }
  }

  private async answer(id: string, text: string) {
    try {
      await this.api('answerCallbackQuery', {
        callback_query_id: id,
        text,
        show_alert: false,
      });
    } catch {
      /* 답 못 해도 넘어간다 */
    }
  }

  private async editDone(cb: Callback, line: string) {
    const chatId = cb.message?.chat?.id;
    const messageId = cb.message?.message_id;
    if (!chatId || !messageId) return;
    try {
      await this.api('editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
      await this.api('sendMessage', {
        chat_id: chatId,
        text: line,
        reply_to_message_id: messageId,
      });
    } catch {
      /* 화면만 못 고친 것 — 처리 자체는 끝났다 */
    }
  }

  private async onButton(cb: Callback) {
    // 누른 사람이 @ohtesik 이 아니면 아무것도 하지 않는다
    if ((cb.from?.username ?? '').toLowerCase() !== TARGET_USERNAME) {
      await this.answer(cb.id, '이 버튼을 쓸 수 있는 분이 아니에요.');
      return;
    }
    const parts = (cb.data ?? '').split(':');
    const kind = parts[0];
    const predictionId = parts[1] ?? '';
    const choice = kind === 'v' ? 'void' : (parts[2] ?? '');
    if ((kind !== 's' && kind !== 'v') || !predictionId) {
      await this.answer(cb.id, '알 수 없는 버튼이에요.');
      return;
    }
    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) {
      await this.answer(cb.id, '없어진 예감이에요.');
      return;
    }
    if (p.status !== 'open') {
      await this.answer(cb.id, '이미 처리된 예감이에요.');
      await this.editDone(cb, '이미 처리된 예감이에요.');
      return;
    }
    const options = this.optionsOf(p);
    const label =
      choice === 'void' ? '취소 (달 돌려주기)' : (options[Number(choice)] ?? '');
    if (choice !== 'void' && !label) {
      await this.answer(cb.id, '없는 보기예요.');
      return;
    }
    // 아직 마감 전이면 적어 두었다가 마감 시각에 적용한다
    if (new Date(p.closesAt).getTime() > Date.now()) {
      await this.put(`settle.pending:${predictionId}`, choice);
      await this.answer(cb.id, `마감 때 "${label}" 로 적용할게요`);
      await this.editDone(
        cb,
        `⏳ "${label}" 로 받아 뒀어요. 마감 ${this.when(p.closesAt)} 에 적용합니다.`,
      );
      return;
    }
    try {
      const done = await this.runChoice(predictionId, choice);
      await this.answer(cb.id, done);
      await this.editDone(cb, `✅ "${label}" — ${done}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.answer(cb.id, msg.slice(0, 180));
    }
  }
}
