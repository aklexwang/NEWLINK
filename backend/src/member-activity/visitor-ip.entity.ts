import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';
import { bigintNumberRequiredTransformer } from '../common/bigint-transformer';

/** 방문자·회원의 접속 IP 기록 (IP 가 바뀔 때마다 한 줄씩, 90일 보관) */
@Entity('visitor_ips')
@Index('idx_visitor_ips_ip', ['ip'])
@Index('idx_visitor_ips_last', ['lastSeenAt'])
export class VisitorIp {
  @PrimaryColumn({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  @PrimaryColumn({ type: 'varchar', length: 45 })
  ip: string;

  /** IP 로 추정한 국가 (KR, US …) */
  @Column({ type: 'varchar', length: 2, nullable: true })
  country: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  city: string | null;

  @Column({ name: 'first_seen_at', type: dateTimeColumnType() })
  firstSeenAt: Date;

  @Column({ name: 'last_seen_at', type: dateTimeColumnType() })
  lastSeenAt: Date;

  /** 이 IP 로 들어온 날 수 */
  @Column({ name: 'visit_days', type: 'integer', default: 1 })
  visitDays: number;

  @Column({ name: 'last_day', type: 'varchar', length: 10 })
  lastDay: string;
}
