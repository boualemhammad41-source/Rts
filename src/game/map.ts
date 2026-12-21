// Procedural world generation (the equivalent of a Godot TileMap + FastNoiseLite setup)
export const MAP_N = 96;
export const T_DEEP = 0,
  T_SHALLOW = 1,
  T_SAND = 2,
  T_GRASS = 3,
  T_DARK = 4,
  T_DIRT = 5,
  T_ROCK = 6,
  T_HILL = 7,
  T_MOUNT = 8;
export const TERRAIN_SPEED = [0, 0.55, 0.95, 1, 1, 1, 0.9, 0.92, 0];
export const TERRAIN_NAME = ["Deep Water", "Ford", "Sand", "Plains", "Forest Floor", "Dirt", "Rocky Ground", "Hills", "Mountain"];

export interface NodeSpec {
  type: "tree" | "rock" | "gold" | "berry" | "landmark";
  x: number;
  y: number;
  amount: number;
  v: number;
  name?: string;
}
export interface MapData {
  N: number;
  type: Uint8Array;
  h: Float32Array; // vertex heights (N+1)^2 in pixels
  bases: { x: number; y: number }[];
  nodes: NodeSpec[];
  traps: { x: number; y: number }[];
  seed: number;
  landmarks: { x: number; y: number; name: string }[];
}

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(ix: number, iy: number, seed: number) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed),
    b = hash2(ix + 1, iy, seed),
    c = hash2(ix, iy + 1, seed),
    d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbm(x: number, y: number, seed: number, oct = 4) {
  let a = 0.5,
    f = 1,
    s = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f, seed + i * 17);
    n += a;
    a *= 0.5;
    f *= 2;
  }
  return s / n;
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const RIVER_PTS = 140;
const FORDS = [0.2, 0.5, 0.8];

export function generateMap(seed: number): MapData {
  const N = MAP_N;
  const rng = mulberry(seed);
  const bases = [
    { x: 22, y: 73 },
    { x: 73, y: 22 },
  ];
  // River centreline (runs along the main diagonal -> vertical on screen)
  const wob = (t: number) => 5 * Math.sin(t * 9 + 0.7 + seed * 0.13) + 3 * Math.sin(t * 21 + 2 + seed * 0.07);
  const rx: number[] = [],
    ry: number[] = [],
    rt: number[] = [];
  for (let i = 0; i <= RIVER_PTS; i++) {
    const t = i / RIVER_PTS;
    const w = wob(t);
    rx.push(-4 + 104 * t + w * 0.707);
    ry.push(-4 + 104 * t - w * 0.707);
    rt.push(t);
  }
  const lakes = [
    { x: 15 + rng() * 4, y: 34 + rng() * 4, rx: 7.5, ry: 5.5 },
    { x: 34 + rng() * 4, y: 15 + rng() * 4, rx: 5.5, ry: 7.5 },
    { x: 78 + rng() * 3, y: 66 + rng() * 3, rx: 6, ry: 6 },
  ];
  const waterSD = (x: number, y: number) => {
    let best = 1e9,
      bi = 0;
    for (let i = 0; i <= RIVER_PTS; i += 1) {
      const dx = x - rx[i],
        dy = y - ry[i];
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    const t = rt[bi];
    const half = 2.5 + 0.9 * Math.sin(t * 13 + seed);
    let ford = false;
    for (const f of FORDS) if (Math.abs(t - f) < 0.034) ford = true;
    let sd = Math.sqrt(best) - half;
    const wig = (fbm(x / 6, y / 6, seed + 77, 2) - 0.5) * 1.6;
    sd += wig;
    let isFord = ford;
    for (const L of lakes) {
      const dx = (x - L.x) / L.rx,
        dy = (y - L.y) / L.ry;
      const e = (Math.sqrt(dx * dx + dy * dy) - 1) * Math.min(L.rx, L.ry) + wig * 1.2;
      if (e < sd) {
        sd = e;
        isFord = false;
      }
    }
    return { sd, ford: isFord };
  };
  const distBase = (x: number, y: number) => Math.min(Math.hypot(x - bases[0].x, y - bases[0].y), Math.hypot(x - bases[1].x, y - bases[1].y));
  const rockMaskAt = (x: number, y: number) => sstep(0.56, 0.7, fbm(x / 26 + 11, y / 26 + 7, seed + 9, 3));
  const elevAt = (x: number, y: number) => {
    const e = fbm(x / 22, y / 22, seed, 4);
    const base = Math.max(0, e - 0.4) * 120;
    const rm = rockMaskAt(x, y);
    const ridge = fbm(x / 8, y / 8, seed + 3, 3);
    return base + rm * (22 + ridge * 52);
  };

  // vertex heights
  const V = N + 1;
  const h = new Float32Array(V * V);
  const sdV = new Float32Array(V * V);
  for (let y = 0; y <= N; y++)
    for (let x = 0; x <= N; x++) {
      const w = waterSD(x, y);
      sdV[y * V + x] = w.sd;
      let H = 0;
      if (w.sd > 0) {
        const valley = sstep(0, 7, w.sd);
        H = elevAt(x, y) * valley + 3.5 * sstep(0, 2.5, w.sd);
        const bf = sstep(7, 13, distBase(x, y));
        H = 5 + (H - 5) * bf;
        if (bf < 1) H = Math.max(H, 3.5);
      }
      h[y * V + x] = H;
    }

  // tile types
  const type = new Uint8Array(N * N);
  const hc = (x: number, y: number) => (h[y * V + x] + h[y * V + x + 1] + h[(y + 1) * V + x] + h[(y + 1) * V + x + 1]) / 4;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const cx = x + 0.5,
        cy = y + 0.5;
      const w = waterSD(cx, cy);
      const db = distBase(cx, cy);
      let t = T_GRASS;
      if (w.sd < 0) {
        t = w.ford || w.sd > -1 ? T_SHALLOW : T_DEEP;
      } else if (w.sd < 1.3) t = T_SAND;
      else if (db < 9) t = db < 4.2 ? T_DIRT : T_GRASS;
      else {
        const H = hc(x, y);
        const rm = rockMaskAt(cx, cy);
        const f2 = fbm(cx / 9 + 30, cy / 9 + 90, seed + 1, 3);
        const dn = fbm(cx / 7 + 5, cy / 7 + 5, seed + 4, 2);
        if (H >= 56 && rm > 0.5) t = T_MOUNT;
        else if (rm > 0.5) t = T_ROCK;
        else if (H >= 22) t = T_HILL;
        else if (f2 > 0.56) t = T_DARK;
        else if (dn > 0.7) t = T_DIRT;
        else t = T_GRASS;
      }
      type[y * N + x] = t;
    }

  // Connectivity corridor between bases (keeps map fair & traversable)
  const A = bases[0],
    Bs = bases[1];
  const corridor: { x: number; y: number }[] = [];
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = A.x + (Bs.x - A.x) * t,
      y = A.y + (Bs.y - A.y) * t;
    corridor.push({ x, y });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 5) continue;
        const tx = Math.floor(x) + dx,
          ty = Math.floor(y) + dy;
        if (tx < 0 || ty < 0 || tx >= N || ty >= N) continue;
        const k = ty * N + tx;
        if (type[k] === T_MOUNT) type[k] = T_ROCK;
        if (type[k] === T_DEEP) type[k] = T_SHALLOW;
      }
  }
  // flatten mountains next to carved paths
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (type[y * N + x] === T_SHALLOW) {
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) h[(y + oy) * V + x + ox] = Math.min(h[(y + oy) * V + x + ox], 1.5);
      }
      if (type[y * N + x] === T_ROCK) {
        const near = corridor.some((c) => Math.abs(c.x - x) < 3 && Math.abs(c.y - y) < 3);
        if (near)
          for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) h[(y + oy) * V + x + ox] = Math.min(h[(y + oy) * V + x + ox], 30);
      }
    }
  // Make the fords actually shallow in height too (water level 0)
  for (let y = 0; y <= N; y++)
    for (let x = 0; x <= N; x++) {
      if (sdV[y * V + x] <= 0.2 && h[y * V + x] > 0) h[y * V + x] = Math.min(h[y * V + x], 0);
    }

  const nodes: NodeSpec[] = [];
  const occ = new Uint8Array(N * N);
  const inb = (x: number, y: number) => x >= 1 && y >= 1 && x < N - 1 && y < N - 1;
  const walkable = (x: number, y: number) => {
    const t = type[y * N + x];
    return t !== T_DEEP && t !== T_MOUNT && t !== T_SHALLOW;
  };
  const addNode = (n: NodeSpec) => {
    if (!inb(n.x, n.y) || occ[n.y * N + n.x] || !walkable(n.x, n.y)) return false;
    occ[n.y * N + n.x] = 1;
    nodes.push(n);
    return true;
  };
  const setGround = (cx: number, cy: number, r: number, t: number) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (!inb(x, y) || Math.hypot(x - cx, y - cy) > r) continue;
        const k = y * N + x;
        if (type[k] === T_DEEP || type[k] === T_SHALLOW) continue;
        type[k] = t;
      }
  };
  const cluster = (kind: NodeSpec["type"], cx: number, cy: number, n: number, spread: number, amount: number, vmax = 3) => {
    let placed = 0,
      tries = 0;
    while (placed < n && tries < n * 14) {
      tries++;
      const a = rng() * 6.283,
        d = rng() * spread;
      const x = Math.round(cx + Math.cos(a) * d),
        y = Math.round(cy + Math.sin(a) * d);
      if (addNode({ type: kind, x, y, amount: amount * (0.85 + rng() * 0.3), v: Math.floor(rng() * vmax) })) placed++;
    }
  };

  // Starting resources, mirrored across the diagonal for fairness
  const mirror = (p: { x: number; y: number }) => ({ x: p.y, y: p.x });
  const baseSpots: { kind: NodeSpec["type"]; dx: number; dy: number; n: number; spread: number; amount: number; ground?: number }[] = [
    { kind: "berry", dx: -9, dy: -6, n: 6, spread: 2.2, amount: 160, ground: T_GRASS },
    { kind: "tree", dx: -13, dy: 4, n: 34, spread: 5.5, amount: 100 },
    { kind: "tree", dx: 5, dy: 12, n: 30, spread: 5, amount: 100 },
    { kind: "rock", dx: 9, dy: -9, n: 5, spread: 2.2, amount: 320, ground: T_ROCK },
    { kind: "gold", dx: 12, dy: 5, n: 5, spread: 2.2, amount: 420, ground: T_ROCK },
    { kind: "tree", dx: 11, dy: -2, n: 8, spread: 2.5, amount: 100 },
  ];
  for (let bi = 0; bi < 2; bi++) {
    for (const s of baseSpots) {
      let p = { x: bases[0].x + s.dx, y: bases[0].y + s.dy };
      if (bi === 1) p = mirror(p);
      if (s.ground) setGround(p.x, p.y, s.spread + 1.4, s.ground);
      if (s.kind === "tree") setGround(p.x, p.y, s.spread + 0.5, T_DARK);
      cluster(s.kind, p.x, p.y, s.n, s.spread, s.amount, s.kind === "tree" ? 3 : s.kind === "berry" ? 1 : 3);
    }
  }
  // reserve base area
  for (let bi = 0; bi < 2; bi++) {
    const b = bases[bi];
    for (let y = b.y - 5; y <= b.y + 5; y++)
      for (let x = b.x - 5; x <= b.x + 5; x++) if (inb(x, y)) occ[y * N + x] = 1;
  }
  // Natural trees, forests
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const t = type[y * N + x];
      const db = distBase(x, y);
      if (db < 9) continue;
      let p = 0;
      if (t === T_DARK) p = 0.6;
      else if (t === T_GRASS) p = 0.02;
      else if (t === T_HILL) p = 0.07;
      else if (t === T_SAND) p = 0.004;
      else if (t === T_DIRT) p = 0.01;
      if (rng() < p) addNode({ type: "tree", x, y, amount: 100, v: Math.floor(rng() * 4) + (t === T_HILL ? 4 : 0) });
    }
  // Neutral resources spread around the map
  const neutral = (kind: NodeSpec["type"], count: number, want: number[], n: number, spread: number, amount: number) => {
    let c = 0,
      tries = 0;
    while (c < count && tries < 3000) {
      tries++;
      const x = 6 + Math.floor(rng() * (N - 12)),
        y = 6 + Math.floor(rng() * (N - 12));
      if (!want.includes(type[y * N + x]) || distBase(x, y) < 17 || occ[y * N + x]) continue;
      const before = nodes.length;
      cluster(kind, x, y, n, spread, amount);
      if (nodes.length - before > 1) c++;
    }
  };
  neutral("gold", 12, [T_ROCK, T_HILL], 4, 2, 450);
  neutral("rock", 14, [T_ROCK, T_HILL, T_GRASS], 4, 2.2, 320);
  neutral("berry", 8, [T_GRASS], 5, 2, 160);
  // Corridor must be clear of obstacles
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (corridor.some((c) => Math.abs(c.x - n.x) < 2.2 && Math.abs(c.y - n.y) < 2.2)) {
      nodes.splice(i, 1);
    }
  }

  // Landmarks
  const landmarks: { x: number; y: number; name: string }[] = [];
  const lmDefs = [
    { name: "Standing Stones", tx: 48, ty: 30, v: 0 },
    { name: "Ruined Watchtower", tx: 30, ty: 48, v: 1 },
    { name: "Elder Oak", tx: 66, ty: 50, v: 2 },
    { name: "Hermit's Shrine", tx: 50, ty: 68, v: 3 },
    { name: "Fallen Colossus", tx: 48, ty: 48, v: 4 },
  ];
  for (const L of lmDefs) {
    let done = false;
    for (let r = 0; r < 12 && !done; r++)
      for (let k = 0; k < 14 && !done; k++) {
        const a = rng() * 6.28;
        const x = Math.round(L.tx + Math.cos(a) * r),
          y = Math.round(L.ty + Math.sin(a) * r);
        if (!inb(x, y) || !walkable(x, y) || distBase(x, y) < 14) continue;
        if (corridor.some((c) => Math.abs(c.x - x) < 3 && Math.abs(c.y - y) < 3)) continue;
        // remove trees nearby
        for (let i = nodes.length - 1; i >= 0; i--) if (Math.abs(nodes[i].x - x) < 2 && Math.abs(nodes[i].y - y) < 2) nodes.splice(i, 1);
        occ[y * N + x] = 0;
        if (addNode({ type: "landmark", x, y, amount: 0, v: L.v, name: L.name })) {
          landmarks.push({ x, y, name: L.name });
          done = true;
        }
      }
  }

  // Hidden traps
  const traps: { x: number; y: number }[] = [];
  let tries = 0;
  while (traps.length < 16 && tries < 4000) {
    tries++;
    let x: number, y: number;
    if (traps.length < 8) {
      const c = corridor[Math.floor(rng() * corridor.length)];
      x = c.x + (rng() - 0.5) * 8;
      y = c.y + (rng() - 0.5) * 8;
    } else {
      x = 8 + rng() * (N - 16);
      y = 8 + rng() * (N - 16);
    }
    const tx = Math.floor(x),
      ty = Math.floor(y);
    if (!inb(tx, ty) || !walkable(tx, ty) || occ[ty * N + tx] || distBase(x, y) < 16) continue;
    if (traps.some((t) => Math.hypot(t.x - x, t.y - y) < 6)) continue;
    traps.push({ x: tx + 0.5, y: ty + 0.5 });
  }

  return { N, type, h, bases, nodes, traps, seed, landmarks };
}

export function vertexH(m: { h: Float32Array; N: number }, vx: number, vy: number) {
  const V = m.N + 1;
  vx = Math.max(0, Math.min(m.N, vx));
  vy = Math.max(0, Math.min(m.N, vy));
  return m.h[vy * V + vx];
}
export function heightAt(m: { h: Float32Array; N: number }, x: number, y: number) {
  const V = m.N + 1;
  x = Math.max(0, Math.min(m.N - 0.001, x));
  y = Math.max(0, Math.min(m.N - 0.001, y));
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const a = m.h[iy * V + ix],
    b = m.h[iy * V + ix + 1],
    c = m.h[(iy + 1) * V + ix],
    d = m.h[(iy + 1) * V + ix + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
