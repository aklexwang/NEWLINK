import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/**
 * 회원앱 팝업 (12/30 사장님 요청).
 * 정한 기간에 한 번 뜨고, 회원이 [확인]을 누르면 그 회원에게는 다시 안 뜬다.
 */
@Entity('popups')
export class Popup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 생김새: newyear2027(해돋이·붉은 양) | plain(단정한 카드) */
  @Column({ type: 'varchar', length: 20, default: 'plain' })
  design: string;

  /** 어드민에서 알아보기 위한 이름 (회원에게 안 보임) */
  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  title: string | null;

  /** 줄바꿈 그대로 보여 준다 */
  @Column({ type: 'text', nullable: true })
  body: string | null;

  @Column({ name: 'button_text', type: 'varchar', length: 30, default: '확인' })
  buttonText: string;

  /** 누르면 갈 곳 (앱 안 주소나 https 주소). 없으면 그냥 닫기 */
  @Column({ name: 'link_url', type: 'varchar', length: 300, nullable: true })
  linkUrl: string | null;

  @Column({ name: 'starts_at', type: dateTimeColumnType() })
  startsAt: Date;

  @Column({ name: 'ends_at', type: dateTimeColumnType() })
  endsAt: Date;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: dateTimeColumnType() })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: dateTimeColumnType() })
  updatedAt: Date;
}
