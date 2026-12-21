import { AGES, ATTACH, BUILDINGS, MAX_LEVEL, TECHS, UNITS, WALL_LEVELS, newMods, upgradeCost } from "./data";
import { MAP_N, T_DEEP, T_MOUNT, T_SHALLOW, TERRAIN_SPEED, generateMap, heightAt } from "./map";
import type { MapData } from "./map";
import { PathFinder } from "./path";
import { sfx } from "./sfx";
import { RES } from "./types";
import type { AttachKey, Building, Cost, Floater, GNode, GameEvent, Order, Particle, Proj, Res, TeamState, Trap, Unit } from "./types";
import { aiUpdate, createAI } from "./ai";
import type { AIState } from "./ai";
import { ejectUnit, makeBuff, orderPatrol, updateUnit, useAbility } from "./units";
import { updateBuildingCombat, updateProjectiles, updateTraps } from "./combat";

export const CH = 8; // terrain chunk size
export const CW = MAP_N / CH;

function newTeam(id: number, name: string, isAI: boolean): TeamState {
  return {
    id, name, isAI,
    res: { food: 350, wood: 350, stone: 150, gold: 150 },
    cap: { food: 600, wood: 600, stone: 600, gold: 600 },
    age: 0, pop: 0, popCap: 0,
    mods: newMods(), techs: new Set(), generals: {},
    income: { food: 0, wood: 0, stone: 0, gold: 0 },
    incomeAcc: { food: 0, wood: 0, stone: 0, gold: 0 },
    rates: { food: 0, wood: 0, stone: 0, gold: 0 },
    festivalUntil: 0, festivalCd: 0,
    price: { food: 80, wood: 70, stone: 130, gold: 100 },
    defeated: false,
    stats: { kills: 0, losses: 0, gathered: 0, built: 0, trained: 0 },
  };
}

export type Ent = Unit | Building | GNode;

export class Game {
  N = MAP_N;
  map: MapData;
  type: Uint8Array;
  h: Float32Array;
  teams: TeamState[];
  units: Unit[] = [];
  buildings: Building[] = [];
  nodes: GNode[] = [];
  projs: Proj[] = [];
  parts: Particle[] = [];
  floaters: Floater[] = [];
  traps: Trap[] = [];
  ruins: { x: number; y: number; w: number; h: number; t: number }[] = [];
  bolts: { x: number; y: number; t: number }[] = [];
  byId = new Map<number, Ent>();
  occ: Int32Array;
  nodeAt: Int32Array;
  trapAt: Int32Array;
  ugrid: Unit[][] = [];
  GC = 2;
  GW: number;
  vis: Uint8Array[];
  fogVersion = 0;
  dirtyChunks = new Set<number>();
  time = 0;
  nextId = 1;
  events: GameEvent[] = [];
  evId = 1;
  winner = -1;
  pf: PathFinder;
  pathBudget = 0;
  hpRules: { pred: (u: { type: string }) => boolean; f: number }[][] = [[], []];
  lastAlert = [-99, -99];
  motiv: { x: number; y: number; r: number }[][] = [[], []];
  tick05 = 0;
  tick5 = 0;
  fogT = 0;
  victoryT = 0;
  ai: AIState[] = [];
  difficulty: string;
  pingList: { team: number; x: number; y: number; t: number }[] = [];

  constructor(seed: number, difficulty: string) {
    this.map = generateMap(seed);
    this.type = this.map.type;
    this.h = this.map.h;
    this.difficulty = difficulty;
    this.occ = new Int32Array(this.N * this.N);
    this.nodeAt = new Int32Array(this.N * this.N);
    this.trapAt = new Int32Array(this.N * this.N);
    this.GW = Math.ceil(this.N / this.GC);
    for (let i = 0; i < this.GW * this.GW; i++) this.ugrid.push([]);
    this.vis = [new Uint8Array(this.N * this.N), new Uint8Array(this.N * this.N)];
    this.pf = new PathFinder(this.N);
    this.teams = [newTeam(0, "Kingdom of Azure", false), newTeam(1, "Crimson Empire", true)];
    for (const s of this.map.nodes) this.addNode(s.type, s.x, s.y, s.amount, s.v, s.name);
    for (const t of this.map.traps) {
      const tr: Trap = { id: this.nextId++, x: t.x, y: t.y, revealed: [false, false], gone: false, flash: 0 };
      this.traps.push(tr);
      this.trapAt[Math.floor(t.y) * this.N + Math.floor(t.x)] = tr.id;
      this.byId.set(tr.id, tr as any);
    }
    for (let ti = 0; ti < 2; ti++) {
      const bs = this.map.bases[ti];
      this.addBuilding("town_center", ti, bs.x - 2, bs.y - 2, true);
      const dir = ti === 0 ? 1 : -1;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.addUnit("worker", ti, bs.x + Math.cos(a) * 3.8, bs.y + Math.sin(a) * 3.8 + 0.5);
      }
      this.addUnit("scout", ti, bs.x + dir * 3.5, bs.y - dir * 3.5);
    }
    this.recalcTeam(0);
    this.recalcTeam(1);
    this.updateFog();
    this.ai = [createAI(1, difficulty)];
  }

  // ---------------- basic helpers ----------------
  idx(x: number, y: number) {
    return Math.floor(y) * this.N + Math.floor(x);
  }
  height(x: number, y: number) {
    return heightAt(this, x, y);
  }
  get(id: number) {
    return this.byId.get(id);
  }
  unit(id: number): Unit | undefined {
    const e = this.byId.get(id);
    return e && e.kind === "unit" && !e.dead ? e : undefined;
  }
  building(id: number): Building | undefined {
    const e = this.byId.get(id);
    return e && e.kind === "building" && !e.dead ? e : undefined;
  }
  node(id: number): GNode | undefined {
    const e = this.byId.get(id);
    return e && e.kind === "node" && !e.dead ? e : undefined;
  }
  visible(team: number, x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.N || y >= this.N) return false;
    return this.vis[team][this.idx(x, y)] === 2;
  }
  explored(team: number, x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.N || y >= this.N) return false;
    return this.vis[team][this.idx(x, y)] >= 1;
  }
  log(team: number, text: string, color = "#fff", x?: number, y?: number) {
    this.events.push({ id: this.evId++, team, text, color, t: this.time, x, y });
    if (this.events.length > 60) this.events.shift();
  }
  alert(team: number, x: number, y: number, text = "We are under attack!") {
    if (this.time - this.lastAlert[team] < 9) return;
    this.lastAlert[team] = this.time;
    this.pingList.push({ team, x, y, t: this.time });
    this.log(team, text, "#ff6b5b", x, y);
    if (team === 0) sfx.play("alert");
  }
  rectDist(px: number, py: number, b: { x: number; y: number; w: number; h: number }) {
    const dx = Math.max(b.x - px, 0, px - (b.x + b.w));
    const dy = Math.max(b.y - py, 0, py - (b.y + b.h));
    return Math.hypot(dx, dy);
  }
  cx(b: Building) {
    return b.x + b.w / 2;
  }
  cy(b: Building) {
    return b.y + b.h / 2;
  }
  dist(a: { x: number; y: number }, b: { x: number; y: number }) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  // ---------------- particles / floaters ----------------
  fx(kind: string, x: number, y: number, z: number, color: string, n = 1, size = 2, spread = 1.5, life = 0.6) {
    if (this.parts.length > 700) return;
    for (let i = 0; i < n; i++) {
      this.parts.push({
        x, y, z,
        vx: (Math.random() - 0.5) * spread, vy: (Math.random() - 0.5) * spread, vz: 10 + Math.random() * 30,
        life: life * (0.6 + Math.random() * 0.6), max: life, kind, color, size,
      });
    }
  }
  floatText(x: number, y: number, text: string, color = "#fff", big = false) {
    if (this.floaters.length > 60) this.floaters.shift();
    this.floaters.push({ x, y, z: 20, text, color, life: 1.4, big });
  }

  // ---------------- entity creation ----------------
  addNode(type: GNode["type"], x: number, y: number, amount: number, v: number, name?: string) {
    const res: Res | null = type === "tree" ? "wood" : type === "rock" ? "stone" : type === "gold" ? "gold" : type === "berry" ? "food" : null;
    const n: GNode = { id: this.nextId++, kind: "node", type, res, x, y, amount, max: amount, v, workers: 0, dead: false, shake: 0, name };
    this.nodes.push(n);
    this.byId.set(n.id, n);
    this.nodeAt[y * this.N + x] = n.id;
    return n;
  }
  addUnit(type: string, team: number, x: number, y: number) {
    const d = UNITS[type];
    let maxHp = d.hp;
    for (const r of this.hpRules[team]) if (r.pred({ type })) maxHp *= r.f;
    const u: Unit = {
      id: this.nextId++, kind: "unit", type, team, x, y, hp: maxHp, maxHp, face: Math.random() * 6.28,
      order: { t: "idle" }, path: null, pi: 0, dest: null, needPath: false, pathT: 0, target: 0, cd: Math.random(), anim: Math.random() * 10,
      carry: 0, carryRes: null, acc: 0, stance: "aggressive", hx: x, hy: y, leash: 12, protectId: 0, patrol: null, patrolIdx: 0,
      inside: 0, cargo: [], buff: makeBuff(), buffT: Math.random() * 0.5, acqT: Math.random() * 0.4, stun: 0, burn: 0,
      abilityUntil: 0, abilityCd: 0, stealthUntil: 0, lastHit: -99, flee: 0, atkAnim: 0, obstacle: 0, stuck: 0, vx: 0, vy: 0,
      dead: false, moving: false, full: false, fullT: 0, enterT: 0, lastX: x, lastY: y,
    };
    this.units.push(u);
    this.byId.set(u.id, u);
    return u;
  }
  calcMaxHp(b: Building) {
    const d = BUILDINGS[b.type];
    const t = this.teams[b.team];
    let base = b.type === "wall" ? WALL_LEVELS[b.wlevel].hp : d.hp;
    if (b.att) base *= ATTACH[b.att.key].hpMul;
    return Math.round(base * t.mods.bldHp * (1 + 0.35 * (b.level - 1)));
  }
  bArmor(b: Building) {
    const d = BUILDINGS[b.type];
    const bonus = (b.level - 1) * 3;
    if (b.type === "wall") {
      const w = WALL_LEVELS[b.wlevel];
      return { m: w.armM, p: w.armP, s: w.armS };
    }
    return { m: d.armM + bonus / 2, p: d.armP + bonus * 3, s: d.armS + bonus / 3 };
  }
  addBuilding(type: string, team: number, tx: number, ty: number, done: boolean, paidCost: Cost | null = null) {
    const d = BUILDINGS[type];
    const b: Building = {
      id: this.nextId++, kind: "building", type, team, x: tx, y: ty, w: d.w, h: d.h, hp: 1, maxHp: 1,
      progress: done ? 1 : 0, done, level: 1, wlevel: type === "wall" ? this.teams[team].mods.wallLevel : 0,
      queue: [], rally: null, cd: Math.random(), att: null, gateMode: "auto", gateAnim: 0, garrison: [], upg: null,
      anim: Math.random() * 10, lastHit: -99, dead: false, workers: 0, beaconLit: 0, paidCost: paidCost ? { ...paidCost } : null, qstamp: 0, flash: 0, festivalUntil: 0,
    };
    b.maxHp = this.calcMaxHp(b);
    // Construction progress controls functionality, not health. Foundations
    // start at full HP and retain combat damage throughout construction.
    b.hp = b.maxHp;
    for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) this.occ[y * this.N + x] = b.id;
    this.buildings.push(b);
    this.byId.set(b.id, b);
    if (type !== "wall") this.flatten(tx, ty, d.w, d.h);
    this.fogT = 0;
    this.recalcTeam(team);
    return b;
  }
  flatten(tx: number, ty: number, w: number, h: number) {
    const V = this.N + 1;
    let sum = 0,
      c = 0;
    for (let y = ty; y <= ty + h; y++) for (let x = tx; x <= tx + w; x++) { sum += this.h[y * V + x]; c++; }
    const avg = sum / c;
    for (let y = ty; y <= ty + h; y++) for (let x = tx; x <= tx + w; x++) this.h[y * V + x] = avg;
    for (let y = Math.max(0, ty - 1); y <= Math.min(this.N - 1, ty + h); y++)
      for (let x = Math.max(0, tx - 1); x <= Math.min(this.N - 1, tx + w); x++) this.dirtyChunks.add(Math.floor(y / CH) * CW + Math.floor(x / CH));
  }
  scaleHp(team: number, pred: (u: { type: string }) => boolean, f: number) {
    this.hpRules[team].push({ pred, f });
    for (const u of this.units) if (u.team === team && !u.dead && pred(u)) { u.maxHp *= f; u.hp *= f; }
  }
  recalcBuildings(team: number) {
    for (const b of this.buildings) {
      if (b.team !== team) continue;
      const nm = this.calcMaxHp(b);
      if (nm !== b.maxHp) {
        const r = b.hp / b.maxHp;
        b.maxHp = nm;
        b.hp = b.done ? r * nm : b.hp;
      }
    }
  }
  upgradeWalls(team: number) {
    const lvl = this.teams[team].mods.wallLevel;
    for (const b of this.buildings) if (b.team === team && b.type === "wall" && b.wlevel < lvl) b.wlevel = lvl;
    this.recalcBuildings(team);
    this.log(team, `Walls upgraded: ${WALL_LEVELS[lvl].name}`, "#9fd4ff");
    if (team === 0) sfx.play("complete");
  }

  // ---------------- grid walkability ----------------
  gateOpenFor(b: Building, team: number) {
    if (b.gateMode === "open") return true;
    if (b.gateMode === "closed") return false;
    return b.team === team;
  }
  isGate(b: Building) {
    return b.type === "wall" && !!b.att && b.att.key === "gate" && b.att.done;
  }
  walkCost(team: number, tx: number, ty: number, civ: boolean): number {
    const N = this.N;
    if (tx < 0 || ty < 0 || tx >= N || ty >= N) return 0;
    const i = ty * N + tx;
    const sp = TERRAIN_SPEED[this.type[i]];
    if (sp <= 0) return 0;
    if (this.nodeAt[i]) return 0;
    let c = 1 / sp;
    const bid = this.occ[i];
    if (bid) {
      const b = this.byId.get(bid) as Building | undefined;
      if (b && !b.dead) {
        if (b.type === "wall") {
          if (this.isGate(b) && b.done && this.gateOpenFor(b, team)) c += 0.2;
          else if (b.team !== team && !civ) c += 25;
          else return 0;
        } else return 0;
      }
    }
    const tr = this.trapAt[i];
    if (tr) {
      const t = this.byId.get(tr) as unknown as Trap;
      if (t && !t.gone && t.revealed[team]) c += 8;
    }
    return c;
  }
  tileFree(team: number, tx: number, ty: number) {
    return this.walkCost(team, tx, ty, true) > 0;
  }
  findFreeTileNear(team: number, x: number, y: number, maxR = 6): { x: number; y: number } | null {
    const bx = Math.floor(x),
      by = Math.floor(y);
    for (let r = 0; r <= maxR; r++) {
      let best: { x: number; y: number } | null = null,
        bd = 1e9;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = bx + dx,
            ty = by + dy;
          if (!this.tileFree(team, tx, ty)) continue;
          const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
          if (d < bd) { bd = d; best = { x: tx + 0.5, y: ty + 0.5 }; }
        }
      if (best) return best;
    }
    return null;
  }
  exitPoint(b: Building, tx: number, ty: number) {
    let best: { x: number; y: number } | null = null,
      bd = 1e9;
    for (let y = b.y - 1; y <= b.y + b.h; y++)
      for (let x = b.x - 1; x <= b.x + b.w; x++) {
        if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) continue;
        if (!this.tileFree(b.team, x, y)) continue;
        const d = Math.hypot(x + 0.5 - tx, y + 0.5 - ty);
        if (d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
      }
    return best || this.findFreeTileNear(b.team, this.cx(b), this.cy(b), 8) || { x: this.cx(b), y: this.cy(b) };
  }

  // ---------------- economy ----------------
  canAfford(team: number, cost: Cost) {
    const r = this.teams[team].res;
    for (const k of RES) if ((cost[k] || 0) > r[k]) return false;
    return true;
  }
  pay(team: number, cost: Cost) {
    const r = this.teams[team].res;
    for (const k of RES) r[k] -= cost[k] || 0;
  }
  refund(team: number, cost: Cost, f = 1) {
    const t = this.teams[team];
    for (const k of RES) t.res[k] = Math.min(Math.max(t.cap[k], t.res[k]), t.res[k] + Math.floor((cost[k] || 0) * f));
  }
  /** add resource respecting storage capacity, returns accepted */
  addRes(team: number, res: Res, amt: number) {
    const t = this.teams[team];
    const room = Math.max(0, t.cap[res] - t.res[res]);
    const a = Math.min(room, amt);
    t.res[res] += a;
    t.incomeAcc[res] += a;
    t.stats.gathered += a;
    return a;
  }
  storageFull(team: number, res: Res, extra = 0) {
    const t = this.teams[team];
    return t.res[res] + extra >= t.cap[res];
  }
  hasBuilding(team: number, key: string, done = true) {
    for (const b of this.buildings) if (b.team === team && b.type === key && !b.dead && (!done || b.done)) return true;
    return false;
  }
  countBuildings(team: number, key: string, doneOnly = false) {
    let n = 0;
    for (const b of this.buildings) if (b.team === team && b.type === key && !b.dead && (!doneOnly || b.done)) n++;
    return n;
  }
  hasGeneral(team: number, gkey: string) {
    const id = this.teams[team].generals[gkey];
    return !!id && id > 0 && !!this.unit(id);
  }
  costOf(team: number, key: string): Cost {
    if (key === "wall") return WALL_LEVELS[this.teams[team].mods.wallLevel].cost;
    return BUILDINGS[key].cost;
  }
  unitCost(team: number, key: string): Cost {
    const d = UNITS[key];
    if (d.cls === "siege" && this.hasGeneral(team, "architect")) {
      const o: Cost = {};
      for (const k of RES) if (d.cost[k]) o[k] = Math.round(d.cost[k]! * 0.9);
      return o;
    }
    return d.cost;
  }
  recalcTeam(team: number) {
    const t = this.teams[team];
    const cap: Record<Res, number> = { food: 0, wood: 0, stone: 0, gold: 0 };
    let popCap = 0,
      pop = 0;
    this.motiv[team] = [];
    for (const b of this.buildings) {
      if (b.team !== team || b.dead || !b.done) continue;
      const d = BUILDINGS[b.type];
      if (d.cap) for (const k of RES) cap[k] += (d.cap[k] || 0) * (1 + 0.25 * (b.level - 1));
      if (d.pop) popCap += d.pop + (b.type === "house" ? 2 * (b.level - 1) : 0);
      if (b.type === "motivation_center") this.motiv[team].push({ x: this.cx(b), y: this.cy(b), r: 10 + (b.level - 1) * 2 });
      for (const q of b.queue) if (q.kind === "unit") pop += UNITS[q.key].pop;
    }
    for (const k of RES) cap[k] += t.mods.storage;
    t.cap = cap;
    t.popCap = Math.min(200, popCap);
    for (const u of this.units) if (u.team === team && !u.dead) pop += UNITS[u.type].pop;
    t.pop = pop;
    for (const k of RES) if (t.res[k] > t.cap[k]) t.res[k] = Math.max(t.cap[k], 0) + 0 * t.res[k]; // clamp overflow
  }
  motivated(team: number, x: number, y: number) {
    for (const m of this.motiv[team]) if (Math.hypot(m.x - x, m.y - y) < m.r) return true;
    return false;
  }

  // ---------------- placement ----------------
  nearNode(tx: number, ty: number, w: number, h: number, want: string, r = 5) {
    for (let y = ty - r; y < ty + h + r; y++)
      for (let x = tx - r; x < tx + w + r; x++) {
        if (x < 0 || y < 0 || x >= this.N || y >= this.N) continue;
        const id = this.nodeAt[y * this.N + x];
        if (!id) continue;
        const n = this.byId.get(id) as GNode;
        if (n && !n.dead && n.type === want) return true;
      }
    return false;
  }
  canPlace(team: number, key: string, tx: number, ty: number): string | null {
    const d = BUILDINGS[key];
    const t = this.teams[team];
    if (!d) return "Unknown building";
    if (t.age < d.age) return `Requires ${AGES[d.age].name}`;
    for (const r of d.req) if (!this.hasBuilding(team, r)) return `Requires ${BUILDINGS[r].name}`;
    const N = this.N;
    if (tx < 1 || ty < 1 || tx + d.w > N - 1 || ty + d.h > N - 1) return "Out of bounds";
    const V = N + 1;
    let mn = 1e9,
      mx = -1e9;
    for (let y = ty; y < ty + d.h; y++)
      for (let x = tx; x < tx + d.w; x++) {
        const i = y * N + x;
        const ter = this.type[i];
        if (ter === T_DEEP || ter === T_SHALLOW || ter === T_MOUNT) return "Cannot build on this terrain";
        if (this.nodeAt[i]) return "Blocked by a resource";
        if (this.occ[i]) return "Blocked by a building";
        if (this.vis[team][i] === 0) return "Unexplored territory";
      }
    for (let y = ty; y <= ty + d.h; y++)
      for (let x = tx; x <= tx + d.w; x++) {
        const hh = this.h[y * V + x];
        if (hh < mn) mn = hh;
        if (hh > mx) mx = hh;
      }
    if (mx - mn > (key === "wall" ? 26 : 16)) return "Terrain too steep";
    if (d.near && !this.nearNode(tx, ty, d.w, d.h, d.near === "tree" ? "tree" : d.near === "rock" ? "rock" : "gold")) return `Must be near ${d.near === "tree" ? "a forest" : d.near === "rock" ? "stone" : "gold"}`;
    return null;
  }
  placeBuilding(team: number, key: string, tx: number, ty: number, builders: number[] = []): { b?: Building; err?: string } {
    const err = this.canPlace(team, key, tx, ty);
    if (err) return { err };
    const cost = this.costOf(team, key);
    if (!this.canAfford(team, cost)) return { err: "Not enough resources" };
    this.pay(team, cost);
    const b = this.addBuilding(key, team, tx, ty, false, cost);
    if (team === 0) sfx.play("placed", this.cx(b), this.cy(b));
    this.orderBuild(builders, b.id);
    return { b };
  }
  placeWalls(team: number, tiles: { x: number; y: number }[], builders: number[]): { placed: number; err?: string } {
    let placed = 0,
      err: string | undefined;
    const ids: number[] = [];
    for (const t of tiles) {
      const r = this.placeBuilding(team, "wall", t.x, t.y, []);
      if (r.b) { placed++; ids.push(r.b.id); }
      else if (r.err === "Not enough resources") { err = r.err; break; }
      else err = r.err;
    }
    const ws = builders.map((id) => this.unit(id)).filter((u) => u && UNITS[u.type].cls === "worker") as Unit[];
    if (ws.length && ids.length) {
      ws.forEach((w, i) => {
        const first = ids[Math.floor((i / ws.length) * ids.length)];
        this.orderBuild([w.id], first);
      });
    }
    return { placed, err };
  }
  demolish(team: number, bid: number) {
    const b = this.building(bid);
    if (!b || b.team !== team) return;
    if (b.paidCost) this.refund(team, b.paidCost, b.done ? 0.4 : 0.8);
    for (const q of b.queue) if (q.kind === "unit") this.refund(team, q.paidCost, 1);
    b.queue.forEach((q) => { if (q.kind === "unit" && UNITS[q.key].general) delete this.teams[team].generals[UNITS[q.key].general!]; });
    b.queue = [];
    this.killBuilding(b, -1, true);
  }

  // ---------------- production ----------------
  trainTime(team: number, b: Building, key: string) {
    const d = UNITS[key];
    const t = this.teams[team];
    let tt = d.time * t.mods.trainMult;
    if (d.cls === "infantry") tt *= t.mods.infTrain;
    if (d.cls !== "worker" && d.cls !== "siege" && d.cls !== "general" && this.hasGeneral(team, "strategist")) tt *= 0.9;
    return tt / (1 + 0.2 * (b.level - 1));
  }
  techQueued(team: number, key: string) {
    for (const b of this.buildings) if (b.team === team && !b.dead && b.queue.some((q) => q.kind === "tech" && q.key === key)) return true;
    return false;
  }
  unitLockReason(team: number, key: string): string | null {
    const d = UNITS[key];
    const t = this.teams[team];
    if (t.age < d.age) return `Requires ${AGES[d.age].name}`;
    if (d.general) {
      if (t.generals[d.general] !== undefined) return "Already recruited";
    }
    if (d.key === "siege_tower" && !this.hasBuilding(team, "university")) return "Requires University";
    return null;
  }
  queueUnit(bid: number, key: string): string | null {
    const b = this.building(bid);
    if (!b || !b.done) return "Building not ready";
    const d = UNITS[key];
    const def = BUILDINGS[b.type];
    if (!d || !def.makes || !def.makes.includes(key)) return "Cannot train here";
    const t = this.teams[b.team];
    const lock = this.unitLockReason(b.team, key);
    if (lock) return lock;
    if (b.queue.length >= 6) return "Queue is full";
    const cost = this.unitCost(b.team, key);
    if (!this.canAfford(b.team, cost)) return "Not enough resources";
    this.recalcTeam(b.team);
    if (t.pop + d.pop > t.popCap) return "Population limit reached — build Houses";
    this.pay(b.team, cost);
    const tt = this.trainTime(b.team, b, key);
    b.queue.push({ kind: "unit", key, t: tt, total: tt, paidCost: { ...cost } });
    if (d.general) t.generals[d.general] = -1;
    this.recalcTeam(b.team);
    if (b.team === 0) sfx.play("click");
    return null;
  }
  techLockReason(team: number, key: string): string | null {
    const d = TECHS[key];
    const t = this.teams[team];
    if (t.techs.has(key)) return "Already researched";
    if (this.techQueued(team, key)) return "Already in progress";
    if (t.age < d.age) return `Requires ${AGES[d.age].name}`;
    if (d.req) for (const r of d.req) if (!t.techs.has(r)) return `Requires ${TECHS[r].name}`;
    if (d.reqB) for (const r of d.reqB) if (!this.hasBuilding(team, r)) return `Requires ${BUILDINGS[r].name}`;
    return null;
  }
  queueTech(bid: number, key: string): string | null {
    const b = this.building(bid);
    const d = TECHS[key];
    if (!b || !b.done || !d || d.at !== b.type) return "Cannot research here";
    const lock = this.techLockReason(b.team, key);
    if (lock) return lock;
    if (b.queue.length >= 6) return "Queue is full";
    if (!this.canAfford(b.team, d.cost)) return "Not enough resources";
    this.pay(b.team, d.cost);
    b.queue.push({ kind: "tech", key, t: d.time, total: d.time, paidCost: { ...d.cost } });
    if (b.team === 0) sfx.play("click");
    return null;
  }
  cancelQueue(bid: number, index: number) {
    const b = this.building(bid);
    if (!b || !b.queue[index]) return;
    const q = b.queue.splice(index, 1)[0];
    if (q.kind === "unit") {
      this.refund(b.team, q.paidCost);
      const g = UNITS[q.key].general;
      if (g) delete this.teams[b.team].generals[g];
    } else this.refund(b.team, q.paidCost);
    this.recalcTeam(b.team);
    if (b.team === 0) sfx.play("click");
  }
  upgradeLock(b: Building): string | null {
    if (b.type === "wall") return "Use University wall techs";
    if (!b.done) return "Under construction";
    if (b.upg) return "Upgrade in progress";
    if (b.level >= MAX_LEVEL) return "Max level";
    const t = this.teams[b.team];
    if (t.age < b.level) return `Requires ${AGES[b.level].name}`;
    return null;
  }
  upgradeBuilding(bid: number): string | null {
    const b = this.building(bid);
    if (!b) return "Invalid";
    const lock = this.upgradeLock(b);
    if (lock) return lock;
    const cost = upgradeCost(b.type, b.level);
    if (!this.canAfford(b.team, cost)) return "Not enough resources";
    this.pay(b.team, cost);
    const tt = 24 * b.level;
    b.upg = { t: tt, total: tt };
    if (b.team === 0) sfx.play("click");
    return null;
  }
  spawnFromQueue(b: Building, key: string) {
    const t = this.teams[b.team];
    const d = UNITS[key];
    const toward = b.rally ? { x: b.rally.x, y: b.rally.y } : { x: this.N / 2, y: this.N / 2 };
    const p = this.exitPoint(b, toward.x, toward.y);
    const u = this.addUnit(key, b.team, p.x, p.y);
    t.stats.trained++;
    if (d.general) {
      t.generals[d.general] = u.id;
      this.log(b.team, `${d.name} has joined your army!`, "#ffd86b", p.x, p.y);
    } else if (b.team === 0) this.log(b.team, `${d.name} trained`, "#b9e3ff", p.x, p.y);
    if (b.team === 0) sfx.play("train");
    if (b.rally) {
      const rn = b.rally.id ? this.get(b.rally.id) : null;
      if (rn && rn.kind === "node" && d.cls === "worker") this.orderGather([u.id], rn.id);
      else if (rn && rn.kind === "building" && rn.team === b.team && d.cls === "worker" && rn.type === "farm") this.orderGather([u.id], rn.id);
      else this.orderMove([u.id], b.rally.x, b.rally.y, false);
    }
    this.fx("dust", p.x, p.y, 0, "#e8dcc0", 5, 2.2, 1.2, 0.5);
    this.recalcTeam(b.team);
  }
  completeTech(b: Building, key: string) {
    const d = TECHS[key];
    const t = this.teams[b.team];
    t.techs.add(key);
    d.effect(this, t);
    this.recalcTeam(b.team);
    this.log(b.team, `Researched: ${d.name}`, "#9fe6a0");
    if (b.team === 0) sfx.play(key.startsWith("age") ? "ageup" : "complete");
  }

  // ---------------- wall attachments ----------------
  setAttachment(team: number, wallIds: number[], key: AttachKey): string | null {
    const ad = ATTACH[key];
    const t = this.teams[team];
    if (t.age < ad.age) return `Requires ${AGES[ad.age].name}`;
    let placed = 0,
      lastErr: string | null = null;
    for (const id of wallIds) {
      const b = this.building(id);
      if (!b || b.team !== team || b.type !== "wall") continue;
      if (!b.done) { lastErr = "Finish the wall first"; continue; }
      if (b.att) { lastErr = "Segment already has an attachment"; continue; }
      if (!this.canAfford(team, ad.cost)) { lastErr = "Not enough resources"; break; }
      this.pay(team, ad.cost);
      b.att = { key, progress: 0, done: false, cd: 1, ang: 0, flash: 0 };
      placed++;
      const w = this.nearestWorker(team, b.x + 0.5, b.y + 0.5);
      if (w) this.orderBuild([w.id], b.id);
      else this.log(team, "No worker available to build the attachment — it will start when a worker arrives", "#ffcf6b");
    }
    if (placed && team === 0) sfx.play("placed");
    return placed ? null : lastErr || "Select wall segments first";
  }
  removeAttachment(team: number, ids: number[]) {
    for (const id of ids) {
      const b = this.building(id);
      if (!b || b.team !== team || !b.att) continue;
      this.refund(team, ATTACH[b.att.key].cost, 0.4);
      for (const uid of b.garrison.slice()) { const u = this.unit(uid); if (u) ejectUnit(this, u); }
      b.att = null;
      b.maxHp = this.calcMaxHp(b);
      b.hp = Math.min(b.hp, b.maxHp);
    }
  }
  setGateMode(team: number, ids: number[], mode: "auto" | "open" | "closed") {
    let n = 0;
    for (const id of ids) {
      const b = this.building(id);
      if (!b || b.team !== team || !this.isGate(b)) continue;
      b.gateMode = mode;
      n++;
    }
    if (n && team === 0) sfx.play("gate");
  }
  nearestWorker(team: number, x: number, y: number): Unit | null {
    let best: Unit | null = null,
      bd = 1e9;
    for (const u of this.units) {
      if (u.team !== team || u.dead || u.type !== "worker" || u.inside) continue;
      let pen = 0;
      if (u.order.t === "build") pen += 6;
      else if (u.order.t !== "idle") pen += u.carry > 0 ? 8 : 2;
      const d = Math.hypot(u.x - x, u.y - y) + pen;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  wallRun(id: number): number[] {
    const start = this.building(id);
    if (!start || start.type !== "wall") return [];
    const seen = new Set<number>([id]);
    const stack = [start];
    while (stack.length) {
      const c = stack.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c.x + dx, y = c.y + dy;
        if (x < 0 || y < 0 || x >= this.N || y >= this.N) continue;
        const o = this.building(this.occ[y * this.N + x]);
        if (o && o.type === "wall" && o.team === c.team && !seen.has(o.id)) { seen.add(o.id); stack.push(o); }
      }
    }
    return [...seen];
  }

  // ---------------- market / festival ----------------
  trade(team: number, res: Res, side: "sell" | "buy", amount = 100): string | null {
    if (!this.hasBuilding(team, "market")) return "Build a Market first";
    if (res === "gold") return "Gold cannot be traded";
    const t = this.teams[team];
    const fee = t.mods.fee;
    if (side === "sell") {
      if (t.res[res] < amount) return `Not enough ${res}`;
      const gain = Math.floor((t.price[res] * amount) / 100 * (1 - fee));
      if (t.res.gold >= t.cap.gold) return "Gold storage is full";
      t.res[res] -= amount;
      t.res.gold = Math.min(t.cap.gold, t.res.gold + gain);
      t.price[res] = Math.max(30, t.price[res] * 0.95);
    } else {
      const cost = Math.ceil((t.price[res] * amount) / 100 * (1 + fee));
      if (t.res.gold < cost) return "Not enough gold";
      if (t.res[res] + amount > t.cap[res]) return `${res} storage is full`;
      t.res.gold -= cost;
      t.res[res] += amount;
      t.price[res] = Math.min(260, t.price[res] * 1.05);
    }
    if (team === 0) sfx.play("trade");
    return null;
  }
  startFestival(team: number): string | null {
    const t = this.teams[team];
    if (!this.hasBuilding(team, "motivation_center")) return "Build a Motivation Center";
    if (this.time < t.festivalCd) return `Festival recharging (${Math.ceil(t.festivalCd - this.time)}s)`;
    const cost: Cost = { food: 200, gold: 100 };
    if (!this.canAfford(team, cost)) return "Not enough resources";
    this.pay(team, cost);
    t.festivalUntil = this.time + 45;
    t.festivalCd = this.time + 120;
    this.log(team, "Festival! Workers gather 40% faster", "#ffd86b");
    if (team === 0) sfx.play("ageup");
    return null;
  }

  // ---------------- orders ----------------
  setOrder(u: Unit, o: Order) {
    if (u.inside) ejectUnit(this, u);
    u.order = o;
    u.path = null;
    u.dest = null;
    u.needPath = true;
    u.target = 0;
    u.obstacle = 0;
    u.flee = 0;
    u.stuck = 0;
    u.full = false;
  }
  private owned(ids: number[], civ?: boolean) {
    const out: Unit[] = [];
    for (const id of ids) {
      const u = this.unit(id);
      if (!u) continue;
      const w = UNITS[u.type].cls === "worker";
      if (civ === true && !w) continue;
      if (civ === false && w) continue;
      out.push(u);
    }
    return out;
  }
  orderMove(ids: number[], x: number, y: number, amove: boolean) {
    const us = this.owned(ids);
    const n = us.length;
    const spread = n > 1 ? Math.sqrt(n) * 0.5 : 0;
    for (const u of us) {
      let tx = x,
        ty = y;
      if (n > 1) {
        const a = Math.random() * 6.28,
          r = Math.sqrt(Math.random()) * spread;
        tx += Math.cos(a) * r;
        ty += Math.sin(a) * r;
        if (!this.tileFree(u.team, Math.floor(tx), Math.floor(ty))) { tx = x; ty = y; }
      }
      const combat = UNITS[u.type].cls !== "worker" && UNITS[u.type].cls !== "special" ? amove : false;
      this.setOrder(u, { t: combat ? "amove" : "move", x: tx, y: ty });
      u.stance = "aggressive";
      u.hx = tx;
      u.hy = ty;
    }
    return us.length;
  }
  orderAttack(ids: number[], tid: number) {
    const tgt = this.get(tid);
    if (!tgt || tgt.kind === "node") return;
    for (const u of this.owned(ids)) {
      const d = UNITS[u.type];
      if (d.cls === "worker" || d.dmg <= 0 || d.key === "siege_tower") {
        if (d.cls === "special" && d.heal) this.setOrder(u, { t: "move", x: tgt.x, y: tgt.y });
        continue;
      }
      this.setOrder(u, {
        t: "attack",
        id: tid,
        ...(tgt.kind === "unit" ? { lastKnownX: tgt.x, lastKnownY: tgt.y } : {}),
      });
      u.stance = "aggressive";
    }
  }
  orderGather(ids: number[], nid: number) {
    const tgt = this.get(nid);
    if (!tgt) return;
    for (const u of this.owned(ids, true)) {
      if (tgt.kind === "node" && tgt.res) {
        if (u.carry > 0 && u.carryRes !== tgt.res) { u.carry = 0; u.carryRes = null; }
        this.setOrder(u, { t: "gather", id: nid, res: tgt.res, sub: "go" });
      } else if (tgt.kind === "building" && tgt.type === "farm" && tgt.team === u.team) {
        if (u.carry > 0 && u.carryRes !== "food") { u.carry = 0; u.carryRes = null; }
        this.setOrder(u, { t: "gather", id: nid, res: "food", sub: "go" });
      }
    }
  }
  orderBuild(ids: number[], bid: number) {
    for (const u of this.owned(ids, true)) this.setOrder(u, { t: "build", id: bid });
  }
  orderRepair(ids: number[], bid: number) {
    for (const u of this.owned(ids, true)) this.setOrder(u, { t: "repair", id: bid });
  }
  orderStop(ids: number[]) {
    for (const u of this.owned(ids)) { this.setOrder(u, { t: "idle" }); u.stance = "aggressive"; u.hx = u.x; u.hy = u.y; u.needPath = false; }
  }
  orderHold(ids: number[]) {
    for (const u of this.owned(ids, false)) { this.setOrder(u, { t: "idle" }); u.stance = "hold"; u.hx = u.x; u.hy = u.y; u.needPath = false; }
  }
  orderDefend(ids: number[], x: number, y: number) {
    for (const u of this.owned(ids, false)) { this.setOrder(u, { t: "move", x, y }); u.stance = "defend"; u.hx = x; u.hy = y; u.leash = 8; }
  }
  orderProtect(ids: number[], bid: number) {
    const b = this.building(bid);
    if (!b) return;
    for (const u of this.owned(ids, false)) {
      if (b.team !== u.team) continue;
      this.setOrder(u, { t: "idle" });
      u.stance = "protect";
      u.protectId = bid;
      u.leash = 9;
      u.hx = this.cx(b);
      u.hy = this.cy(b);
      u.needPath = false;
    }
  }
  orderPatrol(ids: number[], x: number, y: number) {
    for (const u of this.owned(ids, false)) orderPatrol(this, u, x, y);
  }
  orderGarrison(ids: number[], bid: number) {
    const b = this.building(bid);
    if (!b) return;
    for (const u of this.owned(ids)) {
      if (b.team !== u.team) continue;
      if (UNITS[u.type].cls === "siege") continue;
      this.setOrder(u, { t: "garrison", id: bid });
    }
  }
  orderEnter(ids: number[], tid: number) {
    const tw = this.unit(tid);
    if (!tw || tw.type !== "siege_tower") return;
    for (const u of this.owned(ids)) {
      if (UNITS[u.type].cls !== "infantry" && u.type !== "medic") continue;
      this.setOrder(u, { t: "enter", id: tid });
    }
  }
  unloadBuilding(bid: number) {
    const b = this.building(bid);
    if (!b) return;
    for (const id of b.garrison.slice()) { const u = this.unit(id); if (u) ejectUnit(this, u); }
    if (b.team === 0) sfx.play("garrison");
  }
  /** Siege tower: unload (and cross the nearest wall if one is adjacent) */
  deployTower(uid: number): string | null {
    const tw = this.unit(uid);
    if (!tw || tw.type !== "siege_tower") return "Not a siege tower";
    if (!tw.cargo.length) return "The tower is empty";
    // nearest wall within 3 tiles
    let wall: Building | null = null,
      wd = 3.2;
    for (const b of this.buildings) {
      if (b.type !== "wall" || b.team === tw.team) continue;
      const d = Math.hypot(b.x + 0.5 - tw.x, b.y + 0.5 - tw.y);
      if (d < wd) { wd = d; wall = b; }
    }
    let ox = tw.x,
      oy = tw.y;
    if (wall) {
      const dx = wall.x + 0.5 - tw.x,
        dy = wall.y + 0.5 - tw.y;
      const l = Math.hypot(dx, dy) || 1;
      ox = wall.x + 0.5 + (dx / l) * 1.6;
      oy = wall.y + 0.5 + (dy / l) * 1.6;
    }
    let n = 0;
    for (const id of tw.cargo.slice()) {
      const u = this.byId.get(id) as Unit | undefined;
      if (!u || u.dead) continue;
      const p = this.findFreeTileNear(tw.team, ox + (Math.random() - 0.5) * 2.4, oy + (Math.random() - 0.5) * 2.4, 5);
      u.inside = 0;
      if (p) { u.x = p.x; u.y = p.y; }
      u.order = { t: "idle" };
      u.stance = "aggressive";
      u.hx = u.x;
      u.hy = u.y;
      u.path = null;
      n++;
      this.fx("dust", u.x, u.y, 4, "#e8dcc0", 4, 2, 1.5, 0.5);
    }
    tw.cargo = [];
    if (tw.team === 0) sfx.play("garrison");
    this.log(tw.team, wall ? `${n} soldiers climbed over the wall!` : `${n} soldiers unloaded`, "#ffd86b", ox, oy);
    return null;
  }
  activateAbility(uid: number): string | null {
    const u = this.unit(uid);
    if (!u) return "Invalid";
    return useAbility(this, u);
  }
  setRally(bid: number, x: number, y: number, id = 0) {
    const b = this.building(bid);
    if (b) b.rally = { x, y, id };
  }

  // ---------------- death ----------------
  killUnit(u: Unit, killerTeam: number) {
    if (u.dead) return;
    u.dead = true;
    const d = UNITS[u.type];
    const t = this.teams[u.team];
    t.stats.losses++;
    if (killerTeam >= 0 && killerTeam !== u.team) this.teams[killerTeam].stats.kills++;
    if (u.inside) {
      const host = this.byId.get(u.inside) as Building | Unit | undefined;
      if (host) {
        if (host.kind === "building") host.garrison = host.garrison.filter((i) => i !== u.id);
        else host.cargo = host.cargo.filter((i) => i !== u.id);
      }
    }
    for (const cid of u.cargo) {
      const c = this.byId.get(cid) as Unit | undefined;
      if (c && !c.dead) { c.inside = 0; c.x = u.x; c.y = u.y; c.hp *= 0.6; }
    }
    if (d.general) {
      delete t.generals[d.general];
      this.log(u.team, `${d.name} has fallen!`, "#ff8f6b", u.x, u.y);
    }
    const z = this.height(u.x, u.y);
    this.fx("dust", u.x, u.y, z, "#d8c9a8", 6, 2.4, 1.6, 0.7);
    if (d.cls === "siege") {
      this.fx("debris", u.x, u.y, z + 4, "#7a5a36", 12, 3, 3, 0.9);
      sfx.play("destroy", u.x, u.y, 0.5);
    } else sfx.play("death", u.x, u.y);
    this.byId.delete(u.id);
  }
  killBuilding(b: Building, killerTeam: number, silent = false) {
    if (b.dead) return;
    b.dead = true;
    const t = this.teams[b.team];
    if (killerTeam >= 0 && killerTeam !== b.team) this.teams[killerTeam].stats.kills++;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (this.occ[y * this.N + x] === b.id) this.occ[y * this.N + x] = 0;
    for (const uid of b.garrison.slice()) { const u = this.unit(uid); if (u) ejectUnit(this, u); }
    for (const q of b.queue) {
      if (q.kind === "unit" && UNITS[q.key].general) delete t.generals[UNITS[q.key].general!];
    }
    const cxx = this.cx(b), cyy = this.cy(b), z = this.height(cxx, cyy);
    const d = BUILDINGS[b.type];
    this.fx("debris", cxx, cyy, z + 6, "#8a6f4a", Math.min(40, 8 + d.w * d.h * 2), 3.2, 4 + d.w, 1.2);
    this.fx("dust", cxx, cyy, z + 4, "#cbbd9f", Math.min(30, 6 + d.w * d.h * 2), 4, 3 + d.w, 1.4);
    this.fx("smoke", cxx, cyy, z + 6, "#555", 6, 5, 1.2, 2);
    if (!silent || b.done) this.ruins.push({ x: b.x, y: b.y, w: b.w, h: b.h, t: 30 });
    sfx.play("destroy", cxx, cyy, b.type === "wall" ? 0.5 : 1);
    if (b.team === 0 && !silent) this.log(0, `${d.name} destroyed!`, "#ff8f6b", cxx, cyy);
    this.byId.delete(b.id);
    this.recalcTeam(b.team);
    this.fogT = 0;
  }
  killNode(n: GNode) {
    if (n.dead) return;
    n.dead = true;
    this.nodeAt[n.y * this.N + n.x] = 0;
    this.byId.delete(n.id);
    if (n.type === "tree") this.fx("leaf", n.x + 0.5, n.y + 0.5, 20, "#4d8a3a", 6, 2, 2, 1);
    else this.fx("dust", n.x + 0.5, n.y + 0.5, 6, "#bbb", 5, 2, 1.5, 0.6);
  }

  // ---------------- fog ----------------
  updateFog() {
    for (let t = 0; t < 2; t++) {
      const v = this.vis[t];
      for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
      const mod = this.teams[t].mods.vision;
      const reveal = (cx: number, cy: number, r: number) => {
        const x0 = Math.max(0, Math.floor(cx - r)),
          x1 = Math.min(this.N - 1, Math.ceil(cx + r)),
          y0 = Math.max(0, Math.floor(cy - r)),
          y1 = Math.min(this.N - 1, Math.ceil(cy + r));
        const r2 = r * r;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            if (dx * dx + dy * dy <= r2) v[y * this.N + x] = 2;
          }
      };
      for (const u of this.units) {
        if (u.team !== t || u.dead || u.inside) continue;
        reveal(u.x, u.y, UNITS[u.type].vision + mod);
      }
      for (const b of this.buildings) {
        if (b.team !== t || b.dead) continue;
        reveal(this.cx(b), this.cy(b), (b.done ? BUILDINGS[b.type].vision : 3) + mod + b.w / 2);
      }
    }
    this.fogVersion++;
  }

  // ---------------- main loop ----------------
  rebuildGrid() {
    for (const c of this.ugrid) c.length = 0;
    for (const u of this.units) {
      if (u.dead || u.inside) continue;
      const gx = Math.max(0, Math.min(this.GW - 1, Math.floor(u.x / this.GC)));
      const gy = Math.max(0, Math.min(this.GW - 1, Math.floor(u.y / this.GC)));
      this.ugrid[gy * this.GW + gx].push(u);
    }
  }
  unitsNear(x: number, y: number, r: number, fn: (u: Unit) => void) {
    const gx0 = Math.max(0, Math.floor((x - r) / this.GC)),
      gx1 = Math.min(this.GW - 1, Math.floor((x + r) / this.GC)),
      gy0 = Math.max(0, Math.floor((y - r) / this.GC)),
      gy1 = Math.min(this.GW - 1, Math.floor((y + r) / this.GC));
    const r2 = r * r;
    for (let gy = gy0; gy <= gy1; gy++)
      for (let gx = gx0; gx <= gx1; gx++) {
        const cell = this.ugrid[gy * this.GW + gx];
        for (let i = 0; i < cell.length; i++) {
          const u = cell[i];
          if (u.dead) continue;
          const dx = u.x - x, dy = u.y - y;
          if (dx * dx + dy * dy <= r2) fn(u);
        }
      }
  }

  update(dt: number) {
    this.time += dt;
    this.pathBudget = 14;
    this.rebuildGrid();
    for (const b of this.buildings) b.workers = 0;
    for (const n of this.nodes) n.workers = 0;
    for (const u of this.units) {
      if (u.dead) continue;
      const id = u.order.id;
      if (id && (u.order.t === "gather" || u.order.t === "build" || u.order.t === "repair")) {
        const e = this.byId.get(id);
        if (e && e.kind !== "unit") e.workers++;
      }
    }
    const n = this.units.length;
    for (let i = 0; i < n; i++) {
      const u = this.units[i];
      if (!u.dead) updateUnit(this, u, dt);
    }
    for (const b of this.buildings) if (!b.dead) this.updateBuilding(b, dt);
    for (const b of this.buildings) if (!b.dead && b.done) updateBuildingCombat(this, b, dt);
    updateProjectiles(this, dt);
    updateTraps(this, dt);
    // particles
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt * 0.3;
      p.y += p.vy * dt * 0.3;
      p.z += p.vz * dt;
      if (p.kind === "smoke" || p.kind === "fire") p.vz = 12;
      else p.vz -= 90 * dt;
      if (p.z < 0 && p.kind !== "smoke" && p.kind !== "fire") { p.z = 0; p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; }
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const f of this.floaters) { f.life -= dt; f.z += 14 * dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    for (const r of this.ruins) r.t -= dt;
    this.ruins = this.ruins.filter((r) => r.t > 0);
    for (const b of this.bolts) b.t -= dt;
    this.bolts = this.bolts.filter((b) => b.t > 0);
    this.pingList = this.pingList.filter((p) => this.time - p.t < 6);

    this.tick05 -= dt;
    if (this.tick05 <= 0) {
      this.tick05 = 0.5;
      this.recalcTeam(0);
      this.recalcTeam(1);
      for (const t of this.teams) {
        for (const k of RES) t.price[k] += (({ food: 80, wood: 70, stone: 130, gold: 100 } as Record<Res, number>)[k] - t.price[k]) * 0.01;
      }
    }
    this.tick5 -= dt;
    if (this.tick5 <= 0) {
      this.tick5 = 5;
      for (const t of this.teams)
        for (const k of RES) {
          t.rates[k] = t.rates[k] * 0.4 + t.incomeAcc[k] * 12 * 0.6;
          t.incomeAcc[k] = 0;
        }
    }
    this.fogT -= dt;
    if (this.fogT <= 0) {
      this.fogT = 0.35;
      this.updateFog();
    }
    // AI
    for (const a of this.ai) aiUpdate(this, a, dt);
    // regen
    // cleanup
    if (this.units.some((u) => u.dead)) this.units = this.units.filter((u) => !u.dead);
    if (this.buildings.some((b) => b.dead)) this.buildings = this.buildings.filter((b) => !b.dead);
    if (this.nodes.some((x) => x.dead)) this.nodes = this.nodes.filter((x) => !x.dead);
    if (this.projs.length > 0) this.projs = this.projs.filter((p) => !p.dead);
    // victory
    this.victoryT -= dt;
    if (this.victoryT <= 0 && this.winner < 0) {
      this.victoryT = 1;
      const hasQualifyingBuilding = (team: number) =>
        this.buildings.some((b) => b.team === team && !b.dead && b.done && (b.type === "town_center" || b.type === "keep"));
      const alive = [hasQualifyingBuilding(0), hasQualifyingBuilding(1)];
      if (!alive[0] && !alive[1]) {
        // Simultaneous destruction of both teams' completed objectives is a draw.
        this.teams[0].defeated = true;
        this.teams[1].defeated = true;
        this.winner = 2;
      } else if (!alive[0]) {
        this.teams[0].defeated = true;
        this.winner = 1;
        sfx.play("defeat");
      } else if (!alive[1]) {
        this.teams[1].defeated = true;
        this.winner = 0;
        sfx.play("victory");
      }
    }
  }

  updateBuilding(b: Building, dt: number) {
    b.anim += dt;
    if (b.flash > 0) b.flash -= dt;
    const d = BUILDINGS[b.type];
    if (b.hp < b.maxHp * 0.4 && b.done && Math.random() < dt * 3) {
      this.fx("fire", b.x + Math.random() * b.w, b.y + Math.random() * b.h, this.height(this.cx(b), this.cy(b)) + d.height * 0.5, "#ff9a3c", 1, 3, 0.4, 0.8);
      if (Math.random() < 0.4) this.fx("smoke", b.x + Math.random() * b.w, b.y + Math.random() * b.h, this.height(this.cx(b), this.cy(b)) + d.height * 0.6, "#444", 1, 5, 0.4, 1.6);
    }
    if (!b.done) {
      // Progress is advanced by builders and is independent of structural HP.
      return;
    }
    const q = b.queue[0];
    if (q) {
      q.t -= dt;
      if (q.t <= 0) {
        b.queue.shift();
        if (q.kind === "unit") this.spawnFromQueue(b, q.key);
        else this.completeTech(b, q.key);
      }
    }
    if (b.upg) {
      b.upg.t -= dt;
      if (b.upg.t <= 0) {
        b.upg = null;
        b.level++;
        const r = b.hp / b.maxHp;
        b.maxHp = this.calcMaxHp(b);
        b.hp = r * b.maxHp;
        this.recalcTeam(b.team);
        this.log(b.team, `${d.name} upgraded to level ${b.level}`, "#9fe6a0", this.cx(b), this.cy(b));
        if (b.team === 0) sfx.play("complete");
      }
    }
    // gates
    if (this.isGate(b)) {
      b.cd -= dt;
      if (b.cd <= 0) {
        b.cd = 0.25;
        let want = b.gateMode === "open";
        if (b.gateMode === "auto") {
          const cx = b.x + 0.5, cy = b.y + 0.5;
          this.unitsNear(cx, cy, 2.4, (u) => { if (u.team === b.team) want = true; });
        }
        (b as any)._want = want;
      }
      const want = (b as any)._want ? 1 : 0;
      const prev = b.gateAnim;
      b.gateAnim += Math.sign(want - b.gateAnim) * Math.min(Math.abs(want - b.gateAnim), dt * 2.2);
      if (prev < 0.5 && b.gateAnim >= 0.5 && b.team === 0) sfx.play("gate", b.x, b.y, 0.5);
    }
  }
}
