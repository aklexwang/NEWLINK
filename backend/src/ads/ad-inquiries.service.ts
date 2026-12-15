import { randomUUID } from 'crypto';
import {
  Optional,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { AdInquiry } from './ad-inquiry.entity';
import { AlertBotService } from '../alert-bot/alert-bot.service';

/** 제휴 종류 (회원 화면엔 "광고" 대신 "제휴", 12/13) */
export const AD_INQUIRY_PRODUCTS = [
  '홈 배너',
  '카테고리 배너',
  '카테고리 상위 노출',
  '한 줄 문구',
  '기타 제휴',
] as const;

/** 처리 상태: 새 문의 → 연락함 → 협의 중 → 계약 완료 / 보류 / 종료 */
export const AD_INQUIRY_STATUSES = [
  'new',
  'contacted',
  'negotiating',
  'contracted',
  'hold',
  'closed',
] as const;
const DAILY_MAX = 5;

function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return [...raw.replace(/\r/g, '').trim()].slice(0, max).join('');
}

@Injectable()
export class AdInquiriesService {
  constructor(
    @InjectRepository(AdInquiry)
    private readonly repo: Repository<AdInquiry>,
    @Optional() private readonly alert?: AlertBotService,
  ) {}

  async create(user: TelegramUser, body: Record<string, unknown>) {
    const products = Array.isArray(body.products)
      ? [
          ...new Set(
            body.products.filter(
              (p): p is string =>
                typeof p === 'string' &&
                (AD_INQUIRY_PRODUCTS as readonly string[]).includes(p),
            ),
          ),
        ]
      : [];
    const contact = clean(body.contact, 100).replace(/\s+/g, ' ');
    const message = clean(body.message, 1000);
    const channelLink = clean(body.channelLink, 512) || null;
    if (products.length === 0)
      throw new BadRequestException('제휴 종류를 하나 이상 골라 주세요.');
    if (!contact)
      throw new BadRequestException('연락받을 텔레그램 아이디를 적어 주세요.');
    if (message.length < 2)
      throw new BadRequestException('문의 내용을 적어 주세요.');
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.repo.count({
      where: { telegramId: String(user.id), createdAt: MoreThan(since) },
    });
    if (recent >= DAILY_MAX)
      throw new HttpException(
        '하루에 5번까지 문의할 수 있어요. 내일 다시 남겨 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
    const row = this.repo.create({
      id: randomUUID(),
      telegramId: String(user.id),
      username: user.username ?? null,
      displayName: name ? name.slice(0, 120) : null,
      products: JSON.stringify(products),
      channelLink,
      contact,
      message,
      status: 'new',
    });
    await this.repo.save(row);
    // 12/15 사장님 요청: 제휴문의도 알림 봇으로 @Kplay33 에게 바로 알림 (회원 알림과 같은 봇, 다른 곳엔 안 보냄)
    void this.alert
      ?.send(
        [
          '🤝 새 제휴문의',
          `· 회원: ${name || '이름 없음'}${row.username ? ` (@${row.username})` : ''} · ID ${row.telegramId}`,
          `· 종류: ${products.join(', ')}`,
          `· 연락처: ${contact}`,
          channelLink ? `· 제휴할 곳: ${channelLink}` : null,
          `· 내용: ${message.slice(0, 500)}`,
          '어드민 [제휴문의]에서 확인하세요.',
        ]
          .filter(Boolean)
          .join('\n'),
      )
      .catch(() => undefined);
    return { ok: true };
  }

  async listAdmin() {
    const rows = await this.repo.find({
      order: { createdAt: 'DESC' },
      take: 300,
    });
    return rows.map((r) => ({
      ...r,
      products: (() => {
        try {
          return JSON.parse(r.products) as string[];
        } catch {
          return [];
        }
      })(),
    }));
  }

  async update(id: string, body: { status?: unknown; memo?: unknown }) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException();
    if (
      typeof body.status === 'string' &&
      (AD_INQUIRY_STATUSES as readonly string[]).includes(body.status)
    )
      row.status = body.status;
    if (typeof body.memo === 'string')
      row.adminMemo = [...body.memo.trim()].slice(0, 1000).join('') || null;
    await this.repo.save(row);
    return { ok: true, status: row.status, memo: row.adminMemo };
  }

  async remove(id: string) {
    await this.repo.delete({ id });
    return { ok: true };
  }
}
