CREATE TABLE "add_on_app" (
	"add_on_id" uuid NOT NULL,
	"app_id" uuid NOT NULL,
	"name" text NOT NULL,
	"publisher" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"added_by" text NOT NULL,
	CONSTRAINT "add_on_app_add_on_id_app_id_pk" PRIMARY KEY("add_on_id","app_id")
);
--> statement-breakpoint
CREATE TABLE "add_on" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "add_on_app" ADD CONSTRAINT "add_on_app_add_on_id_add_on_id_fk" FOREIGN KEY ("add_on_id") REFERENCES "public"."add_on"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "add_on_app_app_id_idx" ON "add_on_app" USING btree ("app_id");--> statement-breakpoint
CREATE UNIQUE INDEX "add_on_name_lower_uq" ON "add_on" USING btree (lower("name"));