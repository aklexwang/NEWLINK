import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 홈 한 줄 광고: 검색창 아래 한 줄 글. 누르면 link(텔레그램 방)로 이동 */
@Entity('text_ads')
export class TextAd {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  /** 한 줄 문구 (최대 100자) */
  @Column({ type: 'varchar', length: 200 })
  text: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  link: string | null;

  /** 글 색상 (12/31) — 비우면 기본 흰색 */
  @Column({ type: 'varchar', length: 20, nullable: true })
  color: string | null;

  @Column({ name: 'starts_at', type: dateTimeColumnType(), nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: dateTimeColumnType(), nullable: true })
  endsAt: Date | null;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'integer', default: 0 })
  clicks: number;

  /** 받은 광고비(USDT)·받은 날 */
  @Column({ name: 'paid_usdt', type: 'real', nullable: true })
  paidUsdt: number | null;

  @Column({ name: 'paid_on', type: 'varchar', length: 10, nullable: true })
  paidOn: string | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
