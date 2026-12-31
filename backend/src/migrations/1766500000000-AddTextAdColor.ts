import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 한 줄 광고 글 색상 (12/31) — 비우면 흰색 */
export class AddTextAdColor1766500000000 implements MigrationInterface {
  name = 'AddTextAdColor1766500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('text_ads'))) return;
    const table = await queryRunner.getTable('text_ads');
    if (table?.findColumnByName('color')) return;
    await queryRunner.addColumn(
      'text_ads',
      new TableColumn({
        name: 'color',
        type: 'varchar',
        length: '20',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('text_ads'))) return;
    const table = await queryRunner.getTable('text_ads');
    if (table?.findColumnByName('color'))
      await queryRunner.dropColumn('text_ads', 'color');
  }
}
