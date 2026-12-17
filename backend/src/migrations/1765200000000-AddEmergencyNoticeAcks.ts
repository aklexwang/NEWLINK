import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 비상 공지 확인 기록 (12/17) */
export class AddEmergencyNoticeAcks1765200000000 implements MigrationInterface {
  name = 'AddEmergencyNoticeAcks1765200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('emergency_notice_acks')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    await queryRunner.createTable(
      new Table({
        name: 'emergency_notice_acks',
        columns: [
          { name: 'telegram_id', type: 'bigint', isPrimary: true },
          { name: 'version', type: 'integer', default: 0 },
          { name: 'acked_at', type: migrationDateTimeType(sqlite) },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('emergency_notice_acks'))
      await queryRunner.dropTable('emergency_notice_acks');
  }
}
