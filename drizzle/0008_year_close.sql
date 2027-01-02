CREATE TABLE "YearClose" (
	"assetId" text NOT NULL,
	"year" integer NOT NULL,
	"close" double precision NOT NULL,
	"currency" text NOT NULL,
	CONSTRAINT "YearClose_pkey" PRIMARY KEY("assetId","year")
);
--> statement-breakpoint
ALTER TABLE "YearClose" ADD CONSTRAINT "YearClose_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "public"."Asset"("id") ON DELETE cascade ON UPDATE cascade;