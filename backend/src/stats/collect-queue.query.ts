import { FAST_COLLECT_CATEGORIES } from './collect-queue.logic';
import { Repository } from 'typeorm';
import { Channel, ChannelStatus, LinkType } from '../channels/channel.entity';
import { INVITE_EXPIRED_RECHECK_MS } from './collect-fetch';

/** 큐에서 대상을 뽑을 때 읽는 칸. 소개글·제목 같은 큰 칸은 읽지 않는다 (collectOne 이 id 로 전체 행을 다시 읽는다) */
export const COLLECT_QUEUE_COLUMNS = [
  'id',
  'link',
  'username',
  'linkType',
  'collectStatus',
  'memberCount',
  'lastCollectedAt',
  'nextCollectAt',
  'category',
] as const satisfies ReadonlyArray<keyof Channel>;

/** 한 회차에 뽑는 최대 채널 수. 시간 예산이 끝나면 남은 것은 다음 회차에 그대로 대상이다 */
export const COLLECT_QUEUE_LIMIT_DEFAULT = 5000;

export function collectQueueLimit(raw?: string | null): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return COLLECT_QUEUE_LIMIT_DEFAULT;
}

/**
 * 지금 수집할 차례인 채널을 뽑는다. light·full 공통.
 * - 대상: 공개(active) 채널 중 next_collect_at 이 NULL 이거나 지금 이전
 * - 병합(merged)은 제외, 만료된 초대 링크는 마지막 확인 뒤 7일 동안 제외
 * - 순서: NULL(새로 들어왔거나 아직 한 번도 일정이 없는 채널) 먼저, 그다음 예정 시각이 빠른 순.
 *   NULL 끼리·같은 시각은 마지막 수집이 오래된(없는) 순. NULL 정렬 위치가 DB 마다 달라 CASE 로 고정한다.
 * - light: 채널(그룹 제외)이고 초대 링크가 아닌 것만. 공개 username 확인은 호출한 쪽이 마저 한다.
 */
export async function selectDueChannels(
  repository: Repository<Channel>,
  options: { now?: Date; limit?: number; light?: boolean } = {},
): Promise<Channel[]> {
  const now = options.now ?? new Date();
  const limit = options.limit ?? COLLECT_QUEUE_LIMIT_DEFAULT;
  const inviteCutoff = new Date(now.getTime() - INVITE_EXPIRED_RECHECK_MS);

  const qb = repository
    .createQueryBuilder('c')
    .select(COLLECT_QUEUE_COLUMNS.map((column) => `c.${column}`))
    .where('c.status = :active', { active: ChannelStatus.ACTIVE })
    .andWhere('(c.collectStatus IS NULL OR c.collectStatus <> :merged)', {
      merged: 'merged',
    })
    .andWhere(
      '(c.collectStatus IS NULL OR c.collectStatus <> :inviteExpired OR c.lastCollectedAt IS NULL OR c.lastCollectedAt <= :inviteCutoff)',
      { inviteExpired: 'invite_expired', inviteCutoff },
    )
    .andWhere('(c.nextCollectAt IS NULL OR c.nextCollectAt <= :now)', { now });

  if (options.light) {
    qb.andWhere('c.linkType = :channelType', { channelType: LinkType.CHANNEL })
      .andWhere('c.link NOT LIKE :invitePlus', { invitePlus: '%/+%' })
      .andWhere('c.link NOT LIKE :inviteJoinchat', {
        inviteJoinchat: '%/joinchat/%',
      });
  }

  // 12/18 사장님 결정: 박제방은 줄 맨 앞 (수집 시각이 지난 박제방을 먼저 — 읽는 횟수는 그대로, 순서만)
  qb.orderBy(
    '(CASE WHEN c.category IN (:...fastCats) THEN 0 ELSE 1 END)',
    'ASC',
  ).setParameter('fastCats', Object.keys(FAST_COLLECT_CATEGORIES));

  if (!options.light) {
    // 새벽 full: MTProto 로만 글을 읽을 수 있는데 아직 접근 정보(access hash)가 없는
    // "값나가는 미읽음 방"을 맨 앞에. 포함 대상:
    //  - 미리보기 막힌 공개 채널(preview:disabled·no_posts) → 아이디 조회+글 읽기
    //  - 비공개(invite_only) 방 → 가입/엿보기로 글 읽기
    // 한정된 하루 조회·가입 한도를 이 방들이 먼저 쓰고, 그 안에서 회원 많은 방(값나가는)부터.
    const unreadValuable =
      "((c.collectError IN ('preview:disabled', 'preview:no_posts') OR c.collectStatus = 'invite_only') AND c.telegramAccessHash IS NULL)";
    qb.addOrderBy(`(CASE WHEN ${unreadValuable} THEN 0 ELSE 1 END)`, 'ASC')
      // 위 우선군 안에서만 회원 많은 순(큰 음수가 먼저). 우선군 밖은 0 으로 묶여 기존 순서 유지.
      .addOrderBy(
        `(CASE WHEN ${unreadValuable} THEN -COALESCE(c.memberCount, 0) ELSE 0 END)`,
        'ASC',
      )
      .addOrderBy(
        '(CASE WHEN c.nextCollectAt IS NULL THEN 0 ELSE 1 END)',
        'ASC',
      );
  } else {
    qb.addOrderBy(
      '(CASE WHEN c.nextCollectAt IS NULL THEN 0 ELSE 1 END)',
      'ASC',
    );
  }

  return qb
    .addOrderBy('c.nextCollectAt', 'ASC')
    .addOrderBy(
      '(CASE WHEN c.lastCollectedAt IS NULL THEN 0 ELSE 1 END)',
      'ASC',
    )
    .addOrderBy('c.lastCollectedAt', 'ASC')
    .addOrderBy('c.id', 'ASC')
    .limit(limit)
    .getMany();
}

/** 홈 피드에 고른 방: light 회차(3시간)마다 다시 읽는다 (피드 최신 글이 밀리지 않게) */
export const FEED_PICKED_REFRESH_MS = 150 * 60 * 1000;
export const FEED_PICKED_REFRESH_MAX = 40;

export async function selectDueFeedPicked(
  repository: Repository<Channel>,
  now: Date = new Date(),
  limit = FEED_PICKED_REFRESH_MAX,
): Promise<Channel[]> {
  const cutoff = new Date(now.getTime() - FEED_PICKED_REFRESH_MS);
  return repository
    .createQueryBuilder('c')
    .select(COLLECT_QUEUE_COLUMNS.map((column) => `c.${column}`))
    .where('c.status = :active', { active: ChannelStatus.ACTIVE })
    .andWhere('c.feedPicked = :picked', { picked: true })
    .andWhere(
      '(c.collectStatus IS NULL OR c.collectStatus NOT IN (:...skip))',
      { skip: ['merged', 'invalid', 'gone', 'invite_expired'] },
    )
    .andWhere('(c.lastCollectedAt IS NULL OR c.lastCollectedAt <= :cutoff)', {
      cutoff,
    })
    .orderBy('(CASE WHEN c.lastCollectedAt IS NULL THEN 0 ELSE 1 END)', 'ASC')
    .addOrderBy('c.lastCollectedAt', 'ASC')
    .limit(limit)
    .getMany();
}

/** light 회차마다 먼저 첫 수집해 주는 새 그룹·초대방 최대 수 (MTProto 한도 보호) */
export const LIGHT_FIRST_COLLECT_MAX_DEFAULT = 60;
const FIRST_COLLECT_RETRY_MS = 12 * 60 * 60 * 1000;

export function lightFirstCollectMax(raw?: string | null): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  return LIGHT_FIRST_COLLECT_MAX_DEFAULT;
}

/**
 * light 가 못 읽는 방(그룹·초대 링크) 중 한 번도 수집 안 된 것.
 * 첫 수집 전에는 회원 페이지에 안 보이므로, 새벽 full 을 기다리지 않고 낮 light 회차에서 먼저 읽는다.
 * 한 번도 시도 안 한 방 먼저, 그다음 오래 기다린(먼저 등록된) 순.
 */
export async function selectFirstSeenNonLight(
  repository: Repository<Channel>,
  limit: number,
  now: Date = new Date(),
): Promise<Channel[]> {
  if (limit <= 0) return [];
  // 실패한 방은 12시간 뒤에 다시 (실패 방이 매 회차 자리를 차지해 새 방이 밀리지 않게)
  const retryCutoff = new Date(now.getTime() - FIRST_COLLECT_RETRY_MS);
  return repository
    .createQueryBuilder('c')
    .select(COLLECT_QUEUE_COLUMNS.map((column) => `c.${column}`))
    .where('c.status = :active', { active: ChannelStatus.ACTIVE })
    .andWhere('c.firstObservedAt IS NULL')
    .andWhere(
      '(c.collectStatus IS NULL OR c.collectStatus NOT IN (:...skip))',
      { skip: ['merged', 'invalid', 'gone', 'invite_expired'] },
    )
    .andWhere(
      '(c.linkType = :group OR c.link LIKE :invitePlus OR c.link LIKE :inviteJoinchat)',
      {
        group: LinkType.GROUP,
        invitePlus: '%/+%',
        inviteJoinchat: '%/joinchat/%',
      },
    )
    .andWhere(
      '(c.lastCollectedAt IS NULL OR c.lastCollectedAt <= :retryCutoff)',
      {
        retryCutoff,
      },
    )
    .orderBy('(CASE WHEN c.lastCollectedAt IS NULL THEN 0 ELSE 1 END)', 'ASC')
    .addOrderBy('c.createdAt', 'ASC')
    .addOrderBy('c.id', 'ASC')
    .limit(limit)
    .getMany();
}
