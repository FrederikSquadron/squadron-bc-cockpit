CREATE TABLE "environment_app" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment_id" uuid NOT NULL,
	"app_id" uuid NOT NULL,
	"name" text NOT NULL,
	"publisher" text NOT NULL,
	"version" text NOT NULL,
	"app_type" text,
	"state" text,
	"last_update_attempt_result" text,
	"available_version" text,
	"update_requirements" jsonb,
	"raw" jsonb NOT NULL,
	"update_raw" jsonb,
	"last_fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "details_last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "details_last_sync_status" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "details_last_sync_error_code" text;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "details_last_sync_error_message" text;--> statement-breakpoint
ALTER TABLE "environment_app" ADD CONSTRAINT "environment_app_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "environment_app_environment_id_app_id_uq" ON "environment_app" USING btree ("environment_id","app_id");