import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 홈 피드 필터 (회원별 카테고리·기간) */
export class AddUserFeedPrefs1763700000000 implements MigrationInterface {
  name = 'AddUserFeedPrefs1763700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('users', 'feed_prefs')) return;
    await queryRunner.addColumn(
      'users',
      new TableColumn({ name: 'feed_prefs', type: 'text', isNullable: true }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('users', 'feed_prefs'))
      await queryRunner.dropColumn('users', 'feed_prefs');
  }
}
