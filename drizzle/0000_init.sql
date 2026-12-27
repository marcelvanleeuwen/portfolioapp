CREATE TYPE "public"."AssetType" AS ENUM('ETF');--> statement-breakpoint
CREATE TYPE "public"."TransactionType" AS ENUM('BUY', 'SELL');--> statement-breakpoint
CREATE TABLE "Asset" (
	"id" text PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"name" text NOT NULL,
	"isin" text,
	"currency" text NOT NULL,
	"exchange" text,
	"type" "AssetType" DEFAULT 'ETF' NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "FxRate" (
	"pair" text PRIMARY KEY NOT NULL,
	"rate" double precision NOT NULL,
	"fetchedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Quote" (
	"assetId" text PRIMARY KEY NOT NULL,
	"price" double precision NOT NULL,
	"currency" text NOT NULL,
	"marketTime" timestamp (3),
	"fetchedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Transaction" (
	"id" text PRIMARY KEY NOT NULL,
	"assetId" text NOT NULL,
	"type" "TransactionType" NOT NULL,
	"date" date NOT NULL,
	"quantity" double precision NOT NULL,
	"unitPrice" double precision NOT NULL,
	"fee" double precision DEFAULT 0 NOT NULL,
	"note" text,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "public"."Asset"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "public"."Asset"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "Asset_symbol_key" ON "Asset" USING btree ("symbol");--> statement-breakpoint
CREATE INDEX "Transaction_assetId_date_idx" ON "Transaction" USING btree ("assetId","date");