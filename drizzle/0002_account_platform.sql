-- Mexem was the only choice so far, so existing accounts get that one.
ALTER TABLE "Account" ADD COLUMN "platform" text DEFAULT 'mexem' NOT NULL;--> statement-breakpoint
ALTER TABLE "Account" ALTER COLUMN "platform" DROP DEFAULT;
