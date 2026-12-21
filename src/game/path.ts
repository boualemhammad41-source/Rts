import type { Game } from "./game";

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

export class PathFinder {
  N: number;
  g: Float32Array;
  f: Float32Array;
  par: Int32Array;
  stamp: Uint32Array;
  closed: Uint32Array;
  gen = 0;
  heap: Int32Array;
  hs = 0;

  constructor(N: number) {
    this.N = N;
    this.g = new Float32Array(N * N);
    this.f = new Float32Array(N * N);
    this.par = new Int32Array(N * N);
    this.stamp = new Uint32Array(N * N);
    this.closed = new Uint32Array(N * N);
    this.heap = new Int32Array(N * N * 2);
  }
  private push(i: number) {
    const h = this.heap,
      f = this.f;
    let k = this.hs++;
    h[k] = i;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (f[h[p]] <= f[h[k]]) break;
      const t = h[p];
      h[p] = h[k];
      h[k] = t;
      k = p;
    }
  }
  private pop(): number {
    const h = this.heap,
      f = this.f;
    const top = h[0];
    h[0] = h[--this.hs];
    let k = 0;
    const n = this.hs;
    for (;;) {
      const l = k * 2 + 1,
        r = l + 1;
      let m = k;
      if (l < n && f[h[l]] < f[h[m]]) m = l;
      if (r < n && f[h[r]] < f[h[m]]) m = r;
      if (m === k) break;
      const t = h[m];
      h[m] = h[k];
      h[k] = t;
      k = m;
    }
    return top;
  }

  /** returns flat [x0,y0,x1,y1...] in tile-centre coords, or null if nothing found */
  find(
    game: Game,
    team: number,
    sx: number,
    sy: number,
    goal: (x: number, y: number) => boolean,
    hx: number,
    hy: number,
    civ: boolean,
    maxNodes = 6500
  ): number[] | null {
    const N = this.N;
    sx = Math.max(0, Math.min(N - 1, sx));
    sy = Math.max(0, Math.min(N - 1, sy));
    this.gen++;
    const gen = this.gen;
    this.hs = 0;
    const s = sy * N + sx;
    this.g[s] = 0;
    this.par[s] = -1;
    this.stamp[s] = gen;
    const hh = (x: number, y: number) => {
      const dx = Math.abs(x - hx),
        dy = Math.abs(y - hy);
      return dx + dy - 0.586 * Math.min(dx, dy);
    };
    this.f[s] = hh(sx, sy);
    this.push(s);
    let expanded = 0;
    let best = s,
      bestH = this.f[s];
    let found = -1;
    while (this.hs > 0) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      const cx = cur % N,
        cy = (cur / N) | 0;
      if (goal(cx, cy)) {
        found = cur;
        break;
      }
      const hcur = hh(cx, cy);
      if (hcur < bestH) {
        bestH = hcur;
        best = cur;
      }
      if (++expanded > maxNodes) break;
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d],
          ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx;
        if (this.closed[ni] === gen) continue;
        const c = game.walkCost(team, nx, ny, civ);
        if (c <= 0) continue;
        let step = c;
        if (d >= 4) {
          if (game.walkCost(team, cx + DX[d], cy, civ) <= 0 || game.walkCost(team, cx, cy + DY[d], civ) <= 0) continue;
          step *= 1.414;
        }
        const ng = this.g[cur] + step;
        if (this.stamp[ni] !== gen || ng < this.g[ni]) {
          this.stamp[ni] = gen;
          this.g[ni] = ng;
          this.par[ni] = cur;
          this.f[ni] = ng + hh(nx, ny) * 1.02;
          this.push(ni);
        }
      }
    }
    let end = found;
    if (end < 0) {
      if (best === s) return null;
      end = best;
    }
    const out: number[] = [];
    let k = end;
    while (k !== s && k >= 0) {
      out.push((k / N | 0) + 0.5);
      out.push((k % N) + 0.5);
      k = this.par[k];
    }
    // reverse pairs (currently y,x reversed order)
    const res: number[] = [];
    for (let i = out.length - 2; i >= 0; i -= 2) {
      res.push(out[i + 1], out[i]);
    }
    return res;
  }

  smooth(game: Game, team: number, civ: boolean, x0: number, y0: number, pts: number[]): number[] {
    const n = pts.length / 2;
    if (n <= 1) return pts;
    const out: number[] = [];
    let cx = x0,
      cy = y0;
    let i = 0;
    while (i < n) {
      let j = Math.min(n - 1, i + 9);
      let ok = false;
      for (; j > i; j--) {
        if (this.los(game, team, civ, cx, cy, pts[j * 2], pts[j * 2 + 1])) {
          ok = true;
          break;
        }
      }
      if (!ok) j = i;
      out.push(pts[j * 2], pts[j * 2 + 1]);
      cx = pts[j * 2];
      cy = pts[j * 2 + 1];
      i = j + 1;
    }
    return out;
  }

  los(game: Game, team: number, civ: boolean, x0: number, y0: number, x1: number, y1: number) {
    const dx = x1 - x0,
      dy = y1 - y0;
    const d = Math.hypot(dx, dy);
    const steps = Math.ceil(d / 0.4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + dx * t,
        y = y0 + dy * t;
      const c = game.walkCost(team, Math.floor(x), Math.floor(y), civ);
      if (c <= 0 || c >= 3) return false;
      // fatten the ray a little to avoid clipping corners
      const px = x + (dy / d) * 0.28,
        py = y - (dx / d) * 0.28;
      const qx = x - (dy / d) * 0.28,
        qy = y + (dx / d) * 0.28;
      if (game.walkCost(team, Math.floor(px), Math.floor(py), civ) <= 0) return false;
      if (game.walkCost(team, Math.floor(qx), Math.floor(qy), civ) <= 0) return false;
    }
    return true;
  }
}
