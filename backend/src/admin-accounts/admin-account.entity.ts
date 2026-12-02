import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 하위 어드민 계정. 사장님(주 관리자) 계정은 Render 환경변수에 있고 여기엔 없다. */
@Entity('admin_accounts')
export class AdminAccount {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 40, unique: true })
  username: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 100 })
  passwordHash: string;

  /** 누구 계정인지 메모 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  memo: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @Column({
    name: 'last_login_at',
    type: dateTimeColumnType(),
    nullable: true,
  })
  lastLoginAt: Date | null;

  /** Google OTP 비밀키 (암호화). 없으면 아직 등록 안 함 → 'OTP 등록' 화면만 쓸 수 있다 */
  @Column({ name: 'otp_secret', type: 'varchar', length: 200, nullable: true })
  otpSecret: string | null;

  /** 같은 6자리를 두 번 못 쓰게 마지막으로 쓴 30초 칸 */
  @Column({ name: 'otp_last_step', type: 'integer', nullable: true })
  otpLastStep: number | null;

  @Column({
    name: 'last_login_ip',
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  lastLoginIp: string | null;
}
