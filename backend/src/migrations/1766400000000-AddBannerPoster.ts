import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';
import { isSqliteDriver } from './migration-column.logic';

/**
 * 영상 배너의 첫 장면 사진 (12/30).
 * 텔레그램 PC 앱처럼 영상이 돌지 않는 곳에서도 광고가 비어 보이지 않게,
 * 첫 장면을 사진으로 따로 담아 두고 영상 대신 깔아 준다.
 */
export class AddBannerPoster1766400000000 implements MigrationInterface {
  name = 'AddBannerPoster1766400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ad_banners'))) return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const table = await queryRunner.getTable('ad_banners');
    if (!table?.findColumnByName('poster_mime'))
      await queryRunner.addColumn(
        'ad_banners',
        new TableColumn({
          name: 'poster_mime',
          type: 'varchar',
          length: '40',
          isNullable: true,
        }),
      );
    if (!table?.findColumnByName('poster_data'))
      await queryRunner.addColumn(
        'ad_banners',
        new TableColumn({
          name: 'poster_data',
          type: sqlite ? 'blob' : 'bytea',
          isNullable: true,
        }),
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ad_banners'))) return;
    const table = await queryRunner.getTable('ad_banners');
    if (table?.findColumnByName('poster_data'))
      await queryRunner.dropColumn('ad_banners', 'poster_data');
    if (table?.findColumnByName('poster_mime'))
      await queryRunner.dropColumn('ad_banners', 'poster_mime');
  }
}
