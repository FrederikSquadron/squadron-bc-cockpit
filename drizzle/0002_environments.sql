CREATE TABLE "environment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"country_code" text,
	"status" text,
	"version" text,
	"ring_name" text,
	"location_name" text,
	"web_client_login_url" text,
	"grace_period_start_date" timestamp with time zone,
	"enforced_update_period_start_date" timestamp with time zone,
	"raw" jsonb NOT NULL,
	"last_fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "last_sync_status" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "last_sync_error_code" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "last_sync_error_message" text;--> statement-breakpoint
ALTER TABLE "environment" ADD CONSTRAINT "environment_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "environment_tenant_id_name_uq" ON "environment" USING btree ("tenant_id","name");