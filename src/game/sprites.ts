import { BUILDINGS, COLORS, UNITS, WALL_LEVELS } from "./data";
import type { Building, GNode, Unit } from "./types";

// -------------------------------------------------------------- tiny colour helpers
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  if (f < 1) {
    r *= f; g *= f; b *= f;
  } else {
    const k = f - 1;
    r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k;
  }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}
interface Mat { t: string; l: string; r: string }
const mat = (base: string): Mat => ({ t: shade(base, 1.12), l: shade(base, 0.86), r: shade(base, 0.68) });
const STONE = mat("#c9c1ad"), DSTONE = mat("#8f98a3"), WOOD = mat("#b4885a"), DWOOD = mat("#80603c"), PLASTER = mat("#efe6d0"), RED = mat("#b6493b");

// -------------------------------------------------------------- iso painter
export class Painter {
  constructor(public c: CanvasRenderingContext2D, public ox: number, public oy: number) {}
  px(x: number, y: number) { return this.ox + (x - y) * 32; }
  py(x: number, y: number, z: number) { return this.oy + (x + y) * 16 - z; }
  poly(pts: number[][], fill: string, stroke?: string) {
    const c = this.c;
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }
  A(x: number, y: number, z: number) { return [this.px(x, y), this.py(x, y, z)]; }
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, m: Mat, line = true) {
    const A = this.A.bind(this);
    const s = line ? "rgba(0,0,0,0.28)" : undefined;
    this.poly([A(x0, y1, z0), A(x1, y1, z0), A(x1, y1, z1), A(x0, y1, z1)], m.l, s);
    this.poly([A(x1, y1, z0), A(x1, y0, z0), A(x1, y0, z1), A(x1, y1, z1)], m.r, s);
    this.poly([A(x0, y0, z1), A(x1, y0, z1), A(x1, y1, z1), A(x0, y1, z1)], m.t, s);
  }
  /** gable roof, ridge along x (ax=0) or y (ax=1) */
  roof(x0: number, y0: number, x1: number, y1: number, z: number, h: number, ax: number, m: Mat, over = 0.08) {
    const A = this.A.bind(this);
    x0 -= over; y0 -= over; x1 += over; y1 += over;
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    if (ax === 0) {
      this.poly([A(x0, y1, z), A(x1, y1, z), A(x1, ym, z + h), A(x0, ym, z + h)], m.l, "rgba(0,0,0,.3)");
      this.poly([A(x1, y0, z), A(x1, y1, z), A(x1, ym, z + h)], shade("#cdbfa0", 0.7), "rgba(0,0,0,.3)");
      this.poly([A(x0, ym, z + h), A(x1, ym, z + h), A(x1, y0, z), A(x0, y0, z)], m.t, "rgba(0,0,0,.2)");
    } else {
      this.poly([A(x1, y0, z), A(x1, y1, z), A(xm, y1, z + h), A(xm, y0, z + h)], m.r, "rgba(0,0,0,.3)");
      this.poly([A(x0, y1, z), A(x1, y1, z), A(xm, y1, z + h)], shade("#cdbfa0", 0.86), "rgba(0,0,0,.3)");
      this.poly([A(x0, y0, z), A(xm, y0, z + h), A(xm, y1, z + h), A(x0, y1, z)], m.t, "rgba(0,0,0,.2)");
    }
  }
  hip(x0: number, y0: number, x1: number, y1: number, z: number, h: number, m: Mat, over = 0.1) {
    const A = this.A.bind(this);
    x0 -= over; y0 -= over; x1 += over; y1 += over;
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    this.poly([A(x0, y1, z), A(x1, y1, z), A(xm, ym, z + h)], m.l, "rgba(0,0,0,.3)");
    this.poly([A(x1, y1, z), A(x1, y0, z), A(xm, ym, z + h)], m.r, "rgba(0,0,0,.3)");
  }
  ell(x: number, y: number, z: number, rx: number, ry: number, fill: string, stroke?: string) {
    const c = this.c;
    c.beginPath();
    c.ellipse(this.px(x, y), this.py(x, y, z), rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.stroke(); }
  }
  cyl(cx: number, cy: number, r: number, z0: number, z1: number, base: string) {
    const c = this.c;
    const X = this.px(cx, cy), rx = r * 45.25, ry = r * 22.6;
    const y0 = this.py(cx, cy, z0), y1 = this.py(cx, cy, z1);
    const g = c.createLinearGradient(X - rx, 0, X + rx, 0);
    g.addColorStop(0, shade(base, 1.08)); g.addColorStop(0.45, shade(base, 0.95)); g.addColorStop(1, shade(base, 0.62));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(X - rx, y1);
    c.lineTo(X - rx, y0);
    c.ellipse(X, y0, rx, ry, 0, Math.PI, 0, true);
    c.lineTo(X + rx, y1);
    c.ellipse(X, y1, rx, ry, 0, 0, Math.PI, false);
    c.closePath();
    c.fill();
    c.strokeStyle = "rgba(0,0,0,.25)";
    c.stroke();
    c.beginPath();
    c.ellipse(X, y1, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = shade(base, 1.2);
    c.fill();
    c.stroke();
  }
  cone(cx: number, cy: number, r: number, z: number, h: number, col: string) {
    const c = this.c;
    const X = this.px(cx, cy), rx = r * 45.25, ry = r * 22.6, Y = this.py(cx, cy, z);
    const g = c.createLinearGradient(X - rx, 0, X + rx, 0);
    g.addColorStop(0, shade(col, 1.1)); g.addColorStop(1, shade(col, 0.6));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(X - rx, Y);
    c.lineTo(X, Y - h);
    c.lineTo(X + rx, Y);
    c.ellipse(X, Y, rx, ry, 0, 0, Math.PI, false);
    c.closePath();
    c.fill();
    c.strokeStyle = "rgba(0,0,0,.25)";
    c.stroke();
  }
  /** rectangle on the left face (y=yy plane) spanning x0..x1 */
  faceL(yy: number, x0: number, x1: number, z0: number, z1: number, fill: string) {
    const A = this.A.bind(this);
    this.poly([A(x0, yy, z0), A(x1, yy, z0), A(x1, yy, z1), A(x0, yy, z1)], fill);
  }
  faceR(xx: number, y0: number, y1: number, z0: number, z1: number, fill: string) {
    const A = this.A.bind(this);
    this.poly([A(xx, y1, z0), A(xx, y0, z0), A(xx, y0, z1), A(xx, y1, z1)], fill);
  }
  line(a: number[], b: number[], col: string, w = 1) {
    const c = this.c;
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0], b[1]);
    c.stroke();
  }
  flag(x: number, y: number, z: number, h: number, col: string, size = 1) {
    const c = this.c;
    const X = this.px(x, y), Y = this.py(x, y, z);
    c.strokeStyle = "#4a3a2a";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(X, Y);
    c.lineTo(X, Y - h);
    c.stroke();
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(X, Y - h);
    c.lineTo(X + 12 * size, Y - h + 3 * size);
    c.lineTo(X + 8 * size, Y - h + 6 * size);
    c.lineTo(X + 12 * size, Y - h + 9 * size);
    c.lineTo(X, Y - h + 10 * size);
    c.closePath();
    c.fill();
  }
}

// -------------------------------------------------------------- sprite cache
export interface Sprite { c: HTMLCanvasElement; ax: number; ay: number }
const cache = new Map<string, Sprite>();
function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return [c, c.getContext("2d")!];
}
function rnd(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

// ---------- resources ----------
function drawTree(c: CanvasRenderingContext2D, v: number, cx: number, by: number) {
  const r = rnd(v + 3);
  c.fillStyle = "rgba(0,0,0,.22)";
  c.beginPath(); c.ellipse(cx + 2, by, 15, 6, 0, 0, 7); c.fill();
  const pine = v >= 4;
  if (pine) {
    c.fillStyle = "#5a3e24"; c.fillRect(cx - 2, by - 14, 4, 14);
    const cols = ["#2f6a3a", "#3a7a45", "#2a5f3a"];
    for (let i = 0; i < 4; i++) {
      const w = 18 - i * 3.5, y = by - 10 - i * 11;
      c.fillStyle = cols[(v + i) % 3];
      c.beginPath(); c.moveTo(cx - w, y); c.lineTo(cx, y - 16); c.lineTo(cx + w, y); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.08)";
      c.beginPath(); c.moveTo(cx - w, y); c.lineTo(cx, y - 16); c.lineTo(cx - 2, y); c.closePath(); c.fill();
    }
  } else {
    const trunk = v === 3 ? "#d8d4c8" : "#6b4a2b";
    c.fillStyle = trunk; c.fillRect(cx - 3, by - 20, 6, 20);
    if (v === 3) { c.fillStyle = "#333"; for (let i = 0; i < 4; i++) c.fillRect(cx - 3, by - 5 - i * 5, 3, 1.5); }
    const pal = [["#4f8f3a", "#5fa046", "#3f7a31"], ["#6a9a38", "#7bad44", "#55832e"], ["#468a4c", "#58a05c", "#38733f"], ["#8aa83a", "#9ab94a", "#72922e"]][v % 4];
    const blobs = [[-9, -30, 12], [8, -32, 11], [0, -40, 13], [-4, -26, 12], [10, -24, 9]];
    for (const [dx, dy, rr] of blobs) {
      const rad = rr + r() * 2;
      c.fillStyle = pal[2]; c.beginPath(); c.arc(cx + dx, by + dy + 2, rad, 0, 7); c.fill();
    }
    for (const [dx, dy, rr] of blobs) {
      c.fillStyle = pal[0]; c.beginPath(); c.arc(cx + dx - 1, by + dy - 1, rr - 1, 0, 7); c.fill();
      c.fillStyle = pal[1]; c.beginPath(); c.arc(cx + dx - 3, by + dy - 4, rr * 0.55, 0, 7); c.fill();
    }
  }
}
function drawRocks(c: CanvasRenderingContext2D, v: number, cx: number, by: number, gold: boolean) {
  c.fillStyle = "rgba(0,0,0,.25)";
  c.beginPath(); c.ellipse(cx + 2, by, 17, 7, 0, 0, 7); c.fill();
  const r = rnd(v + (gold ? 50 : 7));
  const base = gold ? ["#8c8574", "#a39b86", "#6e6858"] : ["#a3a3a3", "#bdbdbd", "#7f8286"];
  const n = 3 + (v % 2);
  for (let i = 0; i < n; i++) {
    const x = cx + (i - n / 2) * 8 + r() * 4, w = 10 + r() * 7, h = 10 + r() * 12;
    c.fillStyle = base[0];
    c.beginPath(); c.moveTo(x - w, by - 1); c.lineTo(x - w * 0.7, by - h * 0.8); c.lineTo(x - 2, by - h); c.lineTo(x + w * 0.6, by - h * 0.7); c.lineTo(x + w, by - 1); c.closePath(); c.fill();
    c.fillStyle = base[1];
    c.beginPath(); c.moveTo(x - w * 0.7, by - h * 0.8); c.lineTo(x - 2, by - h); c.lineTo(x + w * 0.1, by - h * 0.5); c.lineTo(x - w * 0.5, by - h * 0.3); c.closePath(); c.fill();
    c.fillStyle = base[2];
    c.beginPath(); c.moveTo(x + w * 0.6, by - h * 0.7); c.lineTo(x + w, by - 1); c.lineTo(x + w * 0.1, by - 1); c.lineTo(x + w * 0.1, by - h * 0.5); c.closePath(); c.fill();
  }
  if (gold) {
    for (let i = 0; i < 6; i++) {
      const x = cx - 14 + r() * 28, y = by - 4 - r() * 14;
      c.fillStyle = "#ffd94a"; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 4, y); c.lineTo(x, y + 3); c.lineTo(x - 4, y); c.closePath(); c.fill();
      c.fillStyle = "#fff4a8"; c.fillRect(x - 1, y - 2, 2, 2);
    }
  }
}
function drawBerry(c: CanvasRenderingContext2D, cx: number, by: number) {
  c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(cx + 1, by, 12, 5, 0, 0, 7); c.fill();
  for (const [dx, dy, r] of [[-7, -8, 9], [6, -8, 9], [0, -13, 9], [-1, -5, 10]]) { c.fillStyle = "#3f7d3a"; c.beginPath(); c.arc(cx + dx, by + dy, r, 0, 7); c.fill(); }
  for (const [dx, dy, r] of [[-7, -10, 7], [6, -10, 7], [0, -15, 7]]) { c.fillStyle = "#58a049"; c.beginPath(); c.arc(cx + dx - 1, by + dy - 1, r, 0, 7); c.fill(); }
  const rr = rnd(5);
  for (let i = 0; i < 9; i++) { c.fillStyle = i % 3 ? "#c8283a" : "#e03a55"; c.beginPath(); c.arc(cx - 12 + rr() * 24, by - 4 - rr() * 14, 1.8, 0, 7); c.fill(); }
}
function drawLandmark(c: CanvasRenderingContext2D, v: number, cx: number, by: number) {
  c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(cx, by, 34, 13, 0, 0, 7); c.fill();
  const stone = (x: number, y: number, w: number, h: number, col = "#9aa0a6") => {
    c.fillStyle = col; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x - w * 0.8, y - h); c.lineTo(x + w * 0.5, y - h - 3); c.lineTo(x + w, y); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x - w * 0.8, y - h); c.lineTo(x - w * 0.2, y - h - 1); c.lineTo(x - w * 0.3, y); c.closePath(); c.fill();
    c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath(); c.moveTo(x + w, y); c.lineTo(x + w * 0.5, y - h - 3); c.lineTo(x + w * 0.2, y - h); c.lineTo(x + w * 0.3, y); c.closePath(); c.fill();
  };
  if (v === 0) {
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; stone(cx + Math.cos(a) * 24, by - 4 + Math.sin(a) * 9, 5, 22 + (i % 3) * 5); }
    stone(cx, by - 2, 6, 14, "#aab0b5");
  } else if (v === 1) {
    c.fillStyle = "#8d8a82"; c.fillRect(cx - 16, by - 44, 32, 44);
    c.fillStyle = "#6f6c65"; c.fillRect(cx + 4, by - 44, 12, 44);
    c.fillStyle = "#1f1d1a"; c.fillRect(cx - 5, by - 24, 8, 12);
    c.fillStyle = "#8d8a82"; for (let i = 0; i < 3; i++) c.fillRect(cx - 16 + i * 12, by - 50 - (i % 2) * 5, 8, 8);
    c.fillStyle = "#4b7d3a"; c.beginPath(); c.arc(cx - 10, by - 6, 6, 0, 7); c.arc(cx + 12, by - 36, 5, 0, 7); c.fill();
  } else if (v === 2) {
    drawTree(c, 0, cx, by + 6);
    c.save(); c.translate(cx, by - 34); c.scale(1.9, 1.9); c.translate(-cx, -(by - 34));
    drawTree(c, 1, cx, by - 6);
    c.restore();
  } else if (v === 3) {
    c.fillStyle = "#a8a39a"; c.fillRect(cx - 18, by - 8, 36, 8);
    c.fillStyle = "#c8c3b8"; c.fillRect(cx - 12, by - 28, 24, 20);
    c.fillStyle = "#e6e0d2"; c.beginPath(); c.moveTo(cx - 15, by - 28); c.lineTo(cx, by - 44); c.lineTo(cx + 15, by - 28); c.closePath(); c.fill();
    c.fillStyle = "#222"; c.fillRect(cx - 4, by - 22, 8, 14);
    c.fillStyle = "#ffcf5a"; c.beginPath(); c.arc(cx, by - 14, 2.5, 0, 7); c.fill();
  } else {
    c.fillStyle = "#b5ad98"; c.beginPath(); c.ellipse(cx - 8, by - 12, 24, 13, -0.2, 0, 7); c.fill();
    c.fillStyle = "#cdc5ad"; c.beginPath(); c.ellipse(cx - 12, by - 16, 15, 8, -0.2, 0, 7); c.fill();
    c.fillStyle = "#6f6a5b"; c.beginPath(); c.ellipse(cx + 22, by - 8, 8, 6, 0, 0, 7); c.fill();
    c.fillStyle = "#222"; c.beginPath(); c.arc(cx - 16, by - 18, 3, 0, 7); c.arc(cx - 6, by - 18, 3, 0, 7); c.fill();
    c.fillStyle = "#4b7d3a"; c.beginPath(); c.arc(cx + 10, by - 4, 6, 0, 7); c.fill();
  }
}
export function nodeSprite(n: GNode): Sprite {
  const key = `n_${n.type}_${n.v}`;
  let s = cache.get(key);
  if (s) return s;
  const big = n.type === "landmark" || n.type === "tree";
  const [cv, c] = mk(big ? 110 : 70, big ? 130 : 60);
  const cx = cv.width / 2, by = cv.height - 6;
  if (n.type === "tree") drawTree(c, n.v, cx, by);
  else if (n.type === "rock") drawRocks(c, n.v, cx, by, false);
  else if (n.type === "gold") drawRocks(c, n.v, cx, by, true);
  else if (n.type === "berry") drawBerry(c, cx, by);
  else drawLandmark(c, n.v, cx, by);
  s = { c: cv, ax: cx, ay: by };
  cache.set(key, s);
  return s;
}

// -------------------------------------------------------------- buildings
function banner(p: Painter, x: number, y: number, z: number, team: number, h = 18) {
  p.flag(x, y, z, h, COLORS.team[team]);
}
function windows(p: Painter, face: "L" | "R", a: number, b: number, n: number, z0: number, z1: number, fixed: number, col = "#2a2a35") {
  for (let i = 0; i < n; i++) {
    const u = a + ((i + 0.5) / n) * (b - a), w = (b - a) / n * 0.22;
    if (face === "L") p.faceL(fixed, u - w, u + w, z0, z1, col);
    else p.faceR(fixed, u - w, u + w, z0, z1, col);
  }
}
function doorL(p: Painter, yy: number, xc: number, w: number, h: number) {
  p.faceL(yy, xc - w, xc + w, 0, h, "#3a2718");
  p.faceL(yy, xc - w + 0.02, xc + w - 0.02, 0, h - 2, "#5b3d22");
}

function drawBuildingArt(p: Painter, key: string, team: number, level: number, w: number, h: number) {
  const c = p.c;
  const tc = COLORS.team[team];
  const dirt = (m = 0.15) => p.poly([p.A(-m, -m, 0), p.A(w + m, -m, 0), p.A(w + m, h + m, 0), p.A(-m, h + m, 0)], "rgba(96,76,50,.55)");
  switch (key) {
    case "town_center": {
      dirt();
      p.box(0.2, 0.2, w - 0.2, h - 0.2, 0, 28, STONE);
      p.box(0.5, 0.5, w - 0.5, h - 0.5, 28, 40, STONE);
      for (let i = 0; i < 6; i++) { p.box(0.5 + i * 0.5, 0.5, 0.7 + i * 0.5, 0.7, 40, 46, STONE, false); p.box(0.5 + i * 0.5, h - 0.7, 0.7 + i * 0.5, h - 0.5, 40, 46, STONE, false); }
      p.hip(1.3, 1.3, w - 1.3, h - 1.3, 40, 20, RED);
      for (const [x, y] of [[0.2, 0.2], [w - 1, 0.2], [0.2, h - 1], [w - 1, h - 1]]) { p.box(x, y, x + 0.8, y + 0.8, 0, 36, DSTONE); p.hip(x, y, x + 0.8, y + 0.8, 36, 12, tc === "" ? RED : mat(tc)); }
      windows(p, "L", 0.6, w - 0.6, 4, 12, 22, h - 0.2);
      windows(p, "R", 0.6, h - 0.6, 4, 12, 22, w - 0.2);
      doorL(p, h - 0.2, w / 2, 0.4, 16);
      banner(p, w / 2, h / 2, 60, team, 22);
      break;
    }
    case "house": {
      dirt(0.05);
      p.box(0.2, 0.25, w - 0.2, h - 0.25, 0, 14, PLASTER);
      p.roof(0.2, 0.25, w - 0.2, h - 0.25, 14, 14, 0, mat("#b0583f"));
      doorL(p, h - 0.25, 0.8, 0.2, 9);
      windows(p, "R", 0.3, h - 0.3, 1, 5, 11, w - 0.2, "#3a4a66");
      p.box(w - 0.6, 0.1, w - 0.3, 0.35, 14, 26, DSTONE);
      break;
    }
    case "farm": {
      p.poly([p.A(0, 0, 0), p.A(w, 0, 0), p.A(w, h, 0), p.A(0, h, 0)], "#6b4a2a");
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        p.poly([p.A(0.1, t * h - 0.12, 0.5), p.A(w - 0.1, t * h - 0.12, 0.5), p.A(w - 0.1, t * h + 0.12, 0.5), p.A(0.1, t * h + 0.12, 0.5)], i % 2 ? "#d6b948" : "#c9a73a");
        for (let k = 0; k < 7; k++) {
          const xx = 0.25 + (k / 6) * (w - 0.5);
          p.line(p.A(xx, t * h, 0.5), p.A(xx, t * h, 5), "#9bb23a", 1.5);
          p.line(p.A(xx + 0.05, t * h, 3), p.A(xx + 0.05, t * h, 6), "#e8d36a", 1.5);
        }
      }
      p.box(0, 0, w, 0.08, 0, 4, DWOOD, false); p.box(0, h - 0.08, w, h, 0, 4, DWOOD, false);
      p.box(0, 0, 0.08, h, 0, 4, DWOOD, false); p.box(w - 0.08, 0, w, h, 0, 4, DWOOD, false);
      break;
    }
    case "warehouse": {
      dirt();
      p.box(0.15, 0.2, w - 0.15, h - 0.2, 0, 20, WOOD);
      p.roof(0.15, 0.2, w - 0.15, h - 0.2, 20, 14, 1, mat("#8b5a3a"));
      doorL(p, h - 0.2, w / 2, 0.45, 14);
      for (const [x, y] of [[0, h - 0.1], [0.4, h + 0.15], [w - 0.4, h + 0.2]]) p.box(x, y, x + 0.35, y + 0.35, 0, 7, DWOOD);
      break;
    }
    case "lumber_mill": {
      dirt();
      p.box(0.2, 0.2, w - 0.9, h - 0.2, 0, 22, WOOD);
      p.roof(0.2, 0.2, w - 0.9, h - 0.2, 22, 12, 0, mat("#7a5232"));
      for (let i = 0; i < 4; i++) p.box(w - 0.85, 0.3 + i * 0.6, w - 0.2, 0.7 + i * 0.6, 0, 6 + (i % 2) * 4, mat("#a97e4a"));
      doorL(p, h - 0.2, 1.1, 0.35, 13);
      p.ell(w - 0.5, h - 0.5, 7, 9, 4, "#c9c9c9", "#777");
      break;
    }
    case "quarry": {
      dirt();
      p.poly([p.A(0.3, 0.3, 0), p.A(w - 0.3, 0.3, 0), p.A(w - 0.3, h - 0.3, 0), p.A(0.3, h - 0.3, 0)], "#7d7a74");
      p.poly([p.A(0.7, 0.7, 0), p.A(w - 0.9, 0.7, 0), p.A(w - 0.9, h - 0.9, 0), p.A(0.7, h - 0.9, 0)], "#58554f");
      for (let i = 0; i < 4; i++) p.box(0.4 + i * 0.6, 0.3, 0.9 + i * 0.6, 0.75, 0, 8 + (i % 2) * 5, mat("#bdbdbd"));
      p.box(w - 0.9, h - 0.9, w - 0.3, h - 0.3, 0, 22, WOOD);
      p.line(p.A(w - 0.6, h - 0.6, 22), p.A(w - 1.8, h - 1.8, 12), "#4a3a2a", 2);
      p.box(0.2, h - 0.8, 0.9, h - 0.3, 0, 8, DWOOD);
      break;
    }
    case "gold_mine": {
      dirt();
      p.box(0.2, 0.3, w - 0.2, h - 0.8, 0, 14, mat("#8a8272"));
      p.faceL(h - 0.8, 0.8, 2.2, 0, 11, "#16130f");
      p.box(0.7, h - 0.85, 0.9, h - 0.75, 0, 13, DWOOD, false);
      p.box(2.1, h - 0.85, 2.3, h - 0.75, 0, 13, DWOOD, false);
      p.box(0.7, h - 0.88, 2.3, h - 0.72, 11, 14, DWOOD, false);
      for (let i = 0; i < 5; i++) p.ell(1.2 + i * 0.28, h - 0.1, 3 + (i % 2), 3, 1.8, "#ffd94a", "#b8860b");
      p.box(w - 1, h - 0.9, w - 0.3, h - 0.4, 3, 10, DWOOD);
      p.ell(w - 0.95, h - 0.3, 3, 4, 2, "#222");
      break;
    }
    case "mill": {
      dirt();
      p.box(0.5, 0.5, w - 0.5, h - 0.5, 0, 22, STONE);
      p.hip(0.5, 0.5, w - 0.5, h - 0.5, 22, 20, mat("#8d6a43"));
      doorL(p, h - 0.5, w / 2, 0.3, 12);
      // blades
      const X = p.px(w / 2, h - 0.35), Y = p.py(w / 2, h - 0.35, 36);
      c.strokeStyle = "#e9dfc7"; c.lineWidth = 3;
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.5; c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * 26, Y + Math.sin(a) * 26); c.stroke(); c.fillStyle = "rgba(236,226,196,.85)"; c.beginPath(); c.moveTo(X + Math.cos(a) * 8, Y + Math.sin(a) * 8); c.lineTo(X + Math.cos(a) * 26, Y + Math.sin(a) * 26); c.lineTo(X + Math.cos(a + 0.35) * 24, Y + Math.sin(a + 0.35) * 24); c.closePath(); c.fill(); }
      c.fillStyle = "#4a3a2a"; c.beginPath(); c.arc(X, Y, 3, 0, 7); c.fill();
      break;
    }
    case "market": {
      dirt();
      p.box(0.2, 0.2, w - 0.2, h - 0.2, 0, 3, STONE);
      const cols = [tc, "#e8d9a8", "#c9a13a", "#e8d9a8"];
      for (let i = 0; i < 4; i++) {
        const x0 = 0.4 + (i % 2) * (w / 2 - 0.1), y0 = 0.5 + Math.floor(i / 2) * (h / 2 - 0.1);
        for (const [dx, dy] of [[0, 0], [1.4, 0], [0, 1.2], [1.4, 1.2]]) p.box(x0 + dx, y0 + dy, x0 + dx + 0.12, y0 + dy + 0.12, 3, 22, DWOOD, false);
        p.roof(x0 - 0.05, y0 - 0.05, x0 + 1.65, y0 + 1.45, 22, 7, 0, mat(cols[i]), 0);
        p.box(x0 + 0.3, y0 + 0.3, x0 + 1.2, y0 + 0.9, 3, 9, WOOD);
        for (let k = 0; k < 3; k++) p.ell(x0 + 0.55 + k * 0.25, y0 + 0.6, 10, 3, 2, ["#d33", "#fc3", "#6b3"][k]);
      }
      break;
    }
    case "motivation_center": {
      dirt();
      p.cyl(w / 2, h / 2, 1.2, 0, 16, "#efe0b6");
      p.cone(w / 2, h / 2, 1.35, 16, 24, tc);
      p.cone(w / 2, h / 2, 1.35, 16, 24, "#cc3333");
      p.cone(w / 2, h / 2, 1.2, 14, 18, tc);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; p.flag(w / 2 + Math.cos(a) * 1.35, h / 2 + Math.sin(a) * 1.35, 10, 12, i % 2 ? tc : "#f0c24a", 0.8); }
      p.ell(w / 2 + 1.5, h / 2 + 1.7, 3, 5, 3, "#8b5a2b", "#3a2a1a");
      p.flag(w / 2, h / 2, 40, 14, "#ffd86b", 1.2);
      break;
    }
    case "barracks": {
      dirt();
      p.box(0.2, 0.3, w - 0.2, h - 0.3, 0, 24, mat("#a99c82"));
      p.roof(0.2, 0.3, w - 0.2, h - 0.3, 24, 14, 0, mat("#6a4a3a"));
      doorL(p, h - 0.3, w / 2, 0.4, 14);
      windows(p, "R", 0.5, h - 0.5, 3, 8, 17, w - 0.2);
      banner(p, 0.4, h - 0.2, 24, team, 20);
      banner(p, w - 0.4, h - 0.2, 24, team, 20);
      p.line(p.A(w - 0.1, 1, 4), p.A(w - 0.1, 1, 20), "#ccc", 1.5); p.line(p.A(w - 0.1, 1.4, 4), p.A(w - 0.1, 1.4, 20), "#ccc", 1.5);
      break;
    }
    case "archery_range": {
      dirt();
      p.box(0.2, 0.2, 1.4, h - 0.2, 0, 22, WOOD);
      p.roof(0.2, 0.2, 1.4, h - 0.2, 22, 10, 1, mat("#7c5636"));
      for (let i = 0; i < 2; i++) {
        const x = 2.1 + i * 0.5, y = 0.7 + i * 1.2;
        p.line(p.A(x, y, 0), p.A(x, y, 14), "#4a3a2a", 2);
        p.ell(x, y, 11, 8, 8, "#f2ead0", "#3a2a1a"); p.ell(x, y, 11, 5, 5, "#d33"); p.ell(x, y, 11, 2, 2, "#f2ead0");
      }
      banner(p, 1.4, h - 0.3, 22, team, 14);
      break;
    }
    case "stable": {
      dirt();
      p.box(0.2, 0.2, w - 0.2, h - 1.2, 0, 22, WOOD);
      p.roof(0.2, 0.2, w - 0.2, h - 1.2, 22, 14, 0, mat("#8a4a35"));
      p.faceL(h - 1.2, 0.5, 1.5, 0, 14, "#2a1b10"); p.faceL(h - 1.2, w - 1.5, w - 0.5, 0, 14, "#2a1b10");
      for (let i = 0; i < 6; i++) p.box(0.15 + i * 0.5, h - 0.5, 0.25 + i * 0.5, h - 0.4, 0, 8, DWOOD, false);
      p.box(0.15, h - 0.5, w - 0.2, h - 0.45, 6, 7, DWOOD, false);
      p.box(w - 0.9, h - 1.0, w - 0.3, h - 0.5, 0, 6, mat("#d6b650"));
      banner(p, w - 0.3, 0.3, 22, team, 14);
      break;
    }
    case "siege_workshop": {
      dirt();
      p.box(0.2, 0.2, w - 0.2, h - 1.1, 0, 26, mat("#9e8f74"));
      p.roof(0.2, 0.2, w - 0.2, h - 1.1, 26, 14, 0, mat("#5a4636"));
      p.faceL(h - 1.1, 0.7, w - 0.7, 0, 18, "#1d150e");
      p.box(1, h - 0.9, 1.9, h - 0.2, 0, 8, DWOOD);
      p.line(p.A(1.45, h - 0.55, 8), p.A(2.3, h - 0.2, 20), "#5a3a1a", 3);
      p.ell(1.1, h - 0.15, 3, 5, 3, "#333"); p.ell(1.8, h - 0.15, 3, 5, 3, "#333");
      p.box(w - 1.6, h - 0.9, w - 0.4, h - 0.3, 0, 5, DWOOD);
      banner(p, 0.4, 0.4, 26, team, 16);
      break;
    }
    case "blacksmith": {
      dirt();
      p.box(0.25, 0.3, w - 0.25, h - 0.3, 0, 20, mat("#8c8a86"));
      p.roof(0.25, 0.3, w - 0.25, h - 0.3, 20, 12, 1, mat("#4a4a55"));
      p.box(w - 0.7, 0.4, w - 0.35, 0.75, 20, 38, DSTONE);
      doorL(p, h - 0.3, 1.2, 0.4, 13);
      p.faceL(h - 0.3, 0.6, 1.8, 3, 12, "rgba(255,120,30,.45)");
      p.box(w - 1.1, h - 0.9, w - 0.5, h - 0.4, 0, 6, mat("#555"));
      p.ell(w - 0.8, h - 0.65, 7, 5, 2.5, "#bbb", "#333");
      break;
    }
    case "healing_center": {
      dirt();
      p.box(0.2, 0.2, w - 0.2, h - 0.2, 0, 22, PLASTER);
      p.hip(0.2, 0.2, w - 0.2, h - 0.2, 22, 14, mat("#4b8fb6"));
      p.box(w / 2 - 0.25, 0.5, w / 2 + 0.25, h - 0.5, 22, 30, PLASTER);
      doorL(p, h - 0.2, w / 2, 0.4, 14);
      p.faceL(h - 0.2, w / 2 - 0.12, w / 2 + 0.12, 16, 24, "#c92a2a"); p.faceL(h - 0.2, w / 2 - 0.3, w / 2 + 0.3, 19, 21, "#c92a2a");
      windows(p, "R", 0.5, h - 0.5, 3, 7, 15, w - 0.2, "#3a4a66");
      for (let i = 0; i < 3; i++) p.ell(0.5 + i * 0.5, h + 0.2, 2, 4, 2.5, ["#6bbf59", "#e86f9b", "#f2d04b"][i]);
      break;
    }
    case "university": {
      dirt();
      p.box(0.2, 0.3, w - 0.2, h - 0.3, 0, 26, mat("#d9d2bf"));
      for (let i = 0; i < 4; i++) p.box(0.4 + i * 0.7, h - 0.25, 0.6 + i * 0.7, h - 0.05, 0, 24, STONE, false);
      p.roof(0.2, 0.3, w - 0.2, h - 0.3, 26, 8, 0, mat("#6a7da0"));
      p.cyl(w / 2, h / 2 - 0.2, 0.7, 26, 40, "#e6dfc8");
      p.cone(w / 2, h / 2 - 0.2, 0.75, 40, 18, "#4f7fb0");
      p.flag(w / 2, h / 2 - 0.2, 58, 10, tc, 0.9);
      doorL(p, h - 0.3, w / 2, 0.3, 14);
      break;
    }
    case "generals_hall": {
      dirt();
      p.box(0.15, 0.2, w - 0.15, h - 0.2, 0, 26, mat("#d4c9ae"));
      p.box(0.6, 0.6, w - 0.6, h - 0.6, 26, 40, mat("#cfc3a5"));
      p.roof(0.6, 0.6, w - 0.6, h - 0.6, 40, 18, 0, mat("#8a2f2f"));
      for (let i = 0; i < 5; i++) p.box(0.35 + i * 0.75, h - 0.18, 0.55 + i * 0.75, h + 0.02, 0, 30, STONE, false);
      for (const [x, y] of [[0.3, 0.3], [w - 0.7, 0.3]]) { p.box(x, y, x + 0.4, y + 0.4, 0, 44, DSTONE); p.cone(x + 0.2, y + 0.2, 0.3, 44, 12, "#c9a13a"); }
      doorL(p, h - 0.2, w / 2, 0.5, 18);
      banner(p, w / 2, h / 2, 58, team, 22);
      p.flag(1, h - 0.1, 0, 28, tc); p.flag(w - 1, h - 0.1, 0, 28, tc);
      break;
    }
    case "watchtower": {
      p.box(0.35, 0.35, w - 0.35, h - 0.35, 0, 8, DWOOD);
      for (const [x, y] of [[0.4, 0.4], [w - 0.55, 0.4], [0.4, h - 0.55], [w - 0.55, h - 0.55]]) p.box(x, y, x + 0.15, y + 0.15, 0, 52, WOOD, false);
      p.line(p.A(0.4, h - 0.4, 6), p.A(w - 0.4, h - 0.4, 40), "#5a3a1a", 1.5); p.line(p.A(w - 0.4, h - 0.4, 6), p.A(0.4, h - 0.4, 40), "#5a3a1a", 1.5);
      p.box(0.2, 0.2, w - 0.2, h - 0.2, 52, 58, WOOD);
      p.box(0.2, h - 0.3, w - 0.2, h - 0.2, 58, 64, DWOOD, false);
      p.hip(0.2, 0.2, w - 0.2, h - 0.2, 64, 12, mat("#8b5a3a"));
      banner(p, w / 2, h / 2, 76, team, 10);
      break;
    }
    case "guard_tower": {
      p.box(0.2, 0.2, w - 0.2, h - 0.2, 0, 56, STONE);
      p.box(0.1, 0.1, w - 0.1, h - 0.1, 56, 64, DSTONE);
      for (let i = 0; i < 3; i++) { p.box(0.1 + i * 0.7, 0.1, 0.35 + i * 0.7, 0.3, 64, 70, DSTONE, false); p.box(0.1 + i * 0.7, h - 0.3, 0.35 + i * 0.7, h - 0.1, 64, 70, DSTONE, false); }
      p.faceL(h - 0.2, 0.8, 1.2, 28, 42, "#222"); p.faceR(w - 0.2, 0.8, 1.2, 28, 42, "#222");
      doorL(p, h - 0.2, w / 2, 0.2, 10);
      banner(p, w / 2, h / 2, 64, team, 14);
      break;
    }
    case "beacon_tower": {
      p.box(0.3, 0.3, w - 0.3, h - 0.3, 0, 60, mat("#b9ae98"));
      p.box(0.15, 0.15, w - 0.15, h - 0.15, 60, 68, DSTONE);
      p.ell(w / 2, h / 2, 70, 14, 7, "#2a2a2a", "#555");
      p.box(0.6, 0.6, w - 0.6, h - 0.6, 68, 71, DWOOD, false);
      p.faceL(h - 0.3, 0.8, 1.2, 25, 40, "#222");
      break;
    }
    case "archer_tower": {
      p.box(0.15, 0.15, w - 0.15, h - 0.15, 0, 60, mat("#bcb4a0"));
      p.box(0.05, 0.05, w - 0.05, h - 0.05, 60, 68, DSTONE);
      p.hip(0.05, 0.05, w - 0.05, h - 0.05, 68, 18, mat("#8b3a3a"));
      for (let i = 0; i < 2; i++) { p.faceL(h - 0.15, 0.4 + i * 0.7, 0.6 + i * 0.7, 30, 46, "#222"); p.faceR(w - 0.15, 0.4 + i * 0.7, 0.6 + i * 0.7, 30, 46, "#222"); }
      p.faceL(h - 0.05, 0.3, w - 0.3, 61, 66, "#2b2b30");
      doorL(p, h - 0.15, w / 2, 0.2, 10);
      banner(p, w / 2, h / 2, 86, team, 12);
      break;
    }
    case "cannon_tower": {
      p.cyl(w / 2, h / 2, 0.9, 0, 46, "#a7a59f");
      p.cyl(w / 2, h / 2, 1.0, 46, 56, "#8a8a8a");
      p.ell(w / 2, h / 2, 56, 24, 12, "#555");
      // cannon barrel
      p.line(p.A(w / 2, h / 2, 62), p.A(w / 2 + 0.7, h / 2 + 0.7, 66), "#1f1f1f", 7);
      p.ell(w / 2, h / 2, 60, 6, 4, "#333");
      p.faceL(h - 0.1, 0.9, 1.1, 22, 36, "#222");
      banner(p, w / 2 - 0.5, h / 2 - 0.5, 56, team, 14);
      break;
    }
    case "keep": {
      dirt(0.1);
      p.box(0.5, 0.5, w - 0.5, h - 0.5, 0, 46, mat("#b4ac9a"));
      for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) { p.box(x + 0.05, y + 0.05, x + 0.95, y + 0.95, 0, 58, DSTONE); p.cone(x + 0.5, y + 0.5, 0.55, 58, 22, "#9b3f3a"); }
      p.box(0.9, 0.9, w - 0.9, h - 0.9, 46, 64, mat("#c1b9a6"));
      for (let i = 0; i < 4; i++) { p.box(0.9 + i * 0.4, 0.9, 1.1 + i * 0.4, 1.05, 64, 70, STONE, false); p.box(0.9 + i * 0.4, h - 1.05, 1.1 + i * 0.4, h - 0.9, 64, 70, STONE, false); }
      doorL(p, h - 0.5, w / 2, 0.4, 20);
      windows(p, "L", 1, w - 1, 3, 26, 38, h - 0.5);
      banner(p, w / 2, h / 2, 70, team, 26);
      break;
    }
  }
  // upgrade trim
  if (level >= 2 && key !== "farm" && key !== "wall") {
    const z = (BUILDINGS[key]?.height || 30) + 6;
    p.ell(w / 2, h / 2, z, 4, 2, level >= 3 ? "#f2c94c" : "#cfd6dd", "#333");
    if (level >= 3) p.ell(w / 2, h / 2, z + 4, 3, 1.5, "#f2c94c", "#333");
  }
}

export function buildingSprite(type: string, team: number, level: number): Sprite {
  const key = `b_${type}_${team}_${level}`;
  let s = cache.get(key);
  if (s) return s;
  const d = BUILDINGS[type];
  const pad = 24;
  const maxH = d.height + 56;
  const W = (d.w + d.h) * 32 + pad * 2;
  const H = (d.w + d.h) * 16 + maxH + pad;
  const [cv, c] = mk(W, H);
  const ax = d.h * 32 + pad, ay = maxH;
  const p = new Painter(c, ax, ay);
  drawBuildingArt(p, type, team, level, d.w, d.h);
  s = { c: cv, ax, ay };
  cache.set(key, s);
  return s;
}

// -------------------------------------------------------------- walls
export const WALL_H = [20, 26, 32];
export function wallSprite(mask: number, level: number, team: number): Sprite {
  const key = `w_${mask}_${level}_${team}`;
  let s = cache.get(key);
  if (s) return s;
  const pad = 10, maxH = 60;
  const W = 64 + pad * 2, H = 32 + maxH + pad;
  const [cv, c] = mk(W, H);
  const ax = 32 + pad, ay = maxH;
  const p = new Painter(c, ax, ay);
  const hgt = WALL_H[level];
  const m = level === 0 ? WOOD : level === 1 ? STONE : DSTONE;
  const th = 0.17;
  const N = mask & 1, E = mask & 2, S = mask & 4, Wn = mask & 8;
  const arm = (x0: number, y0: number, x1: number, y1: number) => {
    p.box(x0, y0, x1, y1, 0, hgt, m);
    if (level === 0) {
      const horiz = x1 - x0 > y1 - y0;
      const n = 4;
      for (let i = 0; i < n; i++) {
        if (horiz) { const x = x0 + ((i + 0.5) / n) * (x1 - x0); p.line(p.A(x, y1, 1), p.A(x, y1, hgt), "rgba(0,0,0,.3)", 1); p.poly([p.A(x - 0.08, y1, hgt), p.A(x + 0.08, y1, hgt), p.A(x, y1, hgt + 5)], m.l); }
        else { const y = y0 + ((i + 0.5) / n) * (y1 - y0); p.line(p.A(x1, y, 1), p.A(x1, y, hgt), "rgba(0,0,0,.3)", 1); p.poly([p.A(x1, y - 0.08, hgt), p.A(x1, y + 0.08, hgt), p.A(x1, y, hgt + 5)], m.r); }
      }
    } else {
      // brick lines + merlons
      for (let z = 6; z < hgt - 2; z += 6) {
        if (x1 - x0 > y1 - y0) p.line(p.A(x0, y1, z), p.A(x1, y1, z), "rgba(0,0,0,.18)", 1);
        else p.line(p.A(x1, y0, z), p.A(x1, y1, z), "rgba(0,0,0,.18)", 1);
      }
      const horiz = x1 - x0 > y1 - y0;
      if (horiz) for (let x = x0 + 0.02; x < x1 - 0.1; x += 0.3) p.box(x, y0, x + 0.15, y1, hgt, hgt + 4, m, false);
      else for (let y = y0 + 0.02; y < y1 - 0.1; y += 0.3) p.box(x0, y, x1, y + 0.15, hgt, hgt + 4, m, false);
    }
  };
  if (Wn) arm(0, 0.5 - th, 0.5, 0.5 + th);
  if (N) arm(0.5 - th, 0, 0.5 + th, 0.5);
  const pw = 0.27;
  p.box(0.5 - pw, 0.5 - pw, 0.5 + pw, 0.5 + pw, 0, hgt + (level === 2 ? 8 : 3), level === 0 ? DWOOD : level === 1 ? mat("#b0a893") : mat("#757e8a"));
  if (level === 2) p.hip(0.5 - pw, 0.5 - pw, 0.5 + pw, 0.5 + pw, hgt + 8, 8, mat(COLORS.team[team]), 0.05);
  if (level === 0) p.poly([p.A(0.5 - pw, 0.5 + pw, hgt + 3), p.A(0.5 + pw, 0.5 + pw, hgt + 3), p.A(0.5, 0.5, hgt + 12)], DWOOD.l);
  if (E) arm(0.5, 0.5 - th, 1, 0.5 + th);
  if (S) arm(0.5 - th, 0.5, 0.5 + th, 1);
  s = { c: cv, ax, ay };
  cache.set(key, s);
  return s;
}

export function wallMask(g: { occ: Int32Array; N: number; byId: Map<number, any> }, b: Building) {
  let m = 0;
  const chk = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= g.N || y >= g.N) return false;
    const o = g.byId.get(g.occ[y * g.N + x]);
    return !!o && o.kind === "building" && o.type === "wall" && o.team === b.team;
  };
  if (chk(b.x, b.y - 1)) m |= 1;
  if (chk(b.x + 1, b.y)) m |= 2;
  if (chk(b.x, b.y + 1)) m |= 4;
  if (chk(b.x - 1, b.y)) m |= 8;
  return m;
}

/** Draw dynamic wall attachments. (px,py) = screen pos of the tile's top vertex at ground level */
export function drawAttachment(c: CanvasRenderingContext2D, b: Building, px: number, py: number, mask: number, time: number, scale: number) {
  if (!b.att) return;
  const a = b.att;
  const hgt = WALL_H[b.wlevel];
  const p = new Painter(c, px, py);
  const alongX = !!(mask & 10) && !(mask & 5);
  const m = b.wlevel === 0 ? WOOD : b.wlevel === 1 ? STONE : DSTONE;
  c.save();
  if (!a.done) {
    // scaffolding while attachment is built
    c.globalAlpha = 0.55 + 0.45 * a.progress;
    p.box(0.25, 0.25, 0.75, 0.75, hgt, hgt + 6 + a.progress * 10, DWOOD);
    c.globalAlpha = 1;
    for (const [x, y] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) p.line(p.A(x, y, 0), p.A(x, y, hgt + 18), "#8a6a40", 1.5);
    p.line(p.A(0.2, 0.8, hgt + 18), p.A(0.8, 0.8, hgt + 18), "#8a6a40", 1.5);
    p.line(p.A(0.2, 0.2, hgt + 8), p.A(0.2, 0.8, hgt + 8), "#8a6a40", 1.5);
    c.fillStyle = "rgba(0,0,0,.5)"; c.fillRect(px - 14, py + 4 - hgt - 26, 28, 4);
    c.fillStyle = "#ffd86b"; c.fillRect(px - 14, py + 4 - hgt - 26, 28 * a.progress, 4);
    c.restore();
    return;
  }
  const key = a.key;
  if (key === "gate") {
    const open = b.gateAnim;
    const tm = b.wlevel === 0 ? DWOOD : b.wlevel === 1 ? mat("#a89f88") : mat("#68727e");
    const gh = hgt + 10;
    if (alongX) {
      p.box(0, 0.22, 0.24, 0.78, 0, gh, tm);
      p.box(0.76, 0.22, 1, 0.78, 0, gh, tm);
      p.faceL(0.78, 0.24, 0.76, 0, hgt - 4, "#14110e");
      const w = 0.26 * (1 - open);
      p.faceL(0.78, 0.24, 0.24 + w, 0, hgt - 5, "#6a4a2a"); p.faceL(0.78, 0.76 - w, 0.76, 0, hgt - 5, "#6a4a2a");
      if (open < 0.9) for (let i = 1; i < 4; i++) { p.line(p.A(0.24, 0.78, i * 5), p.A(0.24 + w, 0.78, i * 5), "#3a2412", 1); p.line(p.A(0.76 - w, 0.78, i * 5), p.A(0.76, 0.78, i * 5), "#3a2412", 1); }
      p.box(0.24, 0.22, 0.76, 0.78, hgt - 4, hgt + 3, tm);
    } else {
      p.box(0.22, 0, 0.78, 0.24, 0, gh, tm);
      p.box(0.22, 0.76, 0.78, 1, 0, gh, tm);
      p.faceR(0.78, 0.24, 0.76, 0, hgt - 4, "#14110e");
      const w = 0.26 * (1 - open);
      p.faceR(0.78, 0.24, 0.24 + w, 0, hgt - 5, "#6a4a2a"); p.faceR(0.78, 0.76 - w, 0.76, 0, hgt - 5, "#6a4a2a");
      p.box(0.22, 0.24, 0.78, 0.76, hgt - 4, hgt + 3, tm);
    }
    p.flag(0.5, 0.5, hgt + 3, 14, COLORS.team[b.team], 0.8);
    if (b.gateMode !== "auto") {
      c.font = "bold 9px sans-serif"; c.textAlign = "center";
      c.fillStyle = b.gateMode === "open" ? "#7dff9a" : "#ff8f6b";
      c.fillText(b.gateMode === "open" ? "OPEN" : "LOCKED", px, py - hgt - 26);
    }
  } else if (key === "slit") {
    for (const [fixed, face] of [[alongX ? 0.67 : 0.67, "L"], [0.67, "R"]] as [number, string][]) {
      if (face === "L") { if (alongX || !(mask & 5)) { p.faceL(alongX ? 0.67 : 0.67, 0.4, 0.46, hgt * 0.45, hgt * 0.85, a.flash > 0 ? "#ffd070" : "#0e0c0a"); p.faceL(0.67, 0.55, 0.61, hgt * 0.45, hgt * 0.85, a.flash > 0 ? "#ffd070" : "#0e0c0a"); } }
      else if (!alongX || !(mask & 10)) { p.faceR(fixed, 0.4, 0.46, hgt * 0.45, hgt * 0.85, "#0e0c0a"); p.faceR(fixed, 0.55, 0.61, hgt * 0.45, hgt * 0.85, "#0e0c0a"); }
    }
    p.box(0.38, 0.38, 0.62, 0.62, hgt + 3, hgt + 8, DWOOD, false);
    p.line(p.A(0.5, 0.5, hgt + 8), p.A(0.5 + Math.cos(a.ang) * 0.3, 0.5 + Math.sin(a.ang) * 0.3, hgt + 10), "#ddd", 1.5);
  } else if (key === "walkway") {
    p.box(0.02, 0.02, 0.98, 0.98, hgt, hgt + 3, DWOOD);
    for (let i = 0; i < 5; i++) { p.line(p.A(0.02 + i * 0.24, 0.02, hgt + 3), p.A(0.02 + i * 0.24, 0.98, hgt + 3), "rgba(0,0,0,.25)", 1); }
    for (const [x, y] of [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]]) p.line(p.A(x, y, hgt + 3), p.A(x, y, hgt + 14), "#5a3a1a", 2);
    p.line(p.A(0.05, 0.95, hgt + 13), p.A(0.95, 0.95, hgt + 13), "#5a3a1a", 1.5);
    p.line(p.A(0.95, 0.05, hgt + 13), p.A(0.95, 0.95, hgt + 13), "#5a3a1a", 1.5);
    // little ladder
    p.line(p.A(0.3, 1.0, 0), p.A(0.3, 1.0, hgt), "#6a4a2a", 2); p.line(p.A(0.45, 1.0, 0), p.A(0.45, 1.0, hgt), "#6a4a2a", 2);
    for (let z = 4; z < hgt; z += 5) p.line(p.A(0.3, 1.0, z), p.A(0.45, 1.0, z), "#6a4a2a", 1);
  } else if (key === "ballista") {
    p.box(0.2, 0.2, 0.8, 0.8, hgt, hgt + 4, DWOOD);
    const dx = a.ang, cx = p.px(0.5, 0.5), cy = p.py(0.5, 0.5, hgt + 8);
    const sx = (Math.cos(dx) - Math.sin(dx)) * 32, sy = (Math.cos(dx) + Math.sin(dx)) * 16;
    const l = Math.hypot(sx, sy) || 1, ux = sx / l, uy = sy / l;
    const rec = a.flash > 0 ? -3 : 0;
    c.strokeStyle = "#5a3a1a"; c.lineWidth = 3;
    c.beginPath(); c.moveTo(cx - ux * 6 + ux * rec, cy - uy * 6 + uy * rec); c.lineTo(cx + ux * 14, cy + uy * 14); c.stroke();
    c.lineWidth = 2.5; c.strokeStyle = "#7b5a35";
    c.beginPath(); c.moveTo(cx + ux * 4 - uy * 12, cy + uy * 4 + ux * 12); c.quadraticCurveTo(cx + ux * (a.flash > 0 ? 10 : 0), cy + uy * (a.flash > 0 ? 10 : 0), cx + ux * 4 + uy * 12, cy + uy * 4 - ux * 12); c.stroke();
    c.strokeStyle = "#ddd"; c.lineWidth = 1.5;
    if (a.cd < 3.4) { c.beginPath(); c.moveTo(cx - ux * 2, cy - uy * 2); c.lineTo(cx + ux * 18, cy + uy * 18); c.stroke(); }
    c.fillStyle = "#3a2a1a"; c.beginPath(); c.arc(cx, cy + 3, 3, 0, 7); c.fill();
  } else if (key === "oil") {
    p.box(0.25, 0.25, 0.75, 0.75, hgt, hgt + 3, m);
    const cx = p.px(0.5, 0.5), cy = p.py(0.5, 0.5, hgt + 3);
    const tilt = a.flash > 0 ? 0.5 : 0;
    c.save(); c.translate(cx, cy); c.rotate(tilt);
    c.fillStyle = "#26211c"; c.beginPath(); c.ellipse(0, -7, 11, 8, 0, 0, 7); c.fill();
    c.fillStyle = "#0f0c0a"; c.beginPath(); c.ellipse(0, -11, 9, 4, 0, 0, 7); c.fill();
    c.fillStyle = a.cd <= 0 ? "#ff9a3c" : "#7a4a22"; c.beginPath(); c.ellipse(0, -11, 6, 2.4, 0, 0, 7); c.fill();
    c.restore();
    c.fillStyle = "rgba(255,150,40,.8)";
    for (let i = 0; i < 3; i++) { const f = Math.sin(time * 9 + i * 2) * 2; c.beginPath(); c.moveTo(cx - 6 + i * 6, cy); c.lineTo(cx - 4 + i * 6 + f, cy - 8); c.lineTo(cx - 2 + i * 6, cy); c.fill(); }
  }
  void scale;
  c.restore();
}

// -------------------------------------------------------------- units
const SKIN = "#e8bf98";
function limb(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, w: number) {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round";
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
function drawHorse(c: CanvasRenderingContext2D, ph: number, moving: boolean, coat: string, barding?: string, scale = 1) {
  c.save();
  c.scale(scale, scale);
  const sw = moving ? Math.sin(ph) * 5 : 0;
  c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.ellipse(0, 0, 17, 6, 0, 0, 7); c.fill();
  const leg = (x: number, s: number) => limb(c, x, -10, x + s, -1, shade(coat, 0.7), 3);
  leg(-9, -sw); leg(8, -sw * 0.8); leg(-5, sw); leg(12, sw * 0.8);
  c.fillStyle = coat; c.beginPath(); c.ellipse(0, -15, 15, 7.5, 0, 0, 7); c.fill();
  c.fillStyle = shade(coat, 0.8); c.beginPath(); c.ellipse(-2, -12, 12, 4, 0, 0, 7); c.fill();
  c.fillStyle = coat; c.beginPath(); c.moveTo(11, -19); c.lineTo(19, -29); c.lineTo(24, -26); c.lineTo(15, -12); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(22, -25, 5.5, 3.2, 0.5, 0, 7); c.fill();
  c.fillStyle = "#222"; c.beginPath(); c.arc(21, -27, 1, 0, 7); c.fill();
  c.strokeStyle = shade(coat, 0.45); c.lineWidth = 2.5; c.beginPath(); c.moveTo(-14, -18); c.quadraticCurveTo(-20, -12 + sw * 0.3, -18, -6); c.stroke();
  if (barding) {
    c.fillStyle = barding; c.fillRect(-9, -20, 16, 9);
    c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(-9, -20, 16, 2);
    c.fillStyle = shade(barding, 0.7); c.beginPath(); c.moveTo(15, -24); c.lineTo(22, -30); c.lineTo(24, -26); c.lineTo(18, -20); c.closePath(); c.fill();
  }
  c.restore();
}
function drawHuman(c: CanvasRenderingContext2D, o: { ph: number; moving: boolean; tunic: string; trim: string; helmet?: string; skin?: string; scale?: number; atk: number; hat?: string; cape?: string; y?: number }) {
  c.save();
  c.translate(0, o.y || 0);
  const sc = o.scale || 1;
  c.scale(sc, sc);
  const sw = o.moving ? Math.sin(o.ph) * 4 : 0;
  limb(c, -2, -9, -2 + sw, -1, "#3b2f2a", 3);
  limb(c, 2, -9, 2 - sw, -1, "#4a3b33", 3);
  if (o.cape) { c.fillStyle = o.cape; c.beginPath(); c.moveTo(-4, -22); c.lineTo(-9, -8 + (o.moving ? Math.sin(o.ph * 0.7) * 1.5 : 0)); c.lineTo(3, -9); c.lineTo(4, -22); c.closePath(); c.fill(); }
  c.fillStyle = o.tunic; c.beginPath(); c.roundRect(-5, -23, 10, 15, 3); c.fill();
  c.fillStyle = o.trim; c.fillRect(-5, -11, 10, 2);
  c.fillStyle = o.skin || SKIN; c.beginPath(); c.arc(0, -27, 4.3, 0, 7); c.fill();
  if (o.helmet) { c.fillStyle = o.helmet; c.beginPath(); c.arc(0, -28, 4.8, Math.PI, 0); c.fill(); c.fillRect(-4.8, -28, 9.6, 1.6); }
  if (o.hat) { c.fillStyle = o.hat; c.beginPath(); c.ellipse(0, -29.5, 8, 2.4, 0, 0, 7); c.fill(); c.beginPath(); c.arc(0, -30, 4, Math.PI, 0); c.fill(); }
  c.restore();
}

export function drawUnit(c: CanvasRenderingContext2D, u: Unit, sx: number, sy: number, zoom: number, t: number, selected: boolean, flip: number, inWall = false) {
  const d = UNITS[u.type];
  const team = u.team;
  const tc = COLORS.team[team], tcd = COLORS.teamDark[team], tcl = COLORS.teamLight[team];
  const ph = t * (u.type === "worker" ? 9 : 8) + u.id;
  const moving = u.moving;
  c.save();
  c.translate(sx, sy);
  c.scale(zoom, zoom);
  // ground shadow & selection ring
  if (!inWall) {
    c.fillStyle = "rgba(0,0,0,.28)";
    c.beginPath(); c.ellipse(0, 0, d.radius * 42, d.radius * 21, 0, 0, 7); c.fill();
  }
  if (selected) {
    c.strokeStyle = d.cls === "general" ? "#ffd86b" : "#9dff9d"; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, 1, d.radius * 55, d.radius * 27, 0, 0, 7); c.stroke();
  }
  if (d.cls === "general") {
    c.strokeStyle = "rgba(255,216,107,.8)"; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, 1, d.radius * 62 + Math.sin(t * 3) * 1.5, d.radius * 31, 0, 0, 7); c.stroke();
  }
  c.scale(flip, 1);
  const swing = u.atkAnim > 0 ? Math.sin((1 - u.atkAnim / 0.35) * Math.PI) : 0;
  const bob = moving ? Math.abs(Math.sin(ph)) * 1.2 : 0;
  const key = u.type;
  if (d.cls === "worker") {
    const gathering = u.order.t === "gather" && u.order.sub === "work";
    const building = u.order.t === "build" || u.order.t === "repair";
    drawHuman(c, { ph, moving, tunic: tcl, trim: tcd, hat: "#d9bb62", atk: swing, y: -bob });
    const sw2 = u.atkAnim > 0 ? Math.sin((1 - u.atkAnim / 0.5) * Math.PI) * 1.6 : 0;
    const res = u.order.res || u.carryRes;
    c.save(); c.translate(5, -17 - bob); c.rotate(-0.5 + sw2 * 1.3);
    c.strokeStyle = "#6b4a2b"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -13); c.stroke();
    if (building) { c.fillStyle = "#777"; c.fillRect(-3, -15, 7, 4); }
    else if (res === "wood" && (gathering || u.order.t !== "gather" || true)) { c.fillStyle = "#aaa"; c.beginPath(); c.moveTo(0, -14); c.lineTo(7, -12); c.lineTo(6, -8); c.lineTo(0, -9); c.fill(); }
    else if (res === "stone" || res === "gold") { c.strokeStyle = "#999"; c.lineWidth = 2; c.beginPath(); c.moveTo(-6, -12); c.quadraticCurveTo(0, -17, 6, -12); c.stroke(); }
    else { c.strokeStyle = "#999"; c.lineWidth = 2; c.beginPath(); c.moveTo(-4, -14); c.lineTo(5, -14); c.stroke(); }
    c.restore();
    if (u.carry > 0) {
      const col = u.carryRes === "wood" ? "#a0703c" : u.carryRes === "gold" ? "#ffd94a" : u.carryRes === "stone" ? "#aaa" : "#e5584a";
      c.fillStyle = col; c.beginPath(); c.roundRect(-9, -22 - bob, 6, 6, 2); c.fill();
      c.strokeStyle = "#0004"; c.stroke();
    }
  } else if (key === "light_inf") {
    drawHuman(c, { ph, moving, tunic: tc, trim: "#e7d9b8", helmet: "#8a8f98", atk: swing, y: -bob });
    c.save(); c.translate(5, -16 - bob); c.rotate(-0.7 + swing * 2.2); limb(c, 0, 0, 0, -13, "#cfd4da", 2); limb(c, -2, -2, 2, -2, "#6b4a2b", 2); c.restore();
    c.fillStyle = tcd; c.beginPath(); c.arc(-6, -16 - bob, 3.5, 0, 7); c.fill();
  } else if (key === "heavy_inf") {
    drawHuman(c, { ph, moving, tunic: "#8b929b", trim: tc, helmet: "#aab0b8", scale: 1.1, atk: swing, y: -bob });
    c.fillStyle = tc; c.fillRect(-2, -42 - bob, 3, 5);
    c.save(); c.translate(6, -18 - bob); c.rotate(-0.6 + swing * 2.3); limb(c, 0, 0, 0, -16, "#dfe3e8", 2.6); limb(c, -3, -3, 3, -3, "#3a2a1a", 2.5); c.restore();
    c.fillStyle = tcd; c.beginPath(); c.moveTo(-10, -22 - bob); c.lineTo(-3, -22 - bob); c.lineTo(-3, -10 - bob); c.lineTo(-6.5, -6 - bob); c.lineTo(-10, -10 - bob); c.closePath(); c.fill();
    c.fillStyle = "#e7d9b8"; c.fillRect(-7.5, -19 - bob, 2, 8);
  } else if (key === "spearman") {
    drawHuman(c, { ph, moving, tunic: tcl, trim: tcd, helmet: "#7e8691", atk: swing, y: -bob });
    c.save(); c.translate(5, -14 - bob); c.rotate(-0.15 + swing * 0.9); limb(c, 0, 8, 0, -30, "#7a5a36", 2);
    c.fillStyle = "#e1e5ea"; c.beginPath(); c.moveTo(0, -38); c.lineTo(3, -30); c.lineTo(-3, -30); c.fill(); c.restore();
  } else if (key === "shield") {
    drawHuman(c, { ph, moving, tunic: "#7d8794", trim: tc, helmet: "#9aa2ac", scale: 1.1, atk: swing, y: -bob });
    c.fillStyle = tc; c.strokeStyle = "#3a2a1a"; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(-3, -34 - bob + swing * 2, 15, 28, 3); c.fill(); c.stroke();
    c.fillStyle = "#e7d9b8"; c.fillRect(3, -30 - bob, 3, 20); c.fillRect(-1, -22 - bob, 11, 3);
    c.fillStyle = "#cfa83a"; c.beginPath(); c.arc(4.5, -20.5 - bob, 2.5, 0, 7); c.fill();
  } else if (key === "archer" || key === "g_shadow") {
    const gen = key === "g_shadow";
    drawHuman(c, { ph, moving, tunic: gen ? "#2c3a33" : "#5f8b4c", trim: tc, hat: undefined, helmet: gen ? "#1c2420" : "#3d6b32", cape: gen ? "#1a2a22" : undefined, atk: swing, scale: gen ? 1.1 : 1, y: -bob });
    c.save(); c.translate(6, -19 - bob);
    c.strokeStyle = "#7a4f28"; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 9, -1.2 + (swing ? 0.2 : 0), 1.2); c.stroke();
    c.strokeStyle = "#ddd"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(Math.cos(-1.2) * 9, Math.sin(-1.2) * 9); c.lineTo(swing > 0.3 ? -6 : Math.cos(0) * 9 - 2, 0); c.lineTo(Math.cos(1.2) * 9, Math.sin(1.2) * 9); c.stroke();
    c.restore();
    c.fillStyle = tcd; c.fillRect(-7, -23 - bob, 2, 9);
  } else if (key === "crossbow") {
    drawHuman(c, { ph, moving, tunic: "#6b5d45", trim: tc, helmet: "#8a8f98", atk: swing, y: -bob });
    c.save(); c.translate(6, -17 - bob); c.strokeStyle = "#5a3a1a"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-4, 0); c.lineTo(9, 0); c.stroke();
    c.strokeStyle = "#444"; c.lineWidth = 2; c.beginPath(); c.moveTo(5, -6); c.lineTo(5, 6); c.stroke();
    c.strokeStyle = "#ddd"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(5, -6); c.lineTo(swing > 0.3 ? 5 : 0, 0); c.lineTo(5, 6); c.stroke(); c.restore();
  } else if (key === "medic") {
    drawHuman(c, { ph, moving, tunic: "#f3f1ea", trim: "#4aa86a", hat: undefined, helmet: "#f3f1ea", atk: swing, y: -bob });
    c.fillStyle = "#c92a2a"; c.fillRect(-1, -20 - bob, 2, 7); c.fillRect(-3.5, -17.5 - bob, 7, 2);
    c.save(); c.translate(6, -14 - bob); limb(c, 0, 8, 0, -22, "#7a5a36", 2); c.fillStyle = "#4aa86a"; c.beginPath(); c.arc(0, -24, 3.5, 0, 7); c.fill();
    if (u.atkAnim > 0) { c.fillStyle = "rgba(125,255,154,.5)"; c.beginPath(); c.arc(0, -24, 8, 0, 7); c.fill(); }
    c.restore();
  } else if (key === "light_cav" || key === "scout" || key === "cavalry" || key === "heavy_cav" || key === "g_fox" || key === "g_storm") {
    const heavy = key === "heavy_cav", mid = key === "cavalry";
    const coat = key === "light_cav" ? "#a07a50" : key === "scout" ? "#b8956a" : key === "g_fox" ? "#c7773a" : key === "g_storm" ? "#e8ecf2" : mid ? "#6b4a30" : "#3a2e28";
    drawHorse(c, ph, moving, coat, heavy ? tcd : mid ? tcl : key === "g_storm" ? "#4a6ea8" : undefined, heavy ? 1.12 : 1);
    const yy = -14 - (heavy ? 3 : 0) - bob * 0.5;
    if (key === "scout") {
      drawHuman(c, { ph, moving: false, tunic: "#5b7d4a", trim: "#d9c68a", hat: "#4a6b3a", atk: swing, scale: 0.9, y: yy, cape: "#4a6b3a" });
      c.save(); c.translate(7, yy - 19); c.rotate(-0.4); c.fillStyle = "#b8943a"; c.fillRect(0, -2, 9, 3.5); c.restore();
    } else {
      drawHuman(c, { ph, moving: false, tunic: heavy ? "#9aa1aa" : tc, trim: "#e7d9b8", helmet: heavy || mid ? "#b6bcc4" : "#8a8f98", atk: swing, scale: heavy ? 1.1 : 0.95, y: yy, cape: key === "g_fox" ? "#e86a1a" : key === "g_storm" ? "#2f4f9a" : undefined });
      c.save(); c.translate(7, yy - 18); c.rotate(-0.2 + swing * 0.9); limb(c, -4, 4, 20, -4, "#7a5a36", 2.2);
      c.fillStyle = "#e1e5ea"; c.beginPath(); c.moveTo(24, -5); c.lineTo(18, -6.5); c.lineTo(18, -2.5); c.fill(); c.restore();
      if (heavy || mid) { c.fillStyle = tcd; c.beginPath(); c.roundRect(-8, yy - 21, 8, 13, 3); c.fill(); }
    }
    if (key === "g_storm") { c.strokeStyle = "rgba(150,200,255," + (0.5 + 0.5 * Math.sin(t * 12)) + ")"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-12, -42); c.lineTo(-8, -36); c.lineTo(-12, -34); c.lineTo(-7, -26); c.stroke(); }
  } else if (key === "catapult") {
    c.fillStyle = "#6e4e2c"; c.fillRect(-14, -9, 28, 6);
    c.fillStyle = "#8a6a40"; c.fillRect(-12, -14, 24, 5);
    c.fillStyle = "#5a3e22"; c.beginPath(); c.moveTo(-8, -14); c.lineTo(-4, -30); c.lineTo(0, -30); c.lineTo(0, -14); c.fill();
    for (const x of [-9, 9]) { c.fillStyle = "#3a2a1a"; c.beginPath(); c.arc(x, -4, 6, 0, 7); c.fill(); c.strokeStyle = "#a07a50"; c.lineWidth = 1.5; c.beginPath(); c.arc(x, -4, 4, 0, 7); c.stroke(); }
    const a = u.atkAnim > 0 ? -1.2 + (1 - u.atkAnim / 0.35) * 2.2 : -0.9;
    c.save(); c.translate(-2, -26); c.rotate(a); c.strokeStyle = "#7a5a36"; c.lineWidth = 3.5; c.beginPath(); c.moveTo(-14, 0); c.lineTo(20, 0); c.stroke();
    c.fillStyle = "#555"; c.beginPath(); c.arc(21, 0, 4, 0, 7); c.fill(); if (u.atkAnim <= 0) { c.fillStyle = "#999"; c.beginPath(); c.arc(21, -3, 3.5, 0, 7); c.fill(); } c.restore();
    c.fillStyle = tc; c.fillRect(8, -24, 5, 8);
  } else if (key === "ram") {
    const sw3 = u.atkAnim > 0 ? Math.sin((1 - u.atkAnim / 0.35) * Math.PI) * 6 : 0;
    c.fillStyle = "#3a2a1a"; for (const x of [-12, 8]) { c.beginPath(); c.arc(x, -4, 5.5, 0, 7); c.fill(); c.strokeStyle = "#a07a50"; c.lineWidth = 1.5; c.beginPath(); c.arc(x, -4, 3.5, 0, 7); c.stroke(); }
    c.fillStyle = "#4a3a2a"; c.fillRect(-16 + sw3, -17, 40, 7); c.fillStyle = "#222"; c.beginPath(); c.moveTo(24 + sw3, -17); c.lineTo(31 + sw3, -13.5); c.lineTo(24 + sw3, -10); c.fill();
    c.fillStyle = "#7a5a36"; c.beginPath(); c.moveTo(-16, -17); c.lineTo(-10, -32); c.lineTo(18, -32); c.lineTo(24, -17); c.closePath(); c.fill();
    c.fillStyle = shade("#7a5a36", 0.75); c.fillRect(-14, -22, 36, 3);
    c.fillStyle = tc; c.beginPath(); c.moveTo(-4, -30); c.lineTo(14, -30); c.lineTo(9, -22); c.lineTo(1, -22); c.fill();
  } else if (key === "siege_tower") {
    c.fillStyle = "#3a2a1a"; for (const x of [-12, 10]) { c.beginPath(); c.arc(x, -4, 6, 0, 7); c.fill(); c.strokeStyle = "#a07a50"; c.lineWidth = 1.5; c.beginPath(); c.arc(x, -4, 4, 0, 7); c.stroke(); }
    c.fillStyle = "#7a5a36"; c.fillRect(-16, -48, 32, 44);
    c.fillStyle = shade("#7a5a36", 0.75); c.fillRect(2, -48, 14, 44);
    c.strokeStyle = "#4a3418"; c.lineWidth = 1.5; for (let z = -12; z > -48; z -= 11) { c.beginPath(); c.moveTo(-16, z); c.lineTo(16, z); c.stroke(); }
    c.beginPath(); c.moveTo(-16, -4); c.lineTo(16, -44); c.stroke();
    c.fillStyle = "#1c140c"; c.fillRect(-6, -40, 10, 10);
    c.fillStyle = "#5a3e22"; c.fillRect(-18, -54, 36, 7);
    c.fillStyle = tc; c.beginPath(); c.moveTo(0, -54); c.lineTo(0, -68); c.lineTo(14, -63); c.lineTo(0, -58); c.fill();
    c.strokeStyle = "#4a3a2a"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, -54); c.lineTo(0, -70); c.stroke();
    if (u.cargo.length) { c.fillStyle = "#fff"; c.font = "bold 10px sans-serif"; c.textAlign = "center"; c.fillText(String(u.cargo.length), 0, -33); }
  } else if (d.cls === "general") {
    const g = d.general!;
    if (g === "citadel" || g === "ironclad" || g === "phalanx") {
      const col = g === "ironclad" ? "#6e7580" : g === "phalanx" ? "#b89a3e" : "#8fa0b4";
      drawHuman(c, { ph, moving, tunic: col, trim: tc, helmet: g === "ironclad" ? "#4a5059" : "#c9a13a", scale: 1.25, atk: swing, y: -bob, cape: tc });
      c.fillStyle = tc; c.beginPath(); c.moveTo(-3, -45 - bob); c.lineTo(3, -52 - bob); c.lineTo(5, -44 - bob); c.fill();
      c.save(); c.translate(7, -20 - bob); c.rotate(-0.5 + swing * 2); limb(c, 0, 0, 0, g === "phalanx" ? -26 : -19, "#e9edf1", 3); c.restore();
      c.fillStyle = g === "citadel" ? "#c9a13a" : tcd; c.strokeStyle = "#222"; c.beginPath(); c.roundRect(-14, -30 - bob, 10, 18, 3); c.fill(); c.stroke();
    } else if (g === "strategist") {
      drawHuman(c, { ph, moving, tunic: "#3b4a7a", trim: "#d9b94a", hat: "#3b4a7a", scale: 1.2, atk: swing, y: -bob, cape: "#7a2f6a" });
      c.save(); c.translate(7, -18 - bob); limb(c, 0, 6, 0, -22, "#caa95a", 2); c.fillStyle = "#7ad"; c.beginPath(); c.arc(0, -24, 3.5, 0, 7); c.fill(); c.restore();
    } else if (g === "architect") {
      drawHuman(c, { ph, moving, tunic: "#8a6a3c", trim: "#2a2a2a", hat: "#c9a13a", scale: 1.2, atk: swing, y: -bob });
      c.save(); c.translate(6, -18 - bob); c.rotate(-0.4 + swing * 1.6); limb(c, 0, 0, 0, -15, "#6b4a2b", 2.5); c.fillStyle = "#777"; c.fillRect(-5, -19, 10, 6); c.restore();
      c.fillStyle = "#c9a13a"; c.beginPath(); c.arc(-8, -16 - bob, 3.5, 0, 7); c.fill();
    }
  } else {
    drawHuman(c, { ph, moving, tunic: tc, trim: "#ddd", atk: swing, y: -bob });
  }
  c.restore();
}

// -------------------------------------------------------------- thumbnails for UI
const thumbs = new Map<string, string>();
export function thumb(kind: "b" | "u", key: string, team = 0): string {
  const k = `${kind}_${key}_${team}`;
  let t = thumbs.get(k);
  if (t) return t;
  const [cv, c] = mk(96, 96);
  if (kind === "b") {
    if (key === "wall") {
      const s = wallSprite(10, 1, team);
      c.drawImage(s.c, 48 - s.ax, 66 - s.ay, s.c.width, s.c.height);
    } else {
      const s = buildingSprite(key, team, 1);
      const sc = Math.min(88 / s.c.width, 88 / s.c.height);
      c.save(); c.translate(48, 48); c.scale(sc, sc); c.drawImage(s.c, -s.c.width / 2, -s.c.height / 2 + 6); c.restore();
    }
  } else {
    const d = UNITS[key];
    const fake = { id: 1, type: key, team, moving: false, atkAnim: 0, order: { t: "idle" }, carry: 0, carryRes: null, cargo: [] } as unknown as Unit;
    c.fillStyle = "rgba(255,255,255,.06)"; c.beginPath(); c.arc(48, 52, 40, 0, 7); c.fill();
    const sc = d.cls === "siege" ? 1.5 : d.cls === "cavalry" || d.key === "scout" || d.general === "fox" || d.general === "storm" ? 2.0 : 2.5;
    drawUnit(c, fake, 48, 82, sc, 0, false, 1);
  }
  t = cv.toDataURL();
  thumbs.set(k, t);
  return t;
}

export { WALL_LEVELS };
