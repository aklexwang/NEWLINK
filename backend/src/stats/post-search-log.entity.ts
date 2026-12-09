import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 글 검색(이름·단어) 기록: 어드민 검색 인사이트용. 누가 찾았는지는 남기지 않는다 */
@Entity('post_search_logs')
@Index('idx_post_search_logs_at', ['createdAt'])
export class PostSearchLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100 })
  query: string;

  @Column({ name: 'result_count', type: 'integer', default: 0 })
  resultCount: number;

  /** 검색에 걸린 시간 (ms) */
  @Column({ name: 'took_ms', type: 'integer', default: 0 })
  tookMs: number;

  @Column({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}
