import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumberTransformer } from '../common/bigint-transformer';
import { binaryColumnType, dateTimeColumnType } from '../common/db-types';

/**
 * 홈 배너 광고. 이미지는 DB 에 저장한다(서버 파일은 배포 때 사라질 수 있음).
 * 누르면 link(텔레그램 방)로 이동.
 */
@Entity('ad_banners')
export class AdBanner {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 100 })
  title: string;

  /** 누르면 이동할 텔레그램 링크 */
  @Column({ type: 'varchar', length: 512, nullable: true })
  link: string | null;

  @Column({ name: 'image_mime', type: 'varchar', length: 40 })
  imageMime: string;

  @Column({ name: 'image_data', type: binaryColumnType(), select: false })
  imageData: Buffer;

  /** 이미지가 바뀔 때마다 바뀌는 값(캐시 무효화용) */
  @Column({ name: 'image_version', type: 'varchar', length: 20 })
  imageVersion: string;

  /**
   * 영상 배너의 첫 장면 사진 (12/30).
   * 텔레그램 PC 앱처럼 영상이 돌지 않는 곳에서 광고가 비어 보이지 않게 깔아 준다.
   */
  @Column({ name: 'poster_mime', type: 'varchar', length: 40, nullable: true })
  posterMime: string | null;

  @Column({
    name: 'poster_data',
    type: binaryColumnType(),
    select: false,
    nullable: true,
  })
  posterData: Buffer | null;

  @Column({ name: 'starts_at', type: dateTimeColumnType(), nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: dateTimeColumnType(), nullable: true })
  endsAt: Date | null;

  /**
   * 어디에 보일지: home(회원 홈) | category:all(카테고리 화면 메인) | category:<카테고리 이름>(그 카테고리)
   */
  @Column({ type: 'varchar', length: 60, default: 'home' })
  placement: string;

  /** 검색 결과 배너(12/18): 쉼표로 나눈 단어. 검색어에 하나라도 들어 있으면 보인다. 비우면 모든 검색 */
  @Column({ type: 'varchar', length: 300, nullable: true })
  keywords: string | null;

  /** 한 바퀴에서 이 광고를 보여 주는 초 (초 단위 판매) */
  @Column({ name: 'display_seconds', type: 'integer', default: 5 })
  displaySeconds: number;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'integer', default: 0 })
  clicks: number;

  /** 이 광고를 낸 광고회원 (회원 텔레그램 ID) */
  @Column({
    name: 'advertiser_telegram_id',
    type: 'bigint',
    nullable: true,
    transformer: bigintNumberTransformer,
  })
  advertiserTelegramId: number | null;

  /** 받은 광고비 (USDT) */
  @Column({ name: 'paid_usdt', type: 'real', nullable: true })
  paidUsdt: number | null;

  /** 광고비 받은 날 'YYYY-MM-DD' (KST) */
  @Column({ name: 'paid_on', type: 'varchar', length: 10, nullable: true })
  paidOn: string | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
