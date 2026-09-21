-- Ladder & Store: purchase requests, admin<->user threads, ladder payouts.
CREATE TABLE "purchase_requests" (
  "id" text PRIMARY KEY,
  "request_code" text NOT NULL UNIQUE,
  "player_id" text NOT NULL,
  "telegram_id" text,
  "display_name" text NOT NULL,
  "username" text NOT NULL DEFAULT '',
  "product_key" text NOT NULL,
  "product_name" text NOT NULL,
  "category" text NOT NULL,
  "price" integer NOT NULL,
  "currency" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "note" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "purchase_requests_player_idx" ON "purchase_requests" ("player_id", "created_at");

CREATE TABLE "purchase_request_messages" (
  "id" text PRIMARY KEY,
  "request_id" text NOT NULL,
  "sender" text NOT NULL,
  "text" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "purchase_request_messages_request_idx" ON "purchase_request_messages" ("request_id", "created_at");

CREATE TABLE "ladder_payouts" (
  "period_key" text PRIMARY KEY,
  "period_type" text NOT NULL,
  "paid_at" timestamptz NOT NULL DEFAULT now(),
  "recipients" jsonb NOT NULL
);
