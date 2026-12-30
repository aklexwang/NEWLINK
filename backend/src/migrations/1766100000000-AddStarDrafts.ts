import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import { isSqliteDriver, migrationDateTimeType } from './migration-column.logic';

/** 밖에서 가져온 예감 거리 대기함 (12/30) */
export class AddStarDrafts1766100000000 implements MigrationInterface {
  name = 'AddStarDrafts1766100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('star_drafts')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const uuid = sqlite ? 'varchar' : 'uuid';
    await queryRunner.createTable(
      new Table({
        name: 'star_drafts',
        columns: [
          {
            name: 'id',
            type: uuid,
            isPrimary: true,
            isGenerated: !sqlite,
            generationStrategy: sqlite ? undefined : 'uuid',
            default: sqlite ? undefined : 'gen_random_uuid()',
          },
          { name: 'source', type: 'varchar', length: '20' },
          { name: 'source_id', type: 'varchar', length: '180' },
          { name: 'question', type: 'varchar', length: '300' },
          { name: 'options', type: 'text' },
          { name: 'closes_at', type: dt, isNullable: true },
          { name: 'prices', type: 'text', isNullable: true },
          { name: 'status', type: 'varchar', length: '10', default: "'new'" },
          { name: 'prediction_id', type: uuid, isNullable: true },
          { name: 'resolved_index', type: 'integer', isNullable: true },
          { name: 'resolved_at', type: dt, isNullable: true },
          { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          { name: 'updated_at', type: dt, default: 'CURRENT_TIMESTAMP' },
        ],
      }),
    );
    await queryRunner.createIndex(
      'star_drafts',
      new TableIndex({
        name: 'idx_star_drafts_source',
        columnNames: ['source', 'source_id'],
        isUnique: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('star_drafts'))
      await queryRunner.dropTable('star_drafts');
  }
}
