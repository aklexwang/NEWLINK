import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationBoolDefault,
  migrationDateTimeType,
} from './migration-column.logic';

/** 홈 한 줄 광고 (검색창 아래 한 줄 글) */
export class AddTextAds1764000000000 implements MigrationInterface {
  name = 'AddTextAds1764000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('text_ads')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const now = sqlite ? "(datetime('now'))" : 'now()';
    await queryRunner.createTable(
      new Table({
        name: 'text_ads',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'text', type: 'varchar', length: '200', isNullable: false },
          { name: 'link', type: 'varchar', length: '512', isNullable: false },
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
    if (await queryRunner.hasTable('text_ads'))
      await queryRunner.dropTable('text_ads');
  }
}
