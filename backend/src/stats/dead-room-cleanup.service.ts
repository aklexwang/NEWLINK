import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { DeletedRoom } from './deleted-room.entity';
import { ChannelCollectorService } from './channel-collector.service';
import {
  MEMBER_PAGE_REASON,
  describeAdminMemberVisibility,
} from './public-list-visibility.logic';

/** 지운 방 기록 (되살릴 때 참고용: 제목·링크·카테고리). 최근 3000건 */
const LOG_MAX = 3000;
/** 자동 삭제: 초대 만료가 이만큼 계속된 방만 (중간에 링크가 살아나면 만료 표시가 지워짐) */
const INVITE_DEAD_MIN_MS = 2 * 24 * 60 * 60 * 1000;
const PER_RUN = 300;
/** 텔레그램 공식 계정·서비스 (채널 목록에 올릴 대상이 아님) */
const OFFICIAL_USERNAMES = new Set([
  'wallet',
  'durov',
  'botfather',
  'telegramtips',
  'tginfo',
  'tgbeta',
  'premium',
  'stars',
  'gif',
  'pic',
  'vid',
  'bing',
  'wiki',
  'imdb',
  'bold',
  'vote',
  'like',
  'sticker',
  'stickers',
  'username',
  'fragment',
  'contest',
  'designers',
  'telegraph',
  'notoscam',
  'spambot',
  'verify',
  'test',
  'tondev',
  'toncoin',
  'previews',
  'webpagebot',
  'jobs',
  'tglocalization',
  'telegramru',
  'telegramkr',
]);
/** 텔레그램 기본 페이지 제목 = 실제 방 정보를 한 번도 못 읽은 것 */
const PLACEHOLDER_TITLE =
  /^(telegram\s*:?\s*contact\b|contact\s+@|view\s+@|launch\s+@|telegram\s*:?\s*join group chat|텔레그램\s*[–—-]\s*새로운\s*메시징|telegram\s*[–—-]\s*a new era of messaging)/i;

/** 기본 정리 대상 말고, 처음부터 방이 아닌 것: 개인 대화방·봇·공식 계정·주소 없음 */
export const JUNK_REASON = '개인·공식 계정 / 주소 없음';

function junkReason(c: Channel): string | null {
  const username = (
    c.username ??
    /t\.me\/([A-Za-z0-9_]+)/i.exec(c.link ?? '')?.[1] ??
    ''
  ).toLowerCase();
  if (username && OFFICIAL_USERNAMES.has(username)) return JUNK_REASON;
  // 수집했더니 채널·그룹이 아니었던 것 (개인 대화방 'Send Message'·봇·빈 주소) — 한 번도 못 읽은 것 포함
  if (c.collectStatus === 'invalid') return JUNK_REASON;
  // 제목이 텔레그램 기본 문구 그대로이고 한 번도 수집 못 함
  if (!c.firstObservedAt && PLACEHOLDER_TITLE.test((c.title ?? '').trim()))
    return JUNK_REASON;
  // 링크에 아이디도 초대 코드도 없어 어디인지 모르는 것
  if (!c.firstObservedAt && c.collectError === 'collect:no_username')
    return JUNK_REASON;
  return null;
}

/** 자동 정리 대상: 초대 만료 · 주소 사라짐(채널·그룹 아님) · 사라진 채널 */
const DEFAULT_REASONS: string[] = [
  MEMBER_PAGE_REASON.inviteExpired,
  MEMBER_PAGE_REASON.notChannel,
  MEMBER_PAGE_REASON.gone,
  JUNK_REASON,
];
const RECHECK_GAP_MS = 2_000;

type DeletedEntry = {
  at: string;
  title: string;
  link: string;
  category: string;
  reason: string;
  memberCount: number | null;
};

/**
 * 들어갈 수 없는 방 정리 (사장님 지시 2026-12-09):
 * - 초대 만료: 초대링크가 만료돼 회원에게 숨겨진 방
 * - 채널·그룹 아님: 방이 삭제됐거나 @주소를 바꿔 그 주소에 아무것도 없는 방
 * 3시간마다 지운다. 단, 광고 중인 방·운영자 인증된 방은 지우지 않는다.
 * 자동 삭제는 안전하게: 초대 만료는 2일 넘게 계속된 것만, 주소 사라짐은 지우기 직전에 t.me 를 한 번 더 확인.
 */
@Injectable()
export class DeadRoomCleanupService {
  private readonly logger = new Logger(DeadRoomCleanupService.name);
  private running = false;

  constructor(
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    private readonly collector: ChannelCollectorService,
    @Optional()
    @InjectRepository(DeletedRoom)
    private readonly log?: Repository<DeletedRoom>,
  ) {}

  // 3시간마다 (새벽 5시 20분 포함)
  @Cron('20 2,5,8,11,14,17,20,23 * * *', { timeZone: 'Asia/Seoul' })
  async nightly(): Promise<void> {
    await this.purge({ manual: false }).catch((e: unknown) =>
      this.logger.warn(
        `죽은 방 정리 실패: ${e instanceof Error ? e.message : String(e)}`,
      ),
    );
  }

  /** 지울 후보 (회원에게 숨겨진 방 중 이유가 초대 만료 / 채널·그룹 아님) */
  async candidates(
    reasons: string[] = DEFAULT_REASONS,
  ): Promise<{ channel: Channel; reason: string; skip: string | null }[]> {
    const qb = this.channels
      .createQueryBuilder('c')
      .where('c.status = :st', { st: ChannelStatus.ACTIVE });
    // 외국어는 수집 상태와 상관없어서 전체를 본다. 나머지는 해당 수집 상태만
    if (
      !reasons.includes(MEMBER_PAGE_REASON.foreign) &&
      !reasons.includes(JUNK_REASON)
    )
      qb.andWhere(
        new Brackets((w) =>
          w
            .where("c.collect_status IN ('invalid', 'invite_expired', 'gone')")
            .orWhere('c.invite_dead_at IS NOT NULL'),
        ),
      );
    const rows = await qb.getMany();
    const out: { channel: Channel; reason: string; skip: string | null }[] = [];
    const now = Date.now();
    for (const c of rows) {
      const vis = describeAdminMemberVisibility(c);
      const junk = reasons.includes(JUNK_REASON) ? junkReason(c) : null;
      // 초대 만료 등: 회원에게 숨겨진 방만. 공식·개인 계정은 보이고 있어도 지운다
      const reason = junk ?? (vis.visible ? null : vis.reasonKey);
      if (!reason || !reasons.includes(reason)) continue;
      const promoted =
        c.isPromoted &&
        (!c.promotedUntil || new Date(c.promotedUntil).getTime() > now);
      // 12/16: 사장님이 홈 피드에 고른 방은 절대 자동으로 지우지 않는다
      const skip = c.feedPicked
        ? '홈 피드 고른 방'
        : promoted
          ? '광고 중'
          : c.isVerified
            ? '운영자 인증'
            : null;
      out.push({ channel: c, reason, skip });
    }
    return out;
  }

  /**
   * manual: 어드민에서 사장님이 바로 지우라고 한 경우 (후보 전부, 다시 확인 없이)
   * 자동: 초대 만료 2일 이상 + 주소 사라짐은 t.me 다시 확인 후
   */
  async purge(opts: { manual: boolean; dryRun?: boolean; reasons?: string[] }) {
    if (this.running)
      return { running: true, deleted: 0, skipped: 0, items: [] };
    this.running = true;
    try {
      const list = await this.candidates(opts.reasons ?? DEFAULT_REASONS);
      const now = Date.now();
      const deleted: DeletedEntry[] = [];
      const skipped: { title: string; link: string; why: string }[] = [];
      for (const { channel: c, reason, skip } of list) {
        if (deleted.length >= PER_RUN) break;
        if (skip) {
          skipped.push({ title: c.title, link: c.link, why: skip });
          continue;
        }
        if (!opts.manual) {
          if (reason === JUNK_REASON) {
            const username = (c.username ?? '').toLowerCase();
            const sure =
              OFFICIAL_USERNAMES.has(username) ||
              c.collectError === 'collect:no_username' ||
              /^\s*$/.test(c.link ?? '');
            if (!sure) {
              const gone = await this.collector.isAccountPageGone(c.link);
              await new Promise((r) => setTimeout(r, RECHECK_GAP_MS));
              if (gone !== true) continue;
            }
          } else if (reason === MEMBER_PAGE_REASON.gone) {
            // 사라진 채널: 텔레그램이 "그런 채팅 없음"이라고 답한 방 → 바로 지운다
          } else if (reason === MEMBER_PAGE_REASON.inviteExpired) {
            const deadAt = c.inviteDeadAt
              ? new Date(c.inviteDeadAt).getTime()
              : now;
            if (now - deadAt < INVITE_DEAD_MIN_MS) continue;
          } else {
            const gone = await this.collector.isAccountPageGone(c.link);
            await new Promise((r) => setTimeout(r, RECHECK_GAP_MS));
            if (gone !== true) continue;
          }
        }
        deleted.push({
          at: new Date().toISOString(),
          title: c.title,
          link: c.link,
          category: c.category,
          reason,
          memberCount: c.memberCount ?? null,
        });
        if (!opts.dryRun) {
          try {
            await this.channels.remove(c);
          } catch (e) {
            deleted.pop();
            skipped.push({
              title: c.title,
              link: c.link,
              why: `삭제 실패: ${e instanceof Error ? e.message : String(e)}`.slice(
                0,
                120,
              ),
            });
          }
        }
      }
      if (!opts.dryRun && deleted.length) {
        await this.appendLog(deleted);
        this.logger.log(
          `들어갈 수 없는 방 ${deleted.length}개 삭제 (${opts.manual ? '어드민' : '자동'})`,
        );
      }
      return {
        running: false,
        deleted: deleted.length,
        skipped: skipped.length,
        byReason: deleted.reduce<Record<string, number>>((m, d) => {
          m[d.reason] = (m[d.reason] ?? 0) + 1;
          return m;
        }, {}),
        items: deleted.slice(0, 50),
        skippedItems: skipped.slice(0, 50),
      };
    } finally {
      this.running = false;
    }
  }

  async deletedLog(): Promise<DeletedEntry[]> {
    const rows =
      (await this.log
        ?.find({ order: { deletedAt: 'DESC' }, take: LOG_MAX })
        .catch(() => [])) ?? [];
    return rows.map((r) => ({
      at: new Date(r.deletedAt).toISOString(),
      title: r.title,
      link: r.link,
      category: r.category ?? '',
      reason: r.reason,
      memberCount: r.memberCount,
    }));
  }

  /** 지운 방 기록 (예전엔 app_settings 500자 칸에 넣다가 넘쳐서 기록이 안 남았음 → 표로 옮김, 12/9) */
  private async appendLog(entries: DeletedEntry[]) {
    if (!this.log) return;
    try {
      await this.log.insert(
        entries.map((e) => ({
          deletedAt: new Date(e.at),
          title: (e.title ?? '').slice(0, 255),
          link: (e.link ?? '').slice(0, 500),
          category: e.category ? e.category.slice(0, 100) : null,
          reason: e.reason.slice(0, 100),
          memberCount: e.memberCount,
        })),
      );
    } catch (e) {
      this.logger.warn(
        `삭제 기록 저장 실패: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
