import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Copy, Heart, Loader2, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { Memory, MusicState, Room, RoomMember } from "@/lib/room";
import { useSession } from "@/lib/auth";
import { PetTab } from "@/components/PetTab";
import { ScrapbookTab } from "@/components/ScrapbookTab";
import { MusicTab } from "@/components/MusicTab";

export const Route = createFileRoute("/room/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Your Orbit — Orbit Love" },
      {
        name: "description",
        content: "Your shared pet, scrapbook and synced music player, live for both of you.",
      },
      { property: "og:title", content: "Your Orbit — Orbit Love" },
      {
        property: "og:description",
        content: "Your shared pet, scrapbook and synced music player, live for both of you.",
      },
    ],
  }),
  component: RoomPage,
});

function RoomPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const { user, profile, loading } = useSession();
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [music, setMusic] = useState<MusicState | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/", replace: true });
  }, [loading, user]);

  useEffect(() => {
    if (!user || !profile) return;
    let active = true;
    (async () => {
      const { data } = await supabase.rpc("join_room", {
        _code: code,
        _display_name: profile.name,
        ...(profile.avatar ? { _avatar_url: profile.avatar } : {}),
      });
      if (!active) return;
      if (!data) {
        setNotFound(true);
        return;
      }
      setRoom(data as Room);

      const [{ data: mem }, { data: mus }, { data: people }] = await Promise.all([
        supabase
          .from("memories")
          .select("*")
          .eq("room_id", data.id)
          .order("memory_date", { ascending: false }),
        supabase.from("music_state").select("*").eq("room_id", data.id).maybeSingle(),
        supabase.from("room_members").select("*").eq("room_id", data.id),
      ]);
      if (!active) return;
      setMemories((mem ?? []) as Memory[]);
      setMusic((mus ?? null) as MusicState | null);
      setMembers((people ?? []) as RoomMember[]);
    })();
    return () => {
      active = false;
    };
  }, [code, user?.id]);

  useEffect(() => {
    if (!room) return;
    const channel = supabase
      .channel(`room-${room.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${room.id}` },
        (payload) => setRoom(payload.new as Room),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${room.id}` },
        (payload) => {
          setMembers((prev) => {
            if (payload.eventType === "DELETE") {
              return prev.filter((m) => m.id !== (payload.old as RoomMember).id);
            }
            const next = payload.new as RoomMember;
            return [...prev.filter((m) => m.id !== next.id), next];
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "memories", filter: `room_id=eq.${room.id}` },
        (payload) => {
          setMemories((prev) => {
            if (payload.eventType === "DELETE") {
              return prev.filter((m) => m.id !== (payload.old as Memory).id);
            }
            const next = payload.new as Memory;
            const rest = prev.filter((m) => m.id !== next.id);
            return [...rest, next].sort((a, b) => b.memory_date.localeCompare(a.memory_date));
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "music_state", filter: `room_id=eq.${room.id}` },
        (payload) => setMusic(payload.new as MusicState),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id]);

  // Phones drop realtime sockets while locked — refetch on wake.
  useEffect(() => {
    if (!room) return;
    async function refresh() {
      if (document.visibilityState !== "visible" || !room) return;
      const [{ data: r }, { data: mus }] = await Promise.all([
        supabase.from("rooms").select("*").eq("id", room.id).maybeSingle(),
        supabase.from("music_state").select("*").eq("room_id", room.id).maybeSingle(),
      ]);
      if (r) setRoom(r as Room);
      setMusic((mus ?? null) as MusicState | null);
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [room?.id]);

  async function leaveRoom() {

    if (!room || !user) return;
    await supabase.from("room_members").delete().eq("room_id", room.id).eq("user_id", user.id);
    toast.success("You left this orbit");
    navigate({ to: "/", replace: true });
  }

  if (notFound) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">That orbit doesn't exist</h1>
        <p className="text-muted-foreground">Double-check the 6-digit code with your partner.</p>
        <Button onClick={() => navigate({ to: "/" })}>Back to start</Button>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" />
      </main>
    );
  }

  const partner = members.find((m) => m.user_id !== user?.id) ?? null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-3">
          <span className="gradient-love flex size-11 items-center justify-center rounded-2xl">
            <Heart className="size-5 text-primary-foreground" fill="currentColor" />
          </span>
          <span>
            <span className="block font-display text-xl font-bold leading-tight">Orbit Love</span>
            <span className="text-xs text-muted-foreground">
              {partner
                ? `you & ${partner.display_name ?? "your partner"}`
                : "waiting for your partner to join…"}
            </span>
          </span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex -space-x-2">
            {members.map((m) =>
              m.avatar_url ? (
                <img
                  key={m.id}
                  src={m.avatar_url}
                  alt={m.display_name ?? "Member"}
                  title={m.display_name ?? ""}
                  className="size-9 rounded-full border-2 border-background object-cover"
                />
              ) : (
                <span
                  key={m.id}
                  title={m.display_name ?? ""}
                  className="flex size-9 items-center justify-center rounded-full border-2 border-background bg-secondary text-sm font-semibold"
                >
                  {(m.display_name ?? "?").charAt(0)}
                </span>
              ),
            )}
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              navigator.clipboard?.writeText(code);
              toast.success("Room code copied");
            }}
          >
            <Copy /> Room {code}
          </Button>
          <Button variant="ghost" onClick={() => navigate({ to: "/", search: { join: "1" } as never })}>
            Switch orbit
          </Button>
          <Button variant="outline" onClick={leaveRoom}>
            <LogOut /> Leave
          </Button>

        </div>
      </header>

      <Tabs defaultValue="pet">
        <TabsList className="mb-6 h-auto rounded-2xl p-1.5">
          <TabsTrigger value="pet" className="rounded-xl px-5 py-2">
            {room.pet_name}
          </TabsTrigger>
          <TabsTrigger value="scrapbook" className="rounded-xl px-5 py-2">
            Scrapbook
          </TabsTrigger>
          <TabsTrigger value="music" className="rounded-xl px-5 py-2">
            Music
          </TabsTrigger>
        </TabsList>
        <TabsContent value="pet">
          <PetTab
            room={room}
            onLocalUpdate={(patch) => setRoom((r) => (r ? { ...r, ...patch } : r))}
          />
        </TabsContent>
        <TabsContent value="scrapbook">
          <ScrapbookTab room={room} memories={memories} />
        </TabsContent>
        <TabsContent value="music">
          <MusicTab room={room} music={music} />
        </TabsContent>
      </Tabs>
    </main>
  );
}
