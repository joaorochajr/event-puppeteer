ALTER TABLE "event" ADD COLUMN "updatedAt" timestamp;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reviewState" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reviewText" jsonb;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reviewBanner" jsonb;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reviewDecidedBy" text;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reviewDecidedAt" timestamp;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_reviewDecidedBy_user_id_fk" FOREIGN KEY ("reviewDecidedBy") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_review_state" CHECK ("event"."reviewState" IN ('approved', 'in_review', 'rejected'));
