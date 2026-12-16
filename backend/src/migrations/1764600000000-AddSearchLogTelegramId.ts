import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableIndex,
} from 'typeorm';

/** 12/16 사장님 결정: 검색어를 누가 검색했는지 (텔레그램 ID, 90일 보관) */
export class AddSearchLogTelegramId1764600000000 implements MigrationInterface {
  name = 'AddSearchLogTelegramId1764600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('search_logs', 'telegram_id'))) {
      await queryRunner.addColumn(
        'search_logs',
        new TableColumn({
          name: 'telegram_id',
          type: 'bigint',
          isNullable: true,
        }),
      );
    }
    const table = await queryRunner.getTable('search_logs');
    if (
      !table?.indices.some((i) => i.name === 'idx_search_logs_query_created')
    ) {
      await queryRunner.createIndex(
        'search_logs',
        new TableIndex({
          name: 'idx_search_logs_query_created',
          columnNames: ['query_normalized', 'created_at'],
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('search_logs');
    if (table?.indices.some((i) => i.name === 'idx_search_logs_query_created'))
      await queryRunner.dropIndex(
        'search_logs',
        'idx_search_logs_query_created',
      );
    if (await queryRunner.hasColumn('search_logs', 'telegram_id'))
      await queryRunner.dropColumn('search_logs', 'telegram_id');
  }
}
