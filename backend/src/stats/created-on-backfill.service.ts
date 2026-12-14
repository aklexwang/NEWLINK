import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { MtprotoCollectorService } from './mtproto-collector.service';
import { createPreviewTelegramFetcher } from './public-telegram-fetch.logic';
import { extractTelegramUsernameFromLink } from '../channels/telegram-username';
import { firstPostCreatedOn } from './created-on.logic';

const BATCH = 50;
const GAP_MS = 2500;
/** 조회(Resolve) 한도 중 이만큼은 정식 수집용으로 남긴다 */
const RESOLVE_RESERVE = 80;
const RETRY_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * 개설일 채우기 (12/14 사장님 요청: 개설일이 안 나오는 방이 많음).
 * 공개 웹으로 수집한 방은 개설일을 모른다 → 수집 계정으로 방 정보만 한 번씩 읽어 채운다.
 * 홈 피드에 고른 방 → 회원 많은 방 순서로, 20분마다 조금씩.
 */
@Injectable()
export class CreatedOnBackfillService {
  private readonly logger = new Logger(CreatedOnBackfillService.name);
  private running = false;
  private readonly tried = new Map<string, number>();
  private lastError: string | null = null;
  private lastCandidates = 0;
  private lastResult: Record<string, number> | null = null;
  private lastRunAt: string | null = null;
  private readonly fetcher = createPreviewTelegramFetcher();

  constructor(
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    private readonly mtproto: MtprotoCollectorService,
  ) {}

  @Cron('3,23,43 * * * *')
  async run(): Promise<{
    ok: number;
    none: number;
    skipped: number;
    failed: number;
  }> {
    const out = { ok: 0, none: 0, skipped: 0, failed: 0 };
    if (this.running || process.env.NODE_ENV === 'test') return out;
    this.running = true;
    try {
      const rows = await this.channels
        .createQueryBuilder('c')
        .select([
          'c.id',
          'c.username',
          'c.link',
          'c.linkType',
          'c.feedPicked',
          'c.memberCount',
        ])
        .where('c.status = :st', { st: ChannelStatus.ACTIVE })
        .andWhere('c.createdOn IS NULL')
        .orderBy('c.feedPicked', 'DESC')
        .addOrderBy('c.memberCount', 'DESC', 'NULLS LAST')
        .take(4000)
        .getMany();
      this.lastCandidates = rows.length;
      let done = 0;
      for (const c of rows) {
        if (done >= BATCH) break;
        const last = this.tried.get(c.id);
        if (last && Date.now() - last < RETRY_AFTER_MS) continue;
        const r = await this.fillOne(c);
        out[r] += 1;
        if (r === 'skipped') {
          // 공개 아이디도 없고 수집 계정 한도도 없는 방: 이번 차례는 넘기고 다음 날 다시
          this.tried.set(c.id, Date.now() - RETRY_AFTER_MS + 24 * 60 * 60 * 1000);
          continue;
        }
        this.tried.set(c.id, Date.now());
        done += 1;
        await new Promise((res) => setTimeout(res, GAP_MS));
      }
      if (done > 0)
        this.logger.log(
          `개설일 채우기: 채움 ${out.ok} · 없음 ${out.none} · 실패 ${out.failed} · 건너뜀 ${out.skipped}`,
        );
      this.lastError = null;
    } catch (error) {
      this.lastError = String(error).slice(0, 300);
      this.logger.warn(`개설일 채우기 실패: ${String(error)}`);
    } finally {
      this.running = false;
      this.lastResult = { ...out };
      this.lastRunAt = new Date().toISOString();
    }
    return out;
  }

  /** 공개 방: 1번 글 날짜(공개 웹) → 안 되면 수집 계정(저장된 접근 정보·조회 한도 안에서) */
  private async fillOne(
    c: Channel,
  ): Promise<'ok' | 'none' | 'skipped' | 'failed'> {
    const u = (
      c.username?.replace(/^@/, '') ??
      extractTelegramUsernameFromLink(c.link ?? '') ??
      ''
    ).trim();
    let webTried = false;
    if (/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(u)) {
      const res = await this.fetcher
        .fetchHtml(`https://t.me/${encodeURIComponent(u)}/1?embed=1`)
        .catch(() => null);
      if (res?.html && res.status < 400) {
        webTried = true;
        const at = firstPostCreatedOn(res.html);
        if (at) {
          await this.channels.update(c.id, { createdOn: at });
          this.viaWeb += 1;
          return 'ok';
        }
      } else if (res?.status === 429) {
        return 'skipped';
      }
    }
    const r = await this.mtproto.fillCreatedOn(c, RESOLVE_RESERVE);
    if (r === 'ok') this.viaMtproto += 1;
    // 공개 웹으로 확인했는데 1번 글이 지워진 방: 수집 계정 한도가 없으면 며칠 뒤 다시 (매번 다시 묻지 않게)
    if (r === 'skipped' && webTried) return 'none';
    return r;
  }

  private viaWeb = 0;
  private viaMtproto = 0;

  async counts() {
    const missing = await this.channels.count({
      where: { status: ChannelStatus.ACTIVE, createdOn: IsNull() },
    });
    const total = await this.channels.count({
      where: { status: ChannelStatus.ACTIVE },
    });
    return {
      total,
      missing,
      filled: total - missing,
      running: this.running,
      lastRunAt: this.lastRunAt,
      lastResult: this.lastResult,
      lastCandidates: this.lastCandidates,
      lastError: this.lastError,
      failReasons: this.mtproto.fillErrors,
      filledViaWeb: this.viaWeb,
      filledViaMtproto: this.viaMtproto,
    };
  }
}
