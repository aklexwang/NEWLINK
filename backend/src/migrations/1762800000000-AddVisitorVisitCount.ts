import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 방문 횟수(미니앱을 연 횟수, 30분 넘게 쉬었다 다시 열면 1회) */
export class AddVisitorVisitCount1762800000000 implements MigrationInterface {
  name = 'AddVisitorVisitCount1762800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('visitors', 'visit_count')) return;
    await queryRunner.addColumn(
      'visitors',
      new TableColumn({ name: 'visit_count', type: 'integer', default: 1 }),
    );
    // 지금까지는 날 수만 셌으니, 그 값에서 시작한다
    await queryRunner.query('UPDATE visitors SET visit_count = visit_days');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('visitors', 'visit_count'))
      await queryRunner.dropColumn('visitors', 'visit_count');
  }
}
