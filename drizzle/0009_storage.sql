CREATE TABLE "storage_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment_id" uuid NOT NULL,
	"storage_kb" bigint,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "storage_kb" bigint;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "storage_fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_used_kb" bigint;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_quota_kb" bigint;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "production_quota" integer;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "sandbox_quota" integer;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "quotas_raw" jsonb;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_last_sync_status" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_last_sync_error_code" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "storage_last_sync_error_message" text;--> statement-breakpoint
ALTER TABLE "storage_snapshot" ADD CONSTRAINT "storage_snapshot_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "storage_snapshot_environment_id_taken_at_idx" ON "storage_snapshot" USING btree ("environment_id","taken_at");