CREATE TABLE "auth_session" (
	"id_hash" text PRIMARY KEY NOT NULL,
	"user_object_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"home_account_id" text NOT NULL,
	"user_name" text NOT NULL,
	"user_email" text NOT NULL,
	"token_cache" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "auth_session_expires_at_idx" ON "auth_session" USING btree ("expires_at");