import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 홈 피드 다시 올리기 (분) */
export class AddFeedBumpMinutes1764500000000 implements MigrationInterface {
  name = 'AddFeedBumpMinutes1764500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('channels', 'feed_bump_minutes')) return;
    await queryRunner.addColumn(
      'channels',
      new TableColumn({
        name: 'feed_bump_minutes',
        type: 'integer',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('channels', 'feed_bump_minutes'))
      await queryRunner.dropColumn('channels', 'feed_bump_minutes');
  }
}
