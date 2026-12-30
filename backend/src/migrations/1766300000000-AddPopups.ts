import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import { isSqliteDriver, migrationDateTimeType } from './migration-column.logic';

/** 회원앱 팝업 (12/30) */
export class AddPopups1766300000000 implements MigrationInterface {
  name = 'AddPopups1766300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('popups')) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    await queryRunner.createTable(
      new Table({
        name: 'popups',
        columns: [
          {
            name: 'id',
            type: sqlite ? 'varchar' : 'uuid',
            isPrimary: true,
            isGenerated: !sqlite,
            generationStrategy: sqlite ? undefined : 'uuid',
            default: sqlite ? undefined : 'gen_random_uuid()',
          },
          { name: 'design', type: 'varchar', length: '20', default: "'plain'" },
          { name: 'name', type: 'varchar', length: '80' },
          { name: 'title', type: 'varchar', length: '100', isNullable: true },
          { name: 'body', type: 'text', isNullable: true },
          { name: 'button_text', type: 'varchar', length: '30', default: "'확인'" },
          { name: 'link_url', type: 'varchar', length: '300', isNullable: true },
          { name: 'starts_at', type: dt },
          { name: 'ends_at', type: dt },
          { name: 'is_active', type: 'boolean', default: true },
          { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          { name: 'updated_at', type: dt, default: 'CURRENT_TIMESTAMP' },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('popups')) await queryRunner.dropTable('popups');
  }
}
