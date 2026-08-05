import { useEffect, useRef, useState } from "react";
import { Drumstick, Gamepad2, Moon, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { clamp, type Room } from "@/lib/room";
import { PetCreature, type Mood } from "@/components/PetCreature";

const MOODS: { min: number; mood: Mood; label: string }[] = [
  { min: 75, mood: "happy", label: "over the moon" },
  { min: 50, mood: "content", label: "content" },
  { min: 25, mood: "meh", label: "needs attention" },
  { min: 0, mood: "sad", label: "not doing great" },
];

function Meter({ label, value, tint }: { label: string; value: number; tint: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm font-medium">
        <span>{label}</span>
        <span className="text-muted-foreground">{value}%</span>
      </div>
      <Progress value={value} className={`mt-1.5 h-3 ${tint}`} />
    </div>
  );
}

export function PetTab({
  room,
  onLocalUpdate,
}: {
  room: Room;
  onLocalUpdate: (patch: Partial<Room>) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(room.pet_name);
  const [burst, setBurst] = useState<{ id: number; emoji: string }[]>([]);
  const petRef = useRef<HTMLDivElement>(null);

  useEffect(() => setDraftName(room.pet_name), [room.pet_name]);

  const avg = Math.round((room.hunger + room.happiness + room.sleep) / 3);
  const mood = MOODS.find((m) => avg >= m.min)!;

  async function act(patch: Partial<Room>, emoji: string) {
    const id = Date.now();
    setBurst((b) => [...b, { id, emoji }]);
    setTimeout(() => setBurst((b) => b.filter((x) => x.id !== id)), 1400);
    petRef.current?.classList.remove("animate-pop");
    void petRef.current?.offsetWidth;
    petRef.current?.classList.add("animate-pop");
    onLocalUpdate(patch);
    await supabase
      .from("rooms")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", room.id);
  }

  async function saveName() {
    setRenaming(false);
    const name = draftName.trim();
    if (!name || name === room.pet_name) return;
    onLocalUpdate({ pet_name: name });
    await supabase.from("rooms").update({ pet_name: name }).eq("id", room.id);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
      <div className="card-cute relative flex flex-col items-center justify-center overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0 opacity-60 [background:radial-gradient(circle_at_50%_20%,var(--color-secondary),transparent_65%)]" />
        <div className="relative">
          {burst.map((b, i) => (
            <span
              key={b.id}
              className="animate-float-up absolute left-1/2 top-0 text-3xl"
              style={{ marginLeft: `${(i % 3) * 26 - 26}px` }}
            >
              {b.emoji}
            </span>
          ))}
          <div ref={petRef} className="animate-bob select-none text-center">
            <div className="mx-auto flex items-center justify-center">
              <PetCreature
                mood={room.sleep > 88 ? "sleepy" : mood.mood}
                name={room.pet_name}
              />
            </div>
          </div>
        </div>

        <div className="relative mt-6 text-center">
          {renaming ? (
            <div className="flex items-center gap-2">
              <Input
                autoFocus
                value={draftName}
                maxLength={24}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveName()}
              />
              <Button size="sm" onClick={saveName}>
                Save
              </Button>
            </div>
          ) : (
            <button
              className="inline-flex items-center gap-2 text-2xl font-bold"
              onClick={() => setRenaming(true)}
            >
              {room.pet_name}
              <Pencil className="size-4 text-muted-foreground" />
            </button>
          )}
          <p className="mt-1 text-sm text-muted-foreground">is feeling {mood.label}</p>
        </div>
      </div>

      <div className="card-cute flex flex-col gap-5 p-6">
        <div className="space-y-4">
          <Meter label="Hunger" value={room.hunger} tint="[&>div]:bg-chart-1" />
          <Meter label="Happiness" value={room.happiness} tint="[&>div]:bg-chart-2" />
          <Meter label="Sleep" value={room.sleep} tint="[&>div]:bg-chart-3" />
        </div>

        <div className="mt-auto grid gap-3 sm:grid-cols-3">
          <Button
            size="lg"
            onClick={() =>
              act(
                { hunger: clamp(room.hunger + 18), happiness: clamp(room.happiness + 4) },
                "🍓",
              )
            }
          >
            <Drumstick /> Feed
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() =>
              act(
                {
                  happiness: clamp(room.happiness + 16),
                  hunger: clamp(room.hunger - 6),
                  sleep: clamp(room.sleep - 5),
                },
                "💖",
              )
            }
          >
            <Gamepad2 /> Play
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => act({ sleep: clamp(room.sleep + 22), hunger: clamp(room.hunger - 4) }, "💤")}
          >
            <Moon /> Sleep
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Every tap updates instantly on your partner's screen too.
        </p>
      </div>
    </div>
  );
}
