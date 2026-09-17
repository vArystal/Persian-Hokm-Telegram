CREATE TABLE IF NOT EXISTS "player_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"player_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_key" text NOT NULL,
	"display_name" text,
	"meta" jsonb DEFAULT '{}' NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_identities_provider_key_uq" ON "player_identities" ("provider","provider_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_identities_player_idx" ON "player_identities" ("player_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "otp_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"player_id" text,
	"purpose" text NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "otp_challenges_phone_idx" ON "otp_challenges" ("purpose","phone");
