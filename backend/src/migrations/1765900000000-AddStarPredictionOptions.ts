import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 예감 보기를 2개 넘게 (12/28): 보기 목록·걸린 별을 JSON 으로 둔다 */
export class AddStarPredictionOptions1765900000000 implements MigrationInterface {
  name = 'AddStarPredictionOptions1765900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_predictions'))) return;
    const table = await queryRunner.getTable('star_predictions');
    if (!table?.findColumnByName('options'))
      await queryRunner.addColumn(
        'star_predictions',
        new TableColumn({ name: 'options', type: 'text', isNullable: true }),
      );
    if (!table?.findColumnByName('totals'))
      await queryRunner.addColumn(
        'star_predictions',
        new TableColumn({ name: 'totals', type: 'text', isNullable: true }),
      );
    // 예전 글(보기 2개)을 새 칸으로 옮긴다
    await queryRunner.query(
      `UPDATE star_predictions SET options = '["' || option_a || '","' || option_b || '"]' WHERE options IS NULL`,
    );
    await queryRunner.query(
      `UPDATE star_predictions SET totals = '[' || total_a || ',' || total_b || ']' WHERE totals IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_predictions'))) return;
    for (const c of ['options', 'totals'])
      if ((await queryRunner.getTable('star_predictions'))?.findColumnByName(c))
        await queryRunner.dropColumn('star_predictions', c);
  }
}
