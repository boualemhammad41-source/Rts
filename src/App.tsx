import { useState } from "react";
import { BUILDINGS, GENERALS, UNITS } from "./game/data";
import { sfx } from "./game/sfx";
import { thumb } from "./game/sprites";
import { GameScreen } from "./ui/GameScreen";

const DIFFS = [
  { key: "easy", name: "Squire", desc: "Slower, smaller armies" },
  { key: "normal", name: "Knight", desc: "A fair fight" },
  { key: "hard", name: "Warlord", desc: "Fast, aggressive, walls & generals" },
];

export default function App() {
  const [screen, setScreen] = useState<"menu" | "game">("menu");
  const [diff, setDiff] = useState("normal");
  const [seed, setSeed] = useState(() => 1 + Math.floor(Math.random() * 9000));
  const [run, setRun] = useState(0);

  if (screen === "game") {
    return (
      <GameScreen
        key={run}
        difficulty={diff}
        seed={seed}
        onExit={() => setScreen("menu")}
        onRestart={() => { setSeed(1 + Math.floor(Math.random() * 9000)); setRun((r) => r + 1); }}
      />
    );
  }
  const featured = ["worker", "spearman", "heavy_inf", "archer", "crossbow", "cavalry", "catapult", "ram", "siege_tower", "g_storm"];
  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[radial-gradient(ellipse_at_top,#3b2a17_0%,#17110a_60%,#0a0705_100%)] px-4 py-6 text-amber-50">
      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <div className="text-5xl">🏰</div>
          <h1 className="mt-1 text-4xl font-black tracking-wide text-amber-300 drop-shadow sm:text-5xl" style={{ fontFamily: "Georgia, serif" }}>
            Banners of Iron
          </h1>
          <p className="mt-1 text-sm text-amber-100/80">A medieval real-time strategy game for touch &amp; mouse</p>
          <p className="text-[11px] text-stone-400">Godot-4-style architecture (data resources · entity nodes · signals) running in the browser</p>
        </div>

        <div className="mt-5 rounded-2xl border border-amber-800/60 bg-black/40 p-3">
          <div className="mb-2 text-xs font-bold uppercase tracking-widest text-amber-400">Difficulty</div>
          <div className="grid grid-cols-3 gap-2">
            {DIFFS.map((d) => (
              <button key={d.key} onClick={() => setDiff(d.key)} className={`rounded-xl border-2 p-2 text-center transition ${diff === d.key ? "border-amber-400 bg-amber-800/70" : "border-stone-700 bg-stone-900/80 hover:bg-stone-800"}`}>
                <div className="text-sm font-extrabold">{d.name}</div>
                <div className="text-[10px] text-stone-300">{d.desc}</div>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-stone-300">
            <span>Map seed</span>
            <input value={seed} onChange={(e) => setSeed(Math.max(1, parseInt(e.target.value) || 1))} className="w-24 rounded border border-stone-600 bg-stone-900 px-2 py-1 text-amber-100" />
            <button onClick={() => setSeed(1 + Math.floor(Math.random() * 9000))} className="rounded border border-stone-600 bg-stone-800 px-2 py-1">🎲 Random</button>
          </div>
          <button
            onClick={() => { sfx.init(); sfx.play("click"); setRun((r) => r + 1); setScreen("game"); }}
            className="mt-4 w-full rounded-xl border-2 border-amber-300 bg-gradient-to-b from-amber-500 to-amber-700 py-3 text-lg font-black tracking-wide text-white shadow-lg transition active:scale-[0.98]"
          >
             ⚔ Start Battle
          </button>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {featured.map((k) => (
            <div key={k} className="rounded-lg border border-stone-700 bg-stone-900/70 p-0.5" title={UNITS[k].name}>
              <img src={thumb("u", k, 0)} alt={UNITS[k].name} className="h-full w-full" />
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 text-[12px] text-stone-300 sm:grid-cols-2">
          <Feature t="🌍 Living world" d="Isometric map with rivers & fords, lakes, hills, valleys, mountains, forests, rocky highlands, landmarks and hidden traps." />
          <Feature t="💰 Four-resource economy" d="Food, wood, stone & gold with storage capacity, drop-off buildings, production rates and a Market." />
          <Feature t={`🏗 ${Object.keys(BUILDINGS).length} structures`} d="Economy, Military and Science & Technology — upgrades, ages and tech trees." />
          <Feature t="🧱 Walls & wall weapons" d="Drag walls, add Gates, Arrow Slits, Ballistae, Guard Walkways and Boiling Oil right on the wall." />
          <Feature t={`⚔ ${Object.values(UNITS).filter((u) => !u.general && u.cls !== "worker").length} army units`} d="Infantry, ranged, cavalry, scouts, medics and siege — each with its own role." />
          <Feature t={`🎖 ${GENERALS.length} generals`} d="Recruit legendary commanders whose auras and abilities empower their compatible troops." />
        </div>
        <div className="mt-4 text-center text-[11px] text-stone-500">Fog of war · same rules for both sides · sound effects only</div>
      </div>
    </div>
  );
}

function Feature({ t, d }: { t: string; d: string }) {
  return (
    <div className="rounded-xl border border-stone-700/70 bg-stone-900/60 p-2">
      <div className="font-bold text-amber-200">{t}</div>
      <div className="text-[11px] text-stone-400">{d}</div>
    </div>
  );
}
