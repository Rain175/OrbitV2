CREATE OR REPLACE FUNCTION public.join_room(_code text, _display_name text DEFAULT NULL, _avatar_url text DEFAULT NULL)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _room public.rooms;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT * INTO _room FROM public.rooms WHERE code = _code;
  IF _room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  INSERT INTO public.room_members (room_id, user_id, display_name, avatar_url)
  VALUES (_room.id, _uid, _display_name, _avatar_url)
  ON CONFLICT (room_id, user_id)
  DO UPDATE SET display_name = EXCLUDED.display_name, avatar_url = EXCLUDED.avatar_url;

  RETURN _room;
END;
$$;

REVOKE ALL ON FUNCTION public.join_room(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room(text, text, text) TO authenticated;