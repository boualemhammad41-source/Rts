import { ATTACH, BUILDINGS, UNITS } from "./data";
import { Game } from "./game";
import { Renderer } from "./render";
import type { ViewState } from "./render";
import { sfx } from "./sfx";
import { isDoubleTap } from "./input";
import type { AttachKey } from "./types";

export type Mode =
  | null
  | { t: "place"; key: string }
  | { t: "amove" }
  | { t: "patrol" }
  | { t: "defend" }
  | { t: "protect" }
  | { t: "rally" }
  | { t: "garrison" }
  | { t: "enter" }
  | { t: "repair" };

export interface Toast { id: number; text: string; color: string; t: number }

interface Ptr { x: number; y: number; sx: number; sy: number; type: string; button: number; t: number }

export class Controller {
  g: Game;
  r: Renderer;
  view: ViewState;
  sel: number[] = [];
  inspect = 0;
  mode: Mode = null;
  dragSelect = false;
  paused = false;
  speed = 1;
  muted = false;
  toasts: Toast[] = [];
  listeners = new Set<() => void>();
  ptrs = new Map<number, Ptr>();
  gesture = "none";
  moved = false;
  pinchDist = 0;
  lastTap: { t: number; type: string; prev: number[]; id: number } | null = null;
  wallStart: { x: number; y: number } | null = null;
  keys = new Set<string>();
  acc = 0;
  lastEv = 0;
  buildMenu = false;
  panel = "";
  idleIdx = 0;
  canvas: HTMLCanvasElement | null = null;
  lastNotify = 0;
  shiftHeld = false;

  constructor(g: Game, r: Renderer) {
    this.g = g;
    this.r = r;
    const b = g.map.bases[0];
    const small = window.innerWidth < 720;
    this.view = { cx: 0, cy: 0, zoom: small ? 0.72 : 0.9, sel: new Set(), ghost: null, box: null, markers: [], hover: 0, pickMode: null };
    this.focus(b.x, b.y);
  }

  // ------------------------------------------------ plumbing
  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  notify() { this.lastNotify = performance.now(); this.listeners.forEach((f) => f()); }
  toast(text: string, color = "#fff") {
    this.toasts.push({ id: Math.random(), text, color, t: performance.now() });
    if (this.toasts.length > 5) this.toasts.shift();
    this.notify();
  }
  err(text: string) { this.toast(text, "#ff8f6b"); sfx.play("error"); }
  focus(x: number, y: number) {
    this.view.cx = (x - y) * 32;
    this.view.cy = (x + y) * 16 - this.g.height(x, y);
  }
  clampCam() {
    const N = this.g.N, v = this.view;
    v.cx = Math.max(-N * 32 - 100, Math.min(N * 32 + 100, v.cx));
    v.cy = Math.max(-80, Math.min(N * 32 + 80, v.cy));
  }

  // ------------------------------------------------ main loop
  frame(dtReal: number, t: number) {
    const dt = Math.min(0.1, dtReal);
    // keyboard pan
    const sp = 700 / this.view.zoom * dt;
    if (this.keys.has("a") || this.keys.has("arrowleft")) this.view.cx -= sp;
    if (this.keys.has("d") || this.keys.has("arrowright")) this.view.cx += sp;
    if (this.keys.has("w") || this.keys.has("arrowup")) this.view.cy -= sp;
    if (this.keys.has("s") || this.keys.has("arrowdown")) this.view.cy += sp;
    this.clampCam();
    if (!this.paused && this.g.winner < 0) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= 0.05 && n < 8) { this.g.update(0.05); this.acc -= 0.05; n++; }
      if (this.acc > 0.4) this.acc = 0;
    }
    // sync events -> toasts
    for (const e of this.g.events) {
      if (e.id > this.lastEv) {
        this.lastEv = e.id;
        if (e.team === 0) this.toasts.push({ id: e.id, text: e.text, color: e.color, t: performance.now() });
      }
    }
    if (this.toasts.length > 5) this.toasts.splice(0, this.toasts.length - 5);
    const now = performance.now();
    this.toasts = this.toasts.filter((x) => now - x.t < 5000);
    // drop dead selection
    if (this.sel.length) {
      const alive = this.sel.filter((id) => { const e = this.g.get(id); return e && !(e as any).dead; });
      if (alive.length !== this.sel.length) { this.sel = alive; this.syncSel(); }
    }
    this.view.markers = this.view.markers.filter((m) => now - m.t < 700);
    const c = this.r.toTile(this.view, this.r.W / 2, this.r.H / 2);
    sfx.listener = c;
    this.r.render(this.view, t);
    if (now - this.lastNotify > 160) this.notify();
  }

  // ------------------------------------------------ selection
  syncSel() {
    this.view.sel = new Set(this.sel);
    this.notify();
  }
  select(ids: number[], additive = false) {
    this.inspect = 0;
    const set = additive ? [...new Set([...this.sel, ...ids])] : ids;
    // mixed building / unit selections are not allowed
    const units = set.filter((id) => this.g.get(id)?.kind === "unit");
    const blds = set.filter((id) => this.g.get(id)?.kind === "building");
    if (units.length) this.sel = units;
    else if (blds.length) {
      const walls = blds.filter((id) => (this.g.get(id) as any).type === "wall");
      this.sel = walls.length === blds.length ? blds : [blds[0]];
    } else this.sel = [];
    this.mode = null;
    this.view.ghost = null;
    this.syncSel();
    if (this.sel.length) sfx.play("select");
  }
  clear() {
    this.sel = [];
    this.inspect = 0;
    this.mode = null;
    this.view.ghost = null;
    this.syncSel();
  }
  selKind(): "none" | "units" | "building" | "walls" {
    if (!this.sel.length) return "none";
    const e = this.g.get(this.sel[0]);
    if (!e) return "none";
    if (e.kind === "unit") return "units";
    if (e.kind === "building") return e.type === "wall" ? "walls" : "building";
    return "none";
  }
  selUnits() { return this.sel.map((id) => this.g.unit(id)).filter((u): u is NonNullable<typeof u> => !!u); }
  selBuildings() { return this.sel.map((id) => this.g.building(id)).filter((b): b is NonNullable<typeof b> => !!b); }
  visibleOfType(type: string) {
    return this.r.unitsInRect(this.view, 0, 0, this.r.W, this.r.H, 0).filter((u) => u.type === type).map((u) => u.id);
  }
  selectIdleWorker() {
    const idle = this.g.units.filter((u) => u.team === 0 && !u.dead && u.type === "worker" && u.order.t === "idle" && !u.inside);
    if (!idle.length) { this.toast("No idle workers", "#ffd86b"); return; }
    this.idleIdx = (this.idleIdx + 1) % idle.length;
    const u = idle[this.idleIdx];
    this.select([u.id]);
    this.focus(u.x, u.y);
  }
  selectArmy() {
    const ids = this.g.units.filter((u) => u.team === 0 && !u.dead && !u.inside && UNITS[u.type].cls !== "worker").map((u) => u.id);
    if (!ids.length) { this.toast("You have no army yet", "#ffd86b"); return; }
    this.select(ids);
  }
  selectType(type: string) {
    this.select(this.selUnits().filter((u) => u.type === type).map((u) => u.id));
  }

  // ------------------------------------------------ placement
  startPlace(key: string) {
    const err = this.g.canPlace(0, key, 1, 1);
    void err;
    const d = BUILDINGS[key];
    const t = this.g.teams[0];
    if (t.age < d.age) { this.err(`Requires ${["Settlement", "Feudal", "Castle", "Imperial"][d.age]} Age`); return; }
    for (const r of d.req) if (!this.g.hasBuilding(0, r)) { this.err(`Requires ${BUILDINGS[r].name}`); return; }
    this.mode = { t: "place", key };
    this.buildMenu = false;
    const c = this.r.toTile(this.view, this.r.W / 2, this.r.H / 2);
    this.setGhost(c.x, c.y);
    sfx.play("click");
    this.notify();
  }
  ghostAt(tx: number, ty: number, key: string) {
    const d = BUILDINGS[key];
    return { x: Math.floor(tx - d.w / 2 + 0.5), y: Math.floor(ty - d.h / 2 + 0.5) };
  }
  setGhost(tx: number, ty: number) {
    if (!this.mode || this.mode.t !== "place") return;
    const key = this.mode.key;
    const p = this.ghostAt(tx, ty, key);
    const ok = this.g.canPlace(0, key, p.x, p.y) === null;
    this.view.ghost = { key, x: p.x, y: p.y, ok };
    this.ghostErr = this.g.canPlace(0, key, p.x, p.y);
    this.notify();
  }
  ghostErr: string | null = null;
  builders() {
    const ws = this.selUnits().filter((u) => UNITS[u.type].cls === "worker").map((u) => u.id);
    return ws;
  }
  confirmPlace() {
    const gh = this.view.ghost;
    if (!this.mode || this.mode.t !== "place" || !gh) return;
    let ws = this.builders();
    if (!ws.length) {
      const w = this.g.nearestWorker(0, gh.x, gh.y);
      if (w) ws = [w.id];
      else { this.err("You have no workers!"); return; }
    }
    if (gh.key === "wall" && gh.tiles) {
      const tiles = gh.tiles.filter((t) => t.ok).map((t) => ({ x: t.x, y: t.y }));
      if (!tiles.length) { this.err(this.ghostErr || "Cannot build here"); return; }
      const r = this.g.placeWalls(0, tiles, ws);
      if (r.placed) { sfx.play("placed"); this.view.markers.push({ x: tiles[0].x + 0.5, y: tiles[0].y + 0.5, t: performance.now(), kind: "build" }); }
      if (r.err && r.placed < tiles.length) this.err(r.err);
      gh.tiles = undefined;
      this.notify();
      return;
    }
    const r = this.g.placeBuilding(0, gh.key, gh.x, gh.y, ws);
    if (r.err) { this.err(r.err); return; }
    this.view.markers.push({ x: gh.x + BUILDINGS[gh.key].w / 2, y: gh.y + BUILDINGS[gh.key].h / 2, t: performance.now(), kind: "build" });
    if (!this.shiftHeld) { this.mode = null; this.view.ghost = null; }
    else this.setGhost(gh.x + BUILDINGS[gh.key].w / 2, gh.y + BUILDINGS[gh.key].h / 2);
    this.notify();
  }
  cancelMode() {
    this.mode = null;
    this.view.ghost = null;
    this.notify();
  }
  wallLine(a: { x: number; y: number }, b: { x: number; y: number }) {
    const tiles: { x: number; y: number }[] = [];
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) >= Math.abs(dy)) for (let i = 0; i <= Math.abs(dx); i++) tiles.push({ x: a.x + Math.sign(dx) * i, y: a.y });
    else for (let i = 0; i <= Math.abs(dy); i++) tiles.push({ x: a.x, y: a.y + Math.sign(dy) * i });
    return tiles;
  }

  // ------------------------------------------------ commands
  marker(x: number, y: number, kind: string) { this.view.markers.push({ x, y, t: performance.now(), kind }); }
  cmdStop() { this.g.orderStop(this.sel); sfx.play("click"); this.notify(); }
  cmdHold() { this.g.orderHold(this.sel); this.toast("Holding position", "#9fd4ff"); sfx.play("click"); }
  setMode(m: Mode) { this.mode = m; this.view.ghost = null; this.buildMenu = false; sfx.play("click"); this.notify(); }
  issueGround(x: number, y: number, amove = false) {
    const us = this.selUnits();
    if (!us.length) return;
    const n = this.g.orderMove(this.sel, x, y, amove);
    if (n) { this.marker(x, y, amove ? "attack" : "move"); sfx.play(amove ? "attackcmd" : "move"); }
  }
  applyMode(hit: { kind: string; id: number } | null, tile: { x: number; y: number }) {
    const m = this.mode!;
    const g = this.g;
    switch (m.t) {
      case "amove": this.issueGround(tile.x, tile.y, true); this.mode = null; break;
      case "patrol": g.orderPatrol(this.sel, tile.x, tile.y); this.marker(tile.x, tile.y, "move"); this.toast("Patrolling", "#9fd4ff"); this.mode = null; break;
      case "defend": g.orderDefend(this.sel, tile.x, tile.y); this.marker(tile.x, tile.y, "move"); this.toast("Defending this position (units won't chase far)", "#9fd4ff"); this.mode = null; break;
      case "protect": {
        const b = hit && hit.kind === "building" ? g.building(hit.id) : undefined;
        if (b && b.team === 0) { g.orderProtect(this.sel, b.id); this.marker(g.cx(b), g.cy(b), "build"); this.toast(`Protecting ${BUILDINGS[b.type].name}`, "#9fd4ff"); this.mode = null; }
        else this.err("Tap one of your buildings");
        break;
      }
      case "garrison": {
        const b = hit && hit.kind === "building" ? g.building(hit.id) : undefined;
        if (b && b.team === 0) { g.orderGarrison(this.sel, b.id); this.mode = null; sfx.play("move"); }
        else this.err("Tap one of your buildings");
        break;
      }
      case "enter": {
        const u = hit && hit.kind === "unit" ? g.unit(hit.id) : undefined;
        if (u && u.team === 0 && u.type === "siege_tower") { g.orderEnter(this.sel, u.id); this.mode = null; sfx.play("move"); }
        else this.err("Tap one of your Siege Towers");
        break;
      }
      case "repair": {
        const b = hit && hit.kind === "building" ? g.building(hit.id) : undefined;
        if (b && b.team === 0) { g.orderRepair(this.sel, b.id); this.mode = null; sfx.play("move"); } else this.err("Tap a damaged building");
        break;
      }
      case "rally": {
        const b = this.selBuildings()[0];
        if (!b) break;
        if (hit && hit.kind === "node") { const n = g.node(hit.id)!; g.setRally(b.id, n.x + 0.5, n.y + 0.5, n.id); }
        else if (hit && hit.kind === "building" && g.building(hit.id)?.type === "farm" && g.building(hit.id)?.team === 0) { const f = g.building(hit.id)!; g.setRally(b.id, g.cx(f), g.cy(f), f.id); }
        else g.setRally(b.id, tile.x, tile.y, 0);
        this.marker(tile.x, tile.y, "build");
        this.toast("Rally point set", "#ffd86b");
        this.mode = null;
        break;
      }
    }
    this.notify();
  }

  // ------------------------------------------------ pointer input
  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancel);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
  }
  detach() {
    const c = this.canvas;
    if (!c) return;
    c.removeEventListener("pointerdown", this.onDown);
    c.removeEventListener("pointermove", this.onMove);
    c.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointercancel", this.onCancel);
    c.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
  }
  private pos(e: PointerEvent) {
    const rc = this.canvas!.getBoundingClientRect();
    return { x: e.clientX - rc.left, y: e.clientY - rc.top };
  }
  onDown = (e: PointerEvent) => {
    sfx.init();
    const p = this.pos(e);
    this.canvas!.setPointerCapture(e.pointerId);
    this.ptrs.set(e.pointerId, { x: p.x, y: p.y, sx: p.x, sy: p.y, type: e.pointerType, button: e.button, t: performance.now() });
    this.shiftHeld = e.shiftKey;
    if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.gesture = "pinch";
      this.view.box = null;
      return;
    }
    this.moved = false;
    if (e.pointerType === "mouse" && e.button === 2) { this.gesture = "right"; return; }
    if (e.pointerType === "mouse" && e.button === 1) { this.gesture = "pan"; return; }
    if (this.mode && this.mode.t === "place") {
      const tile = this.r.toTile(this.view, p.x, p.y);
      if (this.mode.key === "wall") {
        this.gesture = "wall";
        this.wallStart = { x: Math.floor(tile.x), y: Math.floor(tile.y) };
        this.updateWall(tile);
      } else { this.gesture = "ghost"; this.setGhost(tile.x, tile.y); }
      return;
    }
    // drag-select toggle (or Shift on desktop) switches one-finger drag from "pan" to "box select"
    this.gesture = !this.mode && (this.dragSelect || (e.pointerType === "mouse" && e.shiftKey)) ? "box" : "pan";
  };
  updateWall(tile: { x: number; y: number }) {
    if (!this.wallStart || !this.view.ghost) return;
    const end = { x: Math.floor(tile.x), y: Math.floor(tile.y) };
    const tiles = this.wallLine(this.wallStart, end).map((t) => ({ x: t.x, y: t.y, ok: this.g.canPlace(0, "wall", t.x, t.y) === null }));
    this.view.ghost.tiles = tiles;
    this.view.ghost.x = this.wallStart.x;
    this.view.ghost.y = this.wallStart.y;
    this.view.ghost.ok = tiles.some((t) => t.ok);
    this.ghostErr = tiles.every((t) => !t.ok) ? this.g.canPlace(0, "wall", tiles[0].x, tiles[0].y) : null;
    const cost = this.g.costOf(0, "wall");
    const n = tiles.filter((t) => t.ok).length;
    this.wallInfo = { n, cost };
    this.notify();
  }
  wallInfo: { n: number; cost: Record<string, number | undefined> } | null = null;
  onMove = (e: PointerEvent) => {
    const p = this.pos(e);
    const pt = this.ptrs.get(e.pointerId);
    if (!pt) {
      // hover
      if (e.pointerType === "mouse") {
        const hit = this.r.pick(this.view, p.x, p.y);
        this.view.hover = hit ? hit.id : 0;
        if (this.mode && this.mode.t === "place") { const t = this.r.toTile(this.view, p.x, p.y); this.setGhost(t.x, t.y); }
      }
      return;
    }
    const dx = p.x - pt.x, dy = p.y - pt.y;
    pt.x = p.x; pt.y = p.y;
    if (this.gesture === "pinch" && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0) {
        const f = d / this.pinchDist;
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, this.view.zoom * f);
        this.view.cx -= dx / 2 / this.view.zoom;
        this.view.cy -= dy / 2 / this.view.zoom;
      }
      this.pinchDist = d;
      this.moved = true;
      return;
    }
    const total = Math.hypot(p.x - pt.sx, p.y - pt.sy);
    if (total > 7) this.moved = true;
    if (this.gesture === "pan" && this.moved) {
      this.view.cx -= dx / this.view.zoom;
      this.view.cy -= dy / this.view.zoom;
      this.clampCam();
    } else if (this.gesture === "box" && this.moved) {
      this.view.box = { x0: pt.sx, y0: pt.sy, x1: p.x, y1: p.y };
    } else if (this.gesture === "wall") {
      this.updateWall(this.r.toTile(this.view, p.x, p.y));
    } else if (this.gesture === "ghost") {
      const t = this.r.toTile(this.view, p.x, p.y);
      this.setGhost(t.x, t.y);
    }
  };
  onUp = (e: PointerEvent) => {
    const p = this.pos(e);
    const pt = this.ptrs.get(e.pointerId);
    this.ptrs.delete(e.pointerId);
    if (!pt) return;
    if (this.gesture === "pinch") {
      if (this.ptrs.size < 2) this.gesture = this.ptrs.size === 1 ? "pan" : "none";
      return;
    }
    const g = this.gesture;
    this.gesture = "none";
    if (g === "right") { if (!this.moved) this.rightClick(p.x, p.y); return; }
    if (g === "wall") {
      if (this.view.ghost && this.view.ghost.tiles) {
        if (e.pointerType === "mouse" || !this.moved) this.confirmPlace();
        else { this.notify(); }
      }
      this.wallStart = null;
      return;
    }
    if (g === "ghost") {
      if (e.pointerType === "mouse") this.confirmPlace();
      return;
    }
    if (g === "box") {
      const b = this.view.box;
      this.view.box = null;
      if (b && this.moved) {
        const us = this.r.unitsInRect(this.view, b.x0, b.y0, b.x1, b.y1, 0);
        if (us.length) this.select(us.map((u) => u.id), e.shiftKey);
        else if (!e.shiftKey) this.clear();
        return;
      }
    }
    if (!this.moved) this.tap(p.x, p.y, e.pointerType === "mouse", e.shiftKey);
  };
  onCancel = (e: PointerEvent) => {
    this.ptrs.delete(e.pointerId);
    // Cancellation invalidates the whole gesture (including an active pinch).
    // It must never be interpreted as a tap, placement confirmation, or command.
    this.ptrs.clear();
    this.gesture = "none";
    this.moved = false;
    this.pinchDist = 0;
    this.wallStart = null;
    this.view.box = null;
    this.view.ghost = null;
    this.ghostErr = null;
    this.wallInfo = null;
    this.notify();
  };
  zoomAt(sx: number, sy: number, nz: number) {
    nz = Math.max(0.42, Math.min(1.7, nz));
    const v = this.view;
    const wx = (sx - this.r.W / 2) / v.zoom + v.cx, wy = (sy - this.r.H / 2) / v.zoom + v.cy;
    v.zoom = nz;
    v.cx = wx - (sx - this.r.W / 2) / nz;
    v.cy = wy - (sy - this.r.H / 2) / nz;
    this.clampCam();
  }
  onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.pos(e as unknown as PointerEvent);
    this.zoomAt(p.x, p.y, this.view.zoom * Math.exp(-e.deltaY * 0.0012));
  };
  onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    this.shiftHeld = e.shiftKey;
    if (k === "escape") { if (this.mode) this.cancelMode(); else this.clear(); this.buildMenu = false; this.notify(); }
    else if (k === "h" && this.sel.length) this.cmdHold();
    else if (k === "x" && this.sel.length) this.cmdStop();
    else if (k === "q" && this.selKind() === "units") this.setMode({ t: "amove" });
    else if (k === "p" && this.selKind() === "units") this.setMode({ t: "patrol" });
    else if (k === "b") { this.buildMenu = !this.buildMenu; this.notify(); }
    else if (k === "." || k === ",") this.selectIdleWorker();
    else if (k === "delete" && this.selKind() !== "none" && this.selKind() !== "units") this.demolishSel();
    else if (k === " ") { const p = this.g.pingList[this.g.pingList.length - 1]; if (p) this.focus(p.x, p.y); e.preventDefault(); }
  };
  onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); this.shiftHeld = e.shiftKey; };

  rightClick(sx: number, sy: number) {
    if (this.mode) { this.cancelMode(); return; }
    const hit = this.r.pick(this.view, sx, sy);
    const tile = this.r.toTile(this.view, sx, sy);
    if (this.selKind() === "building") {
      const b = this.selBuildings()[0];
      if (b && b.team === 0 && BUILDINGS[b.type].makes) { this.mode = { t: "rally" }; this.applyMode(hit, tile); }
      return;
    }
    this.commandAt(hit, tile);
  }

  /** contextual command for selected units */
  commandAt(hit: { kind: string; id: number } | null, tile: { x: number; y: number }) {
    const g = this.g;
    const us = this.selUnits();
    if (!us.length) return false;
    if (hit && hit.kind === "unit") {
      const u = g.unit(hit.id);
      if (u && u.team !== 0) { g.orderAttack(this.sel, u.id); this.marker(u.x, u.y, "attack"); sfx.play("attackcmd"); return true; }
    }
    if (hit && hit.kind === "building") {
      const b = g.building(hit.id);
      if (b && b.team !== 0) { g.orderAttack(this.sel, b.id); this.marker(g.cx(b), g.cy(b), "attack"); sfx.play("attackcmd"); return true; }
      if (b && b.team === 0) {
        const hasW = us.some((u) => UNITS[u.type].cls === "worker");
        if (hasW && (!b.done || (b.att && !b.att.done))) { g.orderBuild(this.sel, b.id); this.marker(g.cx(b), g.cy(b), "build"); sfx.play("move"); return true; }
        if (hasW && b.type === "farm") { g.orderGather(this.sel, b.id); this.marker(g.cx(b), g.cy(b), "build"); sfx.play("move"); return true; }
        if (hasW && b.hp < b.maxHp) { g.orderRepair(this.sel, b.id); this.marker(g.cx(b), g.cy(b), "build"); sfx.play("move"); return true; }
        if (BUILDINGS[b.type].garrison || (b.type === "wall" && b.att?.key === "walkway")) { g.orderGarrison(this.sel, b.id); sfx.play("move"); return true; }
      }
    }
    if (hit && hit.kind === "node") {
      const n = g.node(hit.id);
      if (n && n.res && us.some((u) => UNITS[u.type].cls === "worker")) { g.orderGather(this.sel, n.id); this.marker(n.x + 0.5, n.y + 0.5, "build"); sfx.play("move"); return true; }
    }
    this.issueGround(tile.x, tile.y, false);
    return true;
  }

  tap(sx: number, sy: number, mouse: boolean, shift: boolean) {
    const hit = this.r.pick(this.view, sx, sy);
    const tile = this.r.toTile(this.view, sx, sy);
    if (this.mode && this.mode.t !== "place") { this.applyMode(hit, tile); return; }
    if (this.mode && this.mode.t === "place") {
      this.setGhost(tile.x, tile.y);
      return;
    }
    const g = this.g;
    if (hit && hit.kind === "unit") {
      const u = g.unit(hit.id);
      if (!u) return;
      if (u.team === 0) {
        if (mouse && !shift && false) return;
        const now = performance.now();
        const dbl = isDoubleTap(this.lastTap, now, u.type, u.id);
        if (dbl) {
          const same = this.visibleOfType(u.type);
          const base = this.lastTap!.prev.filter((id) => g.unit(id));
          const baseHasType = base.some((id) => g.unit(id)!.type === u.type);
          if (base.length && !baseHasType) this.select([...base, ...same]);
          else this.select(same);
          this.toast(`${same.length} × ${UNITS[u.type].name} selected`, "#b9e3ff");
          this.lastTap = null;
        } else {
          this.lastTap = { t: now, type: u.type, prev: [...this.sel], id: u.id };
          if (shift && this.selKind() === "units") {
            this.select(this.sel.includes(u.id) ? this.sel.filter((i) => i !== u.id) : [...this.sel, u.id]);
          } else this.select([u.id]);
        }
        return;
      }
      // enemy unit
      if (this.selUnits().length && this.commandAt(hit, tile)) return;
      this.sel = []; this.syncSel(); this.inspect = u.id; this.notify();
      return;
    }
    if (hit && hit.kind === "building") {
      const b = g.building(hit.id);
      if (!b) return;
      if (b.team === 0) {
        const hasW = this.selUnits().some((u) => UNITS[u.type].cls === "worker");
        if (hasW && (!b.done || b.type === "farm" || b.hp < b.maxHp * 0.999) && this.selKind() === "units") { this.commandAt(hit, tile); return; }
        const now = performance.now();
        if (b.type === "wall") {
          if (this.lastTap && now - this.lastTap.t < 380 && this.lastTap.id === b.id) { this.select(g.wallRun(b.id)); this.toast(`${this.sel.length} wall segments selected`, "#b9e3ff"); this.lastTap = null; return; }
          this.lastTap = { t: now, type: "wall", prev: [], id: b.id };
          if (shift && this.selKind() === "walls") this.select([...new Set([...this.sel, b.id])]);
          else this.select([b.id]);
        } else this.select([b.id]);
        return;
      }
      if (this.selUnits().length && this.commandAt(hit, tile)) return;
      this.sel = []; this.syncSel(); this.inspect = b.id; this.notify();
      return;
    }
    if (hit && hit.kind === "node") {
      if (this.selUnits().length && this.commandAt(hit, tile)) return;
      this.sel = []; this.syncSel(); this.inspect = hit.id; this.notify();
      return;
    }
    if (this.selKind() === "units") { this.commandAt(null, tile); return; }
    if (this.selKind() === "building" && !mouse) { const b = this.selBuildings()[0]; if (b && BUILDINGS[b.type].makes && this.mode === null) { this.clear(); return; } }
    this.clear();
  }

  // ------------------------------------------------ building / team actions
  queue(key: string) {
    const b = this.selBuildings()[0];
    if (!b) return;
    const e = this.g.queueUnit(b.id, key);
    if (e) this.err(e); else this.notify();
  }
  research(key: string) {
    const b = this.selBuildings()[0];
    if (!b) return;
    const e = this.g.queueTech(b.id, key);
    if (e) this.err(e); else this.notify();
  }
  cancel(i: number) { const b = this.selBuildings()[0]; if (b) { this.g.cancelQueue(b.id, i); this.notify(); } }
  upgrade() {
    const b = this.selBuildings()[0];
    if (!b) return;
    const e = this.g.upgradeBuilding(b.id);
    if (e) this.err(e); else { this.toast("Upgrade started", "#9fe6a0"); this.notify(); }
  }
  demolishSel() {
    const bs = this.selBuildings();
    for (const b of bs) this.g.demolish(0, b.id);
    this.clear();
  }
  addAttachment(key: AttachKey) {
    const e = this.g.setAttachment(0, this.sel, key);
    if (e) this.err(e); else { this.toast(`${ATTACH[key].name} ordered`, "#9fe6a0"); this.notify(); }
  }
  removeAttach() { this.g.removeAttachment(0, this.sel); this.notify(); }
  gate(mode: "auto" | "open" | "closed") { this.g.setGateMode(0, this.sel, mode); this.notify(); }
  ability() {
    const u = this.selUnits().find((x) => UNITS[x.type].general);
    if (!u) return;
    const e = this.g.activateAbility(u.id);
    if (e) this.err(e); else this.notify();
  }
  deployTower() {
    for (const u of this.selUnits()) if (u.type === "siege_tower") { const e = this.g.deployTower(u.id); if (e) this.err(e); }
    this.notify();
  }
  unload() { const b = this.selBuildings()[0]; if (b) { this.g.unloadBuilding(b.id); this.notify(); } }
  toggleSound() { this.muted = !this.muted; sfx.setMuted(this.muted); this.notify(); }
  togglePause() { this.paused = !this.paused; this.notify(); }
  cycleSpeed() { this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1; this.notify(); }
  minimapClick(cv: HTMLCanvasElement, mx: number, my: number) {
    const t = this.r.minimapToTile(cv, mx, my);
    this.focus(t.x, t.y);
  }
  minimapCommand(cv: HTMLCanvasElement, mx: number, my: number) {
    const t = this.r.minimapToTile(cv, mx, my);
    if (this.selKind() === "units") this.issueGround(t.x, t.y, false);
  }
}
