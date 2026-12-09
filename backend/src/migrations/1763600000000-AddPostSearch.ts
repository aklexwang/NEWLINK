import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableIndex,
} from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/**
 * 글 검색(사람 이름·단어): 본문 칸 + 글자 조각 색인(pg_trgm) + 검색 기록 표.
 * 지금 남아 있는 글은 앞부분(최대 200자)만 있어서 그걸로 채우고, 새 글부터 최대 4000자를 담는다.
 */
export class AddPostSearch1763600000000 implements MigrationInterface {
  name = 'AddPostSearch1763600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    if (!(await queryRunner.hasColumn('channel_posts', 'search_text'))) {
      await queryRunner.addColumn(
        'channel_posts',
        new TableColumn({
          name: 'search_text',
          type: 'text',
          isNullable: true,
        }),
      );
      await queryRunner.query(
        'UPDATE channel_posts SET search_text = text_excerpt WHERE text_excerpt IS NOT NULL',
      );
    }
    if (!(await queryRunner.hasTable('post_search_logs'))) {
      await queryRunner.createTable(
        new Table({
          name: 'post_search_logs',
          columns: [
            {
              name: 'id',
              type: 'integer',
              isPrimary: true,
              isGenerated: true,
              generationStrategy: 'increment',
            },
            { name: 'query', type: 'varchar', length: '100' },
            { name: 'result_count', type: 'integer', default: 0 },
            { name: 'took_ms', type: 'integer', default: 0 },
            { name: 'created_at', type: migrationDateTimeType(sqlite) },
          ],
        }),
      );
      await queryRunner.createIndex(
        'post_search_logs',
        new TableIndex({
          name: 'idx_post_search_logs_at',
          columnNames: ['created_at'],
        }),
      );
    }
    if (sqlite) return;
    // 글자 조각 색인: 권한이 없으면 건너뛴다 (검색은 느리지만 동작)
    // 트랜잭션 안이라 실패해도 앞 작업이 같이 깨지지 않게 저장점으로 감싼다
    const inTx = queryRunner.isTransactionActive;
    if (inTx) await queryRunner.query('SAVEPOINT post_search_trgm');
    try {
      await queryRunner.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      await queryRunner.query(
        'CREATE INDEX IF NOT EXISTS idx_channel_posts_search_trgm ON channel_posts USING gin (search_text gin_trgm_ops)',
      );
      await queryRunner.query(
        'CREATE INDEX IF NOT EXISTS idx_group_messages_text_trgm ON group_messages USING gin (text gin_trgm_ops)',
      );
      if (inTx) await queryRunner.query('RELEASE SAVEPOINT post_search_trgm');
    } catch (error) {
      if (inTx)
        await queryRunner.query('ROLLBACK TO SAVEPOINT post_search_trgm');
      console.warn(
        `[migration] pg_trgm 색인을 만들지 못했어요: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS idx_channel_posts_search_trgm',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS idx_group_messages_text_trgm',
    );
    if (await queryRunner.hasTable('post_search_logs'))
      await queryRunner.dropTable('post_search_logs');
    if (await queryRunner.hasColumn('channel_posts', 'search_text'))
      await queryRunner.dropColumn('channel_posts', 'search_text');
  }
}
