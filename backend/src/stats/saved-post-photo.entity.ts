import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { binaryColumnType, dateTimeColumnType } from '../common/db-types';

/** 고른 방 게시글 사진을 작게 줄여 보관 (12/17). 방이 없어져도 피드에 사진을 보여 주려고 */
@Entity('saved_post_photos')
@Index('uq_saved_post_photos', ['channelId', 'messageId', 'idx'], {
  unique: true,
})
export class SavedPostPhoto {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ name: 'channel_id', type: 'varchar', length: 36 })
  channelId: string;

  @Column({ name: 'message_id', type: 'integer' })
  messageId: number;

  @Column({ type: 'integer', default: 0 })
  idx: number;

  @Column({ type: 'varchar', length: 20, default: 'image/jpeg' })
  mime: string;

  @Column({ type: 'integer', default: 0 })
  bytes: number;

  @Column({ type: binaryColumnType(), select: false })
  data: Buffer;

  @Column({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}
