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

  @Column({
    name: 'last_login_ip',
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  lastLoginIp: string | null;
}
