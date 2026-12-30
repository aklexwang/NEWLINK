import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 가져온 예감 거리의 한글 제목 (12/30) */
export class AddStarDraftKorean1766200000000 implements MigrationInterface {
  name = 'AddStarDraftKorean1766200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_drafts'))) return;
    const table = await queryRunner.getTable('star_drafts');
    if (table?.findColumnByName('question_ko')) return;
    await queryRunner.addColumn(
      'star_drafts',
      new TableColumn({
        name: 'question_ko',
        type: 'varchar',
        length: '300',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_drafts'))) return;
    const table = await queryRunner.getTable('star_drafts');
    if (table?.findColumnByName('question_ko'))
      await queryRunner.dropColumn('star_drafts', 'question_ko');
  }
}
