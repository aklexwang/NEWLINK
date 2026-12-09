import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 정리(삭제)한 방 기록 */
export class AddDeletedRooms1763500000000 implements MigrationInterface {
  name = 'AddDeletedRooms1763500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('deleted_rooms')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    await queryRunner.createTable(
      new Table({
        name: 'deleted_rooms',
        columns: [
          {
            name: 'id',
            type: 'integer',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'increment',
          },
          { name: 'deleted_at', type: migrationDateTimeType(sqlite) },
          { name: 'title', type: 'varchar', length: '255' },
          { name: 'link', type: 'varchar', length: '500' },
          {
            name: 'category',
            type: 'varchar',
            length: '100',
            isNullable: true,
          },
          { name: 'reason', type: 'varchar', length: '100' },
          { name: 'member_count', type: 'integer', isNullable: true },
        ],
      }),
    );
    await queryRunner.createIndex(
      'deleted_rooms',
      new TableIndex({
        name: 'idx_deleted_rooms_at',
        columnNames: ['deleted_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('deleted_rooms'))
      await queryRunner.dropTable('deleted_rooms');
  }
}
