import { BUILDINGS, COLORS, UNITS } from "./data";
import { CH, CW } from "./game";
import type { Game } from "./game";
import { MAP_N, T_DEEP, T_DIRT, T_GRASS, T_DARK, T_HILL, T_MOUNT, T_ROCK, T_SAND, T_SHALLOW, hash2 } from "./map";
import { WALL_H, buildingSprite, drawAttachment, drawUnit, nodeSprite, wallMask, wallSprite } from "./sprites";
import type { Building, GNode, Unit } from "./types";

const COL: number[][] = [[28, 82, 136], [76, 148, 176], [218, 200, 146], [102, 156, 70], [66, 116, 54], [142, 112, 76], [134, 130, 122], [124, 156, 80], [110, 106, 104]];

export interface Marker { x: number; y: number; t: number; kind: string }
export interface ViewState {
  cx: number; cy: number; zoom: number;
  sel: Set<number>;
  ghost: null | { key: string; x: number; y: number; ok: boolean; tiles?: { x: number; y: number; ok: boolean }[] };
  box: null | { x0: number; y0: number; x1: number; y1: number };
  markers: Marker[];
  hover: number;
  pickMode: string | null;
}

const isoX = (x: number, y: number) => (x - y) * 32;
const isoY = (x: number, y: number) => (x + y) * 16;
const rgb = (c: number[], f = 1, a = 1) => `rgba(${Math.max(0, Math.min(255, Math.round(c[0] * f)))},${Math.max(0, Math.min(255, Math.round(c[1] * f)))},${Math.max(0, Math.min(255, Math.round(c[2] * f)))},${a})`;

interface Ent { d: number; k: number; e: any }

export class Renderer {
  W = 800; H = 600; dpr = 1;
  ctx: CanvasRenderingContext2D;
  chunks = new Map<number, { c: HTMLCanvasElement; used: number }>();
  frame = 0;
  fog: HTMLCanvasElement; fogCtx: CanvasRenderingContext2D; fogImg: ImageData; fogVer = -1;
  mmTerrain: HTMLCanvasElement; mmNodes: HTMLCanvasElement; mmNodesT = 0;
  list: Ent[] = [];
  screenBuildings = new Map<number, number[]>();

  constructor(public canvas: HTMLCanvasElement, public g: Game) {
    this.ctx = canvas.getContext("2d")!;
    const N = g.N;
    this.fog = document.createElement("canvas");
    this.fog.width = N; this.fog.height = N;
    this.fogCtx = this.fog.getContext("2d")!;
    this.fogImg = this.fogCtx.createImageData(N, N);
    this.mmTerrain = document.createElement("canvas");
    this.mmTerrain.width = N; this.mmTerrain.height = N;
    this.mmNodes = document.createElement("canvas");
    this.mmNodes.width = N; this.mmNodes.height = N;
    this.buildMinimapTerrain();
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = w; this.H = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
  }

  // ------------------------------------------------ coordinates
  toScreen(v: ViewState, x: number, y: number, z = 0) {
    return [(isoX(x, y) - v.cx) * v.zoom + this.W / 2, (isoY(x, y) - z - v.cy) * v.zoom + this.H / 2];
  }
  toTile(v: ViewState, sx: number, sy: number) {
    const wx = (sx - this.W / 2) / v.zoom + v.cx, wy = (sy - this.H / 2) / v.zoom + v.cy;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < 4; i++) {
      const a = wx / 32, b = (wy + z) / 16;
      x = (a + b) / 2; y = (b - a) / 2;
      z = this.g.height(Math.max(0, Math.min(this.g.N - 0.01, x)), Math.max(0, Math.min(this.g.N - 0.01, y)));
    }
    return { x, y };
  }

  // ------------------------------------------------ terrain
  private typeAt(x: number, y: number) {
    const N = this.g.N;
    x = Math.max(0, Math.min(N - 1, x)); y = Math.max(0, Math.min(N - 1, y));
    return this.g.type[y * N + x];
  }
  private renderChunk(cx: number, cy: number): HTMLCanvasElement {
    const g = this.g, N = g.N, V = N + 1;
    const cv = document.createElement("canvas");
    cv.width = CH * 64 + 8; cv.height = CH * 32 + 100;
    const c = cv.getContext("2d")!;
    const ox = CH * 32 + 4, oy = 90;
    const seed = g.map.seed;
    for (let ly = 0; ly < CH; ly++)
      for (let lx = 0; lx < CH; lx++) {
        const x = cx * CH + lx, y = cy * CH + ly;
        const t = g.type[y * N + x];
        const h00 = g.h[y * V + x], h10 = g.h[y * V + x + 1], h11 = g.h[(y + 1) * V + x + 1], h01 = g.h[(y + 1) * V + x];
        const P = (u: number, v: number, h: number) => [ox + (lx + u - ly - v) * 32, oy + (lx + u + ly + v) * 16 - h];
        const T = P(0, 0, h00), R = P(1, 0, h10), B = P(1, 1, h11), L = P(0, 1, h01);
        const gu = (h10 + h11 - h00 - h01) / 2, gv = (h01 + h11 - h00 - h10) / 2;
        let sh = Math.max(-0.3, Math.min(0.32, (gu - gv) * 0.014));
        const avgH = (h00 + h10 + h11 + h01) / 4;
        const rv = hash2(x, y, seed + 5);
        let base = COL[t].slice();
        const jit = (rv - 0.5) * 14;
        base = base.map((v) => v + jit);
        if (t === T_MOUNT) {
          const s = Math.max(0, Math.min(1, (avgH - 58) / 18));
          base = base.map((v, i) => v + ([232, 238, 244][i] - v) * s);
        } else if (t === T_ROCK || t === T_HILL || t === T_GRASS) {
          const f = 1 + avgH / 320;
          base = base.map((v) => v * f);
        }
        if (t === T_DEEP) {
          // depth gradient: darker far from shore
          let wcount = 0;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.typeAt(x + dx, y + dy) === T_DEEP) wcount++;
          const f = 0.78 + (wcount / 25) * 0.3;
          base = base.map((v) => v * f);
        }
        c.beginPath();
        c.moveTo(T[0], T[1]); c.lineTo(R[0], R[1]); c.lineTo(B[0], B[1]); c.lineTo(L[0], L[1]); c.closePath();
        const sf = sh >= 0 ? 1 + sh : 1 + sh * 1.1;
        c.fillStyle = rgb(base, sf);
        c.fill();
        // seam fix
        c.strokeStyle = rgb(base, sf);
        c.lineWidth = 0.8;
        c.stroke();
        // edge blending
        const nb = [[0, -1, T, R], [1, 0, R, B], [0, 1, B, L], [-1, 0, L, T]];
        const water = (q: number) => q === T_DEEP || q === T_SHALLOW;
        for (const [dx, dy, A, Bq] of nb as [number, number, number[], number[]][]) {
          const nt = this.typeAt(x + dx, y + dy);
          if (nt === t) continue;
          const mx = (A[0] + Bq[0]) / 2, my = (A[1] + Bq[1]) / 2;
          const cxm = (T[0] + B[0]) / 2, cym = (T[1] + B[1]) / 2;
          if (water(t) !== water(nt)) {
            if (water(t)) {
              c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 2.2;
              c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(Bq[0], Bq[1]); c.stroke();
              const gr = c.createLinearGradient(mx, my, mx + (cxm - mx) * 0.8, my + (cym - my) * 0.8);
              gr.addColorStop(0, "rgba(220,240,250,.5)"); gr.addColorStop(1, "rgba(220,240,250,0)");
              c.fillStyle = gr; c.beginPath(); c.moveTo(T[0], T[1]); c.lineTo(R[0], R[1]); c.lineTo(B[0], B[1]); c.lineTo(L[0], L[1]); c.closePath(); c.fill();
            } else {
              const gr = c.createLinearGradient(mx, my, mx + (cxm - mx) * 0.7, my + (cym - my) * 0.7);
              gr.addColorStop(0, "rgba(60,50,30,.28)"); gr.addColorStop(1, "rgba(60,50,30,0)");
              c.fillStyle = gr; c.beginPath(); c.moveTo(T[0], T[1]); c.lineTo(R[0], R[1]); c.lineTo(B[0], B[1]); c.lineTo(L[0], L[1]); c.closePath(); c.fill();
            }
            continue;
          }
          const nc = COL[nt];
          const gr = c.createLinearGradient(mx, my, mx + (cxm - mx) * 0.85, my + (cym - my) * 0.85);
          gr.addColorStop(0, rgb(nc, sf, 0.8)); gr.addColorStop(1, rgb(nc, sf, 0));
          c.fillStyle = gr;
          c.beginPath(); c.moveTo(T[0], T[1]); c.lineTo(R[0], R[1]); c.lineTo(B[0], B[1]); c.lineTo(L[0], L[1]); c.closePath(); c.fill();
        }
        // details
        const n = rv;
        const pt = (u: number, v: number) => [ox + (lx + u - ly - v) * 32, oy + (lx + u + ly + v) * 16 - (h00 + (h10 - h00) * u + (h01 - h00) * v + (h00 - h10 - h01 + h11) * u * v)];
        const r2 = (k: number) => hash2(x * 7 + k, y * 13 + k * 3, seed + 31);
        if (t === T_GRASS || t === T_DARK || t === T_HILL) {
          const nT = t === T_DARK ? 4 : 3;
          for (let k = 0; k < nT; k++) {
            const p = pt(0.15 + r2(k) * 0.7, 0.15 + r2(k + 9) * 0.7);
            c.strokeStyle = rgb(base, t === T_DARK ? 0.62 : 0.78, 0.8); c.lineWidth = 1;
            c.beginPath(); c.moveTo(p[0] - 2, p[1]); c.lineTo(p[0] - 3, p[1] - 4); c.moveTo(p[0], p[1]); c.lineTo(p[0], p[1] - 5); c.moveTo(p[0] + 2, p[1]); c.lineTo(p[0] + 3, p[1] - 4); c.stroke();
          }
          if (t !== T_DARK && n > 0.88) {
            const p = pt(0.3 + r2(3) * 0.4, 0.3 + r2(4) * 0.4);
            c.fillStyle = ["#fff6d8", "#ffd84a", "#f08ab0", "#b59bff"][Math.floor(r2(5) * 4)];
            for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(p[0] + k * 3 - 3, p[1] + (k % 2) * 2, 1.4, 0, 7); c.fill(); }
          }
          if (t === T_DARK && n > 0.93) { const p = pt(0.5, 0.5); c.fillStyle = "#c8553a"; c.beginPath(); c.arc(p[0], p[1] - 2, 1.8, 0, 7); c.fill(); c.fillStyle = "#e8e0c8"; c.fillRect(p[0] - 0.5, p[1] - 2, 1, 3); }
        } else if (t === T_DIRT || t === T_ROCK) {
          for (let k = 0; k < 3; k++) {
            const p = pt(0.15 + r2(k) * 0.7, 0.15 + r2(k + 9) * 0.7);
            c.fillStyle = rgb(base, 0.74, 0.7); c.beginPath(); c.ellipse(p[0], p[1], 2 + r2(k + 3) * 2, 1.2, 0, 0, 7); c.fill();
            if (k === 0) { c.fillStyle = rgb(base, 1.18, 0.6); c.beginPath(); c.ellipse(p[0] - 1, p[1] - 1, 1.5, 0.8, 0, 0, 7); c.fill(); }
          }
          if (t === T_ROCK && n > 0.6) { const a = pt(0.2, 0.3), b = pt(0.6, 0.7); c.strokeStyle = rgb(base, 0.6, 0.6); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo((a[0] + b[0]) / 2 + 3, (a[1] + b[1]) / 2 - 2); c.lineTo(b[0], b[1]); c.stroke(); }
        } else if (t === T_SAND) {
          c.strokeStyle = rgb(base, 0.86, 0.6); c.lineWidth = 1;
          for (let k = 0; k < 2; k++) { const p = pt(0.2 + r2(k) * 0.5, 0.2 + r2(k + 5) * 0.6); c.beginPath(); c.moveTo(p[0] - 5, p[1]); c.quadraticCurveTo(p[0], p[1] - 2, p[0] + 5, p[1]); c.stroke(); }
          if (n > 0.9) { const p = pt(0.5, 0.5); c.fillStyle = "#f6e9d8"; c.beginPath(); c.arc(p[0], p[1], 1.5, 0, 7); c.fill(); }
        } else if (t === T_SHALLOW) {
          for (let k = 0; k < 3; k++) { const p = pt(0.2 + r2(k) * 0.6, 0.2 + r2(k + 7) * 0.6); c.fillStyle = "rgba(235,235,215,.45)"; c.beginPath(); c.arc(p[0], p[1], 1.2, 0, 7); c.fill(); }
          let nearLand = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!water(this.typeAt(x + dx, y + dy))) nearLand = true;
          if (nearLand && n > 0.55) {
            const p = pt(0.5, 0.5);
            for (let k = 0; k < 3; k++) { c.strokeStyle = "#5b7a2e"; c.lineWidth = 1.3; c.beginPath(); c.moveTo(p[0] - 3 + k * 3, p[1]); c.lineTo(p[0] - 3 + k * 3 + (k - 1), p[1] - 11 - k); c.stroke(); c.fillStyle = "#6b4a2b"; c.fillRect(p[0] - 4 + k * 3 + (k - 1), p[1] - 14 - k, 2, 4); }
          }
        } else if (t === T_MOUNT) {
          c.strokeStyle = "rgba(40,40,50,.35)"; c.lineWidth = 1;
          const a = pt(0.2, 0.2), b = pt(0.8, 0.8);
          c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1] - 2); c.stroke();
        }
      }
    return cv;
  }

  private drawTerrain(v: ViewState) {
    const c = this.ctx;
    const g = this.g;
    const vis: [number, number, number][] = [];
    for (let cy = 0; cy < CW; cy++)
      for (let cx = 0; cx < CW; cx++) {
        // bounding box in world iso space
        const x0 = isoX(cx * CH, (cy + 1) * CH), x1 = isoX((cx + 1) * CH, cy * CH);
        const y0 = isoY(cx * CH, cy * CH) - 90, y1 = isoY((cx + 1) * CH, (cy + 1) * CH) + 10;
        const sx0 = (x0 - v.cx) * v.zoom + this.W / 2, sx1 = (x1 - v.cx) * v.zoom + this.W / 2;
        const sy0 = (y0 - v.cy) * v.zoom + this.H / 2, sy1 = (y1 - v.cy) * v.zoom + this.H / 2;
        if (sx1 < -10 || sx0 > this.W + 10 || sy1 < -10 || sy0 > this.H + 10) continue;
        vis.push([cx + cy, cx, cy]);
      }
    vis.sort((a, b) => a[0] - b[0]);
    for (const [, cx, cy] of vis) {
      const key = cy * CW + cx;
      let ch = this.chunks.get(key);
      if (!ch || g.dirtyChunks.has(key)) {
        ch = { c: this.renderChunk(cx, cy), used: this.frame };
        this.chunks.set(key, ch);
        g.dirtyChunks.delete(key);
      }
      ch.used = this.frame;
      const ox = CH * 32 + 4, oy = 90;
      const wx = isoX(cx * CH, cy * CH) - ox, wy = isoY(cx * CH, cy * CH) - oy;
      c.drawImage(ch.c, (wx - v.cx) * v.zoom + this.W / 2, (wy - v.cy) * v.zoom + this.H / 2, ch.c.width * v.zoom, ch.c.height * v.zoom);
    }
    if (this.chunks.size > 64) {
      const arr = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < arr.length - 48; i++) this.chunks.delete(arr[i][0]);
    }
  }

  private visibleTileRange(v: ViewState) {
    const corners = [[0, 0], [this.W, 0], [0, this.H], [this.W, this.H]].map(([sx, sy]) => this.toTile(v, sx, sy));
    const N = this.g.N;
    let x0 = N, x1 = 0, y0 = N, y1 = 0;
    for (const p of corners) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    return { x0: Math.max(0, Math.floor(x0) - 2), x1: Math.min(N - 1, Math.ceil(x1) + 4), y0: Math.max(0, Math.floor(y0) - 2), y1: Math.min(N - 1, Math.ceil(y1) + 4) };
  }

  private drawWaterShimmer(v: ViewState, t: number) {
    const g = this.g, c = this.ctx, N = g.N;
    const r = this.visibleTileRange(v);
    c.lineWidth = 1.2;
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) {
        const tt = g.type[y * N + x];
        if (tt !== T_DEEP && tt !== T_SHALLOW) continue;
        const hv = hash2(x, y, 99);
        if (hv > 0.45) continue;
        const ph = Math.sin(t * 1.4 + hv * 40) * 0.5 + 0.5;
        const p = this.toScreen(v, x + 0.3 + hv, y + 0.5, 0);
        c.strokeStyle = `rgba(255,255,255,${0.12 + ph * 0.28})`;
        const w = (6 + hv * 8) * v.zoom;
        c.beginPath(); c.moveTo(p[0] - w, p[1]); c.quadraticCurveTo(p[0], p[1] - 2 * v.zoom * (0.5 + ph), p[0] + w, p[1]); c.stroke();
      }
  }

  // ------------------------------------------------ main render
  render(v: ViewState, t: number) {
    this.frame++;
    const g = this.g, c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = "#0a0d14";
    c.fillRect(0, 0, this.W, this.H);
    c.imageSmoothingEnabled = true;
    this.drawTerrain(v);
    this.drawWaterShimmer(v, t);
    // ruins
    for (const r of g.ruins) {
      const p = this.toScreen(v, r.x, r.y, g.height(r.x + r.w / 2, r.y + r.h / 2));
      c.globalAlpha = Math.min(1, r.t / 8) * 0.8;
      c.fillStyle = "#4a3f33";
      c.beginPath();
      c.moveTo(p[0], p[1]); c.lineTo(p[0] + r.w * 32 * v.zoom, p[1] + r.w * 16 * v.zoom);
      c.lineTo(p[0] + (r.w - r.h) * 32 * v.zoom, p[1] + (r.w + r.h) * 16 * v.zoom); c.lineTo(p[0] - r.h * 32 * v.zoom, p[1] + r.h * 16 * v.zoom); c.closePath(); c.fill();
      c.fillStyle = "#6b5c48";
      for (let i = 0; i < r.w * r.h; i++) { const q = this.toScreen(v, r.x + hash2(i, r.x, 3) * r.w, r.y + hash2(i, r.y, 4) * r.h, 2); c.fillRect(q[0], q[1], 5 * v.zoom, 3 * v.zoom); }
      c.globalAlpha = 1;
    }
    // traps
    for (const tr of g.traps) {
      if (tr.gone && tr.flash <= 0) continue;
      if (!tr.revealed[0] && tr.flash <= 0) continue;
      const p = this.toScreen(v, tr.x, tr.y, g.height(tr.x, tr.y));
      if (p[0] < -30 || p[0] > this.W + 30 || p[1] < -30 || p[1] > this.H + 30) continue;
      c.save(); c.translate(p[0], p[1]); c.scale(v.zoom, v.zoom);
      c.fillStyle = tr.flash > 0 ? `rgba(255,80,40,${tr.flash})` : "rgba(40,20,10,.6)";
      c.beginPath(); c.ellipse(0, 0, 14, 7, 0, 0, 7); c.fill();
      if (!tr.gone) { c.fillStyle = "#c9c9c9"; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; c.beginPath(); c.moveTo(Math.cos(a) * 9 - 1.5, Math.sin(a) * 4.5); c.lineTo(Math.cos(a) * 9, Math.sin(a) * 4.5 - 7); c.lineTo(Math.cos(a) * 9 + 1.5, Math.sin(a) * 4.5); c.fill(); } }
      c.restore();
    }
    // ghost footprint & selection ground marks
    this.drawGroundMarks(v, t);
    // entities
    this.drawEntities(v, t);
    this.drawProjectiles(v, t);
    this.drawParticles(v, t);
    // alerts
    for (const p of g.pingList) {
      if (p.team !== 0) continue;
      const s = this.toScreen(v, p.x, p.y, 0);
      const k = (g.time - p.t) % 1.5;
      c.strokeStyle = `rgba(255,90,70,${1 - k / 1.5})`; c.lineWidth = 3;
      c.beginPath(); c.ellipse(s[0], s[1], (20 + k * 60) * v.zoom, (10 + k * 30) * v.zoom, 0, 0, 7); c.stroke();
    }
    this.drawFog(v);
    // floaters
    for (const f of g.floaters) {
      if (!g.explored(0, f.x, f.y)) continue;
      const p = this.toScreen(v, f.x, f.y, g.height(f.x, f.y) + f.z);
      c.globalAlpha = Math.min(1, f.life * 1.4);
      c.font = `${f.big ? "bold 15px" : "bold 11px"} system-ui, sans-serif`;
      c.textAlign = "center";
      c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,.75)"; c.strokeText(f.text, p[0], p[1]);
      c.fillStyle = f.color; c.fillText(f.text, p[0], p[1]);
      c.globalAlpha = 1;
    }
    if (v.box) {
      c.fillStyle = "rgba(120,255,140,.15)"; c.strokeStyle = "rgba(150,255,170,.9)"; c.lineWidth = 1.5;
      const x = Math.min(v.box.x0, v.box.x1), y = Math.min(v.box.y0, v.box.y1), w = Math.abs(v.box.x1 - v.box.x0), h = Math.abs(v.box.y1 - v.box.y0);
      c.fillRect(x, y, w, h); c.strokeRect(x, y, w, h);
    }
  }

  private drawDiamond(v: ViewState, x: number, y: number, w: number, h: number, fill: string, stroke?: string, lift = 0) {
    const c = this.ctx;
    const z = this.g.height(x + w / 2, y + h / 2) + lift;
    const T = this.toScreen(v, x, y, z), R = this.toScreen(v, x + w, y, z), B = this.toScreen(v, x + w, y + h, z), L = this.toScreen(v, x, y + h, z);
    c.beginPath(); c.moveTo(T[0], T[1]); c.lineTo(R[0], R[1]); c.lineTo(B[0], B[1]); c.lineTo(L[0], L[1]); c.closePath();
    c.fillStyle = fill; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  }

  private drawGroundMarks(v: ViewState, t: number) {
    const g = this.g, c = this.ctx;
    // selected buildings footprint
    for (const id of v.sel) {
      const b = g.building(id);
      if (!b) continue;
      this.drawDiamond(v, b.x - 0.1, b.y - 0.1, b.w + 0.2, b.h + 0.2, "rgba(255,255,255,.08)", b.team === 0 ? "rgba(140,255,160,.95)" : "rgba(255,120,100,.95)");
      if (b.rally && b.team === 0) {
        const p = this.toScreen(v, b.rally.x, b.rally.y, g.height(b.rally.x, b.rally.y));
        c.strokeStyle = "#ffd86b"; c.lineWidth = 2; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0], p[1] - 24 * v.zoom); c.stroke();
        c.fillStyle = "#ffd86b"; c.beginPath(); c.moveTo(p[0], p[1] - 24 * v.zoom); c.lineTo(p[0] + 14 * v.zoom, p[1] - 19 * v.zoom); c.lineTo(p[0], p[1] - 14 * v.zoom); c.fill();
        const q = this.toScreen(v, g.cx(b), g.cy(b), 0);
        c.setLineDash([5, 5]); c.strokeStyle = "rgba(255,216,107,.6)"; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(p[0], p[1]); c.stroke(); c.setLineDash([]);
      }
      // ranges for towers
      const d = BUILDINGS[b.type];
      if (d.atk && b.team === 0) {
        const p = this.toScreen(v, g.cx(b), g.cy(b), 0);
        c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1.5; c.setLineDash([6, 6]);
        c.beginPath(); c.ellipse(p[0], p[1], d.atk.range * 45.25 * v.zoom, d.atk.range * 22.6 * v.zoom, 0, 0, 7); c.stroke(); c.setLineDash([]);
      }
      if (b.type === "wall" && b.att && b.att.done && b.team === 0 && (b.att.key === "slit" || b.att.key === "ballista" || b.att.key === "oil")) {
        const r = b.att.key === "slit" ? 7 : b.att.key === "ballista" ? 12 : 2.6;
        const p = this.toScreen(v, b.x + 0.5, b.y + 0.5, 0);
        c.strokeStyle = "rgba(255,200,120,.45)"; c.lineWidth = 1.5; c.setLineDash([6, 6]);
        c.beginPath(); c.ellipse(p[0], p[1], r * 45.25 * v.zoom, r * 22.6 * v.zoom, 0, 0, 7); c.stroke(); c.setLineDash([]);
      }
    }
    // selected unit anchors (defend / protect / patrol)
    for (const id of v.sel) {
      const u = g.unit(id);
      if (!u || u.team !== 0) continue;
      if (u.stance === "defend" || (u.stance === "hold" && false)) {
        const p = this.toScreen(v, u.hx, u.hy, g.height(u.hx, u.hy));
        c.strokeStyle = "rgba(120,200,255,.55)"; c.lineWidth = 1.5; c.setLineDash([4, 5]);
        c.beginPath(); c.ellipse(p[0], p[1], u.leash * 45 * v.zoom, u.leash * 22.6 * v.zoom, 0, 0, 7); c.stroke(); c.setLineDash([]);
      } else if (u.stance === "protect") {
        const b = g.building(u.protectId);
        if (b) { const p = this.toScreen(v, g.cx(b), g.cy(b), 0); c.strokeStyle = "rgba(255,230,120,.5)"; c.setLineDash([4, 5]); c.beginPath(); c.ellipse(p[0], p[1], 9 * 45 * v.zoom, 9 * 22.6 * v.zoom, 0, 0, 7); c.stroke(); c.setLineDash([]); }
      } else if (u.order.t === "patrol" && u.patrol) {
        const a = this.toScreen(v, u.patrol[0].x, u.patrol[0].y, 0), b2 = this.toScreen(v, u.patrol[1].x, u.patrol[1].y, 0);
        c.strokeStyle = "rgba(255,255,255,.5)"; c.setLineDash([6, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); c.stroke(); c.setLineDash([]);
        c.fillStyle = "#fff"; c.beginPath(); c.arc(a[0], a[1], 3, 0, 7); c.arc(b2[0], b2[1], 3, 0, 7); c.fill();
      }
      // path preview for selected movers
      if (u.path && u.order.t !== "idle" && u.order.t !== "gather") {
        c.strokeStyle = "rgba(255,255,255,.25)"; c.lineWidth = 1; c.beginPath();
        let p = this.toScreen(v, u.x, u.y, 0); c.moveTo(p[0], p[1]);
        for (let i = u.pi; i < u.path.length / 2; i++) { p = this.toScreen(v, u.path[i * 2], u.path[i * 2 + 1], 0); c.lineTo(p[0], p[1]); }
        c.stroke();
      }
    }
    // order markers
    for (const m of v.markers) {
      const age = (performance.now() - m.t) / 700;
      if (age > 1) continue;
      const p = this.toScreen(v, m.x, m.y, g.height(m.x, m.y));
      const col = m.kind === "attack" ? "255,90,70" : m.kind === "build" ? "255,216,107" : "140,255,160";
      c.strokeStyle = `rgba(${col},${1 - age})`; c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(p[0], p[1], (28 - age * 16) * v.zoom, (14 - age * 8) * v.zoom, 0, 0, 7); c.stroke();
      c.fillStyle = `rgba(${col},${1 - age})`;
      c.beginPath(); c.moveTo(p[0], p[1] - (4 + age * 6) * v.zoom); c.lineTo(p[0] - 6 * v.zoom, p[1] - (14 + age * 6) * v.zoom); c.lineTo(p[0] + 6 * v.zoom, p[1] - (14 + age * 6) * v.zoom); c.fill();
    }
    // ghost
    const gh = v.ghost;
    if (gh) {
      const d = BUILDINGS[gh.key];
      const tiles = gh.tiles || [{ x: gh.x, y: gh.y, ok: gh.ok }];
      for (const tl of tiles) this.drawDiamond(v, tl.x, tl.y, d.w, d.h, tl.ok ? "rgba(80,255,120,.35)" : "rgba(255,70,60,.4)", tl.ok ? "rgba(120,255,150,.9)" : "rgba(255,110,90,.9)");
      for (const tl of tiles) {
        let s;
        let wmask = 0;
        if (gh.key === "wall") { s = wallSprite(wmask, g.teams[0].mods.wallLevel, 0); }
        else s = buildingSprite(gh.key, 0, 1);
        const z = g.height(tl.x + d.w / 2, tl.y + d.h / 2);
        const p = this.toScreen(v, tl.x, tl.y, z);
        c.globalAlpha = 0.6 + 0.15 * Math.sin(t * 6);
        c.drawImage(s.c, p[0] - s.ax * v.zoom, p[1] - s.ay * v.zoom, s.c.width * v.zoom, s.c.height * v.zoom);
        c.globalAlpha = 1;
      }
    }
    void t;
  }

  private drawEntities(v: ViewState, t: number) {
    const g = this.g, c = this.ctx, N = g.N;
    const list = this.list;
    list.length = 0;
    const W = this.W, H = this.H, z = v.zoom;
    const onScreen = (x: number, y: number, mx: number, my: number) => {
      const sx = (isoX(x, y) - v.cx) * z + W / 2, sy = (isoY(x, y) - v.cy) * z + H / 2;
      return sx > -mx && sx < W + mx && sy > -my * 0.4 && sy < H + my;
    };
    for (const b of g.buildings) {
      if (b.dead) continue;
      if (b.team !== 0 && !g.explored(0, b.x + b.w / 2, b.y + b.h / 2)) continue;
      if (!onScreen(b.x + b.w / 2, b.y + b.h / 2, (b.w + b.h) * 36 * z + 60, 140 * z + (b.w + b.h) * 20 * z)) continue;
      list.push({ d: b.x + b.w / 2 + b.y + b.h / 2 + (b.type === "wall" ? 0.4 : 0), k: 0, e: b });
    }
    for (const n of g.nodes) {
      if (n.dead || !g.explored(0, n.x, n.y)) continue;
      if (!onScreen(n.x + 0.5, n.y + 0.5, 90 * z, 120 * z)) continue;
      list.push({ d: n.x + n.y + 1, k: 1, e: n });
    }
    for (const u of g.units) {
      if (u.dead) continue;
      if (u.inside) {
        const h = g.byId.get(u.inside);
        if (!h || h.kind !== "building" || h.type !== "wall") continue;
      }
      if (u.team !== 0) {
        if (!g.visible(0, u.x, u.y)) continue;
      }
      if (!onScreen(u.x, u.y, 70 * z, 90 * z)) continue;
      list.push({ d: u.x + u.y + (u.inside ? 0.6 : 0), k: 2, e: u });
    }
    list.sort((a, b) => a.d - b.d);
    const barQueue: { sx: number; sy: number; hp: number; kind: number; w: number; extra?: number }[] = [];
    for (const it of list) {
      if (it.k === 0) this.drawBuilding(v, it.e as Building, t, barQueue);
      else if (it.k === 1) {
        const n = it.e as GNode;
        const s = nodeSprite(n);
        const p = this.toScreen(v, n.x + 0.5, n.y + 0.5, g.height(n.x + 0.5, n.y + 0.5));
        let ox = 0;
        if (n.shake > 0) { n.shake -= 0.016; ox = Math.sin(t * 50) * 1.4 * n.shake * 3; }
        const sway = n.type === "tree" ? Math.sin(t * 1.3 + n.x * 3.1 + n.y) * 0.7 : 0;
        c.drawImage(s.c, p[0] - s.ax * z + (ox + sway) * z, p[1] - s.ay * z, s.c.width * z, s.c.height * z);
        if (n.type === "landmark" && g.explored(0, n.x, n.y) && v.zoom > 0.5) {
          c.font = "bold 10px system-ui"; c.textAlign = "center"; c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,.7)";
          c.strokeText(n.name || "", p[0], p[1] - s.ay * z * 0.8); c.fillStyle = "#ffe9a8"; c.fillText(n.name || "", p[0], p[1] - s.ay * z * 0.8);
        }
        if (v.hover === n.id) {
          c.font = "bold 11px system-ui"; c.textAlign = "center"; c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,.8)";
          const tx = n.type === "landmark" ? n.name || "" : `${n.type === "tree" ? "Tree" : n.type === "rock" ? "Stone" : n.type === "gold" ? "Gold" : "Berries"} · ${Math.round(n.amount)}`;
          c.strokeText(tx, p[0], p[1] - 40 * z); c.fillStyle = "#fff"; c.fillText(tx, p[0], p[1] - 40 * z);
        }
      } else {
        const u = it.e as Unit;
        const zz = g.height(u.x, u.y) + (u.inside ? WALL_H[(g.byId.get(u.inside) as Building)?.wlevel || 0] + 4 : 0);
        const p = this.toScreen(v, u.x, u.y, zz);
        const sel = v.sel.has(u.id);
        const flip = Math.cos(u.face) - Math.sin(u.face) >= 0 ? 1 : -1;
        const stealth = u.stealthUntil > g.time;
        if (stealth) c.globalAlpha = u.team === 0 ? 0.55 : 0.4;
        drawUnit(c, u, p[0], p[1], z, t, sel, flip, !!u.inside);
        c.globalAlpha = 1;
        if (u.stun > 0) { c.fillStyle = "#ffe066"; for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; c.beginPath(); c.arc(p[0] + Math.cos(a) * 9 * z, p[1] - 40 * z + Math.sin(a) * 3 * z, 2 * z, 0, 7); c.fill(); } }
        if (u.full && u.team === 0) { c.font = `bold ${13 * z}px system-ui`; c.textAlign = "center"; c.fillStyle = "#ff6b5b"; c.strokeStyle = "#000"; c.lineWidth = 3; c.strokeText("!", p[0], p[1] - 40 * z); c.fillText("!", p[0], p[1] - 40 * z); }
        if (u.abilityUntil > g.time) { c.strokeStyle = `rgba(255,216,107,${0.5 + 0.3 * Math.sin(t * 8)})`; c.lineWidth = 2; c.beginPath(); c.ellipse(p[0], p[1], 30 * z, 15 * z, 0, 0, 7); c.stroke(); }
        if (sel || u.hp < u.maxHp || v.hover === u.id || UNITS[u.type].cls === "general") barQueue.push({ sx: p[0], sy: p[1] - (UNITS[u.type].cls === "cavalry" || u.type === "scout" ? 48 : UNITS[u.type].cls === "siege" ? 56 : 44) * z, hp: u.hp / u.maxHp, kind: u.team === 0 ? 0 : 1, w: (UNITS[u.type].cls === "siege" ? 34 : 24) * Math.max(0.8, z), extra: UNITS[u.type].cls === "general" ? 1 : 0 });
      }
    }
    for (const b of barQueue) {
      c.fillStyle = "rgba(0,0,0,.65)"; c.fillRect(b.sx - b.w / 2 - 1, b.sy - 1, b.w + 2, 5);
      c.fillStyle = b.kind === 3 ? "#ffd86b" : b.hp > 0.5 ? (b.kind === 0 ? "#6be36b" : "#ff7a6b") : b.hp > 0.25 ? "#ffcf4a" : "#ff4a3a";
      c.fillRect(b.sx - b.w / 2, b.sy, b.w * Math.max(0, b.hp), 3);
      if (b.extra) { c.fillStyle = "#ffd86b"; c.fillRect(b.sx - b.w / 2, b.sy - 3, b.w, 1.5); }
    }
    // lightning
    for (const bl of g.bolts) {
      const p = this.toScreen(v, bl.x, bl.y, g.height(bl.x, bl.y));
      c.strokeStyle = `rgba(200,230,255,${bl.t / 0.4})`; c.lineWidth = 3 * z;
      c.beginPath(); let x = p[0] + (Math.random() - 0.5) * 6, y = p[1] - 220 * z; c.moveTo(x, y);
      for (let i = 0; i < 7; i++) { x = p[0] + (Math.random() - 0.5) * 26 * z; y += (p[1] - (p[1] - 220 * z)) / 7; c.lineTo(x, y); }
      c.lineTo(p[0], p[1]); c.stroke();
      c.fillStyle = `rgba(255,255,255,${bl.t / 0.8})`; c.beginPath(); c.ellipse(p[0], p[1], 30 * z, 14 * z, 0, 0, 7); c.fill();
    }
    void N;
  }

  private drawBuilding(v: ViewState, b: Building, t: number, bars: { sx: number; sy: number; hp: number; kind: number; w: number; extra?: number }[]) {
    const g = this.g, c = this.ctx, z = v.zoom;
    const d = BUILDINGS[b.type];
    const hz = g.height(b.x + b.w / 2, b.y + b.h / 2);
    const p = this.toScreen(v, b.x, b.y, b.type === "wall" ? g.height(b.x + 0.5, b.y + 0.5) : hz);
    let s;
    let mask = 0;
    if (b.type === "wall") { mask = wallMask(g, b); s = wallSprite(mask, b.wlevel, b.team); }
    else s = buildingSprite(b.type, b.team, b.level);
    const dx = p[0] - s.ax * z, dy = p[1] - s.ay * z;
    const sw = s.c.width * z, sh = s.c.height * z;
    if (!b.done) {
      const prog = Math.max(0.04, b.progress);
      // foundation
      this.drawDiamond(v, b.x, b.y, b.w, b.h, "rgba(110,86,56,.65)", "rgba(60,44,24,.7)");
      const cut = Math.floor(s.c.height * (1 - prog));
      c.drawImage(s.c, 0, cut, s.c.width, s.c.height - cut, dx, dy + cut * z, sw, sh - cut * z);
      // scaffolding
      c.strokeStyle = "rgba(150,110,60,.9)"; c.lineWidth = 1.6;
      const top = d.height * Math.min(1, prog + 0.15);
      const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
      for (const [cx2, cy2] of corners) { const a = this.toScreen(v, cx2, cy2, hz), bb = this.toScreen(v, cx2, cy2, hz + top + 8); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(bb[0], bb[1]); c.stroke(); }
      for (let k = 1; k <= 2; k++) {
        const zz = hz + (top * k) / 2.2;
        c.beginPath(); const q = corners.map(([x, y]) => this.toScreen(v, x, y, zz)); c.moveTo(q[2][0], q[2][1]); c.lineTo(q[3][0], q[3][1]); c.lineTo(q[1][0], q[1][1]); c.stroke();
      }
      bars.push({ sx: p[0] + (b.w - b.h) * 16 * z, sy: p[1] + (b.w + b.h) * 8 * z - d.height * z - 8, hp: b.progress, kind: 3, w: 36 });
    } else {
      c.drawImage(s.c, dx, dy, sw, sh);
      if (b.flash > 0) {
        c.globalCompositeOperation = "lighter"; c.globalAlpha = Math.min(0.5, b.flash * 3);
        c.drawImage(s.c, dx, dy, sw, sh);
        c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
      }
      if (b.type === "wall") {
        const wp = this.toScreen(v, b.x, b.y, g.height(b.x + 0.5, b.y + 0.5));
        if (b.att) {
          c.save(); c.translate(wp[0], wp[1]); c.scale(z, z); drawAttachment(c, b, 0, 0, mask, t, z); c.restore();
        }
      }
      // animated extras
      if (b.type === "beacon_tower" && b.beaconLit > 0) {
        const q = this.toScreen(v, g.cx(b), g.cy(b), hz + d.height + 6);
        const r = (8 + Math.sin(t * 12) * 2) * z;
        const gr = c.createRadialGradient(q[0], q[1], 1, q[0], q[1], r * 2.2);
        gr.addColorStop(0, "rgba(255,230,140,.95)"); gr.addColorStop(0.4, "rgba(255,140,40,.7)"); gr.addColorStop(1, "rgba(255,80,0,0)");
        c.fillStyle = gr; c.beginPath(); c.arc(q[0], q[1] - r, r * 2.2, 0, 7); c.fill();
      }
      if (b.type === "blacksmith" || b.type === "town_center") {
        if (b.type === "blacksmith") {
          const q = this.toScreen(v, b.x + 0.6, b.y + b.h, hz + 8);
          c.fillStyle = `rgba(255,140,40,${0.35 + 0.2 * Math.sin(t * 9)})`; c.beginPath(); c.ellipse(q[0] + 14 * z, q[1] - 4 * z, 6 * z, 4 * z, 0, 0, 7); c.fill();
        }
      }
      if (b.queue.length && b.team === 0 && b.queue[0].kind === "unit") {
        const q = this.toScreen(v, g.cx(b), g.cy(b), hz + d.height + 12);
        const pr = 1 - b.queue[0].t / b.queue[0].total;
        c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(q[0] - 16, q[1], 32, 4); c.fillStyle = "#66b8ff"; c.fillRect(q[0] - 16, q[1], 32 * pr, 4);
      } else if (b.queue.length && b.team === 0) {
        const q = this.toScreen(v, g.cx(b), g.cy(b), hz + d.height + 12);
        const pr = 1 - b.queue[0].t / b.queue[0].total;
        c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(q[0] - 16, q[1], 32, 4); c.fillStyle = "#c58bff"; c.fillRect(q[0] - 16, q[1], 32 * pr, 4);
      }
      if (b.upg && b.team === 0) {
        const q = this.toScreen(v, g.cx(b), g.cy(b), hz + d.height + 20);
        c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(q[0] - 16, q[1], 32, 4); c.fillStyle = "#ffd86b"; c.fillRect(q[0] - 16, q[1], 32 * (1 - b.upg.t / b.upg.total), 4);
      }
      if (b.type !== "wall" && b.level > 1 && b.team === 0 && v.zoom > 0.55) {
        const q = this.toScreen(v, g.cx(b), g.cy(b), hz + d.height + 28);
        c.font = "bold 10px system-ui"; c.textAlign = "center"; c.fillStyle = "#ffd86b"; c.strokeStyle = "#000"; c.lineWidth = 3;
        const st = "★".repeat(b.level - 1); c.strokeText(st, q[0], q[1]); c.fillText(st, q[0], q[1]);
      }
      if (v.sel.has(b.id) || b.hp < b.maxHp * 0.999 || v.hover === b.id) {
        const q = this.toScreen(v, b.x + b.w / 2, b.y + b.h / 2, hz + (b.type === "wall" ? WALL_H[b.wlevel] + 10 : d.height + 4));
        bars.push({ sx: q[0], sy: q[1], hp: b.hp / b.maxHp, kind: b.team === 0 ? 0 : 1, w: b.type === "wall" ? 22 : 18 + (b.w + b.h) * 6 });
      }
    }
  }

  private drawProjectiles(v: ViewState, t: number) {
    const g = this.g, c = this.ctx, z = v.zoom;
    void t;
    for (const p of g.projs) {
      if (p.dead) continue;
      const k = p.t / p.dur;
      if (p.team !== 0 && !g.visible(0, p.sx + (p.tx - p.sx) * k, p.sy + (p.ty - p.sy) * k) && !g.visible(0, p.tx, p.ty)) continue;
      const x = p.sx + (p.tx - p.sx) * k, y = p.sy + (p.ty - p.sy) * k;
      const gz = g.height(x, y);
      const zz = gz + p.sz * (1 - k) + p.arc * 4 * k * (1 - k);
      const pos = this.toScreen(v, x, y, zz);
      const k2 = Math.max(0, k - 0.06);
      const x2 = p.sx + (p.tx - p.sx) * k2, y2 = p.sy + (p.ty - p.sy) * k2;
      const zz2 = g.height(x2, y2) + p.sz * (1 - k2) + p.arc * 4 * k2 * (1 - k2);
      const prev = this.toScreen(v, x2, y2, zz2);
      if (p.kind === "arrow" || p.kind === "bolt") {
        const dxs = pos[0] - prev[0], dys = pos[1] - prev[1], l = Math.hypot(dxs, dys) || 1;
        const len = (p.kind === "bolt" ? 12 : 9) * z;
        c.strokeStyle = "#e8dcc0"; c.lineWidth = p.kind === "bolt" ? 2 * z : 1.4 * z;
        c.beginPath(); c.moveTo(pos[0] - (dxs / l) * len, pos[1] - (dys / l) * len); c.lineTo(pos[0], pos[1]); c.stroke();
        c.fillStyle = "#555"; c.beginPath(); c.arc(pos[0], pos[1], 1.4 * z, 0, 7); c.fill();
      } else if (p.kind === "ballista") {
        const dxs = pos[0] - prev[0], dys = pos[1] - prev[1], l = Math.hypot(dxs, dys) || 1;
        c.strokeStyle = "rgba(255,230,190,.9)"; c.lineWidth = 3 * z;
        c.beginPath(); c.moveTo(pos[0] - (dxs / l) * 26 * z, pos[1] - (dys / l) * 26 * z); c.lineTo(pos[0], pos[1]); c.stroke();
      } else if (p.kind === "stone" || p.kind === "cannon") {
        const sh = this.toScreen(v, x, y, gz);
        c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.ellipse(sh[0], sh[1], 6 * z, 3 * z, 0, 0, 7); c.fill();
        c.fillStyle = p.kind === "cannon" ? "#222" : "#8a8680"; c.beginPath(); c.arc(pos[0], pos[1], (p.kind === "cannon" ? 4 : 5) * z, 0, 7); c.fill();
        c.fillStyle = "rgba(255,255,255,.3)"; c.beginPath(); c.arc(pos[0] - z, pos[1] - z, 1.6 * z, 0, 7); c.fill();
        if (p.kind === "cannon") { c.fillStyle = "rgba(255,170,60,.8)"; c.beginPath(); c.arc(prev[0], prev[1], 3 * z, 0, 7); c.fill(); }
      } else if (p.kind === "oil") {
        c.fillStyle = "#1a1208"; c.beginPath(); c.ellipse(pos[0], pos[1], 3.5 * z, 5 * z, 0, 0, 7); c.fill();
        c.fillStyle = "rgba(255,140,40,.9)"; c.beginPath(); c.arc(pos[0], pos[1] - 3 * z, 1.5 * z, 0, 7); c.fill();
      }
    }
  }

  private drawParticles(v: ViewState, t: number) {
    const g = this.g, c = this.ctx, z = v.zoom;
    void t;
    for (const p of g.parts) {
      if (!g.explored(0, p.x, p.y)) continue;
      const pos = this.toScreen(v, p.x, p.y, g.height(p.x, p.y) + p.z);
      const k = p.life / p.max;
      switch (p.kind) {
        case "dust": c.fillStyle = p.color; c.globalAlpha = k * 0.5; c.beginPath(); c.arc(pos[0], pos[1], p.size * (2 - k) * z, 0, 7); c.fill(); break;
        case "smoke": c.fillStyle = p.color; c.globalAlpha = k * 0.45; c.beginPath(); c.arc(pos[0], pos[1], p.size * (2.4 - k) * z, 0, 7); c.fill(); break;
        case "fire": c.globalCompositeOperation = "lighter"; c.fillStyle = p.color; c.globalAlpha = k * 0.9; c.beginPath(); c.arc(pos[0], pos[1], p.size * k * z, 0, 7); c.fill(); c.globalCompositeOperation = "source-over"; break;
        case "spark": c.globalCompositeOperation = "lighter"; c.fillStyle = p.color; c.globalAlpha = k; c.fillRect(pos[0] - z, pos[1] - z, 2.4 * z, 2.4 * z); c.globalCompositeOperation = "source-over"; break;
        case "debris": case "chip": case "leaf": c.fillStyle = p.color; c.globalAlpha = Math.min(1, k * 2); c.fillRect(pos[0], pos[1], p.size * z, p.size * 0.7 * z); break;
        case "oil": c.fillStyle = "#1a1208"; c.globalAlpha = Math.min(1, k * 2); c.beginPath(); c.arc(pos[0], pos[1], p.size * 0.6 * z, 0, 7); c.fill(); break;
        case "heal": c.strokeStyle = p.color; c.globalAlpha = k; c.lineWidth = 1.5 * z; c.beginPath(); c.moveTo(pos[0] - 3 * z, pos[1]); c.lineTo(pos[0] + 3 * z, pos[1]); c.moveTo(pos[0], pos[1] - 3 * z); c.lineTo(pos[0], pos[1] + 3 * z); c.stroke(); break;
        case "ring": c.strokeStyle = p.color; c.globalAlpha = k * 0.8; c.lineWidth = 3 * z; c.beginPath(); c.ellipse(pos[0], pos[1], p.size * (2.8 - k * 1.8) * 6 * z, p.size * (2.8 - k * 1.8) * 3 * z, 0, 0, 7); c.stroke(); break;
      }
      c.globalAlpha = 1;
    }
  }

  private drawFog(v: ViewState) {
    const g = this.g, c = this.ctx, N = g.N;
    if (this.fogVer !== g.fogVersion) {
      this.fogVer = g.fogVersion;
      const d = this.fogImg.data, vis = g.vis[0];
      for (let i = 0; i < N * N; i++) {
        const s = vis[i];
        d[i * 4] = 6; d[i * 4 + 1] = 9; d[i * 4 + 2] = 18;
        d[i * 4 + 3] = s === 2 ? 0 : s === 1 ? 118 : 255;
      }
      this.fogCtx.putImageData(this.fogImg, 0, 0);
    }
    c.save();
    c.imageSmoothingEnabled = true;
    c.setTransform(32 * v.zoom * this.dpr, 16 * v.zoom * this.dpr, -32 * v.zoom * this.dpr, 16 * v.zoom * this.dpr, (this.W / 2 - v.cx * v.zoom) * this.dpr, (this.H / 2 - (v.cy + 10) * v.zoom) * this.dpr);
    c.drawImage(this.fog, -0.5, -0.5, N + 1, N + 1);
    c.restore();
  }

  // ------------------------------------------------ minimap
  private buildMinimapTerrain() {
    const g = this.g, N = g.N;
    const c = this.mmTerrain.getContext("2d")!;
    const img = c.createImageData(N, N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const t = g.type[y * N + x];
        const col = COL[t];
        const h = g.h[y * (N + 1) + x];
        const f = 0.85 + Math.min(0.4, h / 140);
        const i = (y * N + x) * 4;
        img.data[i] = col[0] * f; img.data[i + 1] = col[1] * f; img.data[i + 2] = col[2] * f; img.data[i + 3] = 255;
      }
    c.putImageData(img, 0, 0);
  }

  drawMinimap(cv: HTMLCanvasElement, v: ViewState) {
    const g = this.g, N = g.N, c = cv.getContext("2d")!;
    const MW = cv.width, MH = cv.height;
    const s = MW / (2 * N);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#05070c"; c.fillRect(0, 0, MW, MH);
    c.save();
    c.setTransform(s, s / 2, -s, s / 2, MW / 2, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(this.mmTerrain, 0, 0);
    // resources layer
    if (performance.now() - this.mmNodesT > 1200) {
      this.mmNodesT = performance.now();
      const nc = this.mmNodes.getContext("2d")!;
      nc.clearRect(0, 0, N, N);
      for (const n of g.nodes) {
        if (n.dead || !g.explored(0, n.x, n.y)) continue;
        nc.fillStyle = n.type === "tree" ? "rgba(20,70,30,.9)" : n.type === "gold" ? "#ffd94a" : n.type === "rock" ? "#e0e0e0" : n.type === "berry" ? "#e0405a" : "#fff";
        nc.fillRect(n.x, n.y, 1, 1);
      }
    }
    c.drawImage(this.mmNodes, 0, 0);
    // buildings
    for (const b of g.buildings) {
      if (b.dead) continue;
      if (b.team !== 0 && !g.explored(0, b.x, b.y)) continue;
      c.fillStyle = COLORS.team[b.team];
      c.fillRect(b.x, b.y, b.w, b.h);
    }
    for (const u of g.units) {
      if (u.dead || u.inside) continue;
      if (u.team !== 0 && !g.visible(0, u.x, u.y)) continue;
      c.fillStyle = u.team === 0 ? "#bfe3ff" : "#ff9a8a";
      c.fillRect(u.x - 0.6, u.y - 0.6, 1.6, 1.6);
    }
    c.imageSmoothingEnabled = true;
    c.drawImage(this.fog, 0, 0, N, N);
    for (const p of g.pingList) {
      if (p.team !== 0) continue;
      c.strokeStyle = "#ff5a46"; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, 3 + ((g.time - p.t) % 1) * 5, 0, 7); c.stroke();
    }
    c.restore();
    // camera quad
    const pts = [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]].map(([sx, sy]) => {
      const t = this.toTile(v, sx, sy);
      return [(t.x - t.y) * s + MW / 2, (t.x + t.y) * s / 2];
    });
    c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 1.5; c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.stroke();
  }
  minimapToTile(cv: HTMLCanvasElement, mx: number, my: number) {
    const N = this.g.N, s = cv.width / (2 * N);
    const a = (mx - cv.width / 2) / s, b = (my * 2) / s;
    return { x: Math.max(0, Math.min(N, (a + b) / 2)), y: Math.max(0, Math.min(N, (b - a) / 2)) };
  }

  // ------------------------------------------------ picking
  private inDiamond(px: number, py: number, T: number[], w: number, h: number, z: number) {
    // diamond with top vertex T, footprint w,h tiles (screen scale z)
    const a = (px - T[0]) / (32 * z), b = (py - T[1]) / (16 * z);
    const x = (a + b) / 2, y = (b - a) / 2;
    return x >= 0 && x <= w && y >= 0 && y <= h;
  }
  pick(v: ViewState, sx: number, sy: number): { kind: "unit" | "building" | "node"; id: number } | null {
    const g = this.g, z = v.zoom;
    let best: { kind: "unit" | "building" | "node"; id: number } | null = null, bd = 1e9;
    for (const u of g.units) {
      if (u.dead || u.inside) continue;
      if (u.team !== 0 && !g.visible(0, u.x, u.y)) continue;
      const d = UNITS[u.type];
      const p = this.toScreen(v, u.x, u.y, g.height(u.x, u.y));
      const r = ((d.cls === "siege" ? 30 : d.cls === "cavalry" ? 24 : 18) + 4) * z + 6;
      const dist = Math.hypot(sx - p[0], sy - (p[1] - 16 * z));
      if (dist < r && dist < bd) { bd = dist; best = { kind: "unit", id: u.id }; }
    }
    if (best) return best;
    let bestDepth = -1;
    for (const b of g.buildings) {
      if (b.dead) continue;
      if (b.team !== 0 && !g.explored(0, b.x, b.y)) continue;
      const d = BUILDINGS[b.type];
      const hz = g.height(b.x + b.w / 2, b.y + b.h / 2);
      const T = this.toScreen(v, b.x, b.y, hz);
      const hh = b.type === "wall" ? WALL_H[b.wlevel] + (b.att ? 14 : 0) : d.height;
      let hit = false;
      for (let k = 0; k <= 5 && !hit; k++) hit = this.inDiamond(sx, sy + (hh * k) / 5 * z, T, b.w, b.h, z);
      if (hit) {
        const dep = b.x + b.y + (b.w + b.h) / 2;
        if (dep > bestDepth) { bestDepth = dep; best = { kind: "building", id: b.id }; }
      }
    }
    for (const n of g.nodes) {
      if (n.dead || !g.explored(0, n.x, n.y)) continue;
      const p = this.toScreen(v, n.x + 0.5, n.y + 0.5, g.height(n.x + 0.5, n.y + 0.5));
      const hh = n.type === "tree" ? 34 : n.type === "landmark" ? 30 : 12;
      if (Math.abs(sx - p[0]) < 16 * z && sy < p[1] + 8 * z && sy > p[1] - hh * z) {
        const dep = n.x + n.y + 1;
        if (dep > bestDepth) { bestDepth = dep; best = { kind: "node", id: n.id }; }
      }
    }
    return best;
  }
  /** units whose feet fall in screen rectangle */
  unitsInRect(v: ViewState, x0: number, y0: number, x1: number, y1: number, team: number): Unit[] {
    const out: Unit[] = [];
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    for (const u of this.g.units) {
      if (u.dead || u.inside || u.team !== team) continue;
      const p = this.toScreen(v, u.x, u.y, this.g.height(u.x, u.y));
      const cy = p[1] - 14 * v.zoom;
      if (p[0] >= lx && p[0] <= hx && cy >= ly && cy <= hy) out.push(u);
    }
    return out;
  }
  screenBounds() { return { w: this.W, h: this.H }; }
}

export { T_DIRT, MAP_N };
