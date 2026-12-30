import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStripeSubscriptions1776100000000 implements MigrationInterface {
  name = 'AddStripeSubscriptions1776100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "stripeCustomerId" character varying`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscriptions" (
        "id" SERIAL NOT NULL,
        "stripeCustomerId" character varying NOT NULL,
        "stripeSubscriptionId" character varying NOT NULL,
        "stripePriceId" character varying NOT NULL,
        "status" character varying NOT NULL,
        "currentPeriodEnd" TIMESTAMP,
        "cancelAtPeriodEnd" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscriptions_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_subscriptions_subscription_id" UNIQUE ("stripeSubscriptionId")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_customer_id" ON "subscriptions" ("stripeCustomerId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscriptions_customer_id"`,
    );
    await queryRunner.query(`DROP TABLE "subscriptions"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "stripeCustomerId"`,
    );
  }
}
