ALTER TABLE notifications ALTER COLUMN actor_user_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS meta JSONB;
--> statement-breakpoint
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
--> statement-breakpoint
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_ck;
--> statement-breakpoint
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_ck CHECK (kind IN ('comment', 'comment_reply', 'mention', 'follow', 'like', 'pick_settled', 'market_alert'));
--> statement-breakpoint
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_actor_required_ck;
--> statement-breakpoint
ALTER TABLE notifications ADD CONSTRAINT notifications_actor_required_ck CHECK (kind IN ('pick_settled', 'market_alert') OR actor_user_id IS NOT NULL);
--> statement-breakpoint
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_platform_payload_ck;
--> statement-breakpoint
ALTER TABLE notifications ADD CONSTRAINT notifications_platform_payload_ck CHECK (kind NOT IN ('pick_settled', 'market_alert') OR (meta IS NOT NULL AND dedupe_key IS NOT NULL));
--> statement-breakpoint
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_meta_shape_ck;
--> statement-breakpoint
ALTER TABLE notifications ADD CONSTRAINT notifications_meta_shape_ck CHECK (meta IS NULL OR (jsonb_typeof(meta) = 'object' AND length(meta::text) <= 1024));
--> statement-breakpoint
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_dedupe_key_len_ck;
--> statement-breakpoint
ALTER TABLE notifications ADD CONSTRAINT notifications_dedupe_key_len_ck CHECK (dedupe_key IS NULL OR char_length(dedupe_key) BETWEEN 4 AND 160);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uidx ON notifications USING btree (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS notifications_user_kind_created_idx ON notifications USING btree (user_id, kind, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_blocks (
  blocker_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT social_blocks_pk PRIMARY KEY (blocker_user_id, blocked_user_id),
  CONSTRAINT social_blocks_not_self_ck CHECK (blocker_user_id <> blocked_user_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS social_blocks_blocked_idx ON social_blocks USING btree (blocked_user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS social_blocks_blocker_created_idx ON social_blocks USING btree (blocker_user_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_preset TEXT;
--> statement-breakpoint
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_avatar_preset_ck;
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_avatar_preset_ck CHECK (avatar_preset IS NULL OR avatar_preset ~ '^pl-(0[1-9]|1[0-2])$');
