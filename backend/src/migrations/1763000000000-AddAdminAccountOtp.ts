import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 하위 어드민마다 Google OTP */
export class AddAdminAccountOtp1763000000000 implements MigrationInterface {
  name = 'AddAdminAccountOtp1763000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('admin_accounts', 'otp_secret')))
      await queryRunner.addColumn(
        'admin_accounts',
        new TableColumn({
          name: 'otp_secret',
          type: 'varchar',
          length: '200',
          isNullable: true,
        }),
      );
    if (!(await queryRunner.hasColumn('admin_accounts', 'otp_last_step')))
      await queryRunner.addColumn(
        'admin_accounts',
        new TableColumn({
          name: 'otp_last_step',
          type: 'integer',
          isNullable: true,
        }),
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('admin_accounts', 'otp_last_step'))
      await queryRunner.dropColumn('admin_accounts', 'otp_last_step');
    if (await queryRunner.hasColumn('admin_accounts', 'otp_secret'))
      await queryRunner.dropColumn('admin_accounts', 'otp_secret');
  }
}
