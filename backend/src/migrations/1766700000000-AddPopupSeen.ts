import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import { isSqliteDriver } from './migration-column.logic';

/** 팝업을 확인한 회원 기록 (1/2) — 기기에만 적던 것을 서버로 옮긴다 */
export class AddPopupSeen1766700000000 implements MigrationInterface {
  name = 'AddPopupSeen1766700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('popup_seen')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    await queryRunner.createTable(
      new Table({
        name: 'popup_seen',
        columns: [
          {
            name: 'id',
            type: sqlite ? 'varchar' : 'uuid',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'popup_id', type: sqlite ? 'varchar' : 'uuid' },
          { name: 'telegram_id', type: 'bigint' },
          {
            name: 'seen_at',
            type: sqlite ? 'datetime' : 'timestamptz',
            default: sqlite ? "datetime('now')" : 'now()',
          },
        ],
      }),
      true,
    );
    await queryRunner.createIndex(
      'popup_seen',
      new TableIndex({
        name: 'IDX_popup_seen_popup_member',
        columnNames: ['popup_id', 'telegram_id'],
        isUnique: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('popup_seen'))
      await queryRunner.dropTable('popup_seen');
  }
}
