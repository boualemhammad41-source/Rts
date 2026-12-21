import { ATTACH, BUILDINGS, GENERALS, GENERAL_BY_UNIT, UNITS } from "./data";
import { applyDamage, doAttack, garrisonFire, isRangedUnit, unitRange, unitSpeed } from "./combat";
import { sfx } from "./sfx";
import type { Game } from "./game";
import type { Building, Buff, GNode, Res, Unit } from "./types";

export function makeBuff(): Buff {
  return { dmg: 1, arm: 0, armP: 0, speed: 1, range: 0, rof: 1, dr: 0, anti: 1, flank: 1, home: 1 };
}

// ---------------------------------------------------------------- buffs
function computeBuff(g: Game, u: Unit) {
  const b = makeBuff();
  const d = UNITS[u.type];
  const t = g.teams[u.team];
  if (d.cls !== "worker") {
    for (const gen of GENERALS) {
      if (!gen.compat.includes(u.type)) continue;
      const gid = t.generals[gen.key];
      if (!gid || gid < 0) continue;
      const gu = g.unit(gid);
      if (!gu) continue;
      const r = gen.aura.r + t.mods.genRadius;
      if (Math.hypot(gu.x - u.x, gu.y - u.y) > r) continue;
      const a = gen.aura;
      b.dmg *= a.dmg ?? 1;
      b.arm += a.arm ?? 0;
      b.armP += a.armP ?? 0;
      b.speed *= a.speed ?? 1;
      b.range += a.range ?? 0;
      b.rof *= a.rof ?? 1;
      b.anti *= a.anti ?? 1;
      b.flank *= a.flank ?? 1;
      if (a.home) {
        for (const bd of g.buildings) {
          if (bd.team === u.team && bd.done && bd.type !== "wall" && Math.hypot(g.cx(bd) - u.x, g.cy(bd) - u.y) < 10) { b.dmg *= a.home; break; }
        }
      }
      if (gu.abilityUntil > g.time) {
        const ab = gen.ability;
        b.dmg *= ab.dmg ?? 1;
        b.arm += ab.arm ?? 0;
        b.armP += ab.armP ?? 0;
        b.speed *= ab.speed ?? 1;
        b.rof *= ab.rof ?? 1;
        b.range += ab.range ?? 0;
        b.anti *= ab.anti ?? 1;
        b.dr = Math.max(b.dr, ab.dr ?? 0);
      }
    }
    // Large shield bearers protect nearby allies
    if (d.cls !== "siege") {
      let shielded = false;
      g.unitsNear(u.x, u.y, 3.5, (v) => {
        if (v.team === u.team && v.type === "shield" && v !== u) shielded = true;
      });
      if (shielded) b.armP += 3;
    }
    // beacons rally nearby troops
    for (const bd of g.buildings) {
      if (bd.team === u.team && bd.type === "beacon_tower" && bd.beaconLit > 0 && Math.hypot(g.cx(bd) - u.x, g.cy(bd) - u.y) < 16) { b.rof *= 1.15; break; }
    }
  }
  u.buff = b;
}

export function useAbility(g: Game, u: Unit): string | null {
  const gen = GENERAL_BY_UNIT[u.type];
  if (!gen) return "Only generals have abilities";
  if (g.time < u.abilityCd) return `Recharging (${Math.ceil(u.abilityCd - g.time)}s)`;
  const ab = gen.ability;
  const t = g.teams[u.team];
  u.abilityUntil = g.time + ab.dur;
  u.abilityCd = g.time + ab.cd * t.mods.genCd;
  const r = gen.aura.r + t.mods.genRadius;
  g.unitsNear(u.x, u.y, r, (v) => {
    if (v.team !== u.team) return;
    if (!gen.compat.includes(v.type) && v !== u) return;
    v.buffT = 0;
    if (ab.heal) {
      v.hp = Math.min(v.maxHp, v.hp + v.maxHp * ab.heal);
      g.fx("heal", v.x, v.y, 18, "#7dff9a", 3, 2, 0.6, 0.9);
    }
    if (ab.stealth) v.stealthUntil = g.time + ab.dur;
    g.fx("ring", v.x, v.y, 2, "#ffd86b", 1, 6, 0, 0.8);
  });
  if (ab.strike) {
    const targets: Unit[] = [];
    g.unitsNear(u.x, u.y, 10, (v) => { if (v.team !== u.team && !v.inside && g.visible(u.team, v.x, v.y)) targets.push(v); });
    targets.sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
    for (const v of targets.slice(0, 6)) {
      g.bolts.push({ x: v.x, y: v.y, t: 0.4 });
      applyDamage(g, v, ab.strike, "siege", u.team, u.id);
      if (!v.dead) v.stun = 1.5;
      g.fx("spark", v.x, v.y, 12, "#bfe3ff", 8, 2.5, 3, 0.5);
    }
    sfx.play("lightning", u.x, u.y);
  }
  g.log(u.team, `${gen.name}: ${ab.name}!`, "#ffd86b", u.x, u.y);
  g.fx("ring", u.x, u.y, 2, "#ffec9a", 1, 12, 0, 1.1);
  if (u.team === 0) sfx.play("ability");
  return null;
}

// ---------------------------------------------------------------- garrison helpers
export function ejectUnit(g: Game, u: Unit) {
  const host = g.byId.get(u.inside) as Building | Unit | undefined;
  u.inside = 0;
  if (!host) return;
  if (host.kind === "building") {
    host.garrison = host.garrison.filter((i) => i !== u.id);
    const base = g.map.bases[u.team];
    const p = g.exitPoint(host, base.x, base.y);
    u.x = p.x;
    u.y = p.y;
  } else if (host.kind === "unit") {
    host.cargo = host.cargo.filter((i) => i !== u.id);
    const p = g.findFreeTileNear(u.team, host.x, host.y, 4);
    if (p) { u.x = p.x; u.y = p.y; }
  }
  u.hx = u.x;
  u.hy = u.y;
  u.path = null;
}

export function orderPatrol(g: Game, u: Unit, x: number, y: number) {
  g.orderMove([u.id], u.x, u.y, false);
  u.order = { t: "patrol" };
  u.patrol = [{ x: u.x, y: u.y }, { x, y }];
  u.patrolIdx = 1;
  u.stance = "patrol";
  u.needPath = true;
}

// ---------------------------------------------------------------- pathing / movement
function isCivil(u: Unit) {
  const d = UNITS[u.type];
  return d.cls === "worker" || d.cls === "special" || u.type === "siege_tower";
}
function tileRectDist(px: number, py: number, tx: number, ty: number) {
  return Math.hypot(Math.max(tx - px, 0, px - (tx + 1)), Math.max(ty - py, 0, py - (ty + 1)));
}

function computePath(g: Game, u: Unit, dest: { x: number; y: number; tid: number; rng: number }): number[] | null {
  const civ = isCivil(u);
  const sx = Math.floor(u.x),
    sy = Math.floor(u.y);
  let goal: (x: number, y: number) => boolean;
  let hx = dest.x,
    hy = dest.y;
  const rng = Math.max(0.55, dest.rng - 0.35);
  const e = dest.tid ? g.get(dest.tid) : undefined;
  if (e && e.kind === "building") {
    goal = (x, y) => g.rectDist(x + 0.5, y + 0.5, e) <= rng;
    hx = g.cx(e);
    hy = g.cy(e);
  } else if (e && e.kind === "node") {
    goal = (x, y) => tileRectDist(x + 0.5, y + 0.5, e.x, e.y) <= rng;
    hx = e.x + 0.5;
    hy = e.y + 0.5;
  } else if (e && e.kind === "unit") {
    goal = (x, y) => Math.hypot(x + 0.5 - e.x, y + 0.5 - e.y) <= rng + 0.2;
    hx = e.x;
    hy = e.y;
  } else {
    const gx = Math.floor(dest.x),
      gy = Math.floor(dest.y);
    goal = (x, y) => x === gx && y === gy;
  }
  let path = g.pf.find(g, u.team, sx, sy, goal, hx, hy, civ);
  if (!path) return null;
  path = g.pf.smooth(g, u.team, civ, u.x, u.y, path);
  if (!e && path.length >= 2) {
    const lx = path[path.length - 2],
      ly = path[path.length - 1];
    if (Math.floor(lx) === Math.floor(dest.x) && Math.floor(ly) === Math.floor(dest.y)) {
      path[path.length - 2] = dest.x;
      path[path.length - 1] = dest.y;
    }
  }
  return path;
}

function followPath(g: Game, u: Unit, dt: number): number {
  const p = u.path!;
  const tx = p[u.pi * 2],
    ty = p[u.pi * 2 + 1];
  const dx = tx - u.x,
    dy = ty - u.y;
  const dist = Math.hypot(dx, dy);
  const step = unitSpeed(g, u) * dt;
  u.moving = true;
  u.obstacle = 0;
  if (dist <= step + 0.01) {
    u.vx = dx / dt;
    u.vy = dy / dt;
    u.x = tx;
    u.y = ty;
    u.pi++;
    if (u.pi * 2 >= p.length) {
      u.path = null;
      return 1;
    }
    return 0;
  }
  let nx = u.x + (dx / dist) * step,
    ny = u.y + (dy / dist) * step;
  const ntx = Math.floor(nx),
    nty = Math.floor(ny);
  if (g.walkCost(u.team, ntx, nty, true) <= 0) {
    const bid = g.occ[nty * g.N + ntx];
    if (bid) {
      const b = g.building(bid);
      if (b && b.team !== u.team && b.type === "wall") u.obstacle = bid;
    }
    if (g.walkCost(u.team, ntx, Math.floor(u.y), true) > 0) ny = u.y;
    else if (g.walkCost(u.team, Math.floor(u.x), nty, true) > 0) nx = u.x;
    else {
      u.vx = u.vy = 0;
      u.moving = false;
      return 2;
    }
  }
  u.vx = (nx - u.x) / dt;
  u.vy = (ny - u.y) / dt;
  u.x = nx;
  u.y = ny;
  u.face = Math.atan2(dy, dx);
  return 0;
}

function inRangeOf(g: Game, u: Unit, x: number, y: number, tid: number, rng: number) {
  const ur = UNITS[u.type].radius;
  if (tid) {
    const e = g.get(tid);
    if (!e) return true;
    if (e.kind === "unit") return Math.hypot(e.x - u.x, e.y - u.y) <= rng + ur + UNITS[e.type].radius;
    if (e.kind === "building") return g.rectDist(u.x, u.y, e) <= rng + ur;
    return tileRectDist(u.x, u.y, e.x, e.y) <= rng + ur;
  }
  return Math.hypot(x - u.x, y - u.y) <= rng;
}

/** 0 moving, 1 arrived, 2 failed, 3 blocked by enemy wall (u.obstacle) */
function approach(g: Game, u: Unit, dt: number, x: number, y: number, tid: number, rng: number): number {
  if (inRangeOf(g, u, x, y, tid, rng)) {
    u.path = null;
    u.stuck = 0;
    return 1;
  }
  if (tid) {
    const e = g.get(tid);
    if (e && e.kind === "unit") {
      x = e.x;
      y = e.y;
    } else if (e && e.kind === "building") {
      x = g.cx(e);
      y = g.cy(e);
    } else if (e && e.kind === "node") {
      x = e.x + 0.5;
      y = e.y + 0.5;
    }
  }
  if (!u.dest || u.dest.tid !== tid || (!tid && Math.hypot(u.dest.x - x, u.dest.y - y) > 0.6)) {
    u.dest = { x, y, tid, rng };
    u.needPath = true;
  } else if (tid && Math.hypot(u.dest.x - x, u.dest.y - y) > 1.8) {
    u.dest.x = x;
    u.dest.y = y;
    u.needPath = true;
  }
  if (u.needPath) {
    if (g.pathBudget <= 0) return 0;
    g.pathBudget--;
    u.needPath = false;
    const p = computePath(g, u, u.dest);
    if (!p) {
      u.path = null;
      return 2;
    }
    // already on a goal tile: step to its centre so the exact range test passes
    u.path = p.length ? p : [Math.floor(u.x) + 0.5, Math.floor(u.y) + 0.5];
    u.pi = 0;
  }
  if (!u.path) {
    u.stuck++;
    if (u.stuck > 2) {
      u.stuck = 0;
      return 2;
    }
    u.needPath = true;
    return 0;
  }
  const r = followPath(g, u, dt);
  if (r === 2) {
    if (u.obstacle) return 3;
    u.needPath = true;
    u.stuck++;
    if (u.stuck > 4) {
      u.stuck = 0;
      return 2;
    }
  }
  return 0;
}

function separate(g: Game, u: Unit, dt: number) {
  const ur = UNITS[u.type].radius;
  let px = 0,
    py = 0;
  g.unitsNear(u.x, u.y, 1.2, (v) => {
    if (v === u) return;
    const dx = u.x - v.x,
      dy = u.y - v.y;
    const m = ur + UNITS[v.type].radius;
    const d2 = dx * dx + dy * dy;
    if (d2 < m * m) {
      const d = Math.sqrt(d2) || 0.001;
      const f = (m - d) / m;
      px += (dx / d) * f;
      py += (dy / d) * f;
      if (d < 0.001) { px += Math.random() - 0.5; py += Math.random() - 0.5; }
    }
  });
  if (px || py) {
    const k = (u.moving ? 1.6 : 0.7) * dt * 2;
    const nx = u.x + px * k,
      ny = u.y + py * k;
    if (g.tileFree(u.team, Math.floor(nx), Math.floor(ny))) {
      u.x = nx;
      u.y = ny;
    }
  }
}

// ---------------------------------------------------------------- targets
function validTarget(g: Game, u: Unit, e: any, leash: number, ax: number, ay: number): boolean {
  if (!e || e.dead || e.kind === "node") return false;
  if (e.team === u.team) return false;
  if (e.kind === "unit") {
    if (e.inside) return false;
    if (!g.visible(u.team, e.x, e.y)) return false;
    if (e.stealthUntil > g.time && Math.hypot(e.x - u.x, e.y - u.y) > 2.5) return false;
    if (leash >= 0 && Math.hypot(e.x - ax, e.y - ay) > leash + 3) return false;
  } else if (leash >= 0 && Math.hypot(g.cx(e) - ax, g.cy(e) - ay) > leash + 3 + e.w) return false;
  return true;
}

function acquire(g: Game, u: Unit, R: number, ax: number, ay: number, leash: number, allowB: boolean): Unit | Building | null {
  const d = UNITS[u.type];
  const team = u.team;
  let best: Unit | Building | null = null,
    bs = -1e9;
  const siege = d.cls === "siege";
  const minR = d.minRange || 0;
  g.unitsNear(u.x, u.y, R, (e) => {
    if (e.team === team || e.inside) return;
    if (!g.visible(team, e.x, e.y)) return;
    const dd = Math.hypot(e.x - u.x, e.y - u.y);
    if (e.stealthUntil > g.time && dd > 2.5) return;
    if (leash >= 0 && Math.hypot(e.x - ax, e.y - ay) > leash) return;
    if (dd < minR) return;
    const ed = UNITS[e.type];
    let s = -dd;
    if (siege) {
      if (d.key === "ram") return;
      s += (ed.cls === "siege" ? 3 : 0) - 2;
    } else {
      if (ed.dmg > 0) s += 4;
      if (ed.cls === "worker") s += 1.2;
      if (u.type === "spearman" && ed.cls === "cavalry") s += 5;
      if (d.cls === "cavalry" && (ed.cls === "ranged" || ed.cls === "worker")) s += 3;
      if (u.type === "crossbow" && ed.armP >= 5) s += 3;
      if (ed.cls === "siege") s += 2;
      s += (1 - e.hp / e.maxHp) * 2;
    }
    if (s > bs) { bs = s; best = e; }
  });
  for (const b of g.buildings) {
    if (b.team === team || b.dead) continue;
    const bd = BUILDINGS[b.type];
    if (b.type === "wall" && !siege) continue;
    if (!allowB && !siege && !bd.atk) continue;
    const dd = g.rectDist(u.x, u.y, b);
    if (dd > R) continue;
    if (!g.explored(team, g.cx(b), g.cy(b))) continue;
    if (leash >= 0 && Math.hypot(g.cx(b) - ax, g.cy(b) - ay) > leash + b.w) continue;
    let s = -dd;
    if (siege) s += b.type === "wall" ? -5 : 4 + (bd.atk ? 2 : 0);
    else s += bd.atk ? 1 : -3;
    if (d.key === "ram" && b.type === "wall") s += 1;
    if (!b.done) s -= 1;
    if (s > bs) { bs = s; best = b; }
  }
  return best;
}

/** 0 busy, 1 target lost / unreachable */
function engage(g: Game, u: Unit, dt: number, t: Unit | Building): number {
  const d = UNITS[u.type];
  const range = unitRange(g, u);
  const tx = t.kind === "unit" ? t.x : g.cx(t),
    ty = t.kind === "unit" ? t.y : g.cy(t);
  const dist = t.kind === "unit" ? Math.hypot(t.x - u.x, t.y - u.y) : g.rectDist(u.x, u.y, t);
  if (d.minRange && dist < d.minRange) return 1;
  if (inRangeOf(g, u, tx, ty, t.id, range)) {
    u.path = null;
    u.vx = u.vy = 0;
    u.face = Math.atan2(ty - u.y, tx - u.x);
    if (u.cd <= 0) doAttack(g, u, t);
    return 0;
  }
  if (u.stance === "hold") return 1;
  const r = approach(g, u, dt, tx, ty, t.id, range);
  if (r === 3) {
    u.target = u.obstacle;
    u.path = null;
    u.dest = null;
    return 0;
  }
  if (r === 2) return 1;
  return 0;
}

function combatTick(g: Game, u: Unit, dt: number, ax: number, ay: number, leash: number, acqR: number, allowB: boolean): boolean {
  let tgt: any = u.target ? g.get(u.target) : null;
  if (tgt && !validTarget(g, u, tgt, leash, ax, ay)) {
    u.target = 0;
    tgt = null;
    u.needPath = true;
    u.dest = null;
  }
  u.acqT -= dt;
  if (!tgt && u.acqT <= 0) {
    u.acqT = 0.3 + Math.random() * 0.2;
    const f = acquire(g, u, acqR, ax, ay, leash, allowB);
    if (f) {
      u.target = f.id;
      tgt = f;
      u.needPath = true;
      u.dest = null;
    }
  }
  if (tgt) {
    if (engage(g, u, dt, tgt) === 1) {
      u.target = 0;
      u.acqT = 0.7;
      u.stuck = 0;
      u.dest = null;
    }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- orders
function doMove(g: Game, u: Unit, dt: number) {
  const o = u.order;
  const r = approach(g, u, dt, o.x!, o.y!, 0, 0.3);
  if (r === 1) {
    u.order = { t: "idle" };
    if (u.stance !== "defend") { u.hx = o.x!; u.hy = o.y!; }
    u.path = null;
  } else if (r === 2) {
    u.order = { t: "idle" };
    u.hx = u.x;
    u.hy = u.y;
  } else if (r === 3) {
    const d = UNITS[u.type];
    if (!isCivil(u) && d.dmg > 0) {
      u.target = u.obstacle;
      u.order = { t: "amove", x: o.x, y: o.y };
    } else {
      u.order = { t: "idle" };
    }
  }
}

function doAmove(g: Game, u: Unit, dt: number) {
  const o = u.order;
  const d = UNITS[u.type];
  const acq = Math.max(Math.min(d.vision, 8), isRangedUnit(u) ? unitRange(g, u) + 1.5 : 0);
  if (combatTick(g, u, dt, u.x, u.y, -1, acq, true)) return;
  const r = approach(g, u, dt, o.x!, o.y!, 0, 0.4);
  if (r === 1 || r === 2) {
    u.order = { t: "idle" };
    u.hx = o.x!;
    u.hy = o.y!;
  } else if (r === 3) u.target = u.obstacle;
}

function doAttackOrder(g: Game, u: Unit, dt: number) {
  const o = u.order;
  const main: any = g.get(o.id!);
  if (!main || main.dead || main.kind === "node" || main.team === u.team) {
    u.order = { t: "idle" };
    u.hx = u.x;
    u.hy = u.y;
    u.target = 0;
    return;
  }
  let tgt: any = u.target ? g.get(u.target) : null;
  if (tgt && !validTarget(g, u, tgt, -1, u.x, u.y)) {
    tgt = null;
    u.target = 0;
    u.needPath = true;
    u.dest = null;
  }
  if (tgt) {
    if (engage(g, u, dt, tgt) === 1) {
      u.target = 0;
      u.needPath = true;
      u.dest = null;
    }
    return;
  }

  if (!validTarget(g, u, main, -1, u.x, u.y)) {
    if (main.kind === "unit" && !main.dead && !main.inside) {
      const x = o.lastKnownX ?? main.x;
      const y = o.lastKnownY ?? main.y;
      const r = approach(g, u, dt, x, y, 0, 0.5);
      if (r !== 0) {
        u.order = { t: "idle" };
        u.hx = x;
        u.hy = y;
      }
    } else {
      u.order = { t: "idle" };
      u.hx = u.x;
      u.hy = u.y;
      u.target = 0;
      u.needPath = false;
      u.dest = null;
      u.path = null;
    }
    return;
  }

  if (main.kind === "unit") {
    o.lastKnownX = main.x;
    o.lastKnownY = main.y;
  }
  if (engage(g, u, dt, main) === 1) u.order = { t: "idle" };
}

function doPatrol(g: Game, u: Unit, dt: number) {
  const pts = u.patrol;
  if (!pts) { u.order = { t: "idle" }; return; }
  const d = UNITS[u.type];
  const mx = (pts[0].x + pts[1].x) / 2,
    my = (pts[0].y + pts[1].y) / 2;
  const half = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / 2;
  const acq = Math.max(Math.min(d.vision, 8), isRangedUnit(u) ? unitRange(g, u) + 1.5 : 0);
  if (combatTick(g, u, dt, mx, my, half + 8, acq, true)) return;
  const wp = pts[u.patrolIdx];
  const r = approach(g, u, dt, wp.x, wp.y, 0, 0.5);
  if (r === 1 || r === 2) {
    u.patrolIdx = 1 - u.patrolIdx;
    u.needPath = true;
    u.dest = null;
  } else if (r === 3) u.target = u.obstacle;
}

function doIdle(g: Game, u: Unit, dt: number) {
  const d = UNITS[u.type];
  if (d.cls === "worker" || u.type === "siege_tower" || d.dmg <= 0) {
    if (d.heal) medicTick(g, u, dt);
    return;
  }
  let ax = u.hx,
    ay = u.hy,
    leash = 12;
  const rng = unitRange(g, u);
  let acq = Math.max(Math.min(d.vision, 8), isRangedUnit(u) ? rng + 1.5 : 0);
  let protectTid = 0;
  if (u.stance === "hold") {
    ax = u.x; ay = u.y; leash = 0;
    acq = rng + UNITS[u.type].radius + 0.9;
  } else if (u.stance === "defend") {
    leash = u.leash || 8;
    acq = Math.min(acq, 8);
  } else if (u.stance === "protect") {
    const b = g.building(u.protectId);
    if (!b) u.stance = "aggressive";
    else {
      ax = g.cx(b); ay = g.cy(b); leash = 9; acq = 8.5;
      protectTid = b.id;
    }
  }
  const allowB = d.cls === "siege";
  if (combatTick(g, u, dt, ax, ay, leash, acq, allowB)) return;
  if (u.stance === "hold") return;
  if (protectTid) {
    const b = g.building(protectTid)!;
    if (g.rectDist(u.x, u.y, b) > 4.5) approach(g, u, dt, ax, ay, protectTid, 3.5);
    return;
  }
  if (Math.hypot(u.x - ax, u.y - ay) > 2.2) {
    const r = approach(g, u, dt, ax, ay, 0, 0.8);
    if (r === 2) { u.hx = u.x; u.hy = u.y; }
  }
}

function medicTick(g: Game, u: Unit, dt: number) {
  const d = UNITS[u.type];
  let t = u.target ? g.unit(u.target) : undefined;
  if (t && (t.hp >= t.maxHp || t.team !== u.team || t.inside)) { t = undefined; u.target = 0; u.needPath = true; u.dest = null; }
  u.acqT -= dt;
  if (!t && u.acqT <= 0) {
    u.acqT = 0.5;
    let best: Unit | null = null,
      br = 0.98;
    g.unitsNear(u.x, u.y, 10, (v) => {
      if (v.team !== u.team || v === u || v.inside || UNITS[v.type].cls === "siege") return;
      const r = v.hp / v.maxHp;
      if (r < br) { br = r; best = v; }
    });
    if (best) { u.target = (best as Unit).id; t = best; u.needPath = true; u.dest = null; }
  }
  if (!t) return;
  const dd = Math.hypot(t.x - u.x, t.y - u.y);
  if (dd <= d.range) {
    u.path = null;
    u.face = Math.atan2(t.y - u.y, t.x - u.x);
    if (u.cd <= 0) {
      u.cd = d.cd;
      u.atkAnim = 0.5;
      const amt = d.heal! * g.teams[u.team].mods.healMult;
      t.hp = Math.min(t.maxHp, t.hp + amt);
      g.fx("heal", t.x, t.y, 18, "#7dff9a", 3, 2, 0.5, 0.9);
      g.floatText(t.x, t.y, `+${Math.round(amt)}`, "#8dff9f");
      sfx.play("heal", u.x, u.y, 0.6);
    }
  } else {
    const r = approach(g, u, dt, t.x, t.y, t.id, d.range - 0.3);
    if (r === 2) u.target = 0;
  }
}

// ---------------------------------------------------------------- garrison / siege tower
function doGarrison(g: Game, u: Unit, dt: number) {
  const b = g.building(u.order.id!);
  if (!b || b.team !== u.team || !b.done) { u.order = { t: "idle" }; return; }
  const r = approach(g, u, dt, g.cx(b), g.cy(b), b.id, 0.55);
  if (r === 0) return;
  if (r !== 1) { u.order = { t: "idle" }; return; }
  const d = BUILDINGS[b.type];
  let cap = (d.garrison || 0) + (b.level - 1) * 2;
  let err = "";
  if (b.type === "wall") {
    cap = b.att && b.att.key === "walkway" && b.att.done ? 2 : 0;
    if (!cap) err = "Wall needs a Guard Walkway";
    else if (!isRangedUnit(u)) err = "Only ranged units can man the walkway";
  } else if (!cap) err = `${d.name} cannot be garrisoned`;
  if (!err && b.garrison.length >= cap) err = "Garrison is full";
  if (err) {
    if (u.team === 0) { g.log(0, err, "#ffb15b"); sfx.play("error"); }
    u.order = { t: "idle" };
    return;
  }
  u.inside = b.id;
  u.x = g.cx(b);
  u.y = g.cy(b);
  b.garrison.push(u.id);
  u.order = { t: "idle" };
  u.path = null;
  if (u.team === 0) sfx.play("garrison");
}

function doEnter(g: Game, u: Unit, dt: number) {
  const tw = g.unit(u.order.id!);
  if (!tw || tw.team !== u.team || tw.type !== "siege_tower") { u.order = { t: "idle" }; return; }
  const r = approach(g, u, dt, tw.x, tw.y, tw.id, 1.0);
  if (r === 0) return;
  if (r !== 1) { u.order = { t: "idle" }; return; }
  if (tw.cargo.length >= (UNITS.siege_tower.cargo || 8)) {
    if (u.team === 0) g.log(0, "Siege tower is full", "#ffb15b");
    u.order = { t: "idle" };
    return;
  }
  tw.cargo.push(u.id);
  u.inside = tw.id;
  u.x = tw.x;
  u.y = tw.y;
  u.order = { t: "idle" };
  if (u.team === 0) sfx.play("garrison");
}

// ---------------------------------------------------------------- economy: build / repair / gather
export function completeBuilding(g: Game, b: Building) {
  b.done = true;
  b.progress = 1;
  g.teams[b.team].stats.built++;
  g.recalcTeam(b.team);
  g.fogT = 0;
  const d = BUILDINGS[b.type];
  if (b.type !== "wall") {
    g.log(b.team, `${d.name} completed`, "#b9e3ff", g.cx(b), g.cy(b));
    if (b.team === 0) sfx.play("complete", g.cx(b), g.cy(b));
  }
  g.fx("dust", g.cx(b), g.cy(b), 6, "#e8dcc0", 8, 3, 2.5, 0.8);
}

function afterBuild(g: Game, u: Unit, b: Building) {
  if (b.type === "farm") {
    g.orderGather([u.id], b.id);
    return;
  }
  const want: Record<string, string> = { lumber_mill: "tree", quarry: "rock", gold_mine: "gold", mill: "farm" };
  const w = want[b.type];
  if (w) {
    if (w === "farm") {
      const f = findFarm(g, u, g.cx(b), g.cy(b), 0);
      if (f) { g.orderGather([u.id], f); return; }
      const nn = findNode(g, u, "food", g.cx(b), g.cy(b), 0, 16);
      if (nn) { g.orderGather([u.id], nn); return; }
    } else {
      const res: Res = w === "tree" ? "wood" : w === "rock" ? "stone" : "gold";
      const nn = findNode(g, u, res, g.cx(b), g.cy(b), 0, 12);
      if (nn) { g.orderGather([u.id], nn); return; }
    }
  }
  // next unfinished building nearby
  let best: Building | null = null,
    bd = 11;
  for (const o of g.buildings) {
    if (o.team !== u.team || o.dead) continue;
    if (o.done && !(o.att && !o.att.done)) continue;
    const dd = Math.hypot(g.cx(o) - u.x, g.cy(o) - u.y);
    if (dd < bd && o.workers < 4) { bd = dd; best = o; }
  }
  if (best) { u.order = { t: "build", id: best.id }; u.needPath = true; u.dest = null; }
  else { u.order = { t: "idle" }; u.hx = u.x; u.hy = u.y; }
}

function doBuild(g: Game, u: Unit, dt: number) {
  const b = g.building(u.order.id!);
  if (!b || b.team !== u.team) { u.order = { t: "idle" }; return; }
  const needAtt = b.done && b.att && !b.att.done;
  if (b.done && !needAtt) { afterBuild(g, u, b); return; }
  const r = approach(g, u, dt, g.cx(b), g.cy(b), b.id, 0.55);
  if (r === 0) return;
  if (r !== 1) { u.order = { t: "idle" }; return; }
  u.face = Math.atan2(g.cy(b) - u.y, g.cx(b) - u.x);
  const sp = g.teams[u.team].mods.buildSpeed / Math.pow(Math.max(1, b.workers), 0.25);
  u.acc -= dt;
  if (u.acc <= 0) {
    u.acc = 0.55;
    u.atkAnim = 0.5;
    sfx.play("build", g.cx(b), g.cy(b), 0.6);
    g.fx("chip", g.cx(b) + (Math.random() - 0.5) * b.w * 0.7, g.cy(b) + (Math.random() - 0.5) * b.h * 0.7, g.height(g.cx(b), g.cy(b)) + 10, "#c9a46b", 2, 1.6, 1, 0.5);
  }
  if (!b.done) {
    const time = b.type === "wall" ? 1 : BUILDINGS[b.type].time;
    const wt = b.type === "wall" ? [3, 5, 7][b.wlevel] : time;
    const inc = (dt * sp) / wt;
    b.progress = Math.min(1, b.progress + inc);
    if (b.progress >= 1) completeBuilding(g, b);
  } else if (b.att) {
    b.att.progress = Math.min(1, b.att.progress + (dt * sp) / ATTACH[b.att.key].time);
    if (b.att.progress >= 1) {
      b.att.done = true;
      const ratio = b.hp / b.maxHp;
      b.maxHp = g.calcMaxHp(b);
      b.hp = ratio * b.maxHp;
      g.log(b.team, `${ATTACH[b.att.key].name} completed`, "#b9e3ff", b.x, b.y);
      if (b.team === 0) sfx.play("complete", b.x, b.y);
    }
  }
}

function doRepair(g: Game, u: Unit, dt: number) {
  const b = g.building(u.order.id!);
  if (!b || b.team !== u.team || !b.done || b.hp >= b.maxHp) { u.order = { t: "idle" }; return; }
  const r = approach(g, u, dt, g.cx(b), g.cy(b), b.id, 0.55);
  if (r === 0) return;
  if (r !== 1) { u.order = { t: "idle" }; return; }
  u.face = Math.atan2(g.cy(b) - u.y, g.cx(b) - u.x);
  u.acc -= dt;
  if (u.acc <= 0) { u.acc = 0.6; u.atkAnim = 0.5; sfx.play("build", g.cx(b), g.cy(b), 0.5); }
  b.hp = Math.min(b.maxHp, b.hp + (b.maxHp / (BUILDINGS[b.type].time * 3 + 10)) * dt * g.teams[u.team].mods.buildSpeed);
}

const BASE_RATE: Record<string, number> = { tree: 0.72, rock: 0.55, gold: 0.5, berry: 0.9, farm: 0.5 };

function accessible(g: Game, team: number, x: number, y: number) {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && g.tileFree(team, x + dx, y + dy)) return true;
  return false;
}
function findNode(g: Game, u: Unit, res: Res, x: number, y: number, excl: number, maxD: number): number {
  let best = 0,
    bd = maxD;
  for (const n of g.nodes) {
    if (n.dead || n.res !== res || n.id === excl || n.amount <= 0) continue;
    const d = Math.hypot(n.x + 0.5 - x, n.y + 0.5 - y);
    if (d >= bd) continue;
    if (n.workers >= 6) continue;
    if (!accessible(g, u.team, n.x, n.y)) continue;
    bd = d;
    best = n.id;
  }
  return best;
}
function findFarm(g: Game, u: Unit, x: number, y: number, excl: number): number {
  let best = 0,
    bd = 30;
  for (const b of g.buildings) {
    if (b.team !== u.team || b.type !== "farm" || !b.done || b.id === excl) continue;
    if (b.workers >= 3) continue;
    const d = Math.hypot(g.cx(b) - x, g.cy(b) - y);
    if (d < bd) { bd = d; best = b.id; }
  }
  return best;
}
function nearestDrop(g: Game, team: number, res: Res, x: number, y: number): Building | null {
  let best: Building | null = null,
    bd = 1e9;
  for (const b of g.buildings) {
    if (b.team !== team || b.dead || !b.done) continue;
    const d = BUILDINGS[b.type];
    if (!d.drop || !d.drop.includes(res)) continue;
    const dd = g.rectDist(x, y, b);
    if (dd < bd) { bd = dd; best = b; }
  }
  return best;
}

function gatherRate(g: Game, u: Unit, key: string, res: Res) {
  const t = g.teams[u.team];
  let r = (BASE_RATE[key] || 0.5) * t.mods.gather[res];
  if (g.motivated(u.team, u.x, u.y)) r *= 1 + t.mods.auraGather;
  if (g.time < t.festivalUntil) r *= 1.4;
  return r;
}

function doGather(g: Game, u: Unit, dt: number) {
  const o = u.order;
  const res = o.res!;
  const t = g.teams[u.team];
  const cap = t.mods.carry;
  const e = g.get(o.id!);
  const valid = e && ((e.kind === "node" && !e.dead && e.amount > 0) || (e.kind === "building" && e.type === "farm" && e.team === u.team && e.done));
  u.full = false;
  switch (o.sub) {
    case "go": {
      if (!valid) {
        const x = e && e.kind !== "unit" ? (e.kind === "building" ? g.cx(e) : e.x) : u.x;
        const y = e && e.kind !== "unit" ? (e.kind === "building" ? g.cy(e) : e.y) : u.y;
        let nid = 0;
        if (res === "food") nid = findFarm(g, u, x, y, o.id!) || findNode(g, u, res, x, y, o.id!, 18);
        else nid = findNode(g, u, res, x, y, o.id!, 18) || findNode(g, u, res, u.x, u.y, o.id!, 40);
        if (nid) { o.id = nid; u.dest = null; u.needPath = true; }
        else if (u.carry > 0) { o.sub = "drop"; u.dest = null; u.needPath = true; }
        else { u.order = { t: "idle" }; }
        return;
      }
      if (u.carry === 0 && g.storageFull(u.team, res)) { o.sub = "blocked"; u.fullT = 0; return; }
      const r = approach(g, u, dt, 0, 0, o.id!, 0.55);
      if (r === 1) { o.sub = "work"; u.acc = 0; u.carryRes = res; }
      else if (r === 2) {
        const nid = findNode(g, u, res, u.x, u.y, o.id!, 25);
        if (nid) { o.id = nid; u.dest = null; u.needPath = true; } else u.order = { t: "idle" };
      }
      return;
    }
    case "work": {
      if (!valid) { o.sub = "go"; u.dest = null; u.needPath = true; return; }
      if (u.carry >= cap || g.storageFull(u.team, res, u.carry)) {
        if (u.carry > 0) { o.sub = "drop"; u.dest = null; u.needPath = true; }
        else { o.sub = "blocked"; u.fullT = 0; }
        return;
      }
      const tx = e!.kind === "node" ? e!.x + 0.5 : g.cx(e as Building);
      const ty = e!.kind === "node" ? e!.y + 0.5 : g.cy(e as Building);
      u.face = Math.atan2(ty - u.y, tx - u.x);
      u.carryRes = res;
      const key = e!.kind === "node" ? e!.type : "farm";
      u.acc += gatherRate(g, u, key, res) * dt;
      u.fullT -= dt;
      if (u.fullT <= 0) {
        u.fullT = res === "food" ? 0.9 : 0.6;
        u.atkAnim = 0.5;
        sfx.play(key === "tree" ? "chop" : key === "farm" ? "farm" : key === "berry" ? "berry" : "mine", tx, ty, 0.7);
        if (e!.kind === "node") {
          (e as GNode).shake = 0.3;
          if (key === "tree") g.fx("leaf", tx, ty, 22, "#5b9a3f", 1, 1.6, 1, 0.8);
          else if (key !== "berry") g.fx("spark", tx, ty, 10, res === "gold" ? "#ffe066" : "#d8d8d8", 2, 1.4, 1.5, 0.35);
        }
      }
      while (u.acc >= 1 && u.carry < cap) {
        u.acc -= 1;
        u.carry++;
        if (e!.kind === "node") {
          (e as GNode).amount--;
          if ((e as GNode).amount <= 0) { g.killNode(e as GNode); break; }
        }
      }
      return;
    }
    case "drop": {
      const drop = nearestDrop(g, u.team, res, u.x, u.y);
      if (!drop) {
        if (u.team === 0 && g.time - u.lastHit > 3) { g.floatText(u.x, u.y, "No storage!", "#ff8f6b"); u.lastHit = g.time + 6; }
        o.sub = "blocked";
        u.fullT = 0;
        return;
      }
      const r = approach(g, u, dt, g.cx(drop), g.cy(drop), drop.id, 0.55);
      if (r === 1) {
        const taken = g.addRes(u.team, res, u.carry);
        u.carry -= taken;
        if (taken > 0) {
          if (u.team === 0) {
            g.floatText(u.x, u.y, `+${taken}`, res === "gold" ? "#ffe066" : res === "wood" ? "#d6a066" : res === "food" ? "#ff9a8a" : "#cfd4da");
            sfx.play(res === "gold" ? "gold" : "drop", u.x, u.y, 0.6);
          }
        }
        if (u.carry > 0) { o.sub = "blocked"; u.fullT = 0; if (u.team === 0) g.floatText(u.x, u.y, "Storage full!", "#ff7b5b", true); }
        else { u.carryRes = null; o.sub = "go"; u.dest = null; u.needPath = true; }
      } else if (r === 2) { o.sub = "blocked"; u.fullT = 0; }
      return;
    }
    case "blocked": {
      u.full = true;
      u.fullT -= dt;
      if (u.fullT <= 0) {
        u.fullT = 1;
        if (!g.storageFull(u.team, res) && (nearestDrop(g, u.team, res, u.x, u.y) || u.carry === 0)) {
          o.sub = u.carry > 0 ? "drop" : "go";
          u.dest = null;
          u.needPath = true;
        }
      }
      return;
    }
  }
}

function doFlee(g: Game, u: Unit, dt: number) {
  u.flee -= dt;
  const b = g.building(u.protectId);
  if (b) {
    const r = approach(g, u, dt, g.cx(b), g.cy(b), b.id, 1.5);
    if (r === 1) { u.flee -= dt * 2; }
  }
  if (u.flee <= 0) { u.dest = null; u.needPath = true; }
}

// ---------------------------------------------------------------- main per-unit update
export function updateUnit(g: Game, u: Unit, dt: number) {
  const d = UNITS[u.type];
  u.anim += dt;
  if (u.cd > 0) u.cd -= dt;
  if (u.atkAnim > 0) u.atkAnim -= dt;
  u.moving = false;
  if (u.stun > 0) { u.stun -= dt; u.vx = u.vy = 0; return; }
  if (u.burn > 0) {
    u.burn -= dt;
    u.hp -= 6 * dt;
    if (Math.random() < dt * 6) g.fx("fire", u.x, u.y, 12, "#ff9a3c", 1, 2, 0.3, 0.5);
    if (u.hp <= 0) { g.killUnit(u, -1); return; }
  }
  u.buffT -= dt;
  if (u.buffT <= 0) { u.buffT = 0.5; computeBuff(g, u); }
  const mods = g.teams[u.team].mods;
  if (mods.regen > 0 && g.time - u.lastHit > 6 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + mods.regen * dt);
  if (u.inside) {
    const host = g.byId.get(u.inside) as Building | Unit | undefined;
    if (!host || host.dead) { u.inside = 0; return; }
    if (host.kind === "building") {
      u.x = g.cx(host);
      u.y = g.cy(host);
      if (host.type === "wall" && !(host.att && host.att.key === "walkway" && host.att.done)) { ejectUnit(g, u); return; }
      if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 1.2 * dt);
      garrisonFire(g, u, host);
    } else {
      u.x = host.x;
      u.y = host.y;
    }
    return;
  }
  // unstick units that ended up in blocked tiles
  u.enterT -= dt;
  if (u.enterT <= 0) {
    u.enterT = 1 + Math.random() * 0.5;
    if (!g.tileFree(u.team, Math.floor(u.x), Math.floor(u.y))) {
      const p = g.findFreeTileNear(u.team, u.x, u.y, 6);
      if (p) { u.x = p.x; u.y = p.y; u.needPath = true; u.path = null; }
    }
  }
  // scouts detect & disarm traps
  if (u.type === "scout") {
    u.fullT -= dt;
    if (u.fullT <= 0) {
      u.fullT = 0.3;
      for (const tr of g.traps) {
        if (tr.gone) continue;
        const dd = Math.hypot(tr.x - u.x, tr.y - u.y);
        if (dd < 5 && !tr.revealed[u.team]) {
          tr.revealed[u.team] = true;
          g.floatText(tr.x, tr.y, "Trap!", "#ffb15b", true);
          g.log(u.team, "Scout detected a hidden trap", "#ffb15b", tr.x, tr.y);
          if (u.team === 0) sfx.play("click");
        }
        if (dd < 1.3 && tr.revealed[u.team]) {
          tr.gone = true;
          g.trapAt[Math.floor(tr.y) * g.N + Math.floor(tr.x)] = 0;
          g.floatText(tr.x, tr.y, "Disarmed", "#9fe6a0");
          g.fx("spark", tr.x, tr.y, 4, "#d9d9d9", 6, 1.6, 1.5, 0.5);
        }
      }
    }
  }
  if (u.flee > 0 && d.cls === "worker") {
    doFlee(g, u, dt);
    separate(g, u, dt);
    return;
  }
  switch (u.order.t) {
    case "move": doMove(g, u, dt); break;
    case "amove": doAmove(g, u, dt); break;
    case "attack": doAttackOrder(g, u, dt); break;
    case "gather": doGather(g, u, dt); break;
    case "build": doBuild(g, u, dt); break;
    case "repair": doRepair(g, u, dt); break;
    case "garrison": doGarrison(g, u, dt); break;
    case "enter": doEnter(g, u, dt); break;
    case "patrol": doPatrol(g, u, dt); break;
    default: doIdle(g, u, dt);
  }
  if (!u.moving) { u.vx *= 0.5; u.vy *= 0.5; }
  if (d.cls !== "siege" || u.moving) separate(g, u, dt);
  u.lastX = u.x;
  u.lastY = u.y;
}
