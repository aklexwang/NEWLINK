import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChannelImportCandidate } from '../auto-manage/channel-import-candidate.entity';
import { Channel, ChannelStatus, LinkType } from '../channels/channel.entity';
import { extractTelegramUsernameFromLink } from '../channels/telegram-username';
import { DiscoveredUsername } from './discovered-username.entity';
import { MtprotoCollectorService } from './mtproto-collector.service';

export const DISCOVERY_SOURCE_RECOMMEND = 'recommend';
/** 하루에 "비슷한 채널"을 물어볼 우리 채널 수 */
const SOURCES_PER_DAY = 20;
/** 상위 몇 개 채널을 날마다 돌아가며 쓸지 (20개씩 → 약 30일에 한 바퀴) */
const ROTATION_POOL = 600;
const GAP_MS = 2500;

type RunResult = {
  at: string;
  asked: number;
  found: number;
  queued: number;
  skipped: number;
  sources: string[];
};

/**
 * 텔레그램 "비슷한 채널 추천"으로 새 방 찾기 (12/16 사장님 요청 — 텔레그램 News "For You" 와 같은 원리).
 * 점수 높은 국내 채널을 날마다 20개씩 돌아가며 "비슷한 채널"을 읽고,
 * 처음 보는 공개 방이면 발견 대기열(queued)에 넣는다 → 이후 기존 발견 검사·분류·노출 판정을 그대로 거친다.
 * 수집 계정은 읽기만 (가입·메시지 없음), 아이디 찾기 한도도 쓰지 않는다(저장된 접근 정보가 있는 채널만).
 */
@Injectable()
export class RecommendDiscoveryService {
  private readonly logger = new Logger(RecommendDiscoveryService.name);
  private running = false;
  private last: RunResult | null = null;
  private totalQueued = 0;

  constructor(
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    @InjectRepository(ChannelImportCandidate)
    private readonly candidates: Repository<ChannelImportCandidate>,
    @InjectRepository(DiscoveredUsername)
    private readonly discovered: Repository<DiscoveredUsername>,
    private readonly mtproto: MtprotoCollectorService,
  ) {}

  status() {
    return {
      running: this.running,
      last: this.last,
      totalQueuedSinceStart: this.totalQueued,
    };
  }

  /** 매일 KST 11:40 (새벽 full·3시간 light 와 겹치지 않는 시간) */
  @Cron('40 11 * * *', { timeZone: 'Asia/Seoul' })
  async cron() {
    if (process.env.STATS_CRON_ENABLED === 'false') return;
    await this.run();
  }

  async run(): Promise<RunResult | null> {
    if (this.running || process.env.NODE_ENV === 'test') return null;
    if (!this.mtproto.canUseMtproto()) return null;
    this.running = true;
    const out: RunResult = {
      at: new Date().toISOString(),
      asked: 0,
      found: 0,
      queued: 0,
      skipped: 0,
      sources: [],
    };
    try {
      const pool = await this.channels
        .createQueryBuilder('c')
        .addSelect('c.telegramAccessHash')
        .where('c.status = :st', { st: ChannelStatus.ACTIVE })
        .andWhere('c.linkType = :lt', { lt: LinkType.CHANNEL })
        .andWhere("c.language <> 'foreign'")
        .andWhere('c.telegramChatId IS NOT NULL')
        .andWhere('c.telegramAccessHash IS NOT NULL')
        .andWhere('c.telegramAccessAccount IS NOT NULL')
        .andWhere('c.score IS NOT NULL')
        .orderBy('c.score', 'DESC')
        .addOrderBy('c.id', 'ASC')
        .take(ROTATION_POOL)
        .getMany();
      if (pool.length === 0) return out;
      // 날짜로 돌아가며 (저장 없이도 매일 다른 20개)
      const day = Math.floor((Date.now() + 9 * 3_600_000) / 86_400_000);
      const start = (day * SOURCES_PER_DAY) % pool.length;
      const picks = Array.from(
        { length: Math.min(SOURCES_PER_DAY, pool.length) },
        (_, i) => pool[(start + i) % pool.length],
      );
      const known = await this.knownUsernames();
      for (const ch of picks) {
        const hits = await this.mtproto.channelRecommendations({
          telegramChatId: ch.telegramChatId ?? null,
          telegramAccessHash: ch.telegramAccessHash ?? null,
          telegramAccessAccount: ch.telegramAccessAccount ?? null,
        });
        if (hits == null) {
          out.skipped += 1;
          continue;
        }
        out.asked += 1;
        out.sources.push(ch.title?.slice(0, 30) ?? ch.id);
        for (const hit of hits) {
          out.found += 1;
          const u = hit.username.toLowerCase();
          if (known.has(u)) continue;
          known.add(u);
          const inserted = await this.enqueue(u);
          if (inserted) out.queued += 1;
        }
        await new Promise((r) => setTimeout(r, GAP_MS));
      }
      this.totalQueued += out.queued;
      this.logger.log(
        `비슷한 채널 추천: 물어본 채널 ${out.asked} · 추천 ${out.found} · 새 후보 ${out.queued} · 건너뜀 ${out.skipped}`,
      );
      return out;
    } catch (error) {
      this.logger.warn(`비슷한 채널 추천 실패: ${String(error)}`);
      return out;
    } finally {
      this.last = out;
      this.running = false;
    }
  }

  private async enqueue(username: string): Promise<boolean> {
    const existing = await this.discovered.findOne({ where: { username } });
    if (existing) return false;
    await this.discovered.insert({
      username,
      result: 'queued',
      checkedAt: new Date(),
      mentionCount: 0,
      source: DISCOVERY_SOURCE_RECOMMEND,
    });
    return true;
  }

  private async knownUsernames(): Promise<Set<string>> {
    const known = new Set<string>();
    const rows = await this.channels.find({ select: ['username', 'link'] });
    for (const ch of rows) {
      const a = ch.username?.replace(/^@/, '').trim().toLowerCase();
      if (a) known.add(a);
      const b = extractTelegramUsernameFromLink(ch.link);
      if (b) known.add(b);
    }
    for (const c of await this.candidates.find({ select: ['link'] })) {
      const u = extractTelegramUsernameFromLink(c.link);
      if (u) known.add(u);
    }
    for (const d of await this.discovered.find({ select: ['username'] }))
      known.add(d.username.toLowerCase());
    return known;
  }
}
