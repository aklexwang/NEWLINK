import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** 비상 공지 채널 (12/17 사장님: @telelink119). 새로 가입하는 사람은 이 채널에 들어와 있어야 가입된다 */
export const NOTICE_CHANNEL_USERNAME = 'telelink119';
export const NOTICE_CHANNEL_LINK = `https://t.me/${NOTICE_CHANNEL_USERNAME}`;

export type NoticeChannelCheck = 'joined' | 'not_joined' | 'unknown';

/**
 * 채널 입장 확인 — 봇(@telllink_bot)이 그 채널 관리자일 때만 텔레그램이 알려 준다 (getChatMember, 읽기만).
 * 봇이 관리자가 아니거나 봇이 죽어서 물어볼 수 없으면 'unknown' (사장님 결정: 그때는 확인 없이 가입 허용).
 */
@Injectable()
export class NoticeChannelService {
  private readonly logger = new Logger(NoticeChannelService.name);
  /** 마지막으로 확인이 안 된 이유 (어드민 진단용) */
  lastUnknown: { at: string; reason: string } | null = null;

  constructor(private readonly config: ConfigService) {}

  async check(telegramId: number | string): Promise<NoticeChannelCheck> {
    const token = (this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '').trim();
    if (!token) return this.unknown('no-token');
    const url = new URL(`https://api.telegram.org/bot${token}/getChatMember`);
    url.searchParams.set('chat_id', `@${NOTICE_CHANNEL_USERNAME}`);
    url.searchParams.set('user_id', String(telegramId));
    try {
      // 오래 쉰 뒤 첫 연결이 끊기는 일이 있어 한 번 더 해 본다 (읽기만 하는 확인)
      const res = await fetch(url, {
        signal: AbortSignal.timeout(8_000),
      }).catch(() => fetch(url, { signal: AbortSignal.timeout(8_000) }));
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { status?: string; is_member?: boolean };
      } | null;
      if (body?.ok && body.result) {
        const s = body.result.status;
        if (s === 'creator' || s === 'administrator' || s === 'member')
          return 'joined';
        if (s === 'restricted')
          return body.result.is_member ? 'joined' : 'not_joined';
        return 'not_joined'; // left, kicked
      }
      const why = String(body?.description ?? `http ${res.status}`);
      // 그 사람이 채널에 없다는 뜻의 오류
      if (
        /user not found|PARTICIPANT_ID_INVALID|USER_NOT_PARTICIPANT/i.test(why)
      )
        return 'not_joined';
      return this.unknown(why.slice(0, 120));
    } catch (error) {
      return this.unknown(`network: ${String(error).slice(0, 80)}`);
    }
  }

  private unknown(reason: string): NoticeChannelCheck {
    this.lastUnknown = { at: new Date().toISOString(), reason };
    this.logger.warn(`공지 채널 입장 확인 불가: ${reason}`);
    return 'unknown';
  }
}
