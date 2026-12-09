import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 정리(삭제)한 방 기록: 나중에 "그 방 뭐였지?" 찾아보기용 */
@Entity('deleted_rooms')
@Index('idx_deleted_rooms_at', ['deletedAt'])
export class DeletedRoom {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'deleted_at', type: dateTimeColumnType() })
  deletedAt: Date;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'varchar', length: 500 })
  link: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  category: string | null;

  @Column({ type: 'varchar', length: 100 })
  reason: string;

  @Column({ name: 'member_count', type: 'integer', nullable: true })
  memberCount: number | null;
}
