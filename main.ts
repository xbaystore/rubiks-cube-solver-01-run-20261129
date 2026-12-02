// Rubik's Cube solver for rubiks-cube-solver-01-run-20261129.
//
// Strategy: Kociemba two-phase search (cube.mjs + twophase.mjs, the house baseline's own MIT
// code, see NOTICE) driven much harder than the baseline. The baseline stops at the first
// solution of at most 22 moves; this entry keeps searching for shorter ones under a fixed
// NODE budget (never the clock, so two runs write identical bytes), and it searches twelve
// views of every cube: the six faces on top (whole-cube rotations, which change which axis
// phase 2 treats as U/D) times the cube and its inverse. The shortest solution found wins.
//
// Score shape (checker): a solved cube earns 200 + 800 * min(1, par / moves)^2, par = the
// scramble's length minus two, so every move saved is worth real points.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
/** Improvement-search node budget per view of a cube (the first solution is separate).
 *  Sized with margin under the set's 60 s wall: the whole set's search work is bounded by
 *  10 cubes x 12 views x this budget, whatever the drawn cubes are. */
const BUDGET = 750_000;

// ---------------------------------------------------------------- cube inversion

/** The inverse cube state: solving it and inverting the move sequence solves the original. */
function inverseCube(c: Cube): Cube {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) inv.cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) inv.co[i] = (3 - c.co[inv.cp[i]]) % 3;
  for (let i = 0; i < 12; i++) inv.ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) inv.eo[i] = c.eo[inv.ep[i]];
  return inv;
}
const invSeq = (ms: number[]): number[] => ms.slice().reverse().map((m) => ((m / 3) | 0) * 3 + [2, 1, 0][m % 3]);

// ---------------------------------------------------------------- whole-cube rotations
// A facelet's 3D address: cubie position p and sticker normal n, from the net in cube.mjs's
// header (faces U, R, F, D, L, B; x = R, y = U, z = F).

function faceletCoord(idx: number): { p: number[]; n: number[] } {
  const face = (idx / 9) | 0, r = ((idx % 9) / 3) | 0, c = idx % 3;
  switch (face) {
    case 0: return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
    case 1: return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
    case 2: return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
    case 3: return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
    case 4: return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
    default: return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
  }
}
const FACES = 'URFDLB';
const FACE_DIR = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const IDX_BY_KEY = new Map<string, number>();
for (let i = 0; i < 54; i++) { const { p, n } = faceletCoord(i); IDX_BY_KEY.set(p.join(',') + '|' + n.join(','), i); }
const DIR_FACE = new Map(FACE_DIR.map((d, f) => [d.join(','), f]));
const mv = (M: number[][], v: number[]): number[] => [0, 1, 2].map((r) => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]);
const det = (M: number[][]): number =>
  M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);

interface RotMaps { perm: number[]; letterMap: number[]; moveFaceMap: number[] }
function rotationMaps(M: number[][]): RotMaps {
  const perm = new Array<number>(54);
  for (let i = 0; i < 54; i++) { const { p, n } = faceletCoord(i); perm[i] = IDX_BY_KEY.get(mv(M, p).join(',') + '|' + mv(M, n).join(','))!; }
  const letterMap = FACE_DIR.map((d) => DIR_FACE.get(mv(M, d).join(','))!);
  const Mi = [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
  const moveFaceMap = FACE_DIR.map((d) => DIR_FACE.get(mv(Mi, d).join(','))!);
  return { perm, letterMap, moveFaceMap };
}
/** One rotation per choice of face on top: the distinct U/D axes, times two spins is wasteful. */
function topRotations(): RotMaps[] {
  const byTop = new Map<number, RotMaps>();
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const pm of perms) for (let s = 0; s < 8; s++) {
    const sg = [(s & 1) ? -1 : 1, (s & 2) ? -1 : 1, (s & 4) ? -1 : 1];
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let row = 0; row < 3; row++) M[row][pm[row]] = sg[row];
    if (det(M) !== 1) continue;
    const maps = rotationMaps(M);
    for (let f = 0; f < 6; f++) if (maps.letterMap[f] === 0 && !byTop.has(f)) byTop.set(f, maps);
  }
  return [...byTop.values()];
}
function rotateString(s: string, maps: RotMaps): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[maps.perm[i]] = FACES[maps.letterMap[FACES.indexOf(s[i])]];
  return out.join('');
}

// ---------------------------------------------------------------- the search

const VIEWS = topRotations().flatMap((mp) => [{ mp, inv: false }, { mp, inv: true }]);

/** The shortest solution of one cube across all views, or null when a view names no cube. */
function solveCube(cubeStr: string): number[] | null {
  let best: number[] | null = null;
  for (const v of VIEWS) {
    let vc = Cube.fromFacelets(rotateString(cubeStr, v.mp));
    if (vc === null) return null;
    if (v.inv) vc = inverseCube(vc);
    let b = solve(vc, { maxLength: 22, first: true }).moves;
    if (!b) continue;
    let spent = 0;
    // 14 moves is the floor that matters: par is at least 14 (scrambles are 16 to 18 moves),
    // so a solution of 14 or fewer already earns the full length share in every view.
    while (spent < BUDGET && b.length > 14) {
      const r = solve(vc, { maxLength: b.length - 1, nodes: BUDGET - spent });
      spent += r.nodes;
      if (!r.moves) break;
      b = r.moves;
    }
    let sol = v.inv ? invSeq(b) : b;
    sol = sol.map((m) => v.mp.moveFaceMap[(m / 3) | 0] * 3 + (m % 3));
    if (!best || sol.length < best.length) best = sol;
    if (best.length <= 14) break;
  }
  return best;
}

initTables();
for (const id of readdirSync(I).sort()) {
  const cubeStr = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const best = solveCube(cubeStr);
  if (!best) throw new Error(`${id}/cube.txt names no cube`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
