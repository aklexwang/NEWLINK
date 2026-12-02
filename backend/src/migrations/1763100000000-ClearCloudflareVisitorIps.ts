import { MigrationInterface, QueryRunner } from 'typeorm';

/** 12/2 첫날 쌓인 IP 는 실제 접속자가 아니라 Cloudflare 주소라서 지운다 */
export class ClearCloudflareVisitorIps1763100000000 implements MigrationInterface {
  name = 'ClearCloudflareVisitorIps1763100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('visitor_ips'))
      await queryRunner.query('DELETE FROM visitor_ips');
    if (await queryRunner.hasTable('admin_accounts'))
      await queryRunner.query('UPDATE admin_accounts SET last_login_ip = NULL');
  }

  public async down(): Promise<void> {
    /* 되돌릴 것 없음 */
  }
}
