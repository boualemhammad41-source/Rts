import { ATTACH, BUILDINGS, UNITS } from "./data";
import { TERRAIN_SPEED } from "./map";
import { sfx } from "./sfx";
import type { Game } from "./game";
import type { Building, DmgType, Proj, Unit } from "./types";

// ---------------- unit stat helpers ----------------
export function unitArmor(g: Game, u: Unit, kind: "melee" | "pierce") {
  const d = UNITS[u.type];
  const m = g.teams[u.team].mods;
  let a = kind === "melee" ? d.armM : d.armP;
  if (d.cls === "infantry" || d.cls === "ranged") a += m.infArm;
  else if (d.cls === "cavalry") a += m.cavArm;
  if (u.type === "spearman") a += m.spearArm;
  a += kind === "melee" ? u.buff.arm : u.buff.armP + (u.buff.arm > 0 && kind === "pierce" ? u.buff.arm : 0);
  return a;
}
export function unitSpeed(g: Game, u: Unit) {
  const d = UNITS[u.type];
  const m = g.teams[u.team].mods;
  let s = d.speed * u.buff.speed;
  if (d.cls === "worker") s *= m.workerSpeed;
  if (d.cls === "cavalry") s *= m.cavSpeed;
  if (u.burn > 0) s *= 0.85;
  const ter = g.type[Math.floor(u.y) * g.N + Math.floor(u.x)];
  return s * (TERRAIN_SPEED[ter] || 1);
}
export function isRangedUnit(u: Unit) {
  return UNITS[u.type].range > 2 && UNITS[u.type].dmg > 0;
}
export function unitRange(g: Game, u: Unit) {
  const d = UNITS[u.type];
  const m = g.teams[u.team].mods;
  let r = d.range;
  if (d.range > 2) {
    if (d.cls === "ranged" || d.cls === "general") r += m.rangeBonus + u.buff.range;
    else if (d.cls === "siege") r += m.siegeRange * 0.5 + u.buff.range;
  }
  return r;
}
export function unitDamage(g: Game, u: Unit) {
  const d = UNITS[u.type];
  const m = g.teams[u.team].mods;
  let v = d.dmg;
  if (d.cls === "siege") v *= m.siegeAtk;
  else if (d.range > 2) v *= m.rangedAtk;
  else v *= m.meleeAtk;
  if (d.cls !== "worker" && d.cls !== "siege") v *= 1 + m.morale;
  return v * u.buff.dmg;
}
export function unitCd(_g: Game, u: Unit) {
  return UNITS[u.type].cd / u.buff.rof;
}

// ---------------- damage ----------------
export function applyDamage(g: Game, tgt: Unit | Building, raw: number, dtype: DmgType, srcTeam: number, srcId: number, bonus?: Record<string, number>, ignore = 0): number {
  if (tgt.dead || raw <= 0) return 0;
  let mult = 1,
    arm = 0,
    dr = 0;
  if (tgt.kind === "unit") {
    const d = UNITS[tgt.type];
    if (bonus) for (const tag of [d.cls, tgt.type, "unit"]) if (bonus[tag]) mult *= bonus[tag];
    if (dtype === "melee") arm = unitArmor(g, tgt, "melee");
    else if (dtype === "pierce") arm = unitArmor(g, tgt, "pierce");
    else if (dtype === "oil") arm = unitArmor(g, tgt, "melee") * 0.35;
    dr = tgt.buff.dr;
    if (dtype === "oil" && tgt.type === "ram") mult *= 0.3;
  } else {
    const a = g.bArmor(tgt);
    if (bonus) for (const tag of ["building", tgt.type === "wall" ? "wall" : tgt.type]) if (bonus[tag]) mult *= bonus[tag];
    arm = dtype === "melee" ? a.m : dtype === "pierce" ? a.p : dtype === "siege" ? a.s : a.m * 0.5;
  }
  arm *= 1 - ignore;
  let dmg = ((raw * mult * 10) / (10 + Math.max(0, arm))) * (1 - dr);
  dmg = Math.max(dmg, 0.35);
  tgt.hp -= dmg;
  tgt.lastHit = g.time;
  const cx = tgt.kind === "unit" ? tgt.x : g.cx(tgt),
    cy = tgt.kind === "unit" ? tgt.y : g.cy(tgt);
  if (dmg >= 14 && g.visible(0, cx, cy)) g.floatText(cx + (Math.random() - 0.5) * 0.4, cy, String(Math.round(dmg)), srcTeam === 0 ? "#ffe9a8" : "#ff9a8a", dmg > 45);
  if (tgt.kind === "unit") {
    if (tgt.hp <= 0) g.killUnit(tgt, srcTeam);
    else onHurt(g, tgt, srcId);
  } else {
    tgt.flash = 0.18;
    if (tgt.hp <= 0) g.killBuilding(tgt, srcTeam);
    else if (g.time - g.lastAlert[tgt.team] > 9) g.alert(tgt.team, cx, cy, `${BUILDINGS[tgt.type].name} is under attack!`);
  }
  return dmg;
}

export function onHurt(g: Game, v: Unit, srcId: number) {
  const d = UNITS[v.type];
  if (g.time - g.lastAlert[v.team] > 9 && !v.inside) g.alert(v.team, v.x, v.y);
  const src = g.get(srcId);
  if (d.cls === "worker") {
    if (v.flee <= 0 && src && src.kind !== "node") {
      let best = 0,
        bd = 1e9;
      for (const b of g.buildings) {
        if (b.team !== v.team || b.type !== "town_center" || !b.done) continue;
        const dd = Math.hypot(g.cx(b) - v.x, g.cy(b) - v.y);
        if (dd < bd) { bd = dd; best = b.id; }
      }
      if (best) {
        v.flee = 6;
        v.protectId = best;
        v.dest = null;
        v.needPath = true;
      }
    }
    return;
  }
  if (v.target || v.stance === "hold" || v.inside) return;
  if (v.order.t === "move" || v.order.t === "gather" || v.order.t === "build") return;
  if (src && src.kind !== "node" && src.team !== v.team) {
    const dist = src.kind === "unit" ? Math.hypot(src.x - v.x, src.y - v.y) : g.rectDist(v.x, v.y, src);
    if (dist < 14 && d.dmg > 0 && !(d.cls === "siege" && src.kind === "unit")) v.target = srcId;
  }
}

// ---------------- projectiles ----------------
const PSPEED: Record<string, number> = { arrow: 15, bolt: 19, stone: 8, cannon: 13, ballista: 30, oil: 0 };

export function launch(g: Game, o: { kind: string; sx: number; sy: number; sz: number; tx: number; ty: number; dmg: number; dtype: DmgType; team: number; splash?: number; tid?: number; bonus?: Record<string, number>; ignore?: number; srcId: number; burn?: boolean; dur?: number }) {
  const dist = Math.hypot(o.tx - o.sx, o.ty - o.sy);
  const sp = PSPEED[o.kind] || 14;
  const dur = o.dur ?? Math.max(0.1, dist / sp);
  const arc = o.kind === "stone" ? Math.min(110, 20 + dist * 7) : o.kind === "cannon" ? Math.min(40, dist * 2.2) : o.kind === "oil" ? 8 : o.kind === "ballista" ? 3 : Math.min(30, 4 + dist * 2.8);
  const p: Proj = {
    kind: o.kind, sx: o.sx, sy: o.sy, sz: o.sz, tx: o.tx, ty: o.ty, t: 0, dur, arc, dmg: o.dmg, dtype: o.dtype, team: o.team,
    splash: o.splash || 0, tid: o.tid || 0, bonus: o.bonus, armorIgnore: o.ignore || 0, srcId: o.srcId, burn: !!o.burn, dead: false,
  };
  g.projs.push(p);
  return p;
}

export function updateProjectiles(g: Game, dt: number) {
  for (const p of g.projs) {
    if (p.dead) continue;
    p.t += dt;
    if (p.t >= p.dur) {
      p.dead = true;
      impact(g, p);
    }
  }
}

function impact(g: Game, p: Proj) {
  const z = g.height(p.tx, p.ty);
  if (p.kind === "ballista") return;
  if (p.kind === "stone" || p.kind === "cannon" || p.kind === "oil") {
    if (p.kind === "oil") {
      g.fx("oil", p.tx, p.ty, z + 2, "#2a1f12", 10, 2.5, 2.5, 0.8);
      g.fx("fire", p.tx, p.ty, z + 2, "#ff8f2a", 4, 3, 1, 0.9);
      sfx.play("oil", p.tx, p.ty);
    } else {
      g.fx("dust", p.tx, p.ty, z, "#cbb894", 10, 3.5, 3, 0.9);
      g.fx("debris", p.tx, p.ty, z + 2, p.kind === "cannon" ? "#444" : "#8a8a8a", 8, 2.5, 3, 0.8);
      if (p.kind === "cannon") g.fx("fire", p.tx, p.ty, z + 2, "#ffb04a", 5, 4, 1.5, 0.5);
      sfx.play("stoneimpact", p.tx, p.ty);
    }
    const R = p.splash;
    g.unitsNear(p.tx, p.ty, R + 0.7, (u) => {
      if (u.team === p.team) return;
      const d = Math.hypot(u.x - p.tx, u.y - p.ty);
      if (d > R + UNITS[u.type].radius) return;
      const f = 1 - 0.5 * Math.min(1, d / (R + 0.3));
      applyDamage(g, u, p.dmg * f, p.dtype, p.team, p.srcId, p.bonus, p.armorIgnore);
      if (p.burn && !u.dead) u.burn = 4;
    });
    for (const b of g.buildings) {
      if (b.team === p.team || b.dead || p.kind === "oil") continue;
      if (g.rectDist(p.tx, p.ty, b) <= R * 0.8) applyDamage(g, b, p.dmg * (p.tid === b.id ? 1 : 0.6), p.dtype, p.team, p.srcId, p.bonus, p.armorIgnore);
    }
    return;
  }
  // direct hit projectiles
  const tgt = g.get(p.tid);
  let hit = false;
  if (tgt && tgt.kind === "unit" && !tgt.dead && !tgt.inside && tgt.team !== p.team) {
    if (Math.hypot(tgt.x - p.tx, tgt.y - p.ty) <= 0.85) {
      applyDamage(g, tgt, p.dmg, p.dtype, p.team, p.srcId, p.bonus, p.armorIgnore);
      g.fx("spark", tgt.x, tgt.y, z + 10, "#ffe9a8", 2, 1.5, 1, 0.3);
      hit = true;
    }
  } else if (tgt && tgt.kind === "building" && !tgt.dead && tgt.team !== p.team) {
    if (g.rectDist(p.tx, p.ty, tgt) <= 0.8) {
      applyDamage(g, tgt, p.dmg, p.dtype, p.team, p.srcId, p.bonus, p.armorIgnore);
      g.fx("spark", p.tx, p.ty, z + 8, "#ffd08a", 2, 1.5, 1, 0.3);
      hit = true;
    }
  }
  if (!hit) {
    let near: Unit | null = null,
      nd = 0.55;
    g.unitsNear(p.tx, p.ty, 0.8, (u) => {
      if (u.team === p.team || u.inside) return;
      const d = Math.hypot(u.x - p.tx, u.y - p.ty);
      if (d < nd) { nd = d; near = u; }
    });
    if (near) {
      applyDamage(g, near, p.dmg, p.dtype, p.team, p.srcId, p.bonus, p.armorIgnore);
      g.fx("spark", (near as Unit).x, (near as Unit).y, z + 10, "#ffe9a8", 2, 1.5, 1, 0.3);
    } else g.fx("dust", p.tx, p.ty, z, "#b9a984", 2, 1.4, 0.8, 0.35);
  }
}

// ---------------- unit attacks ----------------
export function doAttack(g: Game, u: Unit, tgt: Unit | Building) {
  const d = UNITS[u.type];
  let dmg = unitDamage(g, u);
  const tx = tgt.kind === "unit" ? tgt.x : g.cx(tgt),
    ty = tgt.kind === "unit" ? tgt.y : g.cy(tgt);
  if (tgt.kind === "unit" && u.buff.flank > 1 && tgt.target && tgt.target !== u.id) dmg *= u.buff.flank;
  let bonus: Record<string, number> | undefined;
  if (d.bonus) {
    bonus = { ...d.bonus };
    if (bonus.cavalry) bonus.cavalry = 1 + (bonus.cavalry - 1) * u.buff.anti;
  }
  u.cd = unitCd(g, u);
  u.atkAnim = 0.35;
  u.face = Math.atan2(ty - u.y, tx - u.x);
  const host = u.inside ? (g.byId.get(u.inside) as Building | undefined) : undefined;
  const z0 = g.height(u.x, u.y) + (host ? BUILDINGS[host.type].height * 0.85 : d.cls === "cavalry" ? 18 : 14);
  if (d.proj) {
    const dist = Math.hypot(tx - u.x, ty - u.y);
    const sp = PSPEED[d.proj] || 14;
    const ft = dist / sp;
    let ax = tx,
      ay = ty;
    if (tgt.kind === "unit") {
      ax += tgt.vx * ft * 0.9;
      ay += tgt.vy * ft * 0.9;
    }
    const spread = d.proj === "stone" ? 0.35 + dist * 0.035 : Math.max(0.02, dist * (0.028 - g.teams[u.team].mods.rangeBonus * 0.004));
    ax += (Math.random() - 0.5) * spread * 2;
    ay += (Math.random() - 0.5) * spread * 2;
    launch(g, { kind: d.proj, sx: u.x, sy: u.y, sz: z0, tx: ax, ty: ay, dmg, dtype: d.dtype, team: u.team, splash: d.splash, tid: tgt.id, bonus, ignore: d.armorIgnore, srcId: u.id });
    sfx.play(d.proj === "stone" ? "catapult" : d.proj === "bolt" ? "bolt" : "arrow", u.x, u.y);
  } else {
    applyDamage(g, tgt, dmg, d.dtype, u.team, u.id, bonus, d.armorIgnore);
    const z = g.height(tx, ty) + (tgt.kind === "unit" ? 10 : 8);
    if (u.type === "ram") {
      sfx.play("ram", tx, ty);
      g.fx("dust", tx, ty, z, "#cdbf9e", 4, 2.5, 2, 0.6);
      g.fx("debris", tx, ty, z, "#8a6f4a", 3, 2, 2, 0.6);
    } else {
      sfx.play(tgt.kind === "unit" ? "sword" : "hit", tx, ty);
      g.fx("spark", tx, ty, z, "#fff2c0", 3, 1.6, 1.5, 0.3);
    }
  }
}

/** nearest visible enemy unit for static shooters */
export function nearestEnemyUnit(g: Game, team: number, x: number, y: number, range: number, minRange = 0, prefer?: (u: Unit) => number): Unit | null {
  let best: Unit | null = null,
    bs = -1e9;
  g.unitsNear(x, y, range, (u) => {
    if (u.team === team || u.inside) return;
    const d = Math.hypot(u.x - x, u.y - y);
    if (d < minRange) return;
    if (!g.visible(team, u.x, u.y)) return;
    if (u.stealthUntil > g.time && d > 2.5) return;
    const s = -d + (prefer ? prefer(u) : 0);
    if (s > bs) { bs = s; best = u; }
  });
  return best;
}

export function garrisonFire(g: Game, u: Unit, host: Building) {
  if (u.cd > 0 || !isRangedUnit(u)) return;
  const bonus = host.type === "wall" ? 2 : 1.5;
  const rng = unitRange(g, u) + bonus;
  const hx = g.cx(host),
    hy = g.cy(host);
  const t = nearestEnemyUnit(g, u.team, hx, hy, rng);
  if (!t) return;
  const old = u.buff.dmg;
  if (host.type === "wall") u.buff.dmg *= 1.15;
  u.x = hx;
  u.y = hy;
  doAttack(g, u, t);
  u.buff.dmg = old;
}

// ---------------- buildings: towers, attachments, auras ----------------
function adjacentWalkways(g: Game, b: Building) {
  let n = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = b.x + dx,
      y = b.y + dy;
    if (x < 0 || y < 0 || x >= g.N || y >= g.N) continue;
    const o = g.building(g.occ[y * g.N + x]);
    if (o && o.type === "wall" && o.team === b.team && o.att && o.att.key === "walkway" && o.att.done) n++;
  }
  return n;
}

export function updateBuildingCombat(g: Game, b: Building, dt: number) {
  const d = BUILDINGS[b.type];
  const team = b.team;
  const t = g.teams[team];
  const cx = g.cx(b),
    cy = g.cy(b);
  const z = g.height(cx, cy);

  // Beacon: raises the alarm
  if (b.type === "beacon_tower") {
    b.cd -= dt;
    if (b.cd <= 0) {
      b.cd = 0.6;
      const e = nearestEnemyUnit(g, team, cx, cy, (d.aura || 14) + (b.level - 1) * 2);
      if (e) {
        if (b.beaconLit <= 0) {
          g.alert(team, e.x, e.y, "Beacon lit — enemies sighted!");
          if (team === 0) sfx.play("beacon");
        }
        b.beaconLit = 8;
      }
    }
    if (b.beaconLit > 0) {
      b.beaconLit -= dt;
      if (Math.random() < dt * 8) g.fx("fire", cx, cy, z + d.height, "#ffb347", 1, 3, 0.5, 0.8);
    }
  }
  // Healing aura
  if (d.heal) {
    b.cd -= dt;
    if (b.cd <= 0) {
      b.cd = 1;
      const r = (d.aura || 6) + (b.level - 1);
      g.unitsNear(cx, cy, r, (u) => {
        if (u.team !== team || u.hp >= u.maxHp || UNITS[u.type].cls === "siege") return;
        u.hp = Math.min(u.maxHp, u.hp + d.heal! * t.mods.healMult * (1 + 0.2 * (b.level - 1)));
        g.fx("heal", u.x, u.y, 18, "#7dff9a", 1, 2, 0.4, 0.8);
      });
      for (const id of b.garrison) {
        const u = g.unit(id);
        if (u) u.hp = Math.min(u.maxHp, u.hp + 5 * t.mods.healMult);
      }
    }
  }
  // Tower-style shooters
  if (d.atk) {
    b.cd -= dt;
    if (b.cd > 0) return;
    const a = d.atk;
    let range = a.range + t.mods.rangeBonus * 0.5 + (b.level - 1) * 0.5;
    if (b.type === "town_center" || b.type === "keep") range += 0;
    const prefer = a.proj === "cannon" ? (u: Unit) => (UNITS[u.type].cls === "siege" ? 4 : 0) : undefined;
    const first = nearestEnemyUnit(g, team, cx, cy, range, a.minRange || 0, prefer);
    if (!first) { b.cd = 0.25; return; }
    let arrows = a.arrows + Math.floor((b.level - 1) / 2);
    if (b.type === "town_center" || b.type === "keep") {
      let soldiers = 0;
      for (const id of b.garrison) { const u = g.unit(id); if (u && UNITS[u.type].cls !== "worker") soldiers++; }
      arrows += Math.min(soldiers, 12);
    }
    const dmg = a.dmg * (1 + 0.25 * (b.level - 1)) * t.mods.attachDmg;
    for (let i = 0; i < arrows; i++) {
      let tg: Unit | null = first;
      if (i > 0 && arrows > 1) {
        const cands: Unit[] = [];
        g.unitsNear(cx, cy, range, (u) => { if (u.team !== team && !u.inside && g.visible(team, u.x, u.y)) cands.push(u); });
        if (cands.length) tg = cands[Math.floor(Math.random() * cands.length)];
      }
      const dist = Math.hypot(tg!.x - cx, tg!.y - cy);
      const sp = PSPEED[a.proj] || 14;
      const ft = dist / sp;
      const sprd = a.proj === "cannon" ? 0.25 + dist * 0.02 : 0.05 + dist * 0.03;
      launch(g, {
        kind: a.proj, sx: cx + (Math.random() - 0.5) * 0.6, sy: cy + (Math.random() - 0.5) * 0.6, sz: z + d.height * 0.85,
        tx: tg!.x + tg!.vx * ft * 0.9 + (Math.random() - 0.5) * sprd * 2, ty: tg!.y + tg!.vy * ft * 0.9 + (Math.random() - 0.5) * sprd * 2,
        dmg, dtype: a.dtype, team, tid: tg!.id, splash: a.splash, bonus: a.bonus, srcId: b.id,
      });
    }
    sfx.play(a.proj === "cannon" ? "cannon" : "arrow", cx, cy, 0.8);
    b.cd = a.cd;
    return;
  }
  // Wall attachments
  if (b.type === "wall" && b.att && b.att.done) {
    const att = b.att;
    const ad = ATTACH[att.key];
    if (att.flash > 0) att.flash -= dt;
    if (att.key === "gate" || att.key === "walkway") return;
    const boost = 1 + 0.15 * adjacentWalkways(g, b);
    att.cd -= dt * boost;
    if (att.cd > 0) return;
    const wx = b.x + 0.5,
      wy = b.y + 0.5;
    const wz = g.height(wx, wy);
    const dm = t.mods.attachDmg * (1 + 0.25 * (b.level - 1));
    if (att.key === "slit") {
      const e = nearestEnemyUnit(g, team, wx, wy, ad.range + t.mods.rangeBonus * 0.5);
      if (!e) { att.cd = 0.2; return; }
      const dist = Math.hypot(e.x - wx, e.y - wy);
      const ft = dist / 15;
      launch(g, { kind: "arrow", sx: wx, sy: wy, sz: wz + 16, tx: e.x + e.vx * ft + (Math.random() - 0.5) * 0.12, ty: e.y + e.vy * ft + (Math.random() - 0.5) * 0.12, dmg: ad.dmg * dm, dtype: "pierce", team, tid: e.id, srcId: b.id });
      att.ang = Math.atan2(e.y - wy, e.x - wx);
      att.cd = ad.cd;
      att.flash = 0.15;
      sfx.play("arrow", wx, wy, 0.7);
    } else if (att.key === "ballista") {
      const e = nearestEnemyUnit(g, team, wx, wy, ad.range + t.mods.rangeBonus * 0.5, 1.5, (u) => (UNITS[u.type].cls === "cavalry" || UNITS[u.type].cls === "siege" ? 5 : 0));
      if (!e) { att.cd = 0.3; return; }
      const dist = Math.hypot(e.x - wx, e.y - wy);
      const ft = dist / 30;
      const ax = e.x + e.vx * ft,
        ay = e.y + e.vy * ft;
      const ang = Math.atan2(ay - wy, ax - wx);
      att.ang = ang;
      const len = ad.range + 1.5;
      const ex = wx + Math.cos(ang) * len,
        ey = wy + Math.sin(ang) * len;
      launch(g, { kind: "ballista", sx: wx, sy: wy, sz: wz + 18, tx: ex, ty: ey, dmg: 0, dtype: "pierce", team, srcId: b.id, dur: len / 30 });
      // piercing raycast: damages everything on the line
      const hits: { u: Unit; s: number }[] = [];
      g.unitsNear((wx + ex) / 2, (wy + ey) / 2, len / 2 + 1, (u) => {
        if (u.team === team || u.inside) return;
        const rx = u.x - wx,
          ry = u.y - wy;
        const s = rx * Math.cos(ang) + ry * Math.sin(ang);
        if (s < 0.5 || s > len) return;
        const perp = Math.abs(-rx * Math.sin(ang) + ry * Math.cos(ang));
        if (perp < 0.55) hits.push({ u, s });
      });
      hits.sort((a, c) => a.s - c.s);
      let f = 1;
      for (const h of hits) {
        applyDamage(g, h.u, ad.dmg * dm * f, "pierce", team, b.id, { cavalry: 2, siege: 2 }, 0.3);
        f *= 0.85;
        g.fx("spark", h.u.x, h.u.y, wz + 10, "#ffe0a0", 3, 2, 1.5, 0.4);
      }
      att.cd = ad.cd;
      att.flash = 0.3;
      sfx.play("ballista", wx, wy);
    } else if (att.key === "oil") {
      const e = nearestEnemyUnit(g, team, wx, wy, ad.range);
      if (!e) { att.cd = 0.3; return; }
      launch(g, { kind: "oil", sx: wx, sy: wy, sz: wz + 20, tx: e.x, ty: e.y, dmg: ad.dmg * dm, dtype: "oil", team, splash: 1.5, burn: true, srcId: b.id, dur: 0.55 });
      att.cd = ad.cd;
      att.flash = 0.5;
      sfx.play("gate", wx, wy, 0.3);
    }
  }
}

// ---------------- hidden traps ----------------
export function updateTraps(g: Game, dt: number) {
  for (const tr of g.traps) {
    if (tr.flash > 0) tr.flash -= dt;
    if (tr.gone) continue;
    g.unitsNear(tr.x, tr.y, 0.8, (u) => {
      if (tr.gone || u.inside) return;
      if (tr.revealed[u.team]) return;
      if (Math.hypot(u.x - tr.x, u.y - tr.y) > 0.6) return;
      tr.gone = true;
      tr.flash = 0.6;
      tr.revealed = [true, true];
      g.trapAt[Math.floor(tr.y) * g.N + Math.floor(tr.x)] = 0;
      applyDamage(g, u, 45, "siege", -1, tr.id);
      u.stun = 1.2;
      g.fx("spark", tr.x, tr.y, 6, "#d9d9d9", 10, 2, 3, 0.5);
      g.fx("dust", tr.x, tr.y, 2, "#b8a47c", 6, 3, 2, 0.6);
      g.floatText(tr.x, tr.y, "TRAP!", "#ff7b5b", true);
      g.log(u.team, "A hidden trap was sprung!", "#ffb15b", tr.x, tr.y);
      sfx.play("trap", tr.x, tr.y);
    });
  }
}
