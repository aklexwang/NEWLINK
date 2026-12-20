import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 방 프로필 사진 보관 (12/20): 사진이 늦게 뜨던 문제 — 작게 줄여 DB 에 둔다 */
export class AddAvatarCache1765700000000 implements MigrationInterface {
  name = 'AddAvatarCache1765700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    if (await queryRunner.hasTable('avatar_cache')) return;
    await queryRunner.createTable(
      new Table({
        name: 'avatar_cache',
        columns: [
          {
            name: 'cache_key',
            type: 'varchar',
            length: '255',
            isPrimary: true,
          },
          {
            name: 'mime',
            type: 'varchar',
            length: '20',
            default: "'image/jpeg'",
          },
          { name: 'bytes', type: 'integer', default: 0 },
          { name: 'data', type: sqlite ? 'blob' : 'bytea' },
          { name: 'fetched_at', type: migrationDateTimeType(sqlite) },
          { name: 'used_at', type: migrationDateTimeType(sqlite) },
        ],
      }),
    );
    await queryRunner.createIndex(
      'avatar_cache',
      new TableIndex({
        name: 'idx_avatar_cache_fetched',
        columnNames: ['fetched_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('avatar_cache'))
      await queryRunner.dropTable('avatar_cache');
  }
}
