CREATE TABLE "customer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"jira_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"entra_tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_name_lower_uq" ON "customer" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "customer_jira_key_uq" ON "customer" USING btree ("jira_key");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_entra_tenant_id_uq" ON "tenant" USING btree ("entra_tenant_id");--> statement-breakpoint
CREATE INDEX "tenant_customer_id_idx" ON "tenant" USING btree ("customer_id");