import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let vite;
let Game;
let completeBuilding;
let updateUnit;
let Controller;
let TECHS;

before(async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "rts-regression-vite-"));
  vite = await createServer({
    configFile: new URL("../vite.config.ts", import.meta.url).pathname,
    root: new URL("..", import.meta.url).pathname,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
    cacheDir,
  });
  ({ Game } = await vite.ssrLoadModule("/src/game/game.ts"));
  ({ completeBuilding, updateUnit } = await vite.ssrLoadModule("/src/game/units.ts"));
  ({ Controller } = await vite.ssrLoadModule("/src/game/controller.ts"));
  ({ TECHS } = await vite.ssrLoadModule("/src/game/data.ts"));
});

after(async () => {
  await vite?.close();
});

function makeGame() {
  const game = new Game(12345, "easy");
  game.ai = [];
  return game;
}

test("construction progress and completion do not restore combat damage", () => {
  const game = makeGame();
  const building = game.addBuilding("house", 0, 10, 10, false);
  building.progress = 0.8;
  building.hp = building.maxHp * 0.27;

  game.updateBuilding(building, 0.1);
  assert.equal(building.hp, building.maxHp * 0.27);

  completeBuilding(game, building);
  assert.equal(building.done, true);
  assert.equal(building.progress, 1);
  assert.equal(building.hp, building.maxHp * 0.27);
});

test("building-level training speed is applied once when queue time is calculated", () => {
  const game = makeGame();
  const building = game.addBuilding("barracks", 0, 12, 12, true);
  building.level = 2;
  const expected = game.teams[0].mods.trainMult * game.teams[0].mods.infTrain * 17 / 1.2;
  assert.equal(game.trainTime(0, building, "spearman"), expected);

  const item = { kind: "unit", key: "spearman", t: 10, total: 10, paidCost: {} };
  building.queue.push(item);
  game.updateBuilding(building, 1);
  assert.equal(item.t, 9);
});

test("unit queue cancellation refunds the originally paid cost after modifiers change", () => {
  const game = makeGame();
  const team = game.teams[0];
  team.age = 2;
  game.addBuilding("house", 0, 12, 12, true);
  game.addBuilding("house", 0, 14, 12, true);
  const workshop = game.addBuilding("siege_workshop", 0, 20, 20, true);
  const before = { ...team.res };

  assert.equal(game.queueUnit(workshop.id, "ram"), null);
  const queueItem = workshop.queue[0];
  assert.deepEqual(queueItem.paidCost, { wood: 170, gold: 60 });

  // The architect discount becomes active only after payment.
  team.generals.architect = game.units.find((unit) => unit.team === 0).id;
  assert.deepEqual(game.unitCost(0, "ram"), { wood: 153, gold: 54 });
  game.cancelQueue(workshop.id, 0);
  assert.equal(team.res.wood, before.wood);
  assert.equal(team.res.gold, before.gold);
});

test("technology queue cancellation refunds its cost snapshot", () => {
  const game = makeGame();
  const team = game.teams[0];
  team.age = 1;
  const blacksmith = game.addBuilding("blacksmith", 0, 20, 20, true);
  const before = { ...team.res };
  const originalCost = TECHS.melee1.cost;

  try {
    assert.equal(game.queueTech(blacksmith.id, "melee1"), null);
    assert.deepEqual(blacksmith.queue[0].paidCost, { food: 100, gold: 60 });
    TECHS.melee1.cost = { food: 999 };
    game.cancelQueue(blacksmith.id, 0);
    assert.equal(team.res.food, before.food);
    assert.equal(team.res.gold, before.gold);
  } finally {
    TECHS.melee1.cost = originalCost;
  }
});

test("building demolition refunds the placement cost snapshot, not current wall cost", () => {
  const game = makeGame();
  const team = game.teams[0];
  const before = { ...team.res };
  const canPlace = game.canPlace;
  try {
    game.canPlace = () => null;
    const placed = game.placeBuilding(0, "wall", 20, 20, []);
    assert.ok(placed.b);
    assert.deepEqual(placed.b.paidCost, { wood: 3 });
    team.mods.wallLevel = 1;
    game.demolish(0, placed.b.id);
    assert.equal(team.res.wood, before.wood - 1); // 80% of the original 3 wood, rounded down.
    assert.equal(team.res.stone, before.stone);
  } finally {
    game.canPlace = canPlace;
  }
});

test("attack order stops at the last-known position instead of following a hidden target", () => {
  const game = makeGame();
  const attacker = game.addUnit("light_inf", 0, 30.5, 30.5);
  const target = game.addUnit("worker", 1, 31.5, 30.5);
  game.vis[0][game.idx(target.x, target.y)] = 2;
  game.orderAttack([attacker.id], target.id);
  assert.deepEqual(
    [attacker.order.lastKnownX, attacker.order.lastKnownY],
    [target.x, target.y],
  );

  target.x = 70.5;
  target.y = 70.5;
  game.vis[0][game.idx(target.x, target.y)] = 0;
  updateUnit(game, attacker, 0.016);

  assert.equal(attacker.order.t, "attack");
  assert.deepEqual([attacker.dest?.x, attacker.dest?.y], [31.5, 30.5]);
  assert.notDeepEqual([attacker.dest?.x, attacker.dest?.y], [target.x, target.y]);
});

test("attack order does not pursue a garrisoned or stealthed target", () => {
  for (const invalidation of ["inside", "stealth"]) {
    const game = makeGame();
    const attacker = game.addUnit("light_inf", 0, 30.5, 30.5);
    const target = game.addUnit("worker", 1, 31.5, 30.5);
    game.vis[0][game.idx(target.x, target.y)] = 2;
    game.orderAttack([attacker.id], target.id);
    if (invalidation === "inside") target.inside = 999;
    else {
      target.stealthUntil = game.time + 10;
      target.x = 40.5;
      target.y = 30.5;
    }

    updateUnit(game, attacker, 0.016);
    if (invalidation === "inside") {
      assert.equal(attacker.order.t, "idle", "garrisoned target should no longer be chased");
      assert.equal(attacker.dest, null);
    } else {
      assert.equal(attacker.order.t, "attack", "a hidden target order may travel to last-known position");
      assert.notDeepEqual([attacker.dest?.x, attacker.dest?.y], [target.x, target.y]);
    }
  }
});

test("victory resolves simultaneous objective destruction as a draw", () => {
  const game = makeGame();
  for (const building of game.buildings) {
    if (building.type === "town_center" || building.type === "keep") building.dead = true;
  }
  game.update(0);
  assert.equal(game.winner, 2);
  assert.equal(game.teams[0].defeated, true);
  assert.equal(game.teams[1].defeated, true);
});

test("unfinished Town Centers and Keeps do not count as surviving objectives", () => {
  const game = makeGame();
  const playerTownCenter = game.buildings.find((building) => building.team === 0 && building.type === "town_center");
  assert.ok(playerTownCenter);
  playerTownCenter.dead = true;
  game.addBuilding("keep", 0, 20, 20, false);

  game.update(0);
  assert.equal(game.winner, 1);
});

test("pointer cancellation clears interaction previews without issuing commands", () => {
  const originalWindow = globalThis.window;
  globalThis.window = { innerWidth: 500 };
  const controller = new Controller({ map: { bases: [{ x: 10, y: 10 }] }, height: () => 0 }, { W: 800, H: 600 });
  globalThis.window = originalWindow;
  let notifications = 0;
  controller.ptrs = new Map([[7, { x: 1, y: 1, sx: 1, sy: 1, type: "touch", button: 0, t: 0 }]]);
  controller.gesture = "ghost";
  controller.moved = true;
  controller.pinchDist = 4;
  controller.wallStart = { x: 5, y: 5 };
  controller.view = { ghost: { key: "house" }, box: { x0: 0, y0: 0, x1: 1, y1: 1 } };
  controller.ghostErr = "blocked";
  controller.wallInfo = { n: 1, cost: {} };
  controller.notify = () => { notifications++; };
  controller.tap = () => assert.fail("pointercancel must not become a tap");
  controller.confirmPlace = () => assert.fail("pointercancel must not confirm placement");

  controller.onCancel({ pointerId: 7 });

  assert.equal(controller.ptrs.size, 0);
  assert.equal(controller.gesture, "none");
  assert.equal(controller.moved, false);
  assert.equal(controller.pinchDist, 0);
  assert.equal(controller.wallStart, null);
  assert.equal(controller.view.ghost, null);
  assert.equal(controller.view.box, null);
  assert.equal(controller.ghostErr, null);
  assert.equal(controller.wallInfo, null);
  assert.equal(notifications, 1);
});
