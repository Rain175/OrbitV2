import { createServerFn } from "@tanstack/react-start";

const INSTANCES = [
  "https://api.piped.private.coffee",
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.reallyaweso.me",
  "https://pipedapi.drgns.space",
];

async function tryInstances<T>(path: string): Promise<T> {
  let lastError: unknown = null;
  for (const base of INSTANCES) {
    try {
      const res = await fetch(base + path, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        lastError = new Error(`${base} responded ${res.status}`);
        continue;
      }
      const json = (await res.json()) as T & { error?: string };
      if (json && typeof json === "object" && json.error) {
        lastError = new Error(`${base}: ${json.error}`);
        continue;
      }
      return json as T;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Music service unavailable: ${String(lastError)}`);
}

export type Track = {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string | null;
  duration: number;
};

type PipedSearchItem = {
  url?: string;
  title?: string;
  uploaderName?: string;
  thumbnail?: string;
  duration?: number;
};

export const searchTracks = createServerFn({ method: "GET" })
  .inputValidator((query: string) => String(query).slice(0, 120))
  .handler(async ({ data: query }): Promise<Track[]> => {
    if (!query.trim()) return [];
    const json = await tryInstances<{ items?: PipedSearchItem[] }>(
      `/search?q=${encodeURIComponent(query)}&filter=music_songs`,
    );
    return (json.items ?? [])
      .map((item) => ({
        videoId: (item.url ?? "").split("v=")[1] ?? "",
        title: item.title ?? "Unknown track",
        artist: item.uploaderName ?? "Unknown artist",
        thumbnail: item.thumbnail ?? null,
        duration: item.duration ?? 0,
      }))
      .filter((t) => t.videoId.length === 11)
      .slice(0, 20);
  });

type PipedStreams = {
  title?: string;
  uploader?: string;
  thumbnailUrl?: string;
  duration?: number;
  audioStreams?: { url: string; bitrate: number; mimeType?: string }[];
};

export const getAudioStream = createServerFn({ method: "GET" })
  .inputValidator((videoId: string) => String(videoId).slice(0, 20))
  .handler(async ({ data: videoId }) => {
    const json = await tryInstances<PipedStreams>(`/streams/${encodeURIComponent(videoId)}`);
    const streams = (json.audioStreams ?? [])
      .filter((s) => (s.mimeType ?? "").includes("audio"))
      .sort((a, b) => b.bitrate - a.bitrate);
    const best = streams[0] ?? json.audioStreams?.[0];
    if (!best?.url) throw new Error("No audio stream found for this track");
    return {
      url: best.url,
      title: json.title ?? "Unknown track",
      artist: json.uploader ?? "Unknown artist",
      thumbnail: json.thumbnailUrl ?? null,
      duration: json.duration ?? 0,
    };
  });
