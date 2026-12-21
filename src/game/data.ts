import type { AttachKey, BuildingDef, Cost, GeneralDef, Mods, Res, TechDef, UnitDef } from "./types";

export const AGES = [
  { name: "Settlement Age", short: "I" },
  { name: "Feudal Age", short: "II" },
  { name: "Castle Age", short: "III" },
  { name: "Imperial Age", short: "IV" },
];

export const RES_ICON: Record<Res, string> = { food: "🍖", wood: "🪵", stone: "🪨", gold: "🪙" };
export const RES_NAME: Record<Res, string> = { food: "Food", wood: "Wood", stone: "Stone", gold: "Gold" };

export function newMods(): Mods {
  return {
    gather: { food: 1, wood: 1, stone: 1, gold: 1 },
    carry: 10,
    workerSpeed: 1,
    meleeAtk: 1,
    rangedAtk: 1,
    siegeAtk: 1,
    infArm: 0,
    cavArm: 0,
    rangeBonus: 0,
    siegeRange: 0,
    bldHp: 1,
    wallLevel: 0,
    buildSpeed: 1,
    vision: 0,
    healMult: 1,
    infTrain: 1,
    cavSpeed: 1,
    genRadius: 0,
    genCd: 1,
    attachDmg: 1,
    storage: 0,
    fee: 0.3,
    morale: 0,
    auraGather: 0.2,
    regen: 0,
    spearArm: 0,
    trainMult: 1,
  };
}

function U(d: Partial<UnitDef> & Pick<UnitDef, "key" | "name" | "cls" | "icon" | "hp" | "cost" | "pop" | "time" | "age" | "from" | "desc" | "role">): UnitDef {
  return {
    dmg: 0,
    dtype: "melee",
    range: 0.4,
    cd: 1.2,
    armM: 0,
    armP: 0,
    speed: 1.8,
    vision: 7,
    radius: 0.36,
    ...d,
  } as UnitDef;
}

export const UNITS: Record<string, UnitDef> = {};
function addU(d: UnitDef) {
  UNITS[d.key] = d;
}

// ---------- Workers ----------
addU(U({ key: "worker", name: "Worker", cls: "worker", icon: "🧑‍🌾", hp: 40, cost: { food: 50 }, pop: 1, time: 13, age: 0, from: "town_center", speed: 1.9, radius: 0.3, vision: 6, desc: "Non-combat economic unit. Gathers, builds and repairs. Never fights.", role: "Economy" }));
// ---------- Infantry ----------
addU(U({ key: "light_inf", name: "Light Infantry", cls: "infantry", icon: "🗡️", hp: 55, dmg: 7, cd: 1.1, armM: 1, armP: 1, speed: 1.95, cost: { food: 50, wood: 25 }, pop: 1, time: 16, age: 0, from: "barracks", desc: "Fast, cheap sword infantry. Good for raiding and early defence.", role: "Skirmisher" }));
addU(U({ key: "heavy_inf", name: "Heavy Infantry", cls: "infantry", icon: "⚔️", hp: 115, dmg: 13, cd: 1.15, armM: 4, armP: 5, speed: 1.55, radius: 0.4, cost: { food: 70, gold: 45 }, pop: 1, time: 22, age: 1, from: "barracks", desc: "Armoured line fighter with strong melee damage.", role: "Frontline" }));
addU(U({ key: "spearman", name: "Spearman", cls: "infantry", icon: "🔱", hp: 62, dmg: 6, cd: 1.1, range: 0.85, armM: 1, armP: 2, speed: 1.8, bonus: { cavalry: 3.6 }, cost: { food: 35, wood: 35 }, pop: 1, time: 17, age: 0, from: "barracks", desc: "Long reach polearm. Deals triple damage to cavalry.", role: "Anti-Cavalry" }));
addU(U({ key: "shield", name: "Large Shield Bearer", cls: "infantry", icon: "🛡️", hp: 150, dmg: 5, cd: 1.3, armM: 6, armP: 11, speed: 1.3, radius: 0.42, cost: { food: 60, wood: 60, stone: 20 }, pop: 1, time: 24, age: 1, from: "barracks", desc: "Slow bulwark. Allies within 3.5 tiles gain +3 pierce armour.", role: "Protector" }));
// ---------- Ranged ----------
addU(U({ key: "archer", name: "Archer", cls: "ranged", icon: "🏹", hp: 42, dmg: 6.5, dtype: "pierce", range: 6.5, cd: 1.35, armM: 0, armP: 1, speed: 1.85, proj: "arrow", cost: { wood: 30, gold: 40 }, pop: 1, time: 18, age: 1, from: "archery_range", desc: "Long-range volleys. Fragile in melee.", role: "Ranged DPS" }));
addU(U({ key: "crossbow", name: "Crossbowman", cls: "ranged", icon: "🎯", hp: 52, dmg: 11, dtype: "pierce", range: 7, cd: 2.0, armM: 0, armP: 2, speed: 1.7, proj: "bolt", armorIgnore: 0.6, cost: { wood: 45, gold: 55 }, pop: 1, time: 22, age: 2, from: "archery_range", desc: "Armour-piercing bolts ignore 60% of target armour.", role: "Anti-Armour" }));
// ---------- Cavalry ----------
addU(U({ key: "light_cav", name: "Light Cavalry", cls: "cavalry", icon: "🐎", hp: 72, dmg: 8, cd: 1.15, armM: 1, armP: 2, speed: 3.0, radius: 0.45, cost: { food: 75, gold: 30 }, pop: 1, time: 20, age: 1, from: "stable", desc: "Fast raider. Hunts archers and workers.", role: "Raider" }));
addU(U({ key: "cavalry", name: "Cavalry", cls: "cavalry", icon: "🏇", hp: 125, dmg: 13, cd: 1.2, armM: 3, armP: 4, speed: 2.6, radius: 0.47, cost: { food: 90, gold: 60 }, pop: 2, time: 26, age: 2, from: "stable", desc: "Mounted knight. Strong all-round charge unit.", role: "Shock" }));
addU(U({ key: "heavy_cav", name: "Heavy Cavalry", cls: "cavalry", icon: "🐴", hp: 210, dmg: 18, cd: 1.3, armM: 6, armP: 7, speed: 2.2, radius: 0.5, cost: { food: 130, gold: 100 }, pop: 3, time: 34, age: 3, from: "stable", desc: "Fully barded war horse. Devastating charge, expensive.", role: "Heavy Shock" }));
// ---------- Specialised ----------
addU(U({ key: "scout", name: "Scout", cls: "special", icon: "🔭", hp: 45, dmg: 4, cd: 1.2, armM: 0, armP: 1, speed: 3.9, radius: 0.4, vision: 11, cost: { food: 70 }, pop: 1, time: 15, age: 1, from: "stable", desc: "Fast reconnaissance. Reveals and disarms hidden traps within 5 tiles.", role: "Recon" }));
addU(U({ key: "medic", name: "Medic", cls: "special", icon: "⚕️", hp: 46, dmg: 0, cd: 1.2, range: 3, heal: 8, armM: 0, armP: 0, speed: 1.9, cost: { food: 60, gold: 40 }, pop: 1, time: 20, age: 1, from: "healing_center", desc: "Automatically heals nearby wounded allies.", role: "Support" }));
// ---------- Siege ----------
addU(U({ key: "catapult", name: "Catapult", cls: "siege", icon: "🪨", hp: 110, dmg: 58, dtype: "siege", range: 12, minRange: 3.5, cd: 6, splash: 1.5, armM: 1, armP: 10, speed: 0.95, radius: 0.6, proj: "stone", bonus: { building: 2.2 }, cost: { wood: 160, gold: 100 }, pop: 3, time: 40, age: 2, from: "siege_workshop", vision: 8, desc: "Lobs boulders from long range. Splash damage, hurts structures.", role: "Artillery" }));
addU(U({ key: "ram", name: "Battering Ram", cls: "siege", icon: "🐏", hp: 270, dmg: 42, dtype: "siege", range: 0.5, cd: 2.2, armM: 3, armP: 26, speed: 1.15, radius: 0.55, bonus: { building: 2.6, wall: 1.7, unit: 0.2 }, cost: { wood: 170, gold: 60 }, pop: 3, time: 36, age: 2, from: "siege_workshop", vision: 6, desc: "Smashes walls and gates. Nearly immune to arrows, weak vs melee.", role: "Wall Breaker" }));
addU(U({ key: "siege_tower", name: "Siege Tower", cls: "siege", icon: "🗼", hp: 340, dmg: 0, armM: 6, armP: 12, speed: 0.95, radius: 0.65, cargo: 8, cost: { wood: 220, gold: 100 }, pop: 4, time: 44, age: 3, from: "siege_workshop", vision: 8, desc: "Carries 8 infantry and lets them climb over enemy walls.", role: "Transport" }));

// ---------- Generals ----------
function G(key: string, d: Partial<UnitDef> & Pick<UnitDef, "name" | "icon" | "hp" | "dmg" | "cost" | "speed">) {
  addU(
    U({
      key: "g_" + key,
      cls: "general",
      pop: 3,
      time: 45,
      age: 2,
      from: "generals_hall",
      cd: 1.1,
      armM: 5,
      armP: 6,
      radius: 0.5,
      vision: 9,
      general: key,
      desc: "",
      role: "General",
      ...d,
    } as any)
  );
}
G("citadel", { name: "The Citadel Defender", icon: "🏰", hp: 650, dmg: 16, armM: 9, armP: 11, speed: 1.6, cost: { food: 200, gold: 350, stone: 150 } });
G("fox", { name: "The Tactician / Fox of War", icon: "🦊", hp: 380, dmg: 15, armM: 3, armP: 4, speed: 3.1, radius: 0.46, cost: { food: 200, gold: 400 } });
G("strategist", { name: "The Grand Strategist", icon: "🧠", hp: 330, dmg: 12, armM: 3, armP: 5, speed: 2.0, cost: { food: 250, gold: 450 } });
G("ironclad", { name: "The Ironclad Vanguard", icon: "⚜️", hp: 800, dmg: 22, armM: 11, armP: 13, speed: 1.45, radius: 0.52, cost: { food: 250, gold: 450, stone: 100 } });
G("phalanx", { name: "The Phalanx Warden", icon: "🔰", hp: 600, dmg: 14, range: 0.9, armM: 7, armP: 12, speed: 1.5, bonus: { cavalry: 2.5 }, cost: { food: 200, wood: 150, gold: 300 } });
G("shadow", { name: "The Shadow Archer", icon: "🌑", hp: 290, dmg: 18, dtype: "pierce", range: 8.5, cd: 1.6, armM: 1, armP: 3, speed: 2.1, proj: "arrow", cost: { wood: 150, gold: 450 } });
G("architect", { name: "The Siege Architect", icon: "🔧", hp: 420, dmg: 14, armM: 4, armP: 6, speed: 1.7, cost: { wood: 250, gold: 350, stone: 150 } });
G("storm", { name: "The Storm Marshal", icon: "⚡", hp: 520, dmg: 20, armM: 5, armP: 7, speed: 2.8, radius: 0.52, cost: { food: 250, gold: 500 } });

export const GENERALS: GeneralDef[] = [
  {
    key: "citadel", unit: "g_citadel", name: "The Citadel Defender", title: "Warden of Walls", icon: "🏰", role: "Defensive Commander",
    desc: "A stalwart commander who turns every keep into an unbreakable fortress. His troops fight best near home.",
    compat: ["heavy_inf", "shield", "spearman"],
    aura: { r: 9, arm: 3, armP: 3, home: 1.15 },
    ability: { name: "Hold the Citadel", desc: "Allies in range take 35% less damage and gain +6 armour for 14s.", cd: 70, dur: 14, dr: 0.35, arm: 6, armP: 6 },
    perk: "+3 armour aura; +15% damage within 10 tiles of your own buildings.",
  },
  {
    key: "fox", unit: "g_fox", name: "The Tactician / Fox of War", title: "Master of the Flank", icon: "🦊", role: "Flanking Commander",
    desc: "Cunning mounted general. Fast units strike engaged enemies from the side for bonus damage.",
    compat: ["light_inf", "light_cav", "scout", "cavalry"],
    aura: { r: 10, speed: 1.12, dmg: 1.08, flank: 1.25 },
    ability: { name: "Feint & Flank", desc: "+35% speed and +25% damage for 10s.", cd: 55, dur: 10, speed: 1.35, dmg: 1.25 },
    perk: "+12% speed; +25% damage vs enemies already fighting someone else.",
  },
  {
    key: "strategist", unit: "g_strategist", name: "The Grand Strategist", title: "Mind of the Army", icon: "🧠", role: "Army Coordinator",
    desc: "Coordinates infantry, archers and medics. Army training is faster while he lives.",
    compat: ["light_inf", "heavy_inf", "archer", "crossbow", "medic"],
    aura: { r: 12, dmg: 1.08, arm: 1, armP: 1 },
    ability: { name: "Grand Plan", desc: "+30% attack speed, +10% damage and heals 15% HP for 12s.", cd: 65, dur: 12, rof: 1.3, dmg: 1.1, heal: 0.15 },
    perk: "Army units train 10% faster. Large 12-tile command radius.",
  },
  {
    key: "ironclad", unit: "g_ironclad", name: "The Ironclad Vanguard", title: "Wall of Steel", icon: "⚜️", role: "Heavy Assault",
    desc: "Leads the heaviest troops from the front. Plate armour aura makes heavy units almost immune to light damage.",
    compat: ["heavy_inf", "heavy_cav"],
    aura: { r: 8, arm: 4, armP: 4 },
    ability: { name: "Unstoppable Advance", desc: "+40% damage, +5 armour, +15% speed for 10s.", cd: 60, dur: 10, dmg: 1.4, arm: 5, armP: 5, speed: 1.15 },
    perk: "+4 melee/pierce armour aura for heavy units.",
  },
  {
    key: "phalanx", unit: "g_phalanx", name: "The Phalanx Warden", title: "Shield of the Realm", icon: "🔰", role: "Anti-Cavalry Commander",
    desc: "Master of spear and shield. Spearmen hit cavalry even harder and shield bearers hold the line.",
    compat: ["spearman", "shield"],
    aura: { r: 8, arm: 2, armP: 4, anti: 1.4 },
    ability: { name: "Raise the Phalanx", desc: "+10 pierce armour and +50% anti-cavalry damage for 12s.", cd: 65, dur: 12, armP: 10, anti: 1.5 },
    perk: "+40% anti-cavalry bonus damage; +4 pierce armour.",
  },
  {
    key: "shadow", unit: "g_shadow", name: "The Shadow Archer", title: "Ghost of the Wood", icon: "🌑", role: "Ranged Commander",
    desc: "A legendary marksman. Archers and crossbowmen shoot farther and strike from the shadows.",
    compat: ["archer", "crossbow", "scout"],
    aura: { r: 10, range: 1.5, dmg: 1.12 },
    ability: { name: "Veil of Night", desc: "Allies become hard to spot (enemies see them only within 2.5 tiles), +30% damage for 12s.", cd: 70, dur: 12, stealth: true, dmg: 1.3, range: 1 },
    perk: "+1.5 range and +12% damage for ranged units.",
  },
  {
    key: "architect", unit: "g_architect", name: "The Siege Architect", title: "Engineer of Ruin", icon: "🔧", role: "Siege Commander",
    desc: "Designs the engines of war. Siege units are cheaper, faster and hit harder. Bonuses never apply to buildings.",
    compat: ["catapult", "ram", "siege_tower"],
    aura: { r: 12, dmg: 1.2, speed: 1.15 },
    ability: { name: "Engineering Surge", desc: "Siege units repair 35% HP, +30% damage and +25% rate of fire for 14s.", cd: 70, dur: 14, dmg: 1.3, rof: 1.25, heal: 0.35 },
    perk: "Siege units cost 10% less. +20% damage, +15% speed.",
  },
  {
    key: "storm", unit: "g_storm", name: "The Storm Marshal", title: "Thunder Rider", icon: "⚡", role: "Cavalry Commander",
    desc: "Calls lightning upon the battlefield while leading the charge of the cavalry.",
    compat: ["light_cav", "cavalry", "heavy_cav"],
    aura: { r: 10, dmg: 1.1, speed: 1.08 },
    ability: { name: "Thunderstrike", desc: "Lightning strikes 6 nearest enemies for 90 damage and stuns them. +20% speed for 8s.", cd: 60, dur: 8, speed: 1.2, strike: 90 },
    perk: "+10% damage and +8% speed for cavalry.",
  },
];
export const GENERAL_BY_UNIT: Record<string, GeneralDef> = {};
GENERALS.forEach((g) => {
  GENERAL_BY_UNIT[g.unit] = g;
  UNITS[g.unit].desc = g.desc;
  UNITS[g.unit].role = g.role;
});

// ---------- Buildings ----------
export const BUILDINGS: Record<string, BuildingDef> = {};
function B(d: Partial<BuildingDef> & Pick<BuildingDef, "key" | "name" | "cat" | "icon" | "w" | "h" | "hp" | "cost" | "age" | "time" | "desc" | "height">) {
  BUILDINGS[d.key] = { armM: 6, armP: 60, armS: 0, req: [], vision: 6, ...d } as BuildingDef;
}
const ALL4: Partial<Record<Res, number>> = { food: 600, wood: 600, stone: 600, gold: 600 };
// Economy
B({ key: "town_center", name: "Town Center", cat: "economy", icon: "🏛️", w: 4, h: 4, hp: 2400, armM: 9, armP: 80, armS: 2, cost: { wood: 275, stone: 100 }, age: 0, time: 90, desc: "Heart of your settlement. Trains workers, stores everything, researches ages and fires arrows.", pop: 8, cap: ALL4, drop: ["food", "wood", "stone", "gold"], makes: ["worker"], vision: 11, garrison: 15, height: 62, atk: { dmg: 8, range: 8, cd: 2, arrows: 1, dtype: "pierce", proj: "arrow" } });
B({ key: "house", name: "House", cat: "economy", icon: "🏠", w: 2, h: 2, hp: 350, armM: 3, cost: { wood: 30 }, age: 0, time: 14, desc: "Raises your population limit by 5.", pop: 5, height: 30 });
B({ key: "farm", name: "Farm", cat: "economy", icon: "🌾", w: 3, h: 3, hp: 220, armM: 1, armP: 20, cost: { wood: 60 }, age: 0, time: 12, desc: "Endless food. Up to 3 workers. Deliver to Town Center or Mill.", cap: { food: 40 }, height: 8 });
B({ key: "warehouse", name: "Warehouse", cat: "economy", icon: "📦", w: 3, h: 3, hp: 800, cost: { wood: 100, stone: 40 }, age: 0, time: 28, desc: "Stores every resource (+500 capacity each). Drop-off for all resources.", cap: { food: 500, wood: 500, stone: 500, gold: 500 }, drop: ["food", "wood", "stone", "gold"], height: 38 });
B({ key: "lumber_mill", name: "Lumber Mill", cat: "economy", icon: "🪵", w: 3, h: 3, hp: 600, cost: { wood: 80 }, age: 0, time: 20, desc: "Wood drop-off (+500 wood capacity). Build within 5 tiles of a forest.", cap: { wood: 500 }, drop: ["wood"], near: "tree", height: 34 });
B({ key: "quarry", name: "Quarry", cat: "economy", icon: "⛏️", w: 3, h: 3, hp: 650, cost: { wood: 80, stone: 10 }, age: 0, time: 22, desc: "Stone drop-off (+500 stone capacity). Build within 5 tiles of stone.", cap: { stone: 500 }, drop: ["stone"], near: "rock", height: 30 });
B({ key: "gold_mine", name: "Gold Mine", cat: "economy", icon: "🪙", w: 3, h: 3, hp: 650, cost: { wood: 80, stone: 10 }, age: 0, time: 22, desc: "Gold drop-off (+500 gold capacity). Build within 5 tiles of gold.", cap: { gold: 500 }, drop: ["gold"], near: "gold", height: 30 });
B({ key: "mill", name: "Mill", cat: "economy", icon: "🌬️", w: 3, h: 3, hp: 600, cost: { wood: 100 }, age: 0, time: 22, desc: "Food drop-off (+500 food capacity). Place next to farms.", cap: { food: 500 }, drop: ["food"], height: 54 });
B({ key: "market", name: "Market", cat: "economy", icon: "⚖️", w: 4, h: 4, hp: 900, cost: { wood: 150, gold: 60 }, age: 1, time: 40, desc: "Trade resources for gold. Research guilds to reduce fees.", cap: { gold: 300 }, drop: ["gold"], height: 36 });
B({ key: "motivation_center", name: "Motivation Center", cat: "economy", icon: "🥁", w: 3, h: 3, hp: 700, cost: { wood: 130, gold: 80, food: 100 }, age: 1, time: 36, desc: "Workers within 10 tiles gather +20% faster. Hold a Festival for a map-wide boost.", aura: 10, height: 40 });
// Military
B({ key: "barracks", name: "Barracks", cat: "military", icon: "⚔️", w: 3, h: 3, hp: 1200, cost: { wood: 150, stone: 40 }, age: 0, time: 40, desc: "Trains infantry: Light, Heavy, Spearmen and Large Shield Bearers.", makes: ["light_inf", "spearman", "heavy_inf", "shield"], vision: 7, height: 42 });
B({ key: "archery_range", name: "Archery Range", cat: "military", icon: "🏹", w: 3, h: 3, hp: 1100, cost: { wood: 160 }, age: 1, req: ["barracks"], time: 38, desc: "Trains Archers and Crossbowmen.", makes: ["archer", "crossbow"], height: 36 });
B({ key: "stable", name: "Stable", cat: "military", icon: "🐎", w: 3, h: 3, hp: 1100, cost: { wood: 160, stone: 20 }, age: 1, req: ["barracks"], time: 38, desc: "Trains Scouts and all cavalry.", makes: ["scout", "light_cav", "cavalry", "heavy_cav"], height: 38 });
B({ key: "siege_workshop", name: "Siege Workshop", cat: "military", icon: "🏗️", w: 4, h: 4, hp: 1300, cost: { wood: 200, stone: 100, gold: 50 }, age: 2, req: ["blacksmith"], time: 55, desc: "Builds Catapults, Battering Rams and Siege Towers.", makes: ["ram", "catapult", "siege_tower"], height: 44 });
B({ key: "generals_hall", name: "Generals Hall", cat: "military", icon: "🎖️", w: 4, h: 4, hp: 1800, cost: { wood: 300, stone: 200, gold: 200 }, age: 2, req: ["barracks"], time: 70, desc: "Recruit the eight legendary generals. One of each.", makes: GENERALS.map((g) => g.unit), height: 56 });
// Defence
B({ key: "watchtower", name: "Watchtower", cat: "military", icon: "🗼", w: 2, h: 2, hp: 420, armP: 40, cost: { wood: 70, stone: 10 }, age: 0, time: 20, desc: "Cheap wooden lookout with a huge sight radius and a weak bow.", vision: 13, garrison: 3, height: 66, atk: { dmg: 5, range: 6, cd: 1.7, arrows: 1, dtype: "pierce", proj: "arrow" } });
B({ key: "guard_tower", name: "Guard Tower", cat: "military", icon: "🛡️", w: 2, h: 2, hp: 850, armP: 80, cost: { wood: 50, stone: 90 }, age: 1, time: 28, desc: "Sturdy stone tower. Reliable single-arrow defence.", vision: 8, garrison: 5, height: 70, atk: { dmg: 9, range: 7.5, cd: 1.5, arrows: 1, dtype: "pierce", proj: "arrow" } });
B({ key: "beacon_tower", name: "Beacon Tower", cat: "military", icon: "🔥", w: 2, h: 2, hp: 520, armP: 60, cost: { wood: 60, stone: 60, gold: 20 }, age: 1, time: 22, desc: "Lights a beacon when enemies come within 14 tiles. Raises the alarm and grants nearby troops +15% attack speed.", vision: 14, aura: 14, height: 76 });
B({ key: "archer_tower", name: "Archer Tower", cat: "military", icon: "🏹", w: 2, h: 2, hp: 1000, armP: 90, cost: { wood: 100, stone: 130 }, age: 2, req: ["barracks"], time: 36, desc: "Fires volleys of 3 arrows at long range.", vision: 9, garrison: 6, height: 74, atk: { dmg: 8, range: 9, cd: 1.9, arrows: 3, dtype: "pierce", proj: "arrow" } });
B({ key: "cannon_tower", name: "Cannon Tower", cat: "military", icon: "💣", w: 2, h: 2, hp: 1300, armP: 100, armS: 3, cost: { wood: 100, stone: 200, gold: 150 }, age: 3, req: ["university"], time: 48, desc: "Gunpowder artillery with splash damage. Excellent vs siege and massed troops.", vision: 9, garrison: 4, height: 62, atk: { dmg: 62, range: 10.5, cd: 5, arrows: 1, dtype: "siege", proj: "cannon", minRange: 2.5, splash: 1.3, bonus: { siege: 1.6 } } });
B({ key: "keep", name: "Keep", cat: "military", icon: "🏯", w: 3, h: 3, hp: 3200, armM: 12, armP: 110, armS: 4, cost: { wood: 200, stone: 350, gold: 100 }, age: 2, req: ["barracks"], time: 80, desc: "Mighty fortress. Fires 3 arrows, garrisons 10, and extends your reach.", pop: 6, vision: 10, garrison: 10, height: 78, atk: { dmg: 10, range: 9.5, cd: 1.7, arrows: 3, dtype: "pierce", proj: "arrow" } });
B({ key: "wall", name: "Wall", cat: "military", icon: "🧱", w: 1, h: 1, hp: 260, armM: 4, armP: 30, armS: 0, cost: { wood: 3 }, age: 0, time: 3, desc: "Wall segments. Drag to build lines; attach gates, slits, ballistae, walkways and boiling oil.", vision: 3, height: 22 });
// Science
B({ key: "blacksmith", name: "Blacksmith", cat: "science", icon: "⚒️", w: 3, h: 3, hp: 1000, cost: { wood: 150, stone: 50, gold: 30 }, age: 1, req: ["barracks"], time: 38, desc: "Forges weapon and armour upgrades.", height: 38 });
B({ key: "healing_center", name: "Healing Center", cat: "science", icon: "✚", w: 3, h: 3, hp: 900, cost: { wood: 140, stone: 80, gold: 50 }, age: 1, req: ["town_center"], time: 36, desc: "Trains Medics and heals nearby soldiers. Garrisoned units recover quickly.", makes: ["medic"], heal: 2.2, garrison: 10, aura: 7, height: 38 });
B({ key: "university", name: "University", cat: "science", icon: "🎓", w: 3, h: 3, hp: 1400, cost: { wood: 200, stone: 150, gold: 100 }, age: 1, req: ["blacksmith"], time: 55, desc: "Research masonry, wall upgrades, ballistics and architecture.", height: 52 });

export const CATEGORIES: { key: "economy" | "military" | "science"; name: string; icon: string }[] = [
  { key: "economy", name: "Economy", icon: "🌾" },
  { key: "military", name: "Military", icon: "⚔️" },
  { key: "science", name: "Science & Tech", icon: "📜" },
];

// ---------- Walls ----------
export const WALL_LEVELS = [
  { name: "Palisade", hp: 260, cost: { wood: 3 } as Cost, armM: 4, armP: 30, armS: 0, time: 3 },
  { name: "Stone Wall", hp: 820, cost: { stone: 5 } as Cost, armM: 10, armP: 80, armS: 3, time: 5 },
  { name: "Fortified Wall", hp: 1600, cost: { stone: 8 } as Cost, armM: 14, armP: 110, armS: 6, time: 7 },
];

export interface AttachDef {
  key: AttachKey;
  name: string;
  icon: string;
  cost: Cost;
  time: number;
  age: number;
  hpMul: number;
  desc: string;
  range: number;
  dmg: number;
  cd: number;
}
export const ATTACH: Record<AttachKey, AttachDef> = {
  gate: { key: "gate", name: "Gate", icon: "🚪", cost: { wood: 50, stone: 30 }, time: 10, age: 1, hpMul: 0.85, desc: "Friendly units pass automatically; enemies are blocked. Open / Close manually.", range: 0, dmg: 0, cd: 0 },
  slit: { key: "slit", name: "Arrow Slit", icon: "🎯", cost: { wood: 30, stone: 25 }, time: 8, age: 1, hpMul: 1, desc: "Fast, accurate arrow fire from behind the wall (range 7).", range: 7, dmg: 6, cd: 1.0 },
  ballista: { key: "ballista", name: "Wall Ballista", icon: "🏹", cost: { wood: 120, stone: 60, gold: 60 }, time: 18, age: 2, hpMul: 1, desc: "Piercing bolt, range 12. Double damage vs cavalry & siege.", range: 12, dmg: 52, cd: 4.2 },
  walkway: { key: "walkway", name: "Guard Walkway", icon: "🪜", cost: { wood: 40, stone: 30 }, time: 9, age: 1, hpMul: 1.1, desc: "Garrison 2 ranged units on the wall (+2 range, +15% damage). Boosts adjacent attachments.", range: 0, dmg: 0, cd: 0 },
  oil: { key: "oil", name: "Boiling Oil", icon: "🛢️", cost: { stone: 60, gold: 40, food: 40 }, time: 16, age: 2, hpMul: 1, desc: "Scalds enemies beside the wall: splash damage that ignores most armour, plus burning.", range: 2.6, dmg: 70, cd: 7.5 },
};

// ---------- Technologies ----------
export const TECHS: Record<string, TechDef> = {};
function T(d: TechDef) {
  TECHS[d.key] = d;
}
const gm = (res: Res, v: number) => (_g: any, t: any) => {
  t.mods.gather[res] += v;
};
T({ key: "age1", name: "Advance to Feudal Age", icon: "🏰", desc: "Unlocks Feudal buildings, units and technologies.", cost: { food: 400, gold: 100 }, time: 35, age: 0, at: "town_center", effect: (_g, t) => { t.age = Math.max(t.age, 1); } });
T({ key: "age2", name: "Advance to Castle Age", icon: "🏯", desc: "Unlocks Keep, Generals Hall, siege and crossbows.", cost: { food: 700, gold: 400, stone: 150 }, time: 50, age: 1, at: "town_center", req: ["age1"], reqB: ["blacksmith"], effect: (_g, t) => { t.age = Math.max(t.age, 2); } });
T({ key: "age3", name: "Advance to Imperial Age", icon: "👑", desc: "Unlocks Heavy Cavalry, Siege Towers and Cannon Towers.", cost: { food: 1100, gold: 900, stone: 400 }, time: 70, age: 2, at: "town_center", req: ["age2"], reqB: ["university"], effect: (_g, t) => { t.age = Math.max(t.age, 3); } });
T({ key: "wheelbarrow", name: "Wheelbarrow", icon: "🛒", desc: "Workers carry +5 and move 10% faster.", cost: { food: 120, wood: 60 }, time: 25, age: 0, at: "town_center", effect: (_g, t) => { t.mods.carry += 5; t.mods.workerSpeed += 0.1; } });
T({ key: "handcart", name: "Hand Cart", icon: "🛻", desc: "Workers carry +5 more and move 10% faster.", cost: { food: 250, wood: 150 }, time: 35, age: 1, at: "town_center", req: ["wheelbarrow"], effect: (_g, t) => { t.mods.carry += 5; t.mods.workerSpeed += 0.1; } });
T({ key: "town_watch", name: "Town Watch", icon: "👁️", desc: "+2 vision for every unit and building.", cost: { food: 100, gold: 20 }, time: 20, age: 0, at: "town_center", effect: (_g, t) => { t.mods.vision += 2; } });
T({ key: "axe1", name: "Iron Axes", icon: "🪓", desc: "+20% wood gathering.", cost: { food: 80, wood: 50 }, time: 22, age: 0, at: "lumber_mill", effect: gm("wood", 0.2) });
T({ key: "axe2", name: "Steel Axes", icon: "🪓", desc: "+25% wood gathering.", cost: { food: 180, wood: 120 }, time: 30, age: 1, at: "lumber_mill", req: ["axe1"], effect: gm("wood", 0.25) });
T({ key: "axe3", name: "Two-Man Saw", icon: "🪚", desc: "+30% wood gathering.", cost: { food: 300, wood: 200, gold: 80 }, time: 40, age: 2, at: "lumber_mill", req: ["axe2"], effect: gm("wood", 0.3) });
T({ key: "pick1", name: "Stone Picks", icon: "⛏️", desc: "+20% stone mining.", cost: { food: 80, wood: 60 }, time: 22, age: 0, at: "quarry", effect: gm("stone", 0.2) });
T({ key: "pick2", name: "Deep Quarrying", icon: "⛏️", desc: "+25% stone mining.", cost: { food: 200, wood: 150, gold: 40 }, time: 32, age: 1, at: "quarry", req: ["pick1"], effect: gm("stone", 0.25) });
T({ key: "gpick1", name: "Gold Picks", icon: "⛏️", desc: "+20% gold mining.", cost: { food: 80, wood: 60 }, time: 22, age: 0, at: "gold_mine", effect: gm("gold", 0.2) });
T({ key: "gpick2", name: "Shaft Mining", icon: "⛏️", desc: "+25% gold mining.", cost: { food: 200, wood: 150, gold: 40 }, time: 32, age: 1, at: "gold_mine", req: ["gpick1"], effect: gm("gold", 0.25) });
T({ key: "plow1", name: "Heavy Plow", icon: "🌾", desc: "+20% food gathering.", cost: { wood: 80, food: 60 }, time: 22, age: 0, at: "mill", effect: gm("food", 0.2) });
T({ key: "plow2", name: "Crop Rotation", icon: "🌾", desc: "+25% food gathering.", cost: { wood: 180, food: 120 }, time: 30, age: 1, at: "mill", req: ["plow1"], effect: gm("food", 0.25) });
T({ key: "plow3", name: "Irrigation", icon: "💧", desc: "+30% food gathering.", cost: { wood: 300, food: 200, gold: 60 }, time: 40, age: 2, at: "mill", req: ["plow2"], effect: gm("food", 0.3) });
T({ key: "storage1", name: "Expanded Storage", icon: "📦", desc: "+400 capacity for every resource.", cost: { wood: 150, stone: 60 }, time: 28, age: 0, at: "warehouse", effect: (_g, t) => { t.mods.storage += 400; } });
T({ key: "storage2", name: "Grand Granaries", icon: "🏚️", desc: "+700 capacity for every resource.", cost: { wood: 300, stone: 160, gold: 60 }, time: 40, age: 2, at: "warehouse", req: ["storage1"], effect: (_g, t) => { t.mods.storage += 700; } });
T({ key: "guilds1", name: "Merchant Guilds", icon: "💱", desc: "Market trade fee 30% → 20%.", cost: { gold: 150, wood: 100 }, time: 30, age: 1, at: "market", effect: (_g, t) => { t.mods.fee = Math.min(t.mods.fee, 0.2); } });
T({ key: "guilds2", name: "Royal Charter", icon: "📜", desc: "Market trade fee → 10%.", cost: { gold: 350, wood: 200 }, time: 40, age: 2, at: "market", req: ["guilds1"], effect: (_g, t) => { t.mods.fee = Math.min(t.mods.fee, 0.1); } });
T({ key: "songs", name: "Songs of Labour", icon: "🎶", desc: "Motivation aura +15% more worker speed.", cost: { food: 150, gold: 80 }, time: 30, age: 1, at: "motivation_center", effect: (_g, t) => { t.mods.auraGather += 0.15; } });
T({ key: "drums", name: "War Drums", icon: "🥁", desc: "All soldiers deal +6% damage.", cost: { food: 250, gold: 150 }, time: 40, age: 2, at: "motivation_center", effect: (_g, t) => { t.mods.morale += 0.06; } });
T({ key: "melee1", name: "Forged Blades", icon: "🗡️", desc: "+15% melee attack (infantry & cavalry).", cost: { food: 100, gold: 60 }, time: 28, age: 1, at: "blacksmith", effect: (_g, t) => { t.mods.meleeAtk += 0.15; } });
T({ key: "melee2", name: "Tempered Blades", icon: "🗡️", desc: "+15% melee attack.", cost: { food: 220, gold: 140 }, time: 36, age: 2, at: "blacksmith", req: ["melee1"], effect: (_g, t) => { t.mods.meleeAtk += 0.15; } });
T({ key: "melee3", name: "Damascus Steel", icon: "🗡️", desc: "+20% melee attack.", cost: { food: 400, gold: 280 }, time: 45, age: 3, at: "blacksmith", req: ["melee2"], effect: (_g, t) => { t.mods.meleeAtk += 0.2; } });
T({ key: "ranged1", name: "Fletching", icon: "🏹", desc: "+15% ranged attack.", cost: { food: 100, gold: 60 }, time: 28, age: 1, at: "blacksmith", effect: (_g, t) => { t.mods.rangedAtk += 0.15; } });
T({ key: "ranged2", name: "Bodkin Points", icon: "🏹", desc: "+15% ranged attack.", cost: { food: 220, gold: 140 }, time: 36, age: 2, at: "blacksmith", req: ["ranged1"], effect: (_g, t) => { t.mods.rangedAtk += 0.15; } });
T({ key: "ranged3", name: "Bracer", icon: "🏹", desc: "+20% ranged attack.", cost: { food: 400, gold: 280 }, time: 45, age: 3, at: "blacksmith", req: ["ranged2"], effect: (_g, t) => { t.mods.rangedAtk += 0.2; } });
T({ key: "iarm1", name: "Padded Armour", icon: "🧥", desc: "+1 melee & pierce armour for infantry and ranged.", cost: { food: 100, wood: 60 }, time: 28, age: 1, at: "blacksmith", effect: (_g, t) => { t.mods.infArm += 1; } });
T({ key: "iarm2", name: "Chain Mail", icon: "⛓️", desc: "+1.5 armour for infantry and ranged.", cost: { food: 220, gold: 100 }, time: 36, age: 2, at: "blacksmith", req: ["iarm1"], effect: (_g, t) => { t.mods.infArm += 1.5; } });
T({ key: "iarm3", name: "Plate Armour", icon: "🛡️", desc: "+2 armour for infantry and ranged.", cost: { food: 400, gold: 240 }, time: 45, age: 3, at: "blacksmith", req: ["iarm2"], effect: (_g, t) => { t.mods.infArm += 2; } });
T({ key: "carm1", name: "Horse Barding", icon: "🐴", desc: "+1.5 armour for cavalry.", cost: { food: 150, gold: 100 }, time: 30, age: 2, at: "blacksmith", effect: (_g, t) => { t.mods.cavArm += 1.5; } });
T({ key: "carm2", name: "Full Plate Barding", icon: "🐴", desc: "+2 armour for cavalry.", cost: { food: 350, gold: 250 }, time: 42, age: 3, at: "blacksmith", req: ["carm1"], effect: (_g, t) => { t.mods.cavArm += 2; } });
T({ key: "drill", name: "Military Drill", icon: "🥾", desc: "Infantry train 25% faster.", cost: { food: 150, wood: 80 }, time: 28, age: 1, at: "barracks", effect: (_g, t) => { t.mods.infTrain *= 0.75; } });
T({ key: "phalanx_drill", name: "Phalanx Drill", icon: "🔱", desc: "Spearmen gain +2 melee & pierce armour.", cost: { food: 200, wood: 120 }, time: 30, age: 2, at: "barracks", effect: (_g, t) => { t.mods.spearArm += 2; } });
T({ key: "bodkin", name: "Long Draw", icon: "🏹", desc: "+1 range for archers & crossbowmen.", cost: { food: 150, gold: 100 }, time: 30, age: 1, at: "archery_range", effect: (_g, t) => { t.mods.rangeBonus += 1; } });
T({ key: "arbalest", name: "Arbalest Winches", icon: "🎯", desc: "+0.7 range and +10% ranged attack.", cost: { food: 300, gold: 220 }, time: 40, age: 3, at: "archery_range", req: ["bodkin"], effect: (_g, t) => { t.mods.rangeBonus += 0.7; t.mods.rangedAtk += 0.1; } });
T({ key: "husbandry", name: "Husbandry", icon: "🐎", desc: "Cavalry move 10% faster.", cost: { food: 150, gold: 50 }, time: 28, age: 1, at: "stable", effect: (_g, t) => { t.mods.cavSpeed += 0.1; } });
T({ key: "bloodlines", name: "Bloodlines", icon: "🧬", desc: "+20% cavalry health.", cost: { food: 250, gold: 120 }, time: 36, age: 2, at: "stable", effect: (g, t) => { g.scaleHp(t.id, (u: any) => UNITS[u.type].cls === "cavalry", 1.2); } });
T({ key: "siege_eng", name: "Siege Engineers", icon: "⚙️", desc: "+20% siege damage, +1 catapult range.", cost: { wood: 200, gold: 150 }, time: 40, age: 2, at: "siege_workshop", effect: (_g, t) => { t.mods.siegeAtk += 0.2; t.mods.siegeRange += 1; } });
T({ key: "bombard", name: "Bombard Powder", icon: "💥", desc: "+25% siege damage.", cost: { wood: 300, gold: 300 }, time: 50, age: 3, at: "siege_workshop", req: ["siege_eng"], effect: (_g, t) => { t.mods.siegeAtk += 0.25; } });
T({ key: "masonry", name: "Masonry", icon: "🧱", desc: "+20% health for all buildings.", cost: { wood: 150, stone: 100 }, time: 35, age: 1, at: "university", effect: (g, t) => { t.mods.bldHp += 0.2; g.recalcBuildings(t.id); } });
T({ key: "stonewall", name: "Stone Walls", icon: "🏗️", desc: "Walls become Stone Walls (HP ×3, new walls cost stone). Existing walls upgrade automatically.", cost: { wood: 100, stone: 200 }, time: 40, age: 1, at: "university", req: ["masonry"], effect: (g, t) => { t.mods.wallLevel = Math.max(t.mods.wallLevel, 1); g.upgradeWalls(t.id); } });
T({ key: "fortify", name: "Fortified Walls", icon: "🏰", desc: "Walls become Fortified (HP ×6, heavy armour).", cost: { stone: 400, gold: 150 }, time: 55, age: 2, at: "university", req: ["stonewall"], effect: (g, t) => { t.mods.wallLevel = Math.max(t.mods.wallLevel, 2); g.upgradeWalls(t.id); } });
T({ key: "murder", name: "Murder Holes", icon: "☠️", desc: "+30% damage for wall attachments and towers.", cost: { stone: 200, gold: 150 }, time: 40, age: 2, at: "university", req: ["stonewall"], effect: (_g, t) => { t.mods.attachDmg += 0.3; } });
T({ key: "ballistics", name: "Ballistics", icon: "📐", desc: "+0.7 range for ranged units; projectiles are more accurate.", cost: { food: 300, gold: 250 }, time: 40, age: 2, at: "university", effect: (_g, t) => { t.mods.rangeBonus += 0.7; } });
T({ key: "architecture", name: "Architecture", icon: "📏", desc: "Construction speed +30%.", cost: { wood: 250, stone: 150 }, time: 40, age: 2, at: "university", effect: (_g, t) => { t.mods.buildSpeed += 0.3; } });
T({ key: "chemistry", name: "Chemistry", icon: "⚗️", desc: "+10% ranged and siege attack. Gunpowder.", cost: { food: 400, gold: 350 }, time: 50, age: 3, at: "university", req: ["ballistics"], effect: (_g, t) => { t.mods.rangedAtk += 0.1; t.mods.siegeAtk += 0.1; } });
T({ key: "herbs", name: "Herbal Medicine", icon: "🌿", desc: "Medics heal 40% more.", cost: { food: 150, gold: 80 }, time: 28, age: 1, at: "healing_center", effect: (_g, t) => { t.mods.healMult += 0.4; } });
T({ key: "field_med", name: "Field Surgery", icon: "🩹", desc: "All units slowly regenerate health when out of combat.", cost: { food: 250, gold: 150 }, time: 36, age: 2, at: "healing_center", req: ["herbs"], effect: (_g, t) => { t.mods.regen += 0.6; } });
T({ key: "command", name: "Chain of Command", icon: "📯", desc: "+3 tiles to every general's aura.", cost: { food: 250, gold: 250 }, time: 36, age: 2, at: "generals_hall", effect: (_g, t) => { t.mods.genRadius += 3; } });
T({ key: "tactics", name: "Battle Tactics", icon: "📘", desc: "General abilities recharge 25% faster.", cost: { food: 300, gold: 300 }, time: 40, age: 2, at: "generals_hall", effect: (_g, t) => { t.mods.genCd *= 0.75; } });

export function techsAt(b: string): TechDef[] {
  return Object.values(TECHS).filter((t) => t.at === b);
}

// Building upgrade (level) data ------------------------------------------------
export const MAX_LEVEL = 3;
export function upgradeCost(key: string, level: number): Cost {
  const d = BUILDINGS[key];
  const out: Cost = {};
  for (const r of Object.keys(d.cost) as Res[]) out[r] = Math.round((d.cost[r] || 0) * (0.8 + level * 0.6));
  if (!out.gold) out.gold = 40 * level;
  return out;
}
export function upgradeAge(level: number) {
  return level; // level 1->2 needs Feudal, 2->3 needs Castle
}
export function upgradeBlurb(key: string): string {
  const d = BUILDINGS[key];
  if (d.atk) return "+35% HP, +25% damage, +1 arrow every 2 levels";
  if (key === "house") return "+35% HP, +2 population";
  if (key === "farm") return "+35% HP, +30% food yield";
  if (key === "wall") return "";
  if (d.cap) return "+35% HP, +25% storage capacity";
  if (d.makes) return "+35% HP, +20% production speed";
  return "+35% HP, stronger effects";
}

export const COLORS = {
  team: ["#3a7bd5", "#c0392b"],
  teamDark: ["#22508f", "#7d241b"],
  teamLight: ["#7fb2f0", "#ee8a7e"],
};
