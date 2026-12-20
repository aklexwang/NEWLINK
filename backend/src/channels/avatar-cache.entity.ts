import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { binaryColumnType, dateTimeColumnType } from '../common/db-types';

/** 방 프로필 사진 보관 (12/20): 텔레그램에서 매번 가져오지 않게 작게 줄여 저장해 둔다 */
@Entity('avatar_cache')
@Index('idx_avatar_cache_fetched', ['fetchedAt'])
export class AvatarCache {
  /** 방 링크 (소문자) */
  @PrimaryColumn({ name: 'cache_key', type: 'varchar', length: 255 })
  cacheKey: string;

  @Column({ type: 'varchar', length: 20, default: 'image/jpeg' })
  mime: string;

  @Column({ type: 'integer', default: 0 })
  bytes: number;

  @Column({ type: binaryColumnType(), select: false })
  data: Buffer;

  /** 텔레그램에서 마지막으로 가져온 때 */
  @Column({ name: 'fetched_at', type: dateTimeColumnType() })
  fetchedAt: Date;

  /** 마지막으로 누가 본 때 (오래 안 본 사진부터 지운다) */
  @Column({ name: 'used_at', type: dateTimeColumnType() })
  usedAt: Date;
}
