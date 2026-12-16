import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { binaryColumnType, dateTimeColumnType } from '../common/db-types';

export type FeedAdKind = 'chips' | 'card' | 'banner';

/**
 * 홈 피드 광고 (12/16): 피드 글 사이(5·10·15번째…)에 끼워 넣는 광고 한 칸.
 * - chips: 제목 한 줄 + 버튼 여러 개(이모지·이름·링크)
 * - card: 피드 글처럼 생긴 광고 글 (이름·문구·사진·[이동])
 * - banner: 사진 한 장
 */
@Entity('feed_ads')
export class FeedAd {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 10 })
  kind: FeedAdKind;

  /** chips: 위 제목 · card: 방 이름 · banner: 관리용 이름 */
  @Column({ type: 'varchar', length: 100 })
  title: string;

  /** card: 광고 문구 */
  @Column({ type: 'varchar', length: 400, nullable: true })
  text: string | null;

  /** card·banner: 누르면 갈 곳 */
  @Column({ type: 'varchar', length: 512, nullable: true })
  link: string | null;

  /** chips: [{emoji,label,link}] JSON */
  @Column({ type: 'text', nullable: true })
  items: string | null;

  @Column({ name: 'image_mime', type: 'varchar', length: 40, nullable: true })
  imageMime: string | null;

  @Column({
    name: 'image_data',
    type: binaryColumnType(),
    nullable: true,
    select: false,
  })
  imageData: Buffer | null;

  @Column({
    name: 'image_version',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  imageVersion: string | null;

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

  @Column({ name: 'paid_usdt', type: 'real', nullable: true })
  paidUsdt: number | null;

  @Column({ name: 'paid_on', type: 'varchar', length: 10, nullable: true })
  paidOn: string | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
