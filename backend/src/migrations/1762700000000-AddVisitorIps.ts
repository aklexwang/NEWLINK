import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 방문자·회원 접속 IP 기록 */
export class AddVisitorIps1762700000000 implements MigrationInterface {
  name = 'AddVisitorIps1762700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('visitor_ips')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    await queryRunner.createTable(
      new Table({
        name: 'visitor_ips',
        columns: [
          { name: 'telegram_id', type: 'bigint', isPrimary: true },
          { name: 'ip', type: 'varchar', length: '45', isPrimary: true },
          { name: 'country', type: 'varchar', length: '2', isNullable: true },
          { name: 'city', type: 'varchar', length: '60', isNullable: true },
          { name: 'first_seen_at', type: dt },
          { name: 'last_seen_at', type: dt },
          { name: 'visit_days', type: 'integer', default: 1 },
          { name: 'last_day', type: 'varchar', length: '10' },
        ],
      }),
    );
    await queryRunner.createIndex(
      'visitor_ips',
      new TableIndex({ name: 'idx_visitor_ips_ip', columnNames: ['ip'] }),
    );
    await queryRunner.createIndex(
      'visitor_ips',
      new TableIndex({
        name: 'idx_visitor_ips_last',
        columnNames: ['last_seen_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('visitor_ips'))
      await queryRunner.dropTable('visitor_ips');
  }
}
