ALTER TABLE "Asset" ADD COLUMN "okxPair" text;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "currency" text;--> statement-breakpoint
-- Until now, every transaction was in the currency of the investment.
UPDATE "Transaction" SET "currency" = "Asset"."currency" FROM "Asset" WHERE "Asset"."id" = "Transaction"."assetId";--> statement-breakpoint
ALTER TABLE "Transaction" ALTER COLUMN "currency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "fxRate" double precision DEFAULT 1 NOT NULL;