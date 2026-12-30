import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 공지 채널 입장 별을 한 번만 주기 위한 표시 (12/30) */
export class AddStarChannelGiven1766000000000 implements MigrationInterface {
  name = 'AddStarChannelGiven1766000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_accounts'))) return;
    const table = await queryRunner.getTable('star_accounts');
    if (table?.findColumnByName('channel_given')) return;
    await queryRunner.addColumn(
      'star_accounts',
      new TableColumn({
        name: 'channel_given',
        type: 'boolean',
        default: false,
        isNullable: false,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('star_accounts'))) return;
    const table = await queryRunner.getTable('star_accounts');
    if (table?.findColumnByName('channel_given'))
      await queryRunner.dropColumn('star_accounts', 'channel_given');
  }
}
