import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/**
 * 사람별·날짜별 방문 기록 (어드민 '날짜별 검색').
 * 예전 날짜는 남아 있는 정보(첫 방문·마지막 방문·IP 별 첫/마지막 날)로만 채운다.
 */
export class AddVisitorDays1763400000000 implements MigrationInterface {
  name = 'AddVisitorDays1763400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('visitor_days')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    await queryRunner.createTable(
      new Table({
        name: 'visitor_days',
        columns: [
          { name: 'telegram_id', type: 'bigint', isPrimary: true },
          { name: 'day', type: 'varchar', length: '10', isPrimary: true },
          { name: 'visits', type: 'integer', default: 1 },
          { name: 'first_at', type: dt },
          { name: 'last_at', type: dt },
        ],
      }),
    );
    await queryRunner.createIndex(
      'visitor_days',
      new TableIndex({ name: 'idx_visitor_days_day', columnNames: ['day'] }),
    );
    if (sqlite) return;
    // 지난 기록 채우기: 방문자 첫 방문일·마지막 방문일, IP 별 첫/마지막 날 (한국 시간)
    await queryRunner.query(`
      INSERT INTO visitor_days (telegram_id, day, visits, first_at, last_at)
      SELECT telegram_id, d, 1, MIN(at), MAX(at) FROM (
        SELECT telegram_id, to_char(first_seen_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') d, first_seen_at at FROM visitors
        UNION ALL
        SELECT telegram_id, to_char(last_seen_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD'), last_seen_at FROM visitors
        UNION ALL
        SELECT telegram_id, to_char(first_seen_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD'), first_seen_at FROM visitor_ips
        UNION ALL
        SELECT telegram_id, to_char(last_seen_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD'), last_seen_at FROM visitor_ips
      ) x
      GROUP BY telegram_id, d
      ON CONFLICT DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('visitor_days'))
      await queryRunner.dropTable('visitor_days');
  }
}
