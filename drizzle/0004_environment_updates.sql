ALTER TABLE "environment" ADD COLUMN "next_update_version" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_available" boolean;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_status" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_latest_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_ignore_window" boolean;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_rollout_status" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "next_update_expected_month" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "latest_available_version" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "update_targets" jsonb;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "update_window_start" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "update_window_end" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "update_window_time_zone" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "updates_raw" jsonb;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "update_settings_raw" jsonb;