import { MigrationInterface, QueryRunner } from 'typeorm';

export class ConfirmUser1775874346979 implements MigrationInterface {
  name = 'ConfirmUser1775874346979';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "isEmailConfirmed" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "emailConfirmationToken" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "emailConfirmationExpires" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "emailConfirmationExpires"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "emailConfirmationToken"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "isEmailConfirmed"`,
    );
  }
}
