import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import {
  isSqliteDriver,
  migrationBoolDefault,
  migrationDateTimeType,
} from './migration-column.logic';

/** 하위 어드민 계정 */
export class AddAdminAccounts1762900000000 implements MigrationInterface {
  name = 'AddAdminAccounts1762900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('admin_accounts')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const now = sqlite ? "(datetime('now'))" : 'now()';
    await queryRunner.createTable(
      new Table({
        name: 'admin_accounts',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'username', type: 'varchar', length: '40', isUnique: true },
          { name: 'password_hash', type: 'varchar', length: '100' },
          { name: 'memo', type: 'varchar', length: '100', isNullable: true },
          {
            name: 'is_active',
            type: 'boolean',
            default: migrationBoolDefault(sqlite, true),
          },
          { name: 'created_at', type: dt, default: now },
          { name: 'last_login_at', type: dt, isNullable: true },
          {
            name: 'last_login_ip',
            type: 'varchar',
            length: '45',
            isNullable: true,
          },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('admin_accounts'))
      await queryRunner.dropTable('admin_accounts');
  }
}
