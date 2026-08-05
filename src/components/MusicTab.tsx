import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import {
  formatTime,
  type MusicState,
  type QueueTrack,
  type RepeatMode,
  type Room,
} from "@/lib/room";
import { getAudioStream, searchTracks, type Track } from "@/lib/piped.functions";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApi: Promise<any> | null = null;
function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(script);
    });
  }
  return ytApi;
}

function expectedPosition(state: MusicState) {
  if (!state.is_playing) return state.position_seconds;
  const drift = (Date.now() - new Date(state.updated_at).getTime()) / 1000;
  return state.position_seconds + Math.max(0, drift);
}

export function MusicTab({ room, music }: { room: Room; music: MusicState | null }) {
  const search = useServerFn(searchTracks);
  const resolve = useServerFn(getAudioStream);

  const audioRef = useRef<HTMLAudioElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytRef = useRef<any>(null);
  const engine = useRef<"html5" | "yt">("html5");
  const loadedFor = useRef<string | null>(null);
  const musicRef = useRef<MusicState | null>(music);
  const [readyId, setReadyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [position, setPosition] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);

  const videoId = music?.video_id ?? null;
  const playing = music?.is_playing ?? false;
  const duration = music?.duration ?? 0;
  const queue: QueueTrack[] = music?.queue ?? [];
  const queueIndex = music?.queue_index ?? 0;
  const repeatMode: RepeatMode = music?.repeat_mode ?? "off";
  const shuffle = music?.shuffle ?? false;

  musicRef.current = music;

  const push = useCallback(
    async (patch: Partial<MusicState>) => {
      const current = musicRef.current;
      await supabase.from("music_state").upsert({
        room_id: room.id,
        video_id: current?.video_id ?? null,
        title: current?.title ?? null,
        artist: current?.artist ?? null,
        thumbnail: current?.thumbnail ?? null,
        duration: current?.duration ?? null,
        is_playing: current?.is_playing ?? false,
        position_seconds: current?.position_seconds ?? 0,
        queue: current?.queue ?? [],
        queue_index: current?.queue_index ?? 0,
        repeat_mode: current?.repeat_mode ?? "off",
        shuffle: current?.shuffle ?? false,
        ...patch,
        updated_at: new Date().toISOString(),
      } as never);
    },
    [room.id],
  );

  function currentTime() {
    if (engine.current === "yt") return ytRef.current?.getCurrentTime?.() ?? 0;
    return audioRef.current?.currentTime ?? 0;
  }

  function engineSeek(seconds: number) {
    if (engine.current === "yt") ytRef.current?.seekTo?.(seconds, true);
    else if (audioRef.current) audioRef.current.currentTime = seconds;
  }

  function enginePlay() {
    if (engine.current === "yt") ytRef.current?.playVideo?.();
    else void audioRef.current?.play().catch(() => undefined);
  }

  function enginePause() {
    if (engine.current === "yt") ytRef.current?.pauseVideo?.();
    else audioRef.current?.pause();
  }

  async function playViaYouTube(id: string, startAt: number, autoplay: boolean) {
    engine.current = "yt";
    audioRef.current?.pause();
    const YT = await loadYouTubeApi();
    if (!ytRef.current && ytHostRef.current) {
      ytRef.current = new YT.Player(ytHostRef.current, {
        height: "1",
        width: "1",
        playerVars: { playsinline: 1, controls: 0 },
      });
      await new Promise<void>((done) => {
        const check = setInterval(() => {
          if (ytRef.current?.loadVideoById) {
            clearInterval(check);
            done();
          }
        }, 120);
      });
    }
    ytRef.current?.setVolume?.(muted ? 0 : Math.round(volume * 100));
    if (autoplay) ytRef.current?.loadVideoById?.(id, startAt);
    else ytRef.current?.cueVideoById?.(id, startAt);
  }

  // ----- queue helpers -------------------------------------------------
  function trackPatch(track: QueueTrack) {
    return {
      video_id: track.videoId,
      title: track.title,
      artist: track.artist,
      thumbnail: track.thumbnail,
      duration: track.duration,
    };
  }

  const playAt = useCallback(
    async (index: number, list: QueueTrack[] = queue) => {
      const track = list[index];
      if (!track) return;
      await push({
        ...trackPatch(track),
        queue: list,
        queue_index: index,
        is_playing: true,
        position_seconds: 0,
      });
    },
    [push, queue],
  );

  const nextIndex = useCallback(
    (manual: boolean) => {
      const list = musicRef.current?.queue ?? [];
      const idx = musicRef.current?.queue_index ?? 0;
      const mode = musicRef.current?.repeat_mode ?? "off";
      if (!list.length) return -1;
      if (!manual && mode === "one") return idx;
      if (musicRef.current?.shuffle && list.length > 1) {
        let pick = idx;
        while (pick === idx) pick = Math.floor(Math.random() * list.length);
        return pick;
      }
      if (idx + 1 < list.length) return idx + 1;
      return mode === "all" || manual ? 0 : -1;
    },
    [],
  );

  const skipNext = useCallback(
    async (manual = true) => {
      const list = musicRef.current?.queue ?? [];
      const idx = nextIndex(manual);
      if (idx < 0) {
        await push({ is_playing: false, position_seconds: 0 });
        return;
      }
      await playAt(idx, list);
    },
    [nextIndex, playAt, push],
  );

  const skipPrev = useCallback(async () => {
    const list = musicRef.current?.queue ?? [];
    const idx = musicRef.current?.queue_index ?? 0;
    if (currentTime() > 4 || idx === 0) {
      await push({ position_seconds: 0, is_playing: true });
      return;
    }
    await playAt(idx - 1, list);
  }, [playAt, push]);

  const togglePlay = useCallback(async () => {
    await push({
      is_playing: !(musicRef.current?.is_playing ?? false),
      position_seconds: currentTime(),
    });
  }, [push]);

  // ----- load the shared track ----------------------------------------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (loadedFor.current === videoId) return;

    setReadyId(null);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    ytRef.current?.stopVideo?.();
    ytRef.current?.pauseVideo?.();
    setPosition(0);

    if (!videoId) {
      loadedFor.current = null;
      setBuffering(false);
      return;
    }

    loadedFor.current = videoId;
    const requestedFor = videoId;
    const startAt = music ? expectedPosition(music) : 0;
    setBuffering(true);
    resolve({ data: videoId })
      .then((stream) => {
        if (loadedFor.current !== requestedFor) return;
        engine.current = "html5";
        ytRef.current?.stopVideo?.();
        audio.src = stream.url;
        audio.currentTime = startAt;
        setReadyId(requestedFor);
        if (playing) void audio.play().catch(() => undefined);
      })
      .catch(async () => {
        if (loadedFor.current !== requestedFor) return;
        await playViaYouTube(requestedFor, startAt, playing);
        if (loadedFor.current === requestedFor) setReadyId(requestedFor);
      })
      .finally(() => {
        if (loadedFor.current === requestedFor) setBuffering(false);
      });
  }, [videoId]);

  // ----- follow shared play/pause + timestamp --------------------------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !videoId || readyId !== videoId || !music) return;
    const target = expectedPosition(music);
    if (Math.abs(currentTime() - target) > 1) engineSeek(target);
    if (music.is_playing) enginePlay();
    else enginePause();
  }, [music?.is_playing, music?.position_seconds, music?.updated_at, videoId, readyId]);

  // ----- re-sync after the phone wakes from lock / tab returns ---------
  useEffect(() => {
    async function resync() {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase
        .from("music_state")
        .select("*")
        .eq("room_id", room.id)
        .maybeSingle();
      const fresh = (data ?? null) as MusicState | null;
      if (!fresh || !fresh.video_id || readyId !== fresh.video_id) return;
      const target = expectedPosition(fresh);
      if (Math.abs(currentTime() - target) > 1) engineSeek(target);
      if (fresh.is_playing) enginePlay();
      else enginePause();
    }
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);
    window.addEventListener("pageshow", resync);
    return () => {
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
      window.removeEventListener("pageshow", resync);
    };
  }, [room.id, readyId]);

  // Heartbeat: while playing, gently correct drift even if a realtime
  // event was missed while the screen was off.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const state = musicRef.current;
      if (!state?.is_playing || readyId !== state.video_id) return;
      const target = expectedPosition(state);
      if (Math.abs(currentTime() - target) > 2) engineSeek(target);
    }, 5000);
    return () => clearInterval(timer);
  }, [playing, readyId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = muted ? 0 : volume;
    ytRef.current?.setVolume?.(muted ? 0 : Math.round(volume * 100));
  }, [volume, muted]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!scrubbing && engine.current === "yt") setPosition(currentTime());
    }, 500);
    return () => clearInterval(timer);
  }, [scrubbing]);

  // ----- lock-screen / background media controls -----------------------
  useEffect(() => {
    if (!("mediaSession" in navigator) || !music?.title) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: music.title,
      artist: music.artist ?? "Orbit Love",
      album: `Room ${room.code}`,
      artwork: music.thumbnail
        ? [{ src: music.thumbnail, sizes: "512x512", type: "image/jpeg" }]
        : [],
    });
    navigator.mediaSession.playbackState = music.is_playing ? "playing" : "paused";
  }, [music?.title, music?.artist, music?.thumbnail, music?.is_playing, room.code]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => void push({ is_playing: true, position_seconds: currentTime() })],
      ["pause", () => void push({ is_playing: false, position_seconds: currentTime() })],
      ["nexttrack", () => void skipNext(true)],
      ["previoustrack", () => void skipPrev()],
      [
        "seekbackward",
        () => void push({ position_seconds: Math.max(0, currentTime() - 10), is_playing: playing }),
      ],
      [
        "seekforward",
        () => void push({ position_seconds: currentTime() + 10, is_playing: playing }),
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* unsupported action */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      }
    };
  }, [push, skipNext, skipPrev, playing]);

  useEffect(() => {
    return () => {
      ytRef.current?.destroy?.();
      ytRef.current = null;
    };
  }, []);

  // ----- search --------------------------------------------------------
  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const items = await search({ data: query });
      setResults(items);
      if (!items.length) toast.info("No songs found — try a different search.");
    } catch {
      toast.error("Music search is unavailable right now.");
    } finally {
      setSearching(false);
    }
  }

  async function playNow(track: Track) {
    const list = [...queue];
    const at = Math.min(queueIndex + (list.length ? 1 : 0), list.length);
    list.splice(at, 0, track);
    await playAt(at, list);
  }

  async function addToQueue(track: Track) {
    const list = [...queue, track];
    if (!videoId) {
      await playAt(list.length - 1, list);
      return;
    }
    await push({ queue: list });
    toast.success(`Added “${track.title}” to the queue`);
  }

  async function removeFromQueue(index: number) {
    const list = queue.filter((_, i) => i !== index);
    if (index === queueIndex) {
      if (!list.length) {
        await push({
          queue: [],
          queue_index: 0,
          video_id: null,
          title: null,
          artist: null,
          thumbnail: null,
          duration: null,
          is_playing: false,
          position_seconds: 0,
        });
        return;
      }
      await playAt(Math.min(index, list.length - 1), list);
      return;
    }
    await push({
      queue: list,
      queue_index: index < queueIndex ? queueIndex - 1 : queueIndex,
    });
  }

  const shownPosition = scrubbing
    ? position
    : engine.current === "yt"
      ? position
      : (audioRef.current?.currentTime ?? 0);

  const upNext = queue.slice(queueIndex + 1);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <div className="card-cute relative overflow-hidden p-6">
          <audio
            ref={audioRef}
            preload="auto"
            playsInline
            onTimeUpdate={(e) => !scrubbing && setPosition(e.currentTarget.currentTime)}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onEnded={() => void skipNext(false)}
          />
          <div className="pointer-events-none absolute size-px overflow-hidden opacity-0">
            <div ref={ytHostRef} />
          </div>

          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-end">
            <div className="relative size-40 shrink-0 overflow-hidden rounded-3xl bg-secondary shadow-[var(--shadow-soft)]">
              {music?.thumbnail ? (
                <img
                  src={music.thumbnail}
                  alt={music.title ? `Album art for ${music.title}` : "Album art"}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center">
                  <Music2 className="size-10 text-primary" />
                </div>
              )}
              {buffering && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/60">
                  <Loader2 className="size-7 animate-spin text-primary" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                Playing together
              </p>
              <h2 className="truncate font-display text-2xl font-bold">
                {music?.title ?? "Nothing playing yet"}
              </h2>
              <p className="truncate text-sm text-muted-foreground">
                {music?.artist ?? "Search for a song to start the vibe"}
              </p>
              {queue.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Track {Math.min(queueIndex + 1, queue.length)} of {queue.length}
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 space-y-2">
            <Slider
              value={[Math.min(shownPosition, duration || shownPosition || 1)]}
              max={duration || Math.max(shownPosition, 1)}
              step={1}
              disabled={!videoId}
              onValueChange={([v]) => {
                setScrubbing(true);
                setPosition(v ?? 0);
              }}
              onValueCommit={([v]) => {
                setScrubbing(false);
                void push({ position_seconds: v ?? 0, is_playing: playing });
              }}
            />
            <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
              <span>{formatTime(shownPosition)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <Button
              variant={shuffle ? "default" : "ghost"}
              size="icon"
              className="rounded-full"
              aria-label="Shuffle"
              onClick={() => push({ shuffle: !shuffle })}
            >
              <Shuffle />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              className="rounded-full"
              aria-label="Previous track"
              disabled={!videoId}
              onClick={() => void skipPrev()}
            >
              <SkipBack />
            </Button>
            <Button
              size="lg"
              className="size-14 rounded-full"
              aria-label={playing ? "Pause for both" : "Play for both"}
              disabled={!videoId}
              onClick={() => void togglePlay()}
            >
              {playing ? <Pause className="size-6" /> : <Play className="size-6" />}
            </Button>
            <Button
              variant="secondary"
              size="icon"
              className="rounded-full"
              aria-label="Next track"
              disabled={!queue.length}
              onClick={() => void skipNext(true)}
            >
              <SkipForward />
            </Button>
            <Button
              variant={repeatMode === "off" ? "ghost" : "default"}
              size="icon"
              className="rounded-full"
              aria-label={`Repeat: ${repeatMode}`}
              onClick={() =>
                push({
                  repeat_mode:
                    repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off",
                })
              }
            >
              {repeatMode === "one" ? <Repeat1 /> : <Repeat />}
            </Button>

            <div className="ml-auto flex w-40 items-center gap-2">
              <button
                aria-label={muted ? "Unmute" : "Mute"}
                onClick={() => setMuted((m) => !m)}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </button>
              <Slider
                value={[muted ? 0 : volume * 100]}
                max={100}
                step={1}
                onValueChange={([v]) => {
                  setMuted(false);
                  setVolume((v ?? 0) / 100);
                }}
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Volume is yours alone — track, queue, timestamp and play state are shared live.
            Keep this tab open and playback continues in the background, with controls on your
            lock screen.
          </p>
        </div>

        <div className="card-cute space-y-3 p-6">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <ListMusic className="size-5 text-primary" /> Up next
            <span className="text-sm font-normal text-muted-foreground">({upNext.length})</span>
          </h2>
          {queue.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Your queue is empty — add songs from the search panel.
            </p>
          )}
          <ul className="space-y-1">
            {queue.map((track, index) => (
              <li
                key={`${track.videoId}-${index}`}
                className={`flex items-center gap-3 rounded-2xl p-2 ${
                  index === queueIndex ? "bg-secondary/70" : ""
                }`}
              >
                <button
                  onClick={() => void playAt(index)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                    {index === queueIndex && playing ? "♪" : index + 1}
                  </span>
                  {track.thumbnail ? (
                    <img src={track.thumbnail} alt="" className="size-10 rounded-lg object-cover" />
                  ) : (
                    <span className="flex size-10 items-center justify-center rounded-lg bg-secondary">
                      <Music2 className="size-4 text-primary" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{track.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {track.artist}
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {formatTime(track.duration)}
                  </span>
                </button>
                <button
                  aria-label={`Remove ${track.title} from queue`}
                  onClick={() => void removeFromQueue(index)}
                  className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="card-cute h-fit space-y-4 p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Search className="size-5 text-primary" /> Find a song
        </h2>
        <form onSubmit={runSearch} className="flex gap-2">
          <Input
            placeholder="Song or artist"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button type="submit" disabled={searching}>
            {searching ? <Loader2 className="animate-spin" /> : <Search />}
          </Button>
        </form>
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {results.map((track) => (
            <div
              key={track.videoId}
              className="flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-secondary/70"
            >
              <button
                onClick={() => void playNow(track)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                {track.thumbnail ? (
                  <img
                    src={track.thumbnail}
                    alt=""
                    className="size-12 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary">
                    <Music2 className="size-5 text-primary" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{track.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {track.artist}
                  </span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatTime(track.duration)}
                </span>
              </button>
              <button
                aria-label={`Add ${track.title} to queue`}
                onClick={() => void addToQueue(track)}
                className="shrink-0 rounded-full p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Plus className="size-4" />
              </button>
            </div>
          ))}
          {!results.length && (
            <p className="text-sm text-muted-foreground">
              Tap a result to play it now, or use + to add it to your shared queue.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
