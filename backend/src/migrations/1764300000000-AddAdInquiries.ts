import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 앱 안 광고문의 */
export class AddAdInquiries1764300000000 implements MigrationInterface {
  name = 'AddAdInquiries1764300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('ad_inquiries')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const now = sqlite ? "(datetime('now'))" : 'now()';
    await queryRunner.createTable(
      new Table({
        name: 'ad_inquiries',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          {
            name: 'telegram_id',
            type: 'varchar',
            length: '32',
            isNullable: false,
          },
          { name: 'username', type: 'varchar', length: '64', isNullable: true },
          {
            name: 'display_name',
            type: 'varchar',
            length: '120',
            isNullable: true,
          },
          {
            name: 'products',
            type: 'text',
            default: "'[]'",
            isNullable: false,
          },
          {
            name: 'channel_link',
            type: 'varchar',
            length: '512',
            isNullable: true,
          },
          {
            name: 'contact',
            type: 'varchar',
            length: '100',
            isNullable: false,
          },
          { name: 'message', type: 'text', isNullable: false },
          {
            name: 'status',
            type: 'varchar',
            length: '16',
            default: "'new'",
            isNullable: false,
          },
          { name: 'created_at', type: dt, default: now, isNullable: false },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('ad_inquiries'))
      await queryRunner.dropTable('ad_inquiries');
  }
}
