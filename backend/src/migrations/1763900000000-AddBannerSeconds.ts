import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 배너 초 단위 판매: 광고마다 노출 초 (기존 배너는 5초) */
export class AddBannerSeconds1763900000000 implements MigrationInterface {
  name = 'AddBannerSeconds1763900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('ad_banners', 'display_seconds')) return;
    await queryRunner.addColumn(
      'ad_banners',
      new TableColumn({ name: 'display_seconds', type: 'integer', default: 5 }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('ad_banners', 'display_seconds'))
      await queryRunner.dropColumn('ad_banners', 'display_seconds');
  }
}
