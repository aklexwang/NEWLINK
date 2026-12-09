import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';
import { bigintNumberRequiredTransformer } from '../common/bigint-transformer';

/** 사람별·날짜별 방문 기록 (어드민 회원관리 '날짜별 검색'용, 90일 보관) */
@Entity('visitor_days')
@Index('idx_visitor_days_day', ['day'])
export class VisitorDay {
  @PrimaryColumn({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  /** 한국 날짜 YYYY-MM-DD */
  @PrimaryColumn({ type: 'varchar', length: 10 })
  day: string;

  /** 그날 방문 횟수 (30분 넘게 쉬었다 오면 새 방문) */
  @Column({ type: 'integer', default: 1 })
  visits: number;

  @Column({ name: 'first_at', type: dateTimeColumnType() })
  firstAt: Date;

  @Column({ name: 'last_at', type: dateTimeColumnType() })
  lastAt: Date;
}
