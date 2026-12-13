import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** 제휴문의 관리자 메모 */
export class AddAdInquiryMemo1764400000000 implements MigrationInterface {
  name = 'AddAdInquiryMemo1764400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('ad_inquiries', 'admin_memo')) return;
    await queryRunner.addColumn(
      'ad_inquiries',
      new TableColumn({ name: 'admin_memo', type: 'text', isNullable: true }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('ad_inquiries', 'admin_memo'))
      await queryRunner.dropColumn('ad_inquiries', 'admin_memo');
  }
}
