import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 앱 안 광고문의 (로그인 회원이 남김, 어드민에서 확인) */
@Entity('ad_inquiries')
export class AdInquiry {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ name: 'telegram_id', type: 'varchar', length: 32 })
  telegramId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  username: string | null;

  @Column({
    name: 'display_name',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  displayName: string | null;

  /** 고른 광고 종류 JSON 배열 */
  @Column({ type: 'text', default: '[]' })
  products: string;

  @Column({
    name: 'channel_link',
    type: 'varchar',
    length: 512,
    nullable: true,
  })
  channelLink: string | null;

  /** 연락받을 텔레그램 아이디 */
  @Column({ type: 'varchar', length: 100 })
  contact: string;

  @Column({ type: 'text' })
  message: string;

  /** new | contacted | negotiating | contracted | hold | closed */
  @Column({ type: 'varchar', length: 16, default: 'new' })
  status: string;

  /** 관리자 메모 */
  @Column({ name: 'admin_memo', type: 'text', nullable: true })
  adminMemo: string | null;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;
}
