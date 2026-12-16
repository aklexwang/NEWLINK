import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';
import { isSqliteDriver, migrationBoolDefault } from './migration-column.logic';

/** 사칭 주의 표시 (12/16) */
export class AddChannelImpersonation1764800000000 implements MigrationInterface {
  name = 'AddChannelImpersonation1764800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('channels', 'impersonation')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    await queryRunner.addColumn(
      'channels',
      new TableColumn({
        name: 'impersonation',
        type: 'boolean',
        default: migrationBoolDefault(sqlite, false),
        isNullable: false,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('channels', 'impersonation'))
      await queryRunner.dropColumn('channels', 'impersonation');
  }
}
