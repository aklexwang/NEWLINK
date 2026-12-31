import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumberRequiredTransformer } from '../common/bigint-transformer';
import { dateTimeColumnType } from '../common/db-types';

/**
 * 달 (12/28 사장님 요청, 12/30 '별' -> '달' 로 이름 바꿈) — umbra 시험 주소에서만 쓰는 앱 안 숫자.
 * 돈으로 바꿀 수 없고, 기존 보상(TON·지갑)과 코드가 완전히 분리돼 있다.
 */
@Entity('star_accounts')
export class StarAccount {
  @PrimaryColumn({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  /** 지금 가진 달 */
  @Column({ type: 'int', default: 0 })
  balance: number;

  /** 마지막으로 하루치를 받은 "날"(어드민이 정한 기준시각 기준, YYYY-MM-DD) */
  @Column({ name: 'last_daily_day', type: 'varchar', length: 10, nullable: true })
  lastDailyDay: string | null;

  /** 가입 축하 달을 이미 받았는지 */
  @Column({ name: 'signup_given', default: false })
  signupGiven: boolean;

  /** 공지 채널 입장 달을 이미 받았는지 (12/30) */
  @Column({ name: 'channel_given', default: false })
  channelGiven: boolean;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}

/** 달이 오간 내역 (언제, 몇 개, 왜) */
@Entity('star_ledger')
@Index(['telegramId', 'createdAt'])
export class StarLedger {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  /** 늘면 +, 줄면 - */
  @Column({ type: 'int' })
  delta: number;

  /** daily | signup | admin | bet | win | refund */
  @Column({ type: 'varchar', length: 16 })
  reason: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  memo: string | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}

/** 달맞이 예감 문제 */
@Entity('star_predictions')
export class StarPrediction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  question: string;

  /** 보기 1·2 (예전 칸 — 지금은 options 를 쓴다. 호환을 위해 같이 채운다) */
  @Column({ name: 'option_a', type: 'varchar', length: 60 })
  optionA: string;

  @Column({ name: 'option_b', type: 'varchar', length: 60 })
  optionB: string;

  /** 보기 전부 (JSON 배열, 2~6개) — 12/28 보기 추가 기능 */
  @Column({ type: 'text', nullable: true })
  options: string | null;

  /** 보기별로 걸린 별 (JSON 배열, options 와 같은 순서) */
  @Column({ type: 'text', nullable: true })
  totals: string | null;

  /** 투표 마감 시각 */
  @Column({ name: 'closes_at', type: dateTimeColumnType() })
  closesAt: Date;

  /** open | settled | void */
  @Column({ type: 'varchar', length: 10, default: 'open' })
  status: string;

  /** 정답: 보기 번호 0~5 (아직이면 null). 예전 글은 a|b */
  @Column({ type: 'varchar', length: 1, nullable: true })
  answer: string | null;

  /** 걸린 달 합계 (화면에 비율로 보여 준다) */
  @Column({ name: 'total_a', type: 'int', default: 0 })
  totalA: number;

  @Column({ name: 'total_b', type: 'int', default: 0 })
  totalB: number;

  @Column({ name: 'settled_at', type: dateTimeColumnType(), nullable: true })
  settledAt: Date | null;

  /** 정산 장부 (12/31): 우리가 회수한 달 / 우리가 보탠 달 */
  @Column({ name: 'house_in', type: 'integer', default: 0 })
  houseIn: number;

  @Column({ name: 'house_out', type: 'integer', default: 0 })
  houseOut: number;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}

/** 회원이 건 달 (문제 하나에 한 번) */
@Entity('star_bets')
@Index(['predictionId', 'telegramId'], { unique: true })
export class StarBet {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'prediction_id', type: 'uuid' })
  predictionId: string;

  @Column({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  /** a | b */
  @Column({ type: 'varchar', length: 1 })
  side: string;

  @Column({ type: 'int' })
  amount: number;

  /** 정산 후 받은 달 (못 맞히면 0) */
  @Column({ type: 'int', nullable: true })
  payout: number | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}

/** 선물 신청 (앱은 아무것도 주지 않는다. 사장님이 보고 직접 처리) */
@Entity('star_gift_requests')
export class StarGiftRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  /** 신청할 때 가지고 있던 달 (기록용, 깎지 않는다) */
  @Column({ name: 'stars_at_request', type: 'int' })
  starsAtRequest: number;

  /** pending | done | rejected */
  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  memo: string | null;

  @Column({ name: 'handled_at', type: dateTimeColumnType(), nullable: true })
  handledAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}
