CREATE TABLE "bulk_run_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"environment_id" uuid,
	"customer_name" text NOT NULL,
	"tenant_name" text NOT NULL,
	"environment_name" text NOT NULL,
	"environment_type" text NOT NULL,
	"app_id" uuid,
	"app_name" text,
	"app_publisher" text,
	"from_version" text,
	"target_version" text,
	"sequence" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"operation_id" text,
	"operation_status" text,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bulk_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"parameters" jsonb NOT NULL,
	"started_by_name" text NOT NULL,
	"started_by_email" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "bulk_run_item" ADD CONSTRAINT "bulk_run_item_run_id_bulk_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."bulk_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_run_item" ADD CONSTRAINT "bulk_run_item_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bulk_run_item_run_id_idx" ON "bulk_run_item" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "bulk_run_item_environment_id_idx" ON "bulk_run_item" USING btree ("environment_id");--> statement-breakpoint
CREATE INDEX "bulk_run_started_at_idx" ON "bulk_run" USING btree ("started_at");