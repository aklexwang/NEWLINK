import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationBoolDefault,
  migrationDateTimeType,
} from './migration-column.logic';

/** 홈 피드 광고 (피드 글 사이 광고 한 칸, 12/16) */
export class AddFeedAds1764700000000 implements MigrationInterface {
  name = 'AddFeedAds1764700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('feed_ads')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const now = sqlite ? "(datetime('now'))" : 'now()';
    await queryRunner.createTable(
      new Table({
        name: 'feed_ads',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'kind', type: 'varchar', length: '10', isNullable: false },
          { name: 'title', type: 'varchar', length: '100', isNullable: false },
          { name: 'text', type: 'varchar', length: '400', isNullable: true },
          { name: 'link', type: 'varchar', length: '512', isNullable: true },
          { name: 'items', type: 'text', isNullable: true },
          {
            name: 'image_mime',
            type: 'varchar',
            length: '40',
            isNullable: true,
          },
          {
            name: 'image_data',
            type: sqlite ? 'blob' : 'bytea',
            isNullable: true,
          },
          {
            name: 'image_version',
            type: 'varchar',
            length: '20',
            isNullable: true,
          },
          { name: 'starts_at', type: dt, isNullable: true },
          { name: 'ends_at', type: dt, isNullable: true },
          {
            name: 'sort_order',
            type: 'integer',
            default: 0,
            isNullable: false,
          },
          {
            name: 'is_active',
            type: 'boolean',
            default: migrationBoolDefault(sqlite, true),
            isNullable: false,
          },
          { name: 'clicks', type: 'integer', default: 0, isNullable: false },
          { name: 'paid_usdt', type: 'real', isNullable: true },
          { name: 'paid_on', type: 'varchar', length: '10', isNullable: true },
          { name: 'created_at', type: dt, default: now, isNullable: false },
          { name: 'updated_at', type: dt, default: now, isNullable: false },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('feed_ads'))
      await queryRunner.dropTable('feed_ads');
  }
}
