import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NOTICE_CHANNEL_USERNAME } from '../users/notice-channel.service';

export type ChannelPostButton = { text: string; url: string };

/**
 * 공지 채널(@telelink119)에 글 올리기 (12/17 사장님 결정 B).
 * 글쓰기 전용 봇(CHANNEL_POST_BOT_TOKEN)만 쓴다 — 서비스 봇(@telllink_bot)·알림 봇으로는 절대 보내지 않는다.
 * 보내는 곳은 공지 채널 한 곳뿐.
 */
@Injectable()
export class ChannelPostService {
  private readonly logger = new Logger(ChannelPostService.name);

  constructor(private readonly config: ConfigService) {}

  private token(): string | null {
    const token = (
      this.config.get<string>('CHANNEL_POST_BOT_TOKEN') ?? ''
    ).trim();
    if (!token) return null;
    const forbidden = [
      (this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '').trim(),
      (this.config.get<string>('ALERT_BOT_TOKEN') ?? '').trim(),
    ].filter(Boolean);
    if (forbidden.includes(token)) return null; // 서비스 봇·알림 봇 토큰이면 쓰지 않는다
    return token;
  }

  private async api<T>(
    method: string,
    body: FormData | Record<string, unknown>,
  ) {
    const token = this.token();
    if (!token) throw new BadRequestException('글쓰기 봇 토큰이 아직 없어요.');
    const init: RequestInit =
      body instanceof FormData
        ? { method: 'POST', body }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          };
    const send = () =>
      fetch(`https://api.telegram.org/bot${token}/${method}`, {
        ...init,
        signal: AbortSignal.timeout(30_000),
      });
    let res: Response;
    try {
      res = await send();
    } catch (error) {
      // 오래 쉰 뒤 첫 연결이 끊겨 "fetch failed" 가 나곤 한다 (12/20).
      // 읽기만 하는 확인(get…)은 한 번 더 해 본다. 글 올리기는 두 번 올라갈 수 있어 다시 하지 않는다.
      if (!method.startsWith('get')) throw error;
      res = await send();
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: T;
    } | null;
    if (!data?.ok)
      throw new BadRequestException(
        `텔레그램이 거절했어요: ${data?.description ?? `http ${res.status}`}`,
      );
    return data.result as T;
  }

  /** 어드민 표시: 봇이 준비됐는지, 채널에서 글을 올릴 수 있는지 */
  async status() {
    if (!this.token())
      return {
        ready: false,
        reason: 'no-token',
        channel: NOTICE_CHANNEL_USERNAME,
      };
    try {
      const me = await this.api<{ id: number; username?: string }>('getMe', {});
      const member = await this.api<{
        status?: string;
        can_post_messages?: boolean;
        can_pin_messages?: boolean;
        can_edit_messages?: boolean;
      }>('getChatMember', {
        chat_id: `@${NOTICE_CHANNEL_USERNAME}`,
        user_id: me.id,
      });
      const canPost =
        member.status === 'creator' ||
        (member.status === 'administrator' &&
          member.can_post_messages !== false);
      return {
        ready: canPost,
        reason: canPost ? null : 'not-admin',
        bot: me.username ?? null,
        canPin: Boolean(member.can_pin_messages || member.can_edit_messages),
        channel: NOTICE_CHANNEL_USERNAME,
      };
    } catch (error) {
      return {
        ready: false,
        reason: error instanceof Error ? error.message : String(error),
        channel: NOTICE_CHANNEL_USERNAME,
      };
    }
  }

  async post(input: {
    text: string;
    buttons: ChannelPostButton[];
    pin: boolean;
    photo?: { buffer: Buffer; mimetype: string } | null;
  }) {
    const text = (input.text ?? '').replace(/\r/g, '').trim();
    const buttons = (input.buttons ?? [])
      .map((b) => ({
        text: String(b?.text ?? '')
          .trim()
          .slice(0, 40),
        url: String(b?.url ?? '').trim(),
      }))
      .filter((b) => b.text && b.url)
      .slice(0, 4);
    for (const b of buttons)
      if (!/^https:\/\/(t\.me|telegram\.me)\//i.test(b.url))
        throw new BadRequestException(
          '버튼 링크는 https://t.me/… 주소만 넣을 수 있어요.',
        );
    if (!text && !input.photo)
      throw new BadRequestException('사진이나 글을 넣어 주세요.');
    if (input.photo && text.length > 1024)
      throw new BadRequestException('사진과 함께 올리는 글은 1,024자까지예요.');
    if (text.length > 4096)
      throw new BadRequestException('글은 4,096자까지예요.');
    const markup = buttons.length
      ? { inline_keyboard: buttons.map((b) => [{ text: b.text, url: b.url }]) }
      : undefined;
    const chatId = `@${NOTICE_CHANNEL_USERNAME}`;
    let sent: { message_id: number };
    if (input.photo) {
      const form = new FormData();
      form.append('chat_id', chatId);
      if (text) form.append('caption', text);
      if (markup) form.append('reply_markup', JSON.stringify(markup));
      form.append(
        'photo',
        new Blob([new Uint8Array(input.photo.buffer)], {
          type: input.photo.mimetype,
        }),
        'photo.jpg',
      );
      sent = await this.api('sendPhoto', form);
    } else {
      sent = await this.api('sendMessage', {
        chat_id: chatId,
        text,
        ...(markup ? { reply_markup: markup } : {}),
        link_preview_options: { is_disabled: true },
      });
    }
    let pinned = false;
    if (input.pin) {
      try {
        await this.api('pinChatMessage', {
          chat_id: chatId,
          message_id: sent.message_id,
          disable_notification: true,
        });
        pinned = true;
      } catch (error) {
        this.logger.warn(`고정 실패: ${String(error)}`);
      }
    }
    return {
      ok: true,
      pinned,
      link: `https://t.me/${NOTICE_CHANNEL_USERNAME}/${sent.message_id}`,
    };
  }
}
