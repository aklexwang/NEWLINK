import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 공지 첨부 사진·영상 */
export class AddNoticeMedia1764100000000 implements MigrationInterface {
  name = 'AddNoticeMedia1764100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('notices', 'media')) return;
    await queryRunner.addColumn(
      'notices',
      new TableColumn({ name: 'media', type: 'text', default: "'[]'" }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('notices', 'media'))
      await queryRunner.dropColumn('notices', 'media');
  }
}
