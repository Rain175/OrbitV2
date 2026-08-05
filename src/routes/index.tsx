import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Copy, Heart, Loader2, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { generateCode } from "@/lib/room";
import { useSession } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Orbit Love — A Cozy Space for Long-Distance Couples" },
      {
        name: "description",
        content:
          "Sign in with Google, pair with your partner, and share a pet, a scrapbook and perfectly synced music.",
      },
      { property: "og:title", content: "Orbit Love — A Cozy Space for Long-Distance Couples" },
      {
        property: "og:description",
        content:
          "Sign in with Google, pair with your partner, and share a pet, a scrapbook and perfectly synced music.",
      },
    ],
  }),
  component: Onboarding,
});

function Onboarding() {
  const navigate = useNavigate();
  const { user, profile, loading } = useSession();
  const [joinCode, setJoinCode] = useState("");
  const [newCode, setNewCode] = useState<string | null>(null);
  const [petName, setPetName] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);

  // Your room is remembered on the server — closing or refreshing brings you back.
  // Visiting with ?join skips the auto-resume so you can enter a different code.
  useEffect(() => {
    if (loading) return;
    const wantsSwitch =
      typeof window !== "undefined" && new URLSearchParams(window.location.search).has("join");
    if (!user || wantsSwitch) {
      setChecking(false);
      return;
    }
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("room_members")
        .select("room_id")
        .eq("user_id", user.id)
        .order("joined_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!active) return;
      if (data?.room_id) {
        const { data: room } = await supabase
          .from("rooms")
          .select("code")
          .eq("id", data.room_id)
          .maybeSingle();
        if (room?.code && active) {
          navigate({ to: "/room/$code", params: { code: room.code }, replace: true });
          return;
        }
      }
      setChecking(false);
    })();
    return () => {
      active = false;
    };
  }, [user?.id, loading]);


  async function signIn() {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) toast.error("Google sign-in failed. Try again?");
  }

  async function join(_roomId: string, code: string) {
    if (!user || !profile) return;
    const { error } = await supabase.rpc("join_room", {
      _code: code,
      _display_name: profile.name,
      ...(profile.avatar ? { _avatar_url: profile.avatar } : {}),
    });

    if (error) throw error;
    navigate({ to: "/room/$code", params: { code } });
  }


  async function createRoom() {
    setBusy(true);
    try {
      let code = generateCode();
      for (let i = 0; i < 5; i++) {
        const { data } = await supabase.from("rooms").select("id").eq("code", code).maybeSingle();
        if (!data) break;
        code = generateCode();
      }
      const { data, error } = await supabase
        .from("rooms")
        .insert({ code, pet_name: petName.trim() || "Mochi" })
        .select()
        .single();
      if (error) throw error;
      await supabase.from("music_state").insert({ room_id: data.id });
      if (user && profile) {
        await supabase.from("room_members").insert({
          room_id: data.id,
          user_id: user.id,
          display_name: profile.name,
          avatar_url: profile.avatar,
        });
      }
      setNewCode(code);
      toast.success("Your orbit is ready!");
    } catch {
      toast.error("Couldn't create a room. Try again?");
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom(code: string) {
    const clean = code.trim();
    if (!/^\d{6}$/.test(clean)) {
      toast.error("Room codes are 6 digits.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase
        .from("rooms")
        .select("id")
        .eq("code", clean)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        toast.error("No orbit found with that code.");
        return;
      }
      await join(data.id, clean);
    } catch (error) {
      toast.error(
        error instanceof Error ? `Couldn't join: ${error.message}` : "Couldn't join that room.",
      );
    } finally {
      setBusy(false);
    }
  }


  const header = (
    <header className="text-center">
      <div className="gradient-love mx-auto flex size-16 items-center justify-center rounded-3xl shadow-[var(--shadow-soft)]">
        <Heart className="size-8 text-primary-foreground" fill="currentColor" />
      </div>
      <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Orbit Love</h1>
      <p className="mt-3 text-base text-muted-foreground">
        A tiny shared world for two — a pet you raise together, a scrapbook of your favourite days,
        and music you hear at the exact same second.
      </p>
    </header>
  );

  if (loading || checking) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-5">
        {header}
        <Loader2 className="size-7 animate-spin text-primary" />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-8 px-5 py-14">
        {header}
        <section className="card-cute w-full p-6 text-center">
          <h2 className="text-xl font-semibold">Sign in to start</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            We use your Google name and photo so your partner knows it's you.
          </p>
          <Button size="lg" className="mt-5 w-full" onClick={signIn}>
            Continue with Google
          </Button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-8 px-5 py-14">
      {header}
      <p className="-mt-4 text-sm text-muted-foreground">Signed in as {profile?.name}</p>

      <section className="card-cute w-full p-6">
        <h2 className="text-xl font-semibold">Start a new orbit</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Generate a code and send it to your partner.
        </p>
        <div className="mt-4 space-y-2">
          <Label htmlFor="pet">Name your pet</Label>
          <Input
            id="pet"
            placeholder="e.g. Mochi"
            value={petName}
            onChange={(e) => setPetName(e.target.value)}
            maxLength={24}
          />
        </div>

        {newCode ? (
          <div className="mt-5 rounded-2xl border border-dashed border-primary/40 bg-secondary/40 p-5 text-center">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Your code</p>
            <p className="font-display text-4xl font-bold tracking-[0.3em] text-primary">
              {newCode}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard?.writeText(newCode);
                  toast.success("Code copied");
                }}
              >
                <Copy /> Copy code
              </Button>
              <Button onClick={() => navigate({ to: "/room/$code", params: { code: newCode } })}>
                Enter orbit
              </Button>
            </div>
          </div>
        ) : (
          <Button className="mt-5 w-full" size="lg" disabled={busy} onClick={createRoom}>
            <Sparkles /> Generate 6-digit code
          </Button>
        )}
      </section>

      <section className="card-cute w-full p-6">
        <h2 className="text-xl font-semibold">Join your partner</h2>
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            joinRoom(joinCode);
          }}
        >
          <Input
            inputMode="numeric"
            placeholder="123456"
            className="text-center text-2xl tracking-[0.4em]"
            value={joinCode}
            maxLength={6}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ""))}
          />
          <Button type="submit" size="lg" variant="secondary" disabled={busy}>
            Join
          </Button>
        </form>
      </section>
    </main>
  );
}
