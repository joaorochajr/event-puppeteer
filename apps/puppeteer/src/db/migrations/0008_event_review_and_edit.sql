ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "reviewState" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "reviewText" jsonb;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "reviewBanner" jsonb;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "reviewDecidedBy" text;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "reviewDecidedAt" timestamp;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_reviewDecidedBy_user_id_fk') THEN
    ALTER TABLE "event" ADD CONSTRAINT "event_reviewDecidedBy_user_id_fk" FOREIGN KEY ("reviewDecidedBy") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_review_state') THEN
    ALTER TABLE "event" ADD CONSTRAINT "event_review_state" CHECK ("event"."reviewState" IN ('approved', 'in_review', 'rejected'));
  END IF;
END $$;
