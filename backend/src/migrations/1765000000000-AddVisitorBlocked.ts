import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 방문자(비회원 포함) 차단 (12/17): visitors.is_blocked */
export class AddVisitorBlocked1765000000000 implements MigrationInterface {
  name = 'AddVisitorBlocked1765000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('visitors'))) return;
    if (await queryRunner.hasColumn('visitors', 'is_blocked')) return;
    await queryRunner.addColumn(
      'visitors',
      new TableColumn({ name: 'is_blocked', type: 'boolean', default: false }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('visitors', 'is_blocked'))
      await queryRunner.dropColumn('visitors', 'is_blocked');
  }
}
