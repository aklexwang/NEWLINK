import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 검색 결과 배너 (12/18): 이 단어가 검색어에 들어 있을 때만 보이기 (비우면 모든 검색) */
export class AddBannerKeywords1765500000000 implements MigrationInterface {
  name = 'AddBannerKeywords1765500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ad_banners'))) return;
    if (await queryRunner.hasColumn('ad_banners', 'keywords')) return;
    await queryRunner.addColumn(
      'ad_banners',
      new TableColumn({
        name: 'keywords',
        type: 'varchar',
        length: '300',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('ad_banners', 'keywords'))
      await queryRunner.dropColumn('ad_banners', 'keywords');
  }
}
