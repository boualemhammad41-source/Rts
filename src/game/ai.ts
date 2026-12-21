import { BUILDINGS, GENERALS, TECHS, UNITS } from "./data";
import type { Game } from "./game";
import type { AttachKey, Building, Cost, Res, Unit } from "./types";
import { RES } from "./types";

// Enemy commander. Uses ONLY the same public Game API as the human player
// (same costs, same fog of war, same build / unit / tech rules).

export interface AIState {
  team: number;
  diff: string;
  t: number;
  think: number;
  state: "build" | "attack";
  wave: number[];
  waveSize: number;
  waveNo: number;
  nextAttack: number;
  wp: { x: number; y: number }[];
  wpi: number;
  wallPlan: { x: number; y: number; att?: AttachKey }[] | null;
  scoutT: number;
  lastDefend: number;
  buildT: number;
  techT: number;
  tradeT: number;
  lastOrder: number;
  saving: boolean;
  reserve: Cost;
}

export function createAI(team: number, diff: string): AIState {
  return {
    team, diff, t: 2, think: diff === "easy" ? 2.4 : diff === "hard" ? 0.9 : 1.5, state: "build", wave: [], waveSize: 0, waveNo: 0,
    nextAttack: diff === "easy" ? 560 : diff === "hard" ? 300 : 420, wp: [], wpi: 0, wallPlan: null, scoutT: 5, lastDefend: -99, buildT: 0, techT: 0, tradeT: 0, lastOrder: 0, saving: false, reserve: {},
  };
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function marginFree(g: Game, x: number, y: number, w: number, h: number) {
  for (let yy = y - 1; yy <= y + h; yy++)
    for (let xx = x - 1; xx <= x + w; xx++) {
      if (xx >= x && xx < x + w && yy >= y && yy < y + h) continue;
      if (xx < 0 || yy < 0 || xx >= g.N || yy >= g.N) continue;
      if (g.occ[yy * g.N + xx]) return false;
    }
  return true;
}

function findSpot(g: Game, team: number, key: string, cx: number, cy: number, rMin: number, rMax: number, bias?: { x: number; y: number }, margin = true): { x: number; y: number } | null {
  const d = BUILDINGS[key];
  let best: { x: number; y: number } | null = null,
    bs = 1e9;
  const off = Math.random() * 6.28;
  for (let r = rMin; r <= rMax; r += 1) {
    const n = Math.max(8, Math.floor(r * 5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + off + r * 0.37;
      const x = Math.round(cx + Math.cos(a) * r - d.w / 2),
        y = Math.round(cy + Math.sin(a) * r - d.h / 2);
      if (g.canPlace(team, key, x, y) !== null) continue;
      if (margin && !marginFree(g, x, y, d.w, d.h)) continue;
      const sc = bias ? Math.hypot(x + d.w / 2 - bias.x, y + d.h / 2 - bias.y) + Math.random() : r + Math.random() * 0.5;
      if (sc < bs) { bs = sc; best = { x, y }; }
    }
    if (best && !bias) break;
  }
  return best;
}

function plus(a: Cost, b: Cost): Cost {
  const o: Cost = {};
  for (const r of RES) o[r] = (a[r] || 0) + (b[r] || 0);
  return o;
}

function myUnits(g: Game, team: number) {
  return g.units.filter((u) => u.team === team && !u.dead);
}

function nearestNode(g: Game, team: number, res: Res, x: number, y: number, maxD: number): number {
  let best = 0,
    bd = maxD;
  for (const n of g.nodes) {
    if (n.dead || n.res !== res || n.amount <= 0 || n.workers >= 5) continue;
    const d = Math.hypot(n.x + 0.5 - x, n.y + 0.5 - y);
    if (d >= bd) continue;
    if (!g.explored(team, n.x, n.y)) continue;
    let ok = false;
    for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1 && !ok; dx++) if ((dx || dy) && g.tileFree(team, n.x + dx, n.y + dy)) ok = true;
    if (!ok) continue;
    bd = d;
    best = n.id;
  }
  return best;
}

function foodTarget(g: Game, team: number, x: number, y: number): number {
  let best = 0,
    bd = 40;
  for (const b of g.buildings) {
    if (b.team !== team || b.type !== "farm" || !b.done || b.workers >= 3) continue;
    const d = Math.hypot(g.cx(b) - x, g.cy(b) - y);
    if (d < bd) { bd = d; best = b.id; }
  }
  const berry = nearestNode(g, team, "food", x, y, 16);
  if (berry && (!best || bd > 10)) return berry;
  return best || berry;
}

function resTarget(g: Game, team: number, res: Res, x: number, y: number): number {
  if (res === "food") return foodTarget(g, team, x, y);
  return nearestNode(g, team, res, x, y, res === "wood" ? 28 : 34);
}

// --------------------------------------------------------------------------------------
export function aiUpdate(g: Game, a: AIState, dt: number) {
  const t = g.teams[a.team];
  if (t.defeated || g.winner >= 0) return;
  a.t -= dt;
  if (a.t > 0) return;
  a.t = a.think;
  const tc = g.buildings.find((b) => b.team === a.team && b.type === "town_center" && b.done) || g.buildings.find((b) => b.team === a.team && !b.dead);
  if (!tc) return;
  const bx = g.cx(tc),
    by = g.cy(tc);
  const enemyBase = g.map.bases[1 - a.team];
  const mine = myUnits(g, a.team);
  const workers = mine.filter((u) => u.type === "worker");

  economy(g, a, workers, bx, by);
  buildings(g, a, workers, bx, by, enemyBase);
  ageUp(g, a, workers);
  walls(g, a, workers, bx, by, enemyBase);
  production(g, a, mine, workers);
  research(g, a);
  military(g, a, mine, bx, by, enemyBase);
  misc(g, a, mine, bx, by);
}

// ---------------------------------------------------------------- economy
function economy(g: Game, a: AIState, workers: Unit[], bx: number, by: number) {
  const team = a.team;
  const t = g.teams[team];
  // worker production
  const target = a.diff === "easy" ? 20 : a.diff === "hard" ? 38 : 30;
  const queued = g.buildings.reduce((n, b) => n + (b.team === team ? b.queue.filter((q) => q.key === "worker").length : 0), 0);
  for (const b of g.buildings) {
    if (b.team !== team || b.type !== "town_center" || !b.done) continue;
    if (workers.length + queued < target && b.queue.length < 2 && !(a.saving && workers.length >= 18 && !g.canAfford(a.team, plus(UNITS.worker.cost, a.reserve)))) g.queueUnit(b.id, "worker");
  }
  // distribution
  const want: Record<Res, number> = t.age === 0 ? { food: 0.38, wood: 0.4, stone: 0.07, gold: 0.15 } : { food: 0.3, wood: 0.3, stone: 0.14, gold: 0.26 };
  const cur: Record<Res, number> = { food: 0, wood: 0, stone: 0, gold: 0 };
  const idle: Unit[] = [];
  const blocked: Unit[] = [];
  for (const w of workers) {
    if (w.order.t === "gather") {
      cur[w.order.res!]++;
      if (w.order.sub === "blocked" && w.full) blocked.push(w);
    } else if (w.order.t === "idle" && w.flee <= 0 && !w.inside) idle.push(w);
  }
  const total = Math.max(1, workers.length);
  const pickRes = (): Res => {
    let best: Res = "wood",
      bv = -1e9;
    for (const r of RES) {
      let score = want[r] * total - cur[r];
      const ratio = t.res[r] / Math.max(1, t.cap[r]);
      if (ratio > 0.9) score -= 6;
      if (t.res[r] < 60 && (r === "wood" || r === "food")) score += 2;
      if (r === "stone" && t.age === 0 && t.res.stone > 250) score -= 3;
      if (score > bv) { bv = score; best = r; }
    }
    return best;
  };
  const assign = (w: Unit) => {
    // unfinished buildings without builders come first
    let pend: Building | null = null,
      pd = 36;
    for (const b of g.buildings) {
      if (b.team !== team || b.dead || (b.done && !(b.att && !b.att.done)) || b.workers > 0) continue;
      const d = Math.hypot(g.cx(b) - w.x, g.cy(b) - w.y);
      if (d < pd) { pd = d; pend = b; }
    }
    if (pend) {
      g.orderBuild([w.id], pend.id);
      return;
    }
    for (let k = 0; k < 4; k++) {
      const r = pickRes();
      const id = resTarget(g, a.team, r, bx, by) || resTarget(g, a.team, r, w.x, w.y);
      if (id) {
        g.orderGather([w.id], id);
        cur[r]++;
        return;
      }
      cur[r] += 3; // pretend saturated so we try another resource
    }
  };
  // pull a worker to any unfinished building that nobody is working on
  let pulled = 0;
  for (const b of g.buildings) {
    if (b.team !== team || b.dead || (b.done && !(b.att && !b.att.done)) || b.workers > 0 || pulled >= 2) continue;
    const w = g.nearestWorker(team, g.cx(b), g.cy(b));
    if (w && w.order.t !== "build" && w.flee <= 0 && Math.hypot(w.x - g.cx(b), w.y - g.cy(b)) < 40) {
      g.orderBuild([w.id], b.id);
      pulled++;
    }
  }
  for (const w of idle) if (w.order.t === "idle") assign(w);
  for (const w of blocked) {
    // storage is full for this resource: switch task
    const r = w.order.res!;
    if (t.res[r] >= t.cap[r] - 1) { cur[r]--; assign(w); }
  }
}

function builder(g: Game, a: AIState, x: number, y: number): Unit | null {
  return g.nearestWorker(a.team, x, y);
}

function tryBuild(g: Game, a: AIState, key: string, cx: number, cy: number, rMin: number, rMax: number, bias?: { x: number; y: number }): boolean {
  const t = g.teams[a.team];
  if (g.canPlace(a.team, key, 1, 1) === "Unknown building") return false;
  if (!g.canAfford(a.team, g.costOf(a.team, key))) return false;
  if (t.age < BUILDINGS[key].age) return false;
  for (const r of BUILDINGS[key].req) if (!g.hasBuilding(a.team, r)) return false;
  const spot = findSpot(g, a.team, key, cx, cy, rMin, rMax, bias);
  if (!spot) return false;
  const w = builder(g, a, spot.x, spot.y);
  if (!w) return false;
  const r = g.placeBuilding(a.team, key, spot.x, spot.y, [w.id]);
  return !!r.b;
}

function buildings(g: Game, a: AIState, workers: Unit[], bx: number, by: number, enemy: { x: number; y: number }) {
  const team = a.team;
  const t = g.teams[team];
  const cnt = (k: string) => g.countBuildings(team, k);
  const doneCnt = (k: string) => g.countBuildings(team, k, true);
  const unfinished = g.buildings.filter((b) => b.team === team && !b.done && b.type !== "wall").length;
  if (workers.length < 3) return;
  const limit = a.diff === "easy" ? 1 : a.diff === "hard" ? 3 : 2;
  if (unfinished >= limit) return;
  if (a.diff === "easy" && Math.random() < 0.3) return;
  const toward = { x: bx + (enemy.x - bx) * 0.22, y: by + (enemy.y - by) * 0.22 };
  let built = 0;
  const bld = (key: string, rMin: number, rMax: number, bias?: { x: number; y: number }, cx = bx, cy = by) => {
    if (built >= 2) return false;
    const ok = tryBuild(g, a, key, cx, cy, rMin, rMax, bias);
    if (ok) built++;
    return ok;
  };
  // houses
  const housing = g.buildings.filter((b) => b.team === team && b.type === "house" && !b.done).length;
  if (t.popCap - t.pop <= 5 + Math.floor(t.pop / 25) && t.popCap < 200 && housing < 2) bld("house", 5, 12);
  // farms
  const farms = cnt("farm");
  const berries = g.nodes.filter((n) => n.res === "food" && !n.dead && Math.hypot(n.x - bx, n.y - by) < 20).length;
  const foodWanted = (t.age === 0 ? 0.38 : 0.3) * workers.length;
  const foodSlots = farms * 3 + berries * 1.2;
  if (foodSlots < foodWanted && farms < 14 && farms - doneCnt("farm") < 2 && workers.length >= 8) bld("farm", 4, 10);
  if (farms >= 4 && !cnt("mill")) {
    const f = g.buildings.find((b) => b.team === team && b.type === "farm");
    if (f) bld("mill", 3, 8, undefined, g.cx(f), g.cy(f));
  }
  // resource camps
  const camp = (key: string, res: Res) => {
    const drop = (x: number, y: number) => {
      let best = 99;
      for (const b of g.buildings) {
        if (b.team !== team || !b.done) continue;
        const d = BUILDINGS[b.type];
        if (d.drop && d.drop.includes(res)) best = Math.min(best, g.rectDist(x, y, b));
      }
      return best;
    };
    let pick: { x: number; y: number } | null = null,
      pd = 1e9;
    for (const n of g.nodes) {
      if (n.dead || n.res !== res || !g.explored(team, n.x, n.y)) continue;
      const dd = Math.hypot(n.x - bx, n.y - by);
      if (dd > 24) continue;
      if (drop(n.x, n.y) > 7 && dd < pd) { pd = dd; pick = { x: n.x, y: n.y }; }
    }
    if (pick) bld(key, 2, 6, undefined, pick.x, pick.y);
  };
  const gatherers = (r: Res) => workers.filter((w) => w.order.t === "gather" && w.order.res === r).length;
  if (gatherers("wood") >= 3 && cnt("lumber_mill") < 3) camp("lumber_mill", "wood");
  if (gatherers("stone") >= 1 && cnt("quarry") < 2) camp("quarry", "stone");
  if (gatherers("gold") >= 1 && cnt("gold_mine") < 2) camp("gold_mine", "gold");
  // warehouse when stores are near full
  if (RES.some((r) => t.res[r] > t.cap[r] * 0.88) && cnt("warehouse") < 3) bld("warehouse", 5, 11);
  // military
  const w = workers.length;
  if (w >= 9 && !cnt("barracks")) bld("barracks", 5, 11, toward);
  if (t.age >= 1) {
    if (!cnt("blacksmith")) bld("blacksmith", 5, 12);
    if (!cnt("archery_range")) bld("archery_range", 5, 12, toward);
    if (!cnt("stable")) bld("stable", 5, 12, toward);
    if (w >= 16 && !cnt("market")) bld("market", 5, 12);
    if (w >= 18 && !cnt("motivation_center")) bld("motivation_center", 5, 12);
    if (w >= 18 && !cnt("university")) bld("university", 5, 12);
    if (w >= 18 && !cnt("healing_center")) bld("healing_center", 5, 12);
    if (cnt("guard_tower") < 2 && w >= 14) bld("guard_tower", 9, 14, toward);
    if (cnt("beacon_tower") < 1 && w >= 16) bld("beacon_tower", 10, 15, toward);
  }
  if (t.age >= 2) {
    if (!cnt("siege_workshop")) bld("siege_workshop", 6, 13, toward);
    if (!cnt("generals_hall")) bld("generals_hall", 6, 13);
    if (!cnt("keep")) bld("keep", 9, 14, toward);
    if (cnt("archer_tower") < 3) bld("archer_tower", 9, 15, toward);
    if (cnt("barracks") < 2 && t.pop > 50) bld("barracks", 5, 12, toward);
  }
  if (t.age >= 3 && cnt("cannon_tower") < 2) bld("cannon_tower", 9, 15, toward);
}

// ---------------------------------------------------------------- age advancement
function ageUp(g: Game, a: AIState, workers: Unit[]) {
  const team = a.team;
  const t = g.teams[team];
  a.saving = false;
  a.reserve = {};
  const keys = ["age1", "age2", "age3"];
  const key = keys[t.age];
  if (!key) return;
  const need = (a.diff === "easy" ? 1.3 : 1) * [14, 22, 28][t.age];
  const mil = g.countBuildings(team, "barracks", true) + g.countBuildings(team, "archery_range", true) + g.countBuildings(team, "stable", true);
  const prereq = t.age === 0 ? mil >= 1 : t.age === 1 ? mil >= 2 : true;
  if (workers.length < need || !prereq || g.techLockReason(team, key) !== null) return;
  a.saving = true;
  a.reserve = TECHS[key].cost;
  const tc = g.buildings.find((b) => b.team === team && b.type === "town_center" && b.done && b.queue.length === 0);
  if (tc && g.canAfford(team, TECHS[key].cost)) {
    g.queueTech(tc.id, key);
    a.saving = false;
  }
}

// ---------------------------------------------------------------- walls & attachments
function walls(g: Game, a: AIState, workers: Unit[], bx: number, by: number, enemy: { x: number; y: number }) {
  const t = g.teams[a.team];
  if (t.age < 1 || workers.length < 14 || a.diff === "easy") return;
  if (!a.wallPlan) {
    const sx = Math.sign(enemy.x - bx) || 1,
      sy = Math.sign(enemy.y - by) || 1;
    const cX = Math.round(bx + sx * 14),
      cY = Math.round(by + sy * 14);
    const plan: { x: number; y: number; att?: AttachKey }[] = [];
    for (let k = 0; k <= 15; k++) {
      const p: { x: number; y: number; att?: AttachKey } = { x: cX, y: cY - sy * k };
      if (k === 8) p.att = "gate";
      else if (k === 3 || k === 13) p.att = "slit";
      else if (k === 5 || k === 11) p.att = "ballista";
      else if (k === 7 || k === 9) p.att = "oil";
      else if (k === 4 || k === 12) p.att = "walkway";
      plan.push(p);
    }
    for (let k = 1; k <= 15; k++) {
      const p: { x: number; y: number; att?: AttachKey } = { x: cX - sx * k, y: cY };
      if (k === 8) p.att = "gate";
      else if (k === 3 || k === 13) p.att = "slit";
      else if (k === 5 || k === 11) p.att = "ballista";
      else if (k === 7 || k === 9) p.att = "oil";
      else if (k === 4 || k === 12) p.att = "walkway";
      plan.push(p);
    }
    a.wallPlan = plan;
  }
  const unfinished = g.buildings.filter((b) => b.team === a.team && !b.done && b.type === "wall").length;
  let placed = 0;
  if (unfinished < 6) {
    for (const p of a.wallPlan) {
      if (g.occ[p.y * g.N + p.x] || placed >= 4) continue;
      if (g.canPlace(a.team, "wall", p.x, p.y) !== null) continue;
      if (!g.canAfford(a.team, g.costOf(a.team, "wall"))) break;
      const w = placed === 0 ? g.nearestWorker(a.team, p.x, p.y) : null;
      const r = g.placeBuilding(a.team, "wall", p.x, p.y, w ? [w.id] : []);
      if (r.b) placed++;
    }
  }
  // attachments on finished walls (gates first)
  let att = 0;
  const order = [...a.wallPlan].sort((p, q) => (p.att === "gate" ? -1 : 0) - (q.att === "gate" ? -1 : 0));
  for (const p of order) {
    if (!p.att || att >= 2) continue;
    const b = g.building(g.occ[p.y * g.N + p.x]);
    if (!b || b.type !== "wall" || !b.done || b.att || b.team !== a.team) continue;
    if (g.setAttachment(a.team, [b.id], p.att) === null) att++;
  }
}

// ---------------------------------------------------------------- production
function enemyComp(g: Game, team: number) {
  const c = { cav: 0, ranged: 0, inf: 0, siege: 0, armored: 0, walls: 0, total: 1 };
  for (const u of g.units) {
    if (u.team === team || u.dead || !g.visible(team, u.x, u.y)) continue;
    const d = UNITS[u.type];
    c.total++;
    if (d.cls === "cavalry") c.cav++;
    else if (d.cls === "ranged") c.ranged++;
    else if (d.cls === "infantry") c.inf++;
    else if (d.cls === "siege") c.siege++;
    if (d.armP >= 5) c.armored++;
  }
  for (const b of g.buildings) if (b.team !== team && b.type === "wall" && g.explored(team, b.x, b.y)) c.walls++;
  return c;
}

function production(g: Game, a: AIState, mine: Unit[], workers: Unit[]) {
  const team = a.team;
  const t = g.teams[team];
  const army = mine.filter((u) => u.type !== "worker");
  const comp = enemyComp(g, team);
  const count = (k: string) => mine.filter((u) => u.type === k).length;
  const queuedCount = (k: string) => g.buildings.reduce((n, b) => n + (b.team === team ? b.queue.filter((q) => q.key === k).length : 0), 0);
  // keep a reserve for workers/age-up early
  for (const b of g.buildings) {
    if (b.team !== team || !b.done || b.queue.length >= 2) continue;
    const d = BUILDINGS[b.type];
    if (!d.makes || b.type === "town_center") continue;
    if (b.type === "generals_hall") {
      recruitGeneral(g, a, b, army);
      continue;
    }
    if (workers.length < 10 && t.age === 0 && b.type !== "barracks") continue;
    let bestKey: string | null = null,
      bw = 0;
    for (const k of d.makes) {
      const u = UNITS[k];
      if (g.unitLockReason(team, k)) continue;
      if (!g.canAfford(team, g.unitCost(team, k))) continue;
      if (a.saving && army.length >= 5 && !g.canAfford(team, plus(g.unitCost(team, k), a.reserve))) continue;
      let w = 1;
      switch (k) {
        case "spearman": w = 2 + comp.cav * 0.5 / Math.max(1, comp.total) * 8; break;
        case "light_inf": w = t.age >= 1 ? 1 : 2.5; break;
        case "heavy_inf": w = 3; break;
        case "shield": w = 1.2 + comp.ranged / comp.total * 3; break;
        case "archer": w = t.age >= 2 ? 1.5 : 3; break;
        case "crossbow": w = 3 + comp.armored / comp.total * 5; break;
        case "light_cav": w = 1.2 + comp.ranged / comp.total * 3; break;
        case "cavalry": w = 2.2; break;
        case "heavy_cav": w = 2.6; break;
        case "scout": w = count("scout") + queuedCount("scout") < 1 ? 1.5 : 0; break;
        case "medic": w = army.length > 10 && count("medic") + queuedCount("medic") < army.length / 9 ? 2 : 0; break;
        case "ram": w = 1.5 + comp.walls * 0.2; if (count("ram") + queuedCount("ram") >= 4 + comp.walls / 6) w = 0; break;
        case "catapult": w = 1.2; if (count("catapult") + queuedCount("catapult") >= 3) w = 0; break;
        case "siege_tower": w = 0; break;
      }
      if (u.cls === "siege" && army.length < 10) w = 0;
      w /= 1 + (count(k) + queuedCount(k)) * 0.08;
      w *= 0.6 + Math.random() * 0.8;
      if (w > bw) { bw = w; bestKey = k; }
    }
    if (bestKey) g.queueUnit(b.id, bestKey);
  }
}

function recruitGeneral(g: Game, a: AIState, hall: Building, army: Unit[]) {
  const team = a.team;
  if (hall.queue.length) return;
  let best: string | null = null,
    bs = -1;
  for (const gen of GENERALS) {
    if (g.unitLockReason(team, gen.unit)) continue;
    if (!g.canAfford(team, g.unitCost(team, gen.unit))) continue;
    const s = army.filter((u) => gen.compat.includes(u.type)).length + Math.random();
    if (s > bs) { bs = s; best = gen.unit; }
  }
  if (best && bs >= 3) g.queueUnit(hall.id, best);
}

// ---------------------------------------------------------------- research
const TECH_PRIORITY = [
  "wheelbarrow", "axe1", "plow1", "town_watch", "pick1", "gpick1", "storage1", "melee1", "iarm1", "ranged1", "drill", "axe2", "plow2", "masonry", "stonewall",
  "bodkin", "husbandry", "handcart", "pick2", "gpick2", "melee2", "iarm2", "ranged2", "songs", "herbs", "guilds1", "murder", "ballistics", "architecture", "fortify",
  "siege_eng", "carm1", "bloodlines", "axe3", "plow3", "storage2", "drums", "command", "tactics", "field_med", "phalanx_drill", "melee3", "iarm3", "ranged3", "carm2", "arbalest", "bombard", "chemistry", "guilds2",
];
function research(g: Game, a: AIState) {
  const team = a.team;
  const t = g.teams[team];
  a.techT -= a.think;
  if (a.techT > 0) return;
  a.techT = 4;
  if (a.saving) return;
  let started = 0;
  for (const k of TECH_PRIORITY) {
    if (started >= 2) break;
    const d = TECHS[k];
    if (!d || g.techLockReason(team, k)) continue;
    const b = g.buildings.find((x) => x.team === team && x.type === d.at && x.done && x.queue.length === 0);
    if (!b) continue;
    const reserve = t.age === 0 ? 1.4 : 1.15;
    let ok = true;
    for (const r of RES) if ((d.cost[r] || 0) * reserve > t.res[r]) ok = false;
    if (!ok) continue;
    if (g.queueTech(b.id, k) === null) started++;
  }
  // building upgrades
  if (t.age >= 1 && Math.random() < 0.25) {
    const cands = g.buildings.filter((b) => b.team === team && b.done && b.type !== "wall" && (BUILDINGS[b.type].atk || b.type === "town_center" || b.type === "barracks") && !g.upgradeLock(b));
    if (cands.length && t.res.gold > 300 && t.res.stone > 200) g.upgradeBuilding(cands[Math.floor(Math.random() * cands.length)].id);
  }
}

// ---------------------------------------------------------------- misc: market, festival, scouting, generals
function misc(g: Game, a: AIState, mine: Unit[], bx: number, by: number) {
  const team = a.team;
  const t = g.teams[team];
  a.tradeT -= a.think;
  if (a.tradeT <= 0) {
    a.tradeT = 8;
    if (g.hasBuilding(team, "market")) {
      for (const r of ["food", "wood", "stone"] as Res[]) if (t.res[r] > t.cap[r] * 0.9 && t.res.gold < t.cap.gold * 0.5) g.trade(team, r, "sell", 100);
      if (t.res.gold > 700 && t.res.stone < 100 && t.age >= 1) g.trade(team, "stone", "buy", 100);
    }
    if (g.hasBuilding(team, "motivation_center") && mine.filter((u) => u.type === "worker").length > 16 && t.res.food > 400 && t.res.gold > 250 && !a.saving) g.startFestival(team);
  }
  // scouting
  a.scoutT -= a.think;
  if (a.scoutT <= 0) {
    a.scoutT = rnd(14, 24);
    const sc = mine.find((u) => u.type === "scout" && u.order.t === "idle");
    if (sc) {
      for (let i = 0; i < 12; i++) {
        const x = rnd(6, g.N - 6),
          y = rnd(6, g.N - 6);
        if (g.vis[team][g.idx(x, y)] === 0 && g.tileFree(team, Math.floor(x), Math.floor(y))) { g.orderMove([sc.id], x, y, false); break; }
      }
    }
  }
  // general abilities
  for (const u of mine) {
    if (!UNITS[u.type].general || g.time < u.abilityCd) continue;
    let enemies = 0;
    g.unitsNear(u.x, u.y, 12, (v) => { if (v.team !== team && !v.inside) enemies++; });
    if (enemies >= 4) g.activateAbility(u.id);
  }
  // towers: garrison nothing; demolish nothing
  void bx;
  void by;
}

// ---------------------------------------------------------------- military
function military(g: Game, a: AIState, mine: Unit[], bx: number, by: number, enemy: { x: number; y: number }) {
  const team = a.team;
  const army = mine.filter((u) => u.type !== "worker" && u.type !== "scout" && !u.inside && u.type !== "siege_tower");
  const armyPop = army.reduce((n, u) => n + UNITS[u.type].pop, 0);
  const rally = { x: bx + (enemy.x - bx) * 0.2, y: by + (enemy.y - by) * 0.2 };
  // --- defend: enemies near our buildings
  let threat: { x: number; y: number; n: number } | null = null;
  let tx = 0,
    ty = 0,
    tn = 0;
  for (const u of g.units) {
    if (u.team === team || u.dead || u.inside || !g.visible(team, u.x, u.y)) continue;
    for (const b of g.buildings) {
      if (b.team !== team || b.type === "wall") continue;
      if (Math.hypot(g.cx(b) - u.x, g.cy(b) - u.y) < 17) { tx += u.x; ty += u.y; tn++; break; }
    }
  }
  if (tn > 0) threat = { x: tx / tn, y: ty / tn, n: tn };
  if (threat && g.time - a.lastDefend > 3 && army.length) {
    a.lastDefend = g.time;
    const defenders = a.state === "attack" ? army.filter((u) => Math.hypot(u.x - bx, u.y - by) < 40) : army;
    const ids = defenders.filter((u) => UNITS[u.type].cls !== "siege").map((u) => u.id);
    g.orderMove(ids, threat.x, threat.y, true);
    if (a.state === "attack" && threat.n > 6) retreatWave(g, a, rally);
    return;
  }
  if (threat) return;

  if (a.state === "build") {
    // gather at the rally point
    if (g.time - a.lastOrder > 6) {
      a.lastOrder = g.time;
      const idle = army.filter((u) => u.order.t === "idle" && u.stance === "aggressive" && Math.hypot(u.hx - rally.x, u.hy - rally.y) > 7);
      if (idle.length) g.orderDefend(idle.map((u) => u.id), rally.x + rnd(-3, 3), rally.y + rnd(-3, 3));
    }
    const need = (a.diff === "easy" ? 16 : a.diff === "hard" ? 12 : 14) + a.waveNo * 5;
    if (g.time > a.nextAttack && armyPop >= need) launchWave(g, a, army, enemy);
    return;
  }
  // --- attack state
  const alive = a.wave.map((id) => g.unit(id)).filter((u): u is Unit => !!u);
  if (alive.length < a.waveSize * 0.35 || alive.length === 0) {
    retreatWave(g, a, rally);
    return;
  }
  const idle = alive.filter((u) => u.order.t === "idle");
  if (idle.length >= alive.length * 0.6 || g.time - a.lastOrder > 40) {
    a.lastOrder = g.time;
    let cx = 0,
      cy = 0;
    for (const u of alive) { cx += u.x; cy += u.y; }
    cx /= alive.length;
    cy /= alive.length;
    // nearest known enemy building
    let best: Building | null = null,
      bd = 1e9;
    for (const b of g.buildings) {
      if (b.team === team || b.dead || !g.explored(team, g.cx(b), g.cy(b))) continue;
      const d = Math.hypot(g.cx(b) - cx, g.cy(b) - cy) + (b.type === "wall" ? 25 : 0) + (BUILDINGS[b.type].atk ? -6 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      g.orderMove(alive.map((u) => u.id), g.cx(best), g.cy(best), true);
    } else if (a.wpi < a.wp.length) {
      const w = a.wp[a.wpi++];
      g.orderMove(alive.map((u) => u.id), w.x, w.y, true);
    } else retreatWave(g, a, rally);
  }
}

function launchWave(g: Game, a: AIState, army: Unit[], enemy: { x: number; y: number }) {
  a.state = "attack";
  a.wave = army.map((u) => u.id);
  a.waveSize = army.length;
  a.waveNo++;
  a.lastOrder = g.time;
  const mid = { x: g.N / 2 + rnd(-4, 4), y: g.N / 2 + rnd(-4, 4) };
  a.wp = [mid, { x: enemy.x + rnd(-3, 3), y: enemy.y + rnd(-3, 3) }];
  a.wpi = 1;
  g.orderMove(a.wave, mid.x, mid.y, true);
  g.log(a.team, "Enemy army on the march!", "#ff8f6b");
}

function retreatWave(g: Game, a: AIState, rally: { x: number; y: number }) {
  a.state = "build";
  a.nextAttack = g.time + (a.diff === "easy" ? 150 : a.diff === "hard" ? 70 : 100);
  const alive = a.wave.map((id) => g.unit(id)).filter((u): u is Unit => !!u);
  if (alive.length) g.orderDefend(alive.map((u) => u.id), rally.x, rally.y);
  a.wave = [];
}

export { aiUpdate as aiTick };
