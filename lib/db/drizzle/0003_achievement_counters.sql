ALTER TABLE "player_profiles" ADD COLUMN "hands_played" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "matches_played" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "hakem_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "best_hakem_streak" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "perfect_hands" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "perfect_hakem_hands" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "comeback_wins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "koot_losses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "chat_messages" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "quick_joins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "night_hands" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "morning_hands" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "rooms_created" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "stake_wins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "ranked_matches" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "partner_hand_wins" jsonb;
