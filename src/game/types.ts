// Shared type definitions (mirrors "Resource" scripts of a Godot project)
export type Res = "food" | "wood" | "stone" | "gold";
export const RES: Res[] = ["food", "wood", "stone", "gold"];
export type Cost = Partial<Record<Res, number>>;
export type DmgType = "melee" | "pierce" | "siege" | "oil";
export type Cat = "economy" | "military" | "science";
export type UCls = "infantry" | "ranged" | "cavalry" | "special" | "siege" | "worker" | "general";
export type AttachKey = "gate" | "slit" | "ballista" | "walkway" | "oil";

export const TW = 64;
export const TH = 32;

export interface UnitDef {
  key: string;
  name: string;
  cls: UCls;
  icon: string;
  hp: number;
  dmg: number;
  dtype: DmgType;
  range: number;
  minRange?: number;
  cd: number;
  armM: number;
  armP: number;
  speed: number;
  cost: Cost;
  pop: number;
  time: number;
  age: number;
  from: string;
  vision: number;
  radius: number;
  bonus?: Record<string, number>;
  splash?: number;
  proj?: string;
  armorIgnore?: number;
  heal?: number;
  cargo?: number;
  general?: string;
  desc: string;
  role: string;
}

export interface BuildingDef {
  key: string;
  name: string;
  cat: Cat;
  icon: string;
  w: number;
  h: number;
  hp: number;
  armM: number;
  armP: number;
  armS: number;
  cost: Cost;
  age: number;
  req: string[];
  time: number;
  desc: string;
  pop?: number;
  cap?: Partial<Record<Res, number>>;
  drop?: Res[];
  makes?: string[];
  vision: number;
  atk?: { dmg: number; range: number; cd: number; arrows: number; dtype: DmgType; proj: string; minRange?: number; splash?: number; bonus?: Record<string, number> };
  near?: "tree" | "rock" | "gold";
  garrison?: number;
  heal?: number;
  aura?: number;
  height: number;
}

export interface Mods {
  gather: Record<Res, number>;
  carry: number;
  workerSpeed: number;
  meleeAtk: number;
  rangedAtk: number;
  siegeAtk: number;
  infArm: number;
  cavArm: number;
  rangeBonus: number;
  siegeRange: number;
  bldHp: number;
  wallLevel: number;
  buildSpeed: number;
  vision: number;
  healMult: number;
  infTrain: number;
  cavSpeed: number;
  genRadius: number;
  genCd: number;
  attachDmg: number;
  storage: number;
  fee: number;
  morale: number;
  auraGather: number;
  regen: number;
  spearArm: number;
  trainMult: number;
}

export interface TechDef {
  key: string;
  name: string;
  icon: string;
  desc: string;
  cost: Cost;
  time: number;
  age: number;
  at: string;
  req?: string[];
  reqB?: string[];
  effect: (g: any, t: TeamState) => void;
}

export interface GeneralDef {
  key: string;
  unit: string;
  name: string;
  title: string;
  icon: string;
  role: string;
  desc: string;
  compat: string[];
  aura: { r: number; dmg?: number; arm?: number; armP?: number; speed?: number; range?: number; rof?: number; anti?: number; flank?: number; home?: number };
  ability: { name: string; desc: string; cd: number; dur: number; dmg?: number; arm?: number; armP?: number; speed?: number; rof?: number; range?: number; dr?: number; heal?: number; stealth?: boolean; strike?: number; anti?: number };
  perk: string;
}

export interface Order {
  t: string;
  x?: number;
  y?: number;
  id?: number;
  lastKnownX?: number;
  lastKnownY?: number;
  res?: Res;
  sub?: string;
}

export interface Buff {
  dmg: number;
  arm: number;
  armP: number;
  speed: number;
  range: number;
  rof: number;
  dr: number;
  anti: number;
  flank: number;
  home: number;
}

export interface Unit {
  id: number;
  kind: "unit";
  type: string;
  team: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  face: number;
  order: Order;
  path: number[] | null;
  pi: number;
  dest: { x: number; y: number; tid: number; rng: number } | null;
  needPath: boolean;
  pathT: number;
  target: number;
  cd: number;
  anim: number;
  carry: number;
  carryRes: Res | null;
  acc: number;
  stance: string;
  hx: number;
  hy: number;
  leash: number;
  protectId: number;
  patrol: { x: number; y: number }[] | null;
  patrolIdx: number;
  inside: number;
  cargo: number[];
  buff: Buff;
  buffT: number;
  acqT: number;
  stun: number;
  burn: number;
  abilityUntil: number;
  abilityCd: number;
  stealthUntil: number;
  lastHit: number;
  flee: number;
  atkAnim: number;
  obstacle: number;
  stuck: number;
  vx: number;
  vy: number;
  dead: boolean;
  moving: boolean;
  full: boolean;
  fullT: number;
  enterT: number;
  lastX: number;
  lastY: number;
}

export interface QItem {
  kind: "unit" | "tech";
  key: string;
  t: number;
  total: number;
  paidCost: Cost;
}

export interface Attach {
  key: AttachKey;
  progress: number;
  done: boolean;
  cd: number;
  ang: number;
  flash: number;
}

export interface Building {
  id: number;
  kind: "building";
  type: string;
  team: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  progress: number;
  done: boolean;
  level: number;
  wlevel: number;
  queue: QItem[];
  rally: { x: number; y: number; id: number } | null;
  cd: number;
  att: Attach | null;
  gateMode: "auto" | "open" | "closed";
  gateAnim: number;
  garrison: number[];
  upg: { t: number; total: number } | null;
  anim: number;
  lastHit: number;
  dead: boolean;
  workers: number;
  beaconLit: number;
  paidCost: Cost | null;
  qstamp: number;
  flash: number;
  festivalUntil: number;
}

export interface GNode {
  id: number;
  kind: "node";
  type: "tree" | "rock" | "gold" | "berry" | "landmark";
  res: Res | null;
  x: number;
  y: number;
  amount: number;
  max: number;
  v: number;
  workers: number;
  dead: boolean;
  shake: number;
  name?: string;
}

export interface Proj {
  kind: string;
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
  arc: number;
  dmg: number;
  dtype: DmgType;
  team: number;
  splash: number;
  tid: number;
  bonus?: Record<string, number>;
  armorIgnore: number;
  srcId: number;
  burn: boolean;
  dead: boolean;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  kind: string;
  color: string;
  size: number;
}

export interface Floater {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  big?: boolean;
}

export interface Trap {
  id: number;
  x: number;
  y: number;
  revealed: boolean[];
  gone: boolean;
  flash: number;
}

export interface TeamState {
  id: number;
  name: string;
  isAI: boolean;
  res: Record<Res, number>;
  cap: Record<Res, number>;
  age: number;
  pop: number;
  popCap: number;
  mods: Mods;
  techs: Set<string>;
  generals: Record<string, number>;
  income: Record<Res, number>;
  incomeAcc: Record<Res, number>;
  rates: Record<Res, number>;
  festivalUntil: number;
  festivalCd: number;
  price: Record<Res, number>;
  defeated: boolean;
  stats: { kills: number; losses: number; gathered: number; built: number; trained: number };
}

export interface GameEvent {
  id: number;
  team: number;
  text: string;
  color: string;
  t: number;
  x?: number;
  y?: number;
}
