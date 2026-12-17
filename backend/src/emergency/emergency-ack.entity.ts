import { Column, Entity, PrimaryColumn } from 'typeorm';
import { bigintNumberRequiredTransformer } from '../common/bigint-transformer';
import { dateTimeColumnType } from '../common/db-types';

/** 비상 공지 확인 기록 (12/17): 사람마다 마지막으로 [확인] 누른 공지 번호 */
@Entity('emergency_notice_acks')
export class EmergencyAck {
  @PrimaryColumn({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  @Column({ type: 'integer', default: 0 })
  version: number;

  @Column({ name: 'acked_at', type: dateTimeColumnType() })
  ackedAt: Date;
}
