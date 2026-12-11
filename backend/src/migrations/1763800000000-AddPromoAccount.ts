import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 홍보 계정 2개: 방·보낸 기록·가입 기록마다 어느 홍보 계정(1·2)인지 */
const TABLES = ['promo_targets', 'promo_post_logs', 'promo_join_attempts'];

export class AddPromoAccount1763800000000 implements MigrationInterface {
  name = 'AddPromoAccount1763800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      if (!(await queryRunner.hasTable(table))) continue;
      if (await queryRunner.hasColumn(table, 'account')) continue;
      await queryRunner.addColumn(
        table,
        new TableColumn({ name: 'account', type: 'integer', default: 1 }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      if (
        (await queryRunner.hasTable(table)) &&
        (await queryRunner.hasColumn(table, 'account'))
      )
        await queryRunner.dropColumn(table, 'account');
    }
  }
}
