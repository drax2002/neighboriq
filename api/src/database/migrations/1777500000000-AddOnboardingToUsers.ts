import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOnboardingToUsers1777500000000 implements MigrationInterface {
  name = 'AddOnboardingToUsers1777500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "isOnboarded" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "users" ADD "housingIntent" character varying`);
    await queryRunner.query(`ALTER TABLE "users" ADD "isStudent" boolean`);
    await queryRunner.query(`ALTER TABLE "users" ADD "university" character varying`);
    await queryRunner.query(`ALTER TABLE "users" ADD "preferences" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "preferences"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "university"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "isStudent"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "housingIntent"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "isOnboarded"`);
  }
}
