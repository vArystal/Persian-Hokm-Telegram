CREATE TABLE IF NOT EXISTS "star_payments" (
	"telegram_payment_charge_id" text PRIMARY KEY NOT NULL,
	"payer_telegram_id" text NOT NULL,
	"target_player_id" text NOT NULL,
	"payload" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"refunded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "star_payments_target_player_idx" ON "star_payments" ("target_player_id");
