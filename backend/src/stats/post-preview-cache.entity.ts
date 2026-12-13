import { Column, Entity, PrimaryColumn } from 'typeorm';
import { dateTimeColumnType } from '../common/db-types';

/** 홈 피드 글 미리보기 보관 (서버 재시작·텔레그램 일시 차단에도 피드가 비지 않게) */
@Entity('post_preview_cache')
export class PostPreviewCache {
  /** "채널아이디(소문자)/글번호" */
  @PrimaryColumn({ type: 'varchar', length: 80 })
  key: string;

  /** PostEmbedPreview JSON */
  @Column({ type: 'text' })
  data: string;

  @Column({ name: 'fetched_at', type: dateTimeColumnType() })
  fetchedAt: Date;
}
