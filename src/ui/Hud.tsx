import { useEffect, useRef } from "react";
import { AGES, ATTACH, BUILDINGS, CATEGORIES, GENERALS, RES_ICON, TECHS, UNITS, WALL_LEVELS, techsAt, upgradeBlurb, upgradeCost } from "../game/data";
import { unitArmor, unitDamage, unitRange, unitSpeed } from "../game/combat";
import type { Controller } from "../game/controller";
import { thumb } from "../game/sprites";
import { RES } from "../game/types";
import type { AttachKey, Building, Cost, Res, Unit } from "../game/types";

const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(" ");

// ---------------------------------------------------------------- small widgets
function CostChips({ cost, ctl }: { cost: Cost; ctl: Controller }) {
  const t = ctl.g.teams[0];
  return (
    <span className="flex flex-wrap gap-x-1.5 text-[11px] leading-tight">
      {RES.filter((r) => cost[r]).map((r) => (
        <span key={r} className={t.res[r] < (cost[r] || 0) ? "text-red-400 font-semibold" : "text-amber-100"}>
          {RES_ICON[r]}
          {cost[r]}
        </span>
      ))}
    </span>
  );
}

function Bar({ v, color = "bg-emerald-500", h = "h-2" }: { v: number; color?: string; h?: string }) {
  return (
    <div className={cx("w-full overflow-hidden rounded bg-black/60", h)}>
      <div className={cx("h-full transition-all", color)} style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} />
    </div>
  );
}

function Card(props: { img?: string; title: string; sub?: React.ReactNode; cost?: Cost; ctl: Controller; lock?: string | null; onClick: () => void; badge?: string; active?: boolean; desc?: string; tone?: string }) {
  const locked = !!props.lock;
  return (
    <button
      onClick={props.onClick}
      className={cx(
        "relative flex w-full items-stretch gap-2 rounded-lg border p-1.5 text-left transition active:scale-[0.98]",
        locked ? "border-stone-700 bg-stone-900/70 opacity-70" : props.tone || "border-amber-700/60 bg-stone-800/90 hover:bg-stone-700/90",
        props.active && "ring-2 ring-emerald-400"
      )}
    >
      {props.img && <img src={props.img} alt="" className="h-12 w-12 shrink-0 rounded bg-black/30 object-contain" draggable={false} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[12px] font-bold text-amber-50">{props.title}</span>
          {props.badge && <span className="rounded bg-emerald-700 px-1 text-[10px] text-white">{props.badge}</span>}
        </div>
        {props.sub && <div className="text-[10.5px] leading-tight text-stone-300">{props.sub}</div>}
        {props.cost && <CostChips cost={props.cost} ctl={props.ctl} />}
        {props.desc && <div className="mt-0.5 text-[10px] leading-tight text-stone-400">{props.desc}</div>}
        {props.lock && <div className="mt-0.5 text-[10px] font-semibold leading-tight text-red-300">🔒 {props.lock}</div>}
      </div>
    </button>
  );
}

function IBtn(props: { icon: string; label: string; onClick: () => void; active?: boolean; disabled?: boolean; tone?: string }) {
  return (
    <button
      disabled={props.disabled}
      onClick={props.onClick}
      className={cx(
        "flex min-w-[52px] flex-col items-center justify-center rounded-lg border px-1.5 py-1 text-center transition active:scale-95 disabled:opacity-40",
        props.active ? "border-emerald-400 bg-emerald-800/80" : props.tone || "border-amber-800/70 bg-stone-800/90 hover:bg-stone-700"
      )}
    >
      <span className="text-lg leading-none">{props.icon}</span>
      <span className="mt-0.5 text-[10px] font-semibold leading-none text-amber-50">{props.label}</span>
    </button>
  );
}

// ---------------------------------------------------------------- top bar
export function TopBar({ ctl }: { ctl: Controller }) {
  const g = ctl.g;
  const t = g.teams[0];
  const popFull = t.pop >= t.popCap;
  return (
    <div className="pointer-events-auto absolute left-0 right-0 top-0 flex flex-wrap items-stretch gap-1 bg-gradient-to-b from-black/85 to-black/30 p-1">
      <div className="flex items-center gap-1 rounded-md border border-amber-700/60 bg-stone-900/90 px-2 py-0.5 text-[11px] font-bold text-amber-200">
        <span>🏰</span>
        <span>{AGES[t.age].name}</span>
      </div>
      <div className={cx("flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] font-bold", popFull ? "border-red-500 bg-red-950/80 text-red-200" : "border-amber-700/60 bg-stone-900/90 text-amber-100")}>
        <span>👥</span>
        <span>
          {t.pop}/{t.popCap}
        </span>
      </div>
      {RES.map((r) => {
        const full = t.res[r] >= t.cap[r] - 0.5;
        const near = t.res[r] >= t.cap[r] * 0.9;
        return (
          <div key={r} className={cx("relative min-w-[64px] overflow-hidden rounded-md border px-1.5 py-0.5", full ? "animate-pulse border-red-500 bg-red-950/80" : near ? "border-yellow-500 bg-stone-900/90" : "border-amber-700/60 bg-stone-900/90")}>
            <div className="flex items-center justify-between gap-1 text-[12px] font-bold text-amber-50">
              <span>{RES_ICON[r]}</span>
              <span>{Math.floor(t.res[r])}</span>
            </div>
            <div className="flex items-center justify-between text-[9px] leading-none text-stone-400">
              <span>/{Math.floor(t.cap[r])}</span>
              <span className={full ? "font-bold text-red-300" : "text-emerald-300"}>{full ? "FULL" : `+${Math.round(t.rates[r])}/m`}</span>
            </div>
            <div className="absolute bottom-0 left-0 h-[2px] bg-amber-400" style={{ width: `${Math.min(100, (t.res[r] / Math.max(1, t.cap[r])) * 100)}%` }} />
          </div>
        );
      })}
      <div className="ml-auto flex items-center gap-1">
        <button onClick={() => ctl.cycleSpeed()} className="rounded-md border border-amber-700/60 bg-stone-900/90 px-2 py-1 text-[11px] font-bold text-amber-100">
          ⏩{ctl.speed}x
        </button>
        <button onClick={() => ctl.toggleSound()} className="rounded-md border border-amber-700/60 bg-stone-900/90 px-2 py-1 text-[12px]">
          {ctl.muted ? "🔇" : "🔊"}
        </button>
        <button onClick={() => { ctl.paused = true; ctl.panel = "pause"; ctl.notify(); }} className="rounded-md border border-amber-700/60 bg-stone-900/90 px-2 py-1 text-[12px] font-bold text-amber-100">
          ☰
        </button>
      </div>
    </div>
  );
}

export function Toasts({ ctl }: { ctl: Controller }) {
  return (
    <div className="pointer-events-none absolute left-1 top-[84px] flex max-w-[62vw] sm:top-[58px] flex-col gap-0.5">
      {ctl.toasts.map((t) => (
        <div key={t.id} className="w-fit rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold shadow" style={{ color: t.color }}>
          {t.text}
        </div>
      ))}
      {ctl.g.time < 120 && ctl.g.winner < 0 && (
        <div className="mt-1 w-fit rounded bg-black/55 px-2 py-0.5 text-[10px] text-stone-200">Objective: destroy the enemy Town Center &amp; Keeps</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- minimap
export function MiniMap({ ctl }: { ctl: Controller }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 90 || !ref.current) return;
      last = t;
      ctl.r.drawMinimap(ref.current, ctl.view);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ctl]);
  const down = useRef(false);
  return (
    <canvas
      ref={ref}
      width={216}
      height={108}
      className="pointer-events-auto block h-auto w-[min(42vw,216px)] rounded-lg border-2 border-amber-700/80 bg-black shadow-lg"
      style={{ touchAction: "none" }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        const rc = e.currentTarget.getBoundingClientRect();
        const mx = ((e.clientX - rc.left) / rc.width) * 216, my = ((e.clientY - rc.top) / rc.height) * 108;
        if (e.button === 2) ctl.minimapCommand(e.currentTarget, mx, my);
        else { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); ctl.minimapClick(e.currentTarget, mx, my); }
      }}
      onPointerMove={(e) => {
        if (!down.current) return;
        const rc = e.currentTarget.getBoundingClientRect();
        ctl.minimapClick(e.currentTarget, ((e.clientX - rc.left) / rc.width) * 216, ((e.clientY - rc.top) / rc.height) * 108);
      }}
      onPointerUp={() => (down.current = false)}
    />
  );
}

export function QuickButtons({ ctl }: { ctl: Controller }) {
  return (
    <div className="pointer-events-auto mt-1 grid w-[min(42vw,216px)] grid-cols-4 gap-1">
      <button onClick={() => { ctl.dragSelect = !ctl.dragSelect; ctl.notify(); }} className={cx("rounded-md border px-1 py-1 text-[10px] font-bold leading-tight", ctl.dragSelect ? "border-emerald-300 bg-emerald-700 text-white" : "border-stone-600 bg-stone-800/90 text-stone-200")}>
        ▭ Drag
        <br />
        {ctl.dragSelect ? "ON" : "OFF"}
      </button>
      <button onClick={() => ctl.selectIdleWorker()} className="rounded-md border border-amber-800 bg-stone-800/90 px-1 py-1 text-[10px] font-bold leading-tight text-amber-100">
        🧑‍🌾
        <br />
        Idle
      </button>
      <button onClick={() => ctl.selectArmy()} className="rounded-md border border-amber-800 bg-stone-800/90 px-1 py-1 text-[10px] font-bold leading-tight text-amber-100">
        ⚔️
        <br />
        Army
      </button>
      <button onClick={() => ctl.clear()} className="rounded-md border border-amber-800 bg-stone-800/90 px-1 py-1 text-[10px] font-bold leading-tight text-amber-100">
        ✕
        <br />
        Clear
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- unit panel
function StatLine({ u, ctl }: { u: Unit; ctl: Controller }) {
  const d = UNITS[u.type];
  const g = ctl.g;
  const buffs: string[] = [];
  if (u.buff.dmg > 1.001) buffs.push(`+${Math.round((u.buff.dmg - 1) * 100)}% dmg`);
  if (u.buff.arm + u.buff.armP > 0) buffs.push(`+${Math.round(Math.max(u.buff.arm, u.buff.armP))} armour`);
  if (u.buff.speed > 1.001) buffs.push(`+${Math.round((u.buff.speed - 1) * 100)}% speed`);
  if (u.buff.range > 0) buffs.push(`+${u.buff.range.toFixed(1)} range`);
  if (u.buff.rof > 1.001) buffs.push(`+${Math.round((u.buff.rof - 1) * 100)}% fire rate`);
  if (u.buff.dr > 0) buffs.push(`-${Math.round(u.buff.dr * 100)}% damage taken`);
  return (
    <div>
      <div className="grid grid-cols-4 gap-1 text-center text-[10.5px] text-amber-50">
        <div className="rounded bg-black/40 px-1 py-0.5">⚔ {d.heal ? `+${d.heal}` : d.dmg ? unitDamage(g, u).toFixed(1) : "—"}</div>
        <div className="rounded bg-black/40 px-1 py-0.5">🎯 {d.dmg || d.heal ? unitRange(g, u).toFixed(1) : "—"}</div>
        <div className="rounded bg-black/40 px-1 py-0.5">🛡 {unitArmor(g, u, "melee").toFixed(0)}/{unitArmor(g, u, "pierce").toFixed(0)}</div>
        <div className="rounded bg-black/40 px-1 py-0.5">👟 {unitSpeed(g, u).toFixed(1)}</div>
      </div>
      {buffs.length > 0 && <div className="mt-0.5 text-[10px] font-semibold text-yellow-300">✨ {buffs.join(" · ")}</div>}
    </div>
  );
}

function taskText(u: Unit, cap: number): string {
  const o = u.order;
  if (u.flee > 0) return "Fleeing!";
  if (o.t === "gather") return o.sub === "blocked" ? "⚠ Storage full — waiting" : `Gathering ${o.res} (${u.carry}/${cap})`;
  if (o.t === "build") return "Constructing";
  if (o.t === "repair") return "Repairing";
  if (o.t === "move") return "Moving";
  if (o.t === "amove") return "Attack-moving";
  if (o.t === "attack") return "Attacking";
  if (o.t === "patrol") return "Patrolling";
  if (o.t === "garrison") return "Garrisoning";
  if (u.stance === "hold") return "Holding position";
  if (u.stance === "defend") return "Defending position";
  if (u.stance === "protect") return "Protecting building";
  return "Idle";
}

function UnitsPanel({ ctl }: { ctl: Controller }) {
  const us = ctl.selUnits();
  if (!us.length) return null;
  const g = ctl.g;
  const types = new Map<string, Unit[]>();
  us.forEach((u) => types.set(u.type, [...(types.get(u.type) || []), u]));
  const single = us.length === 1 ? us[0] : null;
  const hp = us.reduce((a, u) => a + u.hp, 0), mx = us.reduce((a, u) => a + u.maxHp, 0);
  const hasMil = us.some((u) => UNITS[u.type].cls !== "worker");
  const hasW = us.some((u) => UNITS[u.type].cls === "worker");
  const general = us.find((u) => UNITS[u.type].general);
  const tower = us.find((u) => u.type === "siege_tower");
  const canEnter = us.some((u) => UNITS[u.type].cls === "infantry" || u.type === "medic");
  const canGarrison = us.some((u) => UNITS[u.type].cls !== "siege");
  const m = ctl.mode?.t;
  const hint: Record<string, string> = { amove: "Tap a location: units move and attack everything on the way", defend: "Tap a position to defend (units never chase far from it)", protect: "Tap one of your buildings to protect", patrol: "Tap a point to patrol between here and there", garrison: "Tap a building / walkway wall to garrison", enter: "Tap a Siege Tower to climb in", repair: "Tap a damaged building to repair" };
  const gen = general ? GENERALS.find((x) => x.unit === general.type)! : null;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        {single ? <img src={thumb("u", single.type, 0)} className="h-14 w-14 shrink-0 rounded bg-black/40" alt="" /> : null}
        <div className="min-w-0 flex-1">
          {single ? (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-extrabold text-amber-100">{UNITS[single.type].name}</span>
                <span className="text-[10px] uppercase tracking-wide text-stone-400">{UNITS[single.type].role}</span>
              </div>
              <Bar v={single.hp / single.maxHp} color={single.hp / single.maxHp > 0.5 ? "bg-emerald-500" : "bg-red-500"} />
              <div className="text-[10.5px] text-stone-300">
                HP {Math.ceil(single.hp)}/{Math.round(single.maxHp)} · {taskText(single, g.teams[0].mods.carry)}
              </div>
            </>
          ) : (
            <>
              <div className="text-sm font-extrabold text-amber-100">{us.length} units selected</div>
              <Bar v={hp / mx} color="bg-emerald-500" />
              <div className="mt-1 flex flex-wrap gap-1">
                {[...types.entries()].map(([k, arr]) => (
                  <button key={k} onClick={() => ctl.selectType(k)} className="flex items-center gap-1 rounded border border-amber-800/70 bg-stone-800 px-1 py-0.5 text-[11px] text-amber-50" title="Keep only this type">
                    <img src={thumb("u", k, 0)} className="h-6 w-6" alt="" />×{arr.length}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {single && <StatLine u={single} ctl={ctl} />}
      {single && <div className="text-[10px] italic leading-tight text-stone-400">{UNITS[single.type].desc}</div>}
      {gen && general && (
        <div className="rounded-lg border border-yellow-600/60 bg-yellow-950/40 p-1.5">
          <div className="text-[11px] font-bold text-yellow-200">
            {gen.icon} {gen.title} — {gen.role}
          </div>
          <div className="text-[10px] text-stone-300">{gen.perk}</div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {gen.compat.map((k) => (
              <span key={k} className="rounded bg-black/40 px-1 text-[10px] text-amber-100">
                {UNITS[k].icon} {UNITS[k].name}
              </span>
            ))}
          </div>
          <button onClick={() => ctl.ability()} disabled={g.time < general.abilityCd} className="mt-1 flex w-full items-center justify-between rounded border border-yellow-500/70 bg-yellow-800/70 px-2 py-1 text-left text-[11px] font-bold text-yellow-50 disabled:opacity-50">
            <span>
              ✨ {gen.ability.name}
              <span className="block text-[10px] font-normal text-yellow-100/80">{gen.ability.desc}</span>
            </span>
            <span className="ml-2 shrink-0">{g.time < general.abilityCd ? `${Math.ceil(general.abilityCd - g.time)}s` : "READY"}</span>
          </button>
        </div>
      )}
      {tower && <div className="text-[11px] text-amber-100">🗼 Carrying {tower.cargo.length}/8 infantry</div>}
      {m && hint[m] && <div className="rounded bg-emerald-900/70 px-2 py-1 text-[11px] font-semibold text-emerald-100">👆 {hint[m]}</div>}
      <div className="flex flex-wrap gap-1">
        <IBtn icon="■" label="Stop" onClick={() => ctl.cmdStop()} />
        {hasMil && (
          <>
            <IBtn icon="⛨" label="Hold" onClick={() => ctl.cmdHold()} active={us.every((u) => u.stance === "hold")} />
            <IBtn icon="🛡️" label="Defend" onClick={() => ctl.setMode({ t: "defend" })} active={m === "defend"} />
            <IBtn icon="🏰" label="Protect" onClick={() => ctl.setMode({ t: "protect" })} active={m === "protect"} />
            <IBtn icon="🔁" label="Patrol" onClick={() => ctl.setMode({ t: "patrol" })} active={m === "patrol"} />
            <IBtn icon="⚔️" label="A-Move" onClick={() => ctl.setMode({ t: "amove" })} active={m === "amove"} />
          </>
        )}
        {hasW && (
          <>
            <IBtn icon="🔨" label="Build" onClick={() => { ctl.buildMenu = true; ctl.notify(); }} />
            <IBtn icon="🔧" label="Repair" onClick={() => ctl.setMode({ t: "repair" })} active={m === "repair"} />
          </>
        )}
        {canGarrison && <IBtn icon="🏯" label="Garrison" onClick={() => ctl.setMode({ t: "garrison" })} active={m === "garrison"} />}
        {canEnter && <IBtn icon="🗼" label="Board Tower" onClick={() => ctl.setMode({ t: "enter" })} active={m === "enter"} />}
        {tower && <IBtn icon="🪜" label="Cross Wall" onClick={() => ctl.deployTower()} tone="border-yellow-600 bg-yellow-900/70" />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- building panel
function MarketPanel({ ctl }: { ctl: Controller }) {
  const t = ctl.g.teams[0];
  return (
    <div className="rounded-lg border border-amber-700/50 bg-black/30 p-1.5">
      <div className="mb-1 text-[11px] font-bold text-amber-200">⚖️ Trade 100 units · fee {Math.round(t.mods.fee * 100)}%</div>
      <div className="grid grid-cols-3 gap-1">
        {(["food", "wood", "stone"] as Res[]).map((r) => (
          <div key={r} className="rounded bg-stone-800/90 p-1 text-center text-[11px] text-amber-50">
            <div className="font-bold">
              {RES_ICON[r]} {Math.round(t.price[r])}🪙
            </div>
            <div className="mt-0.5 flex gap-1">
              <button onClick={() => { const e = ctl.g.trade(0, r, "sell"); if (e) ctl.err(e); ctl.notify(); }} className="flex-1 rounded bg-emerald-800 px-1 py-0.5 text-[10px] font-bold">
                Sell
              </button>
              <button onClick={() => { const e = ctl.g.trade(0, r, "buy"); if (e) ctl.err(e); ctl.notify(); }} className="flex-1 rounded bg-amber-800 px-1 py-0.5 text-[10px] font-bold">
                Buy
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BuildingPanel({ ctl }: { ctl: Controller }) {
  const b = ctl.selBuildings()[0];
  if (!b) return null;
  const g = ctl.g;
  const d = BUILDINGS[b.type];
  const t = g.teams[0];
  const mine = b.team === 0;
  const techs = techsAt(b.type);
  const queueAt = (q: Building["queue"][number]) => (q.kind === "unit" ? UNITS[q.key].name : TECHS[q.key].name);
  const lockUp = g.upgradeLock(b);
  const canUpg = !lockUp && b.type !== "wall";
  const mode = ctl.mode?.t;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <img src={thumb("b", b.type, b.team)} className="h-14 w-14 shrink-0 rounded bg-black/40 object-contain" alt="" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-extrabold text-amber-100">
              {d.name} {b.level > 1 && <span className="text-yellow-300">{"★".repeat(b.level - 1)}</span>}
            </span>
            <span className="text-[10px] text-stone-400">{d.w}×{d.h}</span>
          </div>
          <Bar v={b.hp / b.maxHp} color={b.hp / b.maxHp > 0.5 ? "bg-emerald-500" : "bg-red-500"} />
          <div className="text-[10.5px] text-stone-300">
            HP {Math.ceil(b.hp)}/{b.maxHp}
            {!b.done && ` · Building ${Math.round(b.progress * 100)}%`}
            {b.type === "farm" && ` · Workers ${b.workers}/3`}
          </div>
        </div>
      </div>
      {!b.done && <Bar v={b.progress} color="bg-amber-400" h="h-2.5" />}
      <div className="text-[10px] italic leading-tight text-stone-400">{d.desc}</div>
      {b.done && d.cap && (
        <div className="text-[10px] text-emerald-300">
          Storage:{" "}
          {RES.filter((r) => d.cap![r]).map((r) => `${RES_ICON[r]}+${Math.round((d.cap![r] || 0) * (1 + 0.25 * (b.level - 1)))}`).join(" ")}
        </div>
      )}
      {mine && b.done && b.queue.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {b.queue.map((q, i) => (
            <button key={i} onClick={() => ctl.cancel(i)} className="relative overflow-hidden rounded border border-sky-700 bg-sky-950/80 px-1.5 py-0.5 text-[10px] text-sky-100" title="Tap to cancel (refund)">
              {q.kind === "unit" ? UNITS[q.key].icon : TECHS[q.key].icon} {queueAt(q)}
              {i === 0 && <span className="absolute bottom-0 left-0 h-[3px] bg-sky-400" style={{ width: `${(1 - q.t / q.total) * 100}%` }} />}
              <span className="ml-1 text-red-300">✕</span>
            </button>
          ))}
        </div>
      )}
      {mine && b.upg && (
        <div className="text-[11px] text-yellow-200">
          ⬆ Upgrading… <Bar v={1 - b.upg.t / b.upg.total} color="bg-yellow-400" />
        </div>
      )}
      {mine && b.done && d.makes && b.type !== "generals_hall" && (
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {d.makes.map((k) => {
            const u = UNITS[k];
            const lock = g.unitLockReason(0, k) || (t.pop + u.pop > t.popCap ? "Population limit — build Houses" : null);
            const cost = g.unitCost(0, k);
            return (
              <Card key={k} ctl={ctl} img={thumb("u", k, 0)} title={`${u.name}`} badge={`👥${u.pop}`} cost={cost} lock={lock} onClick={() => ctl.queue(k)}
                sub={`${u.role} · ${Math.round(g.trainTime(0, b, k))}s · ❤${u.hp} ⚔${u.dmg || u.heal || 0}${u.range > 2 ? ` 🎯${u.range}` : ""}`} desc={u.desc} />
            );
          })}
        </div>
      )}
      {mine && b.done && b.type === "generals_hall" && (
        <div className="space-y-1">
          <div className="text-[11px] font-bold text-yellow-200">🎖️ Legendary Generals (one of each)</div>
          {GENERALS.map((gn) => {
            const u = UNITS[gn.unit];
            const lock = g.unitLockReason(0, gn.unit) || (t.pop + u.pop > t.popCap ? "Population limit" : null);
            const alive = t.generals[gn.key] && t.generals[gn.key] > 0;
            return (
              <Card key={gn.key} ctl={ctl} img={thumb("u", gn.unit, 0)} title={gn.name} badge={alive ? "In army" : `👥${u.pop}`} cost={g.unitCost(0, gn.unit)} lock={lock} tone="border-yellow-700/70 bg-yellow-950/40" onClick={() => ctl.queue(gn.unit)}
                sub={`${gn.role} · ${gn.compat.map((k) => UNITS[k].icon).join(" ")}`} desc={`${gn.perk} Ability: ${gn.ability.name}.`} />
            );
          })}
        </div>
      )}
      {mine && b.done && b.type === "market" && <MarketPanel ctl={ctl} />}
      {mine && b.done && b.type === "motivation_center" && (
        <button onClick={() => { const e = g.startFestival(0); if (e) ctl.err(e); ctl.notify(); }} className="w-full rounded-lg border border-yellow-600 bg-yellow-900/70 px-2 py-1.5 text-left text-[11px] font-bold text-yellow-100">
          🎉 Hold Festival (🍖200 🪙100) — all workers +40% for 45s
          <span className="block text-[10px] font-normal">{t.festivalUntil > g.time ? `Active: ${Math.ceil(t.festivalUntil - g.time)}s` : g.time < t.festivalCd ? `Recharging ${Math.ceil(t.festivalCd - g.time)}s` : "Ready"}</span>
        </button>
      )}
      {mine && b.done && techs.length > 0 && (
        <div>
          <div className="mb-0.5 text-[11px] font-bold text-sky-200">📜 Technologies</div>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {techs.map((tc) => {
              const done = t.techs.has(tc.key);
              const lock = done ? "Researched" : g.techLockReason(0, tc.key);
              return <Card key={tc.key} ctl={ctl} title={`${tc.icon} ${tc.name}`} badge={done ? "✔" : `${tc.time}s`} cost={done ? undefined : tc.cost} lock={lock} desc={tc.desc} tone="border-sky-700/60 bg-stone-800/90" onClick={() => ctl.research(tc.key)} />;
            })}
          </div>
        </div>
      )}
      {mine && b.done && b.type !== "wall" && b.level < 3 && (
        <Card ctl={ctl} title={`⬆ Upgrade to Level ${b.level + 1}`} cost={upgradeCost(b.type, b.level)} lock={lockUp} desc={upgradeBlurb(b.type)} tone="border-yellow-700/70 bg-yellow-950/30" onClick={() => ctl.upgrade()} badge={canUpg ? `${24 * b.level}s` : undefined} />
      )}
      {mine && (
        <div className="flex flex-wrap gap-1">
          {b.done && d.makes && <IBtn icon="🚩" label="Rally" onClick={() => ctl.setMode({ t: "rally" })} active={mode === "rally"} />}
          {b.done && b.garrison.length > 0 && <IBtn icon="🚪" label={`Unload ${b.garrison.length}`} onClick={() => ctl.unload()} />}
          {b.done && d.garrison && <span className="self-center text-[10px] text-stone-400">Garrison {b.garrison.length}/{d.garrison + (b.level - 1) * 2}</span>}
          <IBtn icon="💥" label="Demolish" tone="border-red-800 bg-red-950/70" onClick={() => ctl.demolishSel()} />
        </div>
      )}
      {mode === "rally" && <div className="rounded bg-emerald-900/70 px-2 py-1 text-[11px] font-semibold text-emerald-100">👆 Tap the ground — or a tree / mine / farm so new workers gather automatically</div>}
    </div>
  );
}

// ---------------------------------------------------------------- walls
const ATT_ORDER: AttachKey[] = ["gate", "slit", "ballista", "walkway", "oil"];
function WallsPanel({ ctl }: { ctl: Controller }) {
  const bs = ctl.selBuildings();
  if (!bs.length) return null;
  const g = ctl.g;
  const t = g.teams[0];
  const gates = bs.filter((b) => g.isGate(b));
  const withAtt = bs.filter((b) => b.att);
  const free = bs.filter((b) => !b.att && b.done).length;
  const hp = bs.reduce((a, b) => a + b.hp, 0), mx = bs.reduce((a, b) => a + b.maxHp, 0);
  const lvl = WALL_LEVELS[bs[0].wlevel];
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <img src={thumb("b", "wall", 0)} className="h-12 w-12 shrink-0 rounded bg-black/40 object-contain" alt="" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold text-amber-100">
            {lvl.name} · {bs.length} segment{bs.length > 1 ? "s" : ""}
          </div>
          <Bar v={hp / mx} color="bg-emerald-500" />
          <div className="text-[10.5px] text-stone-300">
            HP {Math.ceil(hp)}/{mx} · Armour {lvl.armM}/{lvl.armP} · {free} free slot{free === 1 ? "" : "s"}
          </div>
        </div>
      </div>
      <div className="text-[10px] italic text-stone-400">Attachments are built directly ON the selected wall segments by the nearest worker. Double-tap a wall to select the connected run.</div>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {ATT_ORDER.map((k) => {
          const a = ATTACH[k];
          const lock = t.age < a.age ? `Requires ${AGES[a.age].name}` : free === 0 ? "Select free wall segment" : null;
          const total: Cost = {};
          RES.forEach((r) => { if (a.cost[r]) total[r] = (a.cost[r] || 0) * Math.max(1, free); });
          return <Card key={k} ctl={ctl} title={`${a.icon} ${a.name}`} badge={`${a.time}s`} cost={free > 1 ? total : a.cost} lock={lock} desc={a.desc} tone="border-orange-700/60 bg-stone-800/90" onClick={() => ctl.addAttachment(k)} />;
        })}
      </div>
      {gates.length > 0 && (
        <div className="rounded-lg border border-emerald-700/50 bg-black/30 p-1.5">
          <div className="text-[11px] font-bold text-emerald-200">🚪 Gate control ({gates.length})</div>
          <div className="mt-1 flex gap-1">
            {(["auto", "open", "closed"] as const).map((m) => (
              <button key={m} onClick={() => ctl.gate(m)} className={cx("flex-1 rounded border px-1 py-1 text-[11px] font-bold", gates.every((x) => x.gateMode === m) ? "border-emerald-300 bg-emerald-700" : "border-stone-600 bg-stone-800")}>
                {m === "auto" ? "🤝 Auto" : m === "open" ? "🔓 Open" : "🔒 Closed"}
              </button>
            ))}
          </div>
          <div className="mt-0.5 text-[10px] text-stone-400">Auto: your units pass, enemies are blocked. Open: everyone passes. Closed: nobody passes.</div>
        </div>
      )}
      {withAtt.some((b) => b.att?.key === "walkway" && b.att.done) && (
        <div className="text-[11px] text-sky-200">🪜 Walkway garrison: {withAtt.reduce((a, b) => a + b.garrison.length, 0)} — select Archers/Crossbowmen → Garrison → tap the walkway</div>
      )}
      <div className="flex flex-wrap gap-1">
        {bs.length === 1 && <IBtn icon="🧱" label="Whole run" onClick={() => ctl.select(g.wallRun(bs[0].id))} />}
        {withAtt.length > 0 && <IBtn icon="🧹" label="Remove att." onClick={() => ctl.removeAttach()} />}
        {withAtt.some((b) => b.garrison.length) && <IBtn icon="🚪" label="Unload" onClick={() => bs.forEach((b) => g.unloadBuilding(b.id))} />}
        <IBtn icon="💥" label="Demolish" tone="border-red-800 bg-red-950/70" onClick={() => ctl.demolishSel()} />
      </div>
    </div>
  );
}

function InspectPanel({ ctl }: { ctl: Controller }) {
  const e = ctl.g.get(ctl.inspect);
  if (!e || (e as any).dead) return null;
  if (e.kind === "unit") {
    const d = UNITS[e.type];
    return (
      <div className="flex gap-2">
        <img src={thumb("u", e.type, e.team)} className="h-14 w-14 rounded bg-black/40" alt="" />
        <div className="flex-1">
          <div className="text-sm font-extrabold text-red-300">Enemy {d.name}</div>
          <Bar v={e.hp / e.maxHp} color="bg-red-500" />
          <div className="text-[11px] text-stone-300">HP {Math.ceil(e.hp)}/{Math.round(e.maxHp)} · {d.role}</div>
          <div className="text-[10px] italic text-stone-400">{d.desc}</div>
        </div>
      </div>
    );
  }
  if (e.kind === "building") {
    const d = BUILDINGS[e.type];
    return (
      <div className="flex gap-2">
        <img src={thumb("b", e.type, e.team)} className="h-14 w-14 rounded bg-black/40 object-contain" alt="" />
        <div className="flex-1">
          <div className="text-sm font-extrabold text-red-300">Enemy {d.name}</div>
          <Bar v={e.hp / e.maxHp} color="bg-red-500" />
          <div className="text-[11px] text-stone-300">HP {Math.ceil(e.hp)}/{e.maxHp}{e.att ? ` · ${ATTACH[e.att.key].name}` : ""}</div>
          <div className="text-[10px] text-stone-400">Select your army and tap it to attack.</div>
        </div>
      </div>
    );
  }
  const nm = e.type === "tree" ? "Tree (wood)" : e.type === "rock" ? "Stone deposit" : e.type === "gold" ? "Gold deposit" : e.type === "berry" ? "Berry bush (food)" : e.name || "Landmark";
  return (
    <div className="space-y-0.5">
      <div className="text-sm font-extrabold text-amber-100">{nm}</div>
      {e.res && <div className="text-[11px] text-stone-300">{RES_ICON[e.res]} {Math.round(e.amount)} remaining · {e.workers} gatherer(s)</div>}
      {e.res && <div className="text-[10px] text-stone-400">Select workers and tap it. Build a {e.type === "tree" ? "Lumber Mill" : e.type === "rock" ? "Quarry" : e.type === "gold" ? "Gold Mine" : "Mill / use the Town Center"} nearby to shorten trips.</div>}
      {e.type === "landmark" && <div className="text-[10px] text-stone-400">A natural landmark of the realm.</div>}
    </div>
  );
}

export function Panel({ ctl }: { ctl: Controller }) {
  const k = ctl.selKind();
  let body: React.ReactNode = null;
  if (k === "units") body = <UnitsPanel ctl={ctl} />;
  else if (k === "building") body = <BuildingPanel ctl={ctl} />;
  else if (k === "walls") body = <WallsPanel ctl={ctl} />;
  else if (ctl.inspect) body = <InspectPanel ctl={ctl} />;
  if (!body) {
    return (
      <div className="pointer-events-auto rounded-xl border border-amber-800/60 bg-stone-900/80 p-2 text-[11px] text-stone-300 backdrop-blur">
        <div className="font-bold text-amber-200">Tap a unit or building</div>
        <div className="text-stone-400">Double-tap a unit to select all visible units of that type (double-tap another type to add it). Toggle ▭ Drag for box select. Pinch to zoom, drag to pan.</div>
      </div>
    );
  }
  return <div className="pointer-events-auto max-h-[44vh] overflow-y-auto rounded-xl border-2 border-amber-800/70 bg-stone-900/90 p-2 shadow-xl backdrop-blur [scrollbar-width:thin]">{body}</div>;
}

// ---------------------------------------------------------------- build menu
export function BuildMenu({ ctl }: { ctl: Controller }) {
  const g = ctl.g;
  const t = g.teams[0];
  const tab = (ctl.panel.startsWith("tab:") ? ctl.panel.slice(4) : "economy") as "economy" | "military" | "science";
  const list = Object.values(BUILDINGS).filter((b) => b.cat === tab);
  return (
    <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 max-h-[62vh] overflow-hidden rounded-t-2xl border-t-2 border-amber-600 bg-stone-950/95 shadow-2xl backdrop-blur">
      <div className="flex items-center gap-1 border-b border-amber-900/60 p-1.5">
        {CATEGORIES.map((c) => (
          <button key={c.key} onClick={() => { ctl.panel = "tab:" + c.key; ctl.notify(); }} className={cx("flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-bold", tab === c.key ? "border-amber-400 bg-amber-700 text-white" : "border-stone-700 bg-stone-800 text-stone-300")}>
            {c.icon} {c.name}
          </button>
        ))}
        <button onClick={() => { ctl.buildMenu = false; ctl.notify(); }} className="rounded-lg border border-red-800 bg-red-950 px-3 py-1.5 text-[12px] font-bold text-red-200">
          ✕
        </button>
      </div>
      <div className="grid max-h-[50vh] grid-cols-1 gap-1.5 overflow-y-auto p-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((d) => {
          let lock: string | null = null;
          if (t.age < d.age) lock = `Requires ${AGES[d.age].name}`;
          else for (const r of d.req) if (!g.hasBuilding(0, r)) { lock = `Requires ${BUILDINGS[r].name}`; break; }
          const cost = g.costOf(0, d.key);
          const extra = d.key === "wall" ? ` · ${WALL_LEVELS[t.mods.wallLevel].name} (per segment)` : "";
          return (
            <Card key={d.key} ctl={ctl} img={thumb("b", d.key, 0)} title={d.name} sub={`❤${d.key === "wall" ? WALL_LEVELS[t.mods.wallLevel].hp : d.hp} · ${d.w}×${d.h} · ${d.time}s${extra}`} cost={cost} lock={lock} desc={d.desc} onClick={() => ctl.startPlace(d.key)} />
          );
        })}
      </div>
    </div>
  );
}

export function PlacementBar({ ctl }: { ctl: Controller }) {
  if (!ctl.mode || ctl.mode.t !== "place") return null;
  const d = BUILDINGS[ctl.mode.key];
  const gh = ctl.view.ghost;
  const wall = ctl.mode.key === "wall";
  const ok = !!gh && gh.ok;
  return (
    <div className="pointer-events-auto absolute bottom-[calc(44vh+8px)] left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 sm:bottom-[250px]">
      <div className="rounded-lg bg-black/80 px-3 py-1 text-center text-[12px] font-bold text-amber-100">
        {d.icon} {d.name}
        {wall ? " — drag to draw a wall line" : " — tap the map to position"}
        {wall && ctl.wallInfo && gh?.tiles ? ` · ${ctl.wallInfo.n} segments` : ""}
        {!ok && ctl.ghostErr && <div className="text-[11px] text-red-300">{ctl.ghostErr}</div>}
      </div>
      <div className="flex gap-2">
        <button onClick={() => ctl.confirmPlace()} disabled={!ok} className="rounded-xl border-2 border-emerald-300 bg-emerald-700 px-5 py-2 text-sm font-extrabold text-white shadow-lg disabled:opacity-40">
          ✓ Build
        </button>
        <button onClick={() => ctl.cancelMode()} className="rounded-xl border-2 border-red-300 bg-red-800 px-5 py-2 text-sm font-extrabold text-white shadow-lg">
          ✕ Cancel
        </button>
      </div>
    </div>
  );
}

export function BuildFab({ ctl }: { ctl: Controller }) {
  return (
    <button onClick={() => { ctl.buildMenu = !ctl.buildMenu; ctl.notify(); }} className="pointer-events-auto absolute right-2 top-[92px] z-10 sm:top-[60px] flex flex-col items-center rounded-xl border-2 border-amber-400 bg-amber-700/95 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-lg active:scale-95">
      <span className="text-xl leading-none">🔨</span>
      Build
    </button>
  );
}
