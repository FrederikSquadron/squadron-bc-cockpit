ALTER TABLE "bulk_run_item" ADD COLUMN "from_date_time" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bulk_run_item" ADD COLUMN "target_date_time" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bulk_run" ADD COLUMN "retry_of_run_id" uuid;--> statement-breakpoint
ALTER TABLE "bulk_run" ADD CONSTRAINT "bulk_run_retry_of_run_id_bulk_run_id_fk" FOREIGN KEY ("retry_of_run_id") REFERENCES "public"."bulk_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bulk_run_retry_of_run_id_idx" ON "bulk_run" USING btree ("retry_of_run_id");