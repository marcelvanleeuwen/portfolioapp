ALTER TYPE "public"."TransactionType" ADD VALUE 'REWARD';--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "externalId" text;--> statement-breakpoint
CREATE UNIQUE INDEX "Transaction_accountId_externalId_key" ON "Transaction" USING btree ("accountId","externalId");