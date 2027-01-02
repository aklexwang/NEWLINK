import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { dateTimeColumnType } from '../migrations/migration-column.logic';

/**
 * 팝업을 확인한 회원 (1/2).
 * 예전에는 기기(브라우저)에만 적어 두었는데, 텔레그램 미니앱이 닫힐 때
 * 그 기록을 지워 버려서 같은 팝업이 자꾸 다시 떴다. 그래서 회원 번호로 서버에 남긴다.
 */
@Entity('popup_seen')
@Index(['popupId', 'telegramId'], { unique: true })
export class PopupSeen {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'popup_id', type: 'uuid' })
  popupId: string;

  @Column({ name: 'telegram_id', type: 'bigint' })
  telegramId: number;

  @Column({ name: 'seen_at', type: dateTimeColumnType() })
  seenAt: Date;
}
