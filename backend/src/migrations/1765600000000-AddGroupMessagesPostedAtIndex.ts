import { MigrationInterface, QueryRunner } from 'typeorm';

/** 그룹 대화 날짜 색인: 두 글자 글 검색(최신 글부터 훑기)을 빠르게 */
export class AddGroupMessagesPostedAtIndex1765600000000 implements MigrationInterface {
  name = 'AddGroupMessagesPostedAtIndex1765600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "idx_group_messages_posted_at" ON "group_messages" ("posted_at")',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS "idx_group_messages_posted_at"',
    );
  }
}
