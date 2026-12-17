import { MigrationInterface, QueryRunner } from 'typeorm';

/** 광고 누르면 갈 텔레그램 링크를 비워도 되게 (12/17 사장님 요청): 배너·한 줄 광고 link 를 NULL 허용 */
export class AdLinkOptional1764900000000 implements MigrationInterface {
  name = 'AdLinkOptional1764900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['ad_banners', 'text_ads']) {
      if (!(await queryRunner.hasTable(table))) continue;
      await queryRunner.query(`ALTER TABLE "${table}" ALTER COLUMN "link" DROP NOT NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['ad_banners', 'text_ads']) {
      if (!(await queryRunner.hasTable(table))) continue;
      await queryRunner.query(`UPDATE "${table}" SET "link" = '' WHERE "link" IS NULL`);
      await queryRunner.query(`ALTER TABLE "${table}" ALTER COLUMN "link" SET NOT NULL`);
    }
  }
}
