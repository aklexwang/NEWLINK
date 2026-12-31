import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * 예감 정산 장부 (12/31): 우리가 회수한 달 / 우리가 보탠 달.
 * 맞힌 사람에게 최소 1개를 보장하면서 모자란 만큼을 우리가 메우기로 해서,
 * 얼마가 오갔는지 예감마다 적어 둔다.
 */
export class AddPredictionHouse1766600000000 implements MigrationInterface {
  name = 'AddPredictionHouse1766600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_predictions'))) return;
    const table = await queryRunner.getTable('star_predictions');
    for (const name of ['house_in', 'house_out']) {
      if (table?.findColumnByName(name)) continue;
      await queryRunner.addColumn(
        'star_predictions',
        new TableColumn({
          name,
          type: 'integer',
          isNullable: false,
          default: 0,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_predictions'))) return;
    const table = await queryRunner.getTable('star_predictions');
    for (const name of ['house_out', 'house_in'])
      if (table?.findColumnByName(name))
        await queryRunner.dropColumn('star_predictions', name);
  }
}
