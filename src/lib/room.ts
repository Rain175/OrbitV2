export type Room = {
  id: string;
  code: string;
  pet_name: string;
  hunger: number;
  happiness: number;
  sleep: number;
};

export type Memory = {
  id: string;
  room_id: string;
  title: string;
  memory_date: string;
  caption: string | null;
  image_url: string;
  created_at: string;
};

export type RoomMember = {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  joined_at: string;
};

export type QueueTrack = {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string | null;
  duration: number;
};

export type RepeatMode = "off" | "all" | "one";

export type MusicState = {
  room_id: string;
  video_id: string | null;
  title: string | null;
  artist: string | null;
  thumbnail: string | null;
  duration: number | null;
  is_playing: boolean;
  position_seconds: number;
  updated_at: string;
  queue: QueueTrack[];
  queue_index: number;
  repeat_mode: RepeatMode;
  shuffle: boolean;
};

export function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function clamp(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
