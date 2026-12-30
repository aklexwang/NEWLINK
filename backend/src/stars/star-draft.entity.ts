import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/**
 * 밖에서 가져온 예감 거리 (12/30 사장님 요청).
 * 바로 회원에게 보이지 않는다 — 어드민 "대기함"에 쌓이고,
 * 사장님이 우리 말로 고쳐서 올려야 예감이 된다.
 */
@Entity('star_drafts')
@Index(['source', 'sourceId'], { unique: true })
export class StarDraft {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 어디서 가져왔는지 (지금은 polymarket) */
  @Column({ type: 'varchar', length: 20 })
  source: string;

  /** 그쪽에서의 고유 이름 (slug) */
  @Column({ name: 'source_id', type: 'varchar', length: 180 })
  sourceId: string;

  /** 원문 질문 (영어) */
  @Column({ type: 'varchar', length: 300 })
  question: string;

  /** 자동 번역한 한글 질문 (12/30) — 없으면 원문을 보여 준다 */
  @Column({ name: 'question_ko', type: 'varchar', length: 300, nullable: true })
  questionKo: string | null;

  /** 보기 2개 (JSON 배열) */
  @Column({ type: 'text' })
  options: string;

  /** 그쪽 마감 시각 */
  @Column({ name: 'closes_at', type: dateTimeColumnType(), nullable: true })
  closesAt: Date | null;

  /** 지금 비율 (JSON 배열, 0~1) — 참고용 */
  @Column({ type: 'text', nullable: true })
  prices: string | null;

  /** new(대기) | used(올림) | hidden(숨김) */
  @Column({ type: 'varchar', length: 10, default: 'new' })
  status: string;

  /** 올려서 만든 예감 */
  @Column({ name: 'prediction_id', type: 'uuid', nullable: true })
  predictionId: string | null;

  /** 그쪽에서 정답이 확정됐으면 보기 번호 (0·1) */
  @Column({ name: 'resolved_index', type: 'int', nullable: true })
  resolvedIndex: number | null;

  @Column({ name: 'resolved_at', type: dateTimeColumnType(), nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
