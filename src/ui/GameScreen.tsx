import { useEffect, useRef, useState } from "react";
import { Controller } from "../game/controller";
import { Game } from "../game/game";
import { Renderer } from "../game/render";
import { sfx } from "../game/sfx";
import { BuildFab, BuildMenu, MiniMap, Panel, PlacementBar, QuickButtons, Toasts, TopBar } from "./Hud";

export function GameScreen({ difficulty, seed, onExit, onRestart }: { difficulty: string; seed: number; onExit: () => void; onRestart: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ctl, setCtl] = useState<Controller | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    let raf = 0;
    let dead = false;
    let c: Controller | null = null;
    let ro: ResizeObserver | null = null;
    const timer = setTimeout(() => {
      if (dead || !canvasRef.current || !wrapRef.current) return;
      const g = new Game(seed, difficulty);
      const r = new Renderer(canvasRef.current, g);
      const resize = () => {
        const rc = wrapRef.current!.getBoundingClientRect();
        r.resize(rc.width, rc.height);
      };
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(wrapRef.current);
      c = new Controller(g, r);
      c.attach(canvasRef.current);
      c.subscribe(() => force((x) => x + 1));
      c.toast("Welcome, my lord! Double-tap a worker to select them all, then tap a tree or berry bush to gather. Build Houses, a Barracks, and defend your Town Center.", "#ffe9a8");
      setCtl(c);
      let last = performance.now();
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = (now - last) / 1000;
        last = now;
        c!.frame(dt, now / 1000);
      };
      raf = requestAnimationFrame(loop);
    }, 60);
    return () => {
      dead = true;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      ro?.disconnect();
      c?.detach();
    };
  }, [difficulty, seed]);

  const g = ctl?.g;
  const winner = g ? g.winner : -1;
  return (
    <div ref={wrapRef} className="fixed inset-0 select-none overflow-hidden bg-black text-white" style={{ touchAction: "none" }}>
      <canvas ref={canvasRef} className="absolute inset-0 block" />
      {!ctl && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-950">
          <div className="text-4xl">🏰</div>
          <div className="animate-pulse text-lg font-bold text-amber-200">Generating the realm…</div>
          <div className="text-xs text-stone-400">Rivers · forests · hills · deposits</div>
        </div>
      )}
      {ctl && (
        <div className="pointer-events-none absolute inset-0">
          <TopBar ctl={ctl} />
          <Toasts ctl={ctl} />
          <BuildFab ctl={ctl} />
          <div className="absolute inset-x-0 bottom-0 flex items-end gap-1.5 p-1.5">
            <div className="shrink-0">
              <MiniMap ctl={ctl} />
              <QuickButtons ctl={ctl} />
            </div>
            <div className="min-w-0 flex-1">
              <Panel ctl={ctl} />
            </div>
          </div>
          <PlacementBar ctl={ctl} />
          {ctl.buildMenu && <BuildMenu ctl={ctl} />}
          {ctl.panel === "pause" && ctl.paused && winner < 0 && <PauseMenu ctl={ctl} onExit={onExit} onRestart={onRestart} />}
          {winner >= 0 && <GameOver ctl={ctl} onExit={onExit} onRestart={onRestart} />}
        </div>
      )}
    </div>
  );
}

function PauseMenu({ ctl, onExit, onRestart }: { ctl: Controller; onExit: () => void; onRestart: () => void }) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-3">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border-2 border-amber-600 bg-stone-900 p-4 shadow-2xl">
        <div className="mb-2 text-center text-xl font-extrabold text-amber-200">⚔ Game Paused</div>
        <div className="space-y-1 text-[12px] text-stone-300">
          <div>
            <b className="text-amber-200">Touch:</b> tap to select / command · drag to pan · pinch to zoom · double-tap a unit to select all visible of its type · ▭ Drag toggle for box-select.
          </div>
          <div>
            <b className="text-amber-200">Mouse:</b> left click select · right click command · wheel zoom · WASD pan · Q attack-move · H hold · X stop · P patrol · B build · Esc cancel.
          </div>
          <div>
            <b className="text-amber-200">Walls:</b> Build → Military → Wall, drag a line. Select segments to add Gate, Arrow Slit, Ballista, Walkway or Boiling Oil directly on the wall.
          </div>
          <div>
            <b className="text-amber-200">Win:</b> destroy every enemy Town Center and Keep.
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2">
          <button onClick={() => { ctl.paused = false; ctl.panel = ""; ctl.notify(); }} className="rounded-xl bg-emerald-700 py-2 font-extrabold">▶ Resume</button>
          <button onClick={onRestart} className="rounded-xl bg-amber-800 py-2 font-bold">↻ Restart (new map)</button>
          <button onClick={onExit} className="rounded-xl bg-red-900 py-2 font-bold">⌂ Main menu</button>
        </div>
      </div>
    </div>
  );
}

function GameOver({ ctl, onExit, onRestart }: { ctl: Controller; onExit: () => void; onRestart: () => void }) {
  const g = ctl.g;
  const draw = g.winner === 2;
  const win = g.winner === 0;
  const s = g.teams[0].stats;
  const e = g.teams[1].stats;
  const mm = Math.floor(g.time / 60);
  useEffect(() => { if (!draw) sfx.play(win ? "victory" : "defeat"); }, [draw, win]);
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-3">
      <div className={`w-full max-w-sm rounded-2xl border-4 p-5 text-center shadow-2xl ${draw ? "border-stone-400 bg-stone-900" : win ? "border-yellow-400 bg-stone-900" : "border-red-600 bg-stone-950"}`}>
        <div className="text-5xl">{draw ? "⚖️" : win ? "👑" : "💀"}</div>
        <div className={`mt-1 text-3xl font-black ${draw ? "text-stone-200" : win ? "text-yellow-300" : "text-red-400"}`}>{draw ? "DRAW" : win ? "VICTORY!" : "DEFEAT"}</div>
        <div className="mt-1 text-sm text-stone-300">{draw ? "Both kingdoms lost their last completed Town Center or Keep." : win ? "The Crimson Empire has fallen. Long live the king!" : "Your kingdom has lost its last completed Town Center or Keep…"}</div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-left text-[12px] text-stone-200">
          <div className="rounded bg-black/40 p-2">⏱ Time: {mm} min</div>
          <div className="rounded bg-black/40 p-2">⚔ Kills: {s.kills}</div>
          <div className="rounded bg-black/40 p-2">🪦 Losses: {s.losses}</div>
          <div className="rounded bg-black/40 p-2">🏗 Built: {s.built}</div>
          <div className="rounded bg-black/40 p-2">🧺 Gathered: {Math.round(s.gathered)}</div>
          <div className="rounded bg-black/40 p-2">👹 Enemy kills: {e.kills}</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={onRestart} className="rounded-xl bg-emerald-700 py-2 font-extrabold">↻ Play again</button>
          <button onClick={onExit} className="rounded-xl bg-stone-700 py-2 font-bold">⌂ Menu</button>
        </div>
      </div>
    </div>
  );
}
