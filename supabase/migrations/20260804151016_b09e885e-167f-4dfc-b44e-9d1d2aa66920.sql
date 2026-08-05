CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  pet_name text NOT NULL DEFAULT 'Mochi',
  hunger int NOT NULL DEFAULT 70,
  happiness int NOT NULL DEFAULT 70,
  sleep int NOT NULL DEFAULT 70,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  title text NOT NULL,
  memory_date date NOT NULL DEFAULT current_date,
  caption text,
  image_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memories_room_idx ON public.memories(room_id, memory_date DESC);

CREATE TABLE public.music_state (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  video_id text,
  title text,
  is_playing boolean NOT NULL DEFAULT false,
  position_seconds double precision NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.memories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_state TO anon, authenticated;
GRANT ALL ON public.rooms TO service_role;
GRANT ALL ON public.memories TO service_role;
GRANT ALL ON public.music_state TO service_role;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_state ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rooms open" ON public.rooms FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "memories open" ON public.memories FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "music open" ON public.music_state FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.memories REPLICA IDENTITY FULL;
ALTER TABLE public.music_state REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.memories;
ALTER PUBLICATION supabase_realtime ADD TABLE public.music_state;