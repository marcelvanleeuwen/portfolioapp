CREATE TABLE "Account" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "accountId" text;--> statement-breakpoint
-- Existing transactions go to one new account, which can be renamed in the app.
INSERT INTO "Account" ("id", "name", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'My account', now() AT TIME ZONE 'utc', now() AT TIME ZONE 'utc'
WHERE EXISTS (SELECT 1 FROM "Transaction");--> statement-breakpoint
UPDATE "Transaction" SET "accountId" = (SELECT "id" FROM "Account");--> statement-breakpoint
ALTER TABLE "Transaction" ALTER COLUMN "accountId" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "Account_name_key" ON "Account" USING btree ("name");--> statement-breakpoint
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "public"."Account"("id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "Transaction_accountId_idx" ON "Transaction" USING btree ("accountId");