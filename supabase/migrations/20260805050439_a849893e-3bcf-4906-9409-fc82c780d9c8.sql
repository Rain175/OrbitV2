ALTER TABLE public.music_state
  ADD COLUMN IF NOT EXISTS queue jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS queue_index integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS repeat_mode text NOT NULL DEFAULT 'off',
  ADD COLUMN IF NOT EXISTS shuffle boolean NOT NULL DEFAULT false;