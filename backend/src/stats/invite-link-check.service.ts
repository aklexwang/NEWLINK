import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { ChannelCollectorService } from './channel-collector.service';

const PER_RUN = 50;
const GAP_MS = 2_500;
const PICKED_EVERY_MS = 2 * 60 * 60 * 1000;
const OTHERS_EVERY_MS = 12 * 60 * 60 * 1000;
const SKIP_STATUSES = ['invalid', 'gone', 'merged', 'restricted'];

/**
 * 비공개(초대링크) 방의 링크가 살아 있는지 20분마다 조금씩 확인한다.
 * t.me 공개 페이지만 보고(수집 계정·MTProto 사용 안 함), 홈 피드 방은 2시간, 나머지는 12시간마다.
 */
@Injectable()
export class InviteLinkCheckService {
  private readonly logger = new Logger(InviteLinkCheckService.name);
  private running = false;

  constructor(
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    private readonly collector: ChannelCollectorService,
  ) {}

  @Cron('7,27,47 * * * *')
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const base = () =>
        this.channels
          .createQueryBuilder('c')
          .where('c.status = :st', { st: ChannelStatus.ACTIVE })
          .andWhere(
            new Brackets((w) =>
              w
                .where('c.link LIKE :plus', { plus: '%t.me/+%' })
                .orWhere('c.link LIKE :jc', { jc: '%joinchat%' }),
            ),
          )
          .andWhere(
            new Brackets((w) =>
              w
                .where('c.collect_status IS NULL')
                .orWhere('c.collect_status NOT IN (:...skip)', {
                  skip: SKIP_STATUSES,
                }),
            ),
          );
      const picked = await base()
        .andWhere('c.feed_picked = :p', { p: true })
        .andWhere(
          new Brackets((w) =>
            w
              .where('c.invite_checked_at IS NULL')
              .orWhere('c.invite_checked_at < :pc', {
                pc: new Date(now - PICKED_EVERY_MS),
              }),
          ),
        )
        .orderBy('c.invite_checked_at', 'ASC', 'NULLS FIRST')
        .take(PER_RUN)
        .getMany();
      const rest =
        picked.length < PER_RUN
          ? await base()
              .andWhere(
                new Brackets((w) =>
                  w
                    .where('c.invite_checked_at IS NULL')
                    .orWhere('c.invite_checked_at < :oc', {
                      oc: new Date(now - OTHERS_EVERY_MS),
                    }),
                ),
              )
              .orderBy('c.invite_checked_at', 'ASC', 'NULLS FIRST')
              .take(PER_RUN - picked.length)
              .getMany()
          : [];
      const seen = new Set<string>();
      let dead = 0;
      let revived = 0;
      for (const ch of [...picked, ...rest]) {
        if (seen.has(ch.id)) continue;
        seen.add(ch.id);
        const wasDead = Boolean(ch.inviteDeadAt);
        const v = await this.collector
          .checkInviteAlive(ch)
          .catch(() => 'unknown' as const);
        if (v === 'dead' && !wasDead) dead += 1;
        if (v === 'alive' && wasDead) revived += 1;
        await new Promise((r) => setTimeout(r, GAP_MS));
      }
      if (dead || revived)
        this.logger.log(
          `초대링크 확인 ${seen.size}개: 새로 죽음 ${dead}, 살아남 ${revived}`,
        );
    } catch (error) {
      this.logger.warn(
        `초대링크 확인 실패: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
