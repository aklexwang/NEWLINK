import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 홈 피드 글 미리보기 보관 */
export class AddPostPreviewCache1764200000000 implements MigrationInterface {
  name = 'AddPostPreviewCache1764200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('post_preview_cache')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    await queryRunner.createTable(
      new Table({
        name: 'post_preview_cache',
        columns: [
          { name: 'key', type: 'varchar', length: '80', isPrimary: true },
          { name: 'data', type: 'text', isNullable: false },
          { name: 'fetched_at', type: dt, isNullable: false },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('post_preview_cache'))
      await queryRunner.dropTable('post_preview_cache');
  }
}
