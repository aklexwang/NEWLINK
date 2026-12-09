import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumberRequiredTransformer } from '../common/bigint-transformer';
import { dateTimeColumnType } from '../common/db-types';

@Entity('users')
export class User {
  @PrimaryColumn({
    name: 'telegram_id',
    type: 'bigint',
    transformer: bigintNumberRequiredTransformer,
  })
  telegramId: number;

  @Column({ name: 'first_name', type: 'varchar', length: 100, nullable: true })
  firstName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  username: string | null;

  @Column({
    name: 'ton_wallet_address',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  tonWalletAddress: string | null;

  /** ton | usdt_trc20 | unknown. 주소 없으면 null */
  @Column({ name: 'wallet_kind', type: 'varchar', length: 20, nullable: true })
  walletKind: string | null;

  @Column({ name: 'is_registered', default: false })
  isRegistered: boolean;

  @Column({ name: 'is_blocked', default: false })
  isBlocked: boolean;

  /** 광고회원: 광고문의로 텔레그램 광고를 하는 회원. 관리자가 지정 */
  /** 홈 피드 필터 (로그인 회원이 고른 카테고리·기간). JSON: {"categories":[...],"days":7} */
  @Column({ name: 'feed_prefs', type: 'text', nullable: true })
  feedPrefs: string | null;

  @Column({ name: 'is_advertiser', default: false })
  isAdvertiser: boolean;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
