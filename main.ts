// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// From scratch: exact line solving by dynamic programming (prefix/suffix
// feasibility over block placements) + worklist propagation to a fixed
// point + depth-first search with MRV cell choice. Deterministic: every
// budget is a counter of work units, never wall-clock time, so two runs
// on the same data write the same bytes.
//
// Input:  /input/<id>/puzzle.txt — "W H", then H lines of row clues,
//         then W lines of column clues; an empty clue is "0".
// Output: /output/<id>/solution.txt — H lines of exactly W cells,
//         '#' filled and '.' empty. Any grid satisfying every clue
//         scores 1000; anything else 0. Unsolved puzzles are answered
//         with their partial grid (unknowns as '.'), a valid 0-point
//         answer, so the run never fails on one hard puzzle.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const U = 0; // unknown
const F = 1; // filled
const E = 2; // empty

interface Puzzle {
  w: number;
  h: number;
  rows: number[][];
  cols: number[][];
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0].trim().split(/\s+/).map(Number);
  const clue = (l: string): number[] => {
    const t = (l ?? '').trim();
    if (t === '' || t === '0') return [];
    return t.split(/\s+/).map(Number);
  };
  const rows: number[][] = [];
  for (let y = 0; y < h; y++) rows.push(clue(lines[1 + y]));
  const cols: number[][] = [];
  for (let x = 0; x < w; x++) cols.push(clue(lines[1 + h + x]));
  return { w, h, rows, cols };
}

// ---- exact line solving -------------------------------------------------
// A line has length n, block clues c[0..k-1] and known states s[j] in
// {U, F, E}.  pre[i][p]: the first i blocks fit in [0, p) with every
// known-filled cell in [0, p) covered.  can[i][p]: blocks i..k-1 fit in
// [p, n) with every known-filled cell at >= p covered.  Both are
// O(k*n) with prefix sums of known cells.  From them, a cell is
// force-filled when it is filled in every placement, force-empty when
// it is empty in every placement.  Returns 0 ok, 1 contradiction, and
// writes forced cells (F/E, 0 = not forced) into `forced`.
const MAXN = 80;
const MAXK = 40;
const preBuf = new Int8Array((MAXK + 1) * (MAXN + 1));
const canBuf = new Int8Array((MAXK + 1) * (MAXN + 1));
const pFBuf = new Int16Array(MAXN + 1);
const pEBuf = new Int16Array(MAXN + 1);
const diffBuf = new Int16Array(MAXN + 1);

function solveLine(c: number[], s: Int8Array, n: number, forced: Int8Array): number {
  const k = c.length;
  // prefix sums of known cells
  pFBuf[0] = 0;
  pEBuf[0] = 0;
  for (let j = 0; j < n; j++) {
    pFBuf[j + 1] = pFBuf[j] + (s[j] === F ? 1 : 0);
    pEBuf[j + 1] = pEBuf[j] + (s[j] === E ? 1 : 0);
  }
  const noF = (a: number, b: number): boolean => pFBuf[b] - pFBuf[a] === 0;
  const noE = (a: number, b: number): boolean => pEBuf[b] - pEBuf[a] === 0;
  const W = MAXN + 1;
  // can[k][p]: no known-filled at >= p
  for (let p = 0; p <= n; p++) canBuf[k * W + p] = pFBuf[n] - pFBuf[p] === 0 ? 1 : 0;
  for (let i = k - 1; i >= 0; i--) {
    for (let p = n; p >= 0; p--) {
      let ok = 0;
      // cell p empty
      if (p < n && s[p] !== F && canBuf[i * W + p + 1]) ok = 1;
      // block i starts at p
      else if (p + c[i] <= n && noE(p, p + c[i])) {
        if (i === k - 1) {
          if (pFBuf[n] - pFBuf[p + c[i]] === 0) ok = 1;
        } else if (p + c[i] < n && s[p + c[i]] !== F && canBuf[(i + 1) * W + p + c[i] + 1]) {
          ok = 1;
        }
      }
      canBuf[i * W + p] = ok;
    }
  }
  if (!canBuf[0]) return 1;
  // pre[0][p]: no known-filled in [0, p)
  for (let p = 0; p <= n; p++) preBuf[p] = pFBuf[p] === 0 ? 1 : 0;
  for (let i = 1; i <= k; i++) {
    preBuf[i * W + 0] = 0;
    for (let p = 1; p <= n; p++) {
      let ok = 0;
      // cell p-1 empty
      if (s[p - 1] !== F && preBuf[i * W + p - 1]) ok = 1;
      // block i-1 ends at p
      else {
        const st = p - c[i - 1];
        if (st >= 0 && noE(st, p)) {
          if (i - 1 === 0) {
            if (preBuf[st]) ok = 1;
          } else if (st > 0 && s[st - 1] !== F && preBuf[(i - 1) * W + st - 1]) {
            ok = 1;
          }
        }
      }
      preBuf[i * W + p] = ok;
    }
  }
  // filled-possible per cell, via a difference array over valid starts
  for (let j = 0; j <= n; j++) diffBuf[j] = 0;
  for (let i = 0; i < k; i++) {
    for (let st = 0; st + c[i] <= n; st++) {
      // prefix before block i, with the separator cell st-1 empty when i > 0
      let pref = 0;
      if (i === 0) pref = pFBuf[st] === 0 ? 1 : 0;
      else if (st > 0 && s[st - 1] !== F && preBuf[i * W + st - 1]) pref = 1;
      if (!pref) continue;
      if (!noE(st, st + c[i])) continue;
      let suff = 0;
      if (i === k - 1) suff = pFBuf[n] - pFBuf[st + c[i]] === 0 ? 1 : 0;
      else if (st + c[i] < n && s[st + c[i]] !== F && canBuf[(i + 1) * W + st + c[i] + 1]) suff = 1;
      if (!suff) continue;
      diffBuf[st]++;
      diffBuf[st + c[i]]--;
    }
  }
  let run = 0;
  for (let j = 0; j < n; j++) {
    run += diffBuf[j];
    const filledPos = run > 0;
    // empty-possible: some i with pre[i][j] and can[i][j+1]
    let emptyPos = false;
    for (let i = 0; i <= k; i++) {
      if (preBuf[i * W + j] && canBuf[i * W + j + 1]) {
        emptyPos = true;
        break;
      }
    }
    forced[j] = 0;
    if (s[j] === U) {
      if (filledPos && !emptyPos) forced[j] = F;
      else if (emptyPos && !filledPos) forced[j] = E;
      else if (!filledPos && !emptyPos) return 1;
    }
  }
  return 0;
}

// ---- propagation ---------------------------------------------------------
// Lines: rows 0..h-1, columns h..h+w-1.  A worklist holds dirty line ids;
// a line is re-solved only after one of its cells changed.
interface Solver {
  puz: Puzzle;
  grid: Int8Array;
  unknowns: number;
  work: { used: number; limit: number; nodes: number };
  line: Int8Array;
  forced: Int8Array;
  queue: number[];
  inQ: Uint8Array;
  qHead: number;
}

function newSolver(puz: Puzzle, limit: number): Solver {
  return {
    puz,
    grid: new Int8Array(puz.w * puz.h),
    unknowns: puz.w * puz.h,
    work: { used: 0, limit, nodes: 0 },
    line: new Int8Array(MAXN),
    forced: new Int8Array(MAXN),
    queue: [],
    inQ: new Uint8Array(puz.h + puz.w),
    qHead: 0,
  };
}

function enqueue(sv: Solver, id: number): void {
  if (!sv.inQ[id]) {
    sv.inQ[id] = 1;
    sv.queue.push(id);
  }
}

// Propagate until the queue is empty. Returns 'solved' | 'stuck' |
// 'contradiction' | 'budget'.  The grid stays consistent (every set
// cell is sound) even when 'budget' stops the run early.
function propagate(sv: Solver, seedAll: boolean): string {
  const { puz, grid } = sv;
  const { w, h } = puz;
  if (seedAll) {
    for (let id = 0; id < h + w; id++) enqueue(sv, id);
  }
  while (sv.qHead < sv.queue.length) {
    if (sv.work.used >= sv.work.limit) return 'budget';
    const id = sv.queue[sv.qHead++];
    sv.inQ[id] = 0;
    const isRow = id < h;
    const idx = isRow ? id : id - h;
    const clues = isRow ? puz.rows[idx] : puz.cols[idx];
    const n = isRow ? w : h;
    const line = sv.line;
    if (isRow) {
      for (let x = 0; x < w; x++) line[x] = grid[idx * w + x];
    } else {
      for (let y = 0; y < h; y++) line[y] = grid[y * w + idx];
    }
    sv.work.used++;
    const bad = solveLine(clues, line, n, sv.forced);
    if (bad) return 'contradiction';
    for (let j = 0; j < n; j++) {
      const f = sv.forced[j];
      if (!f) continue;
      if (isRow) {
        const p = idx * w + j;
        if (grid[p] !== U) continue;
        grid[p] = f;
        sv.unknowns--;
        enqueue(sv, h + j);
      } else {
        const p = j * w + idx;
        if (grid[p] !== U) continue;
        grid[p] = f;
        sv.unknowns--;
        enqueue(sv, j);
      }
    }
  }
  sv.queue.length = 0;
  sv.qHead = 0;
  return sv.unknowns === 0 ? 'solved' : 'stuck';
}

// MRV cell choice: the unknown cell in the line (row or column) with
// the fewest unknown cells; ties break by lowest line id, then lowest
// position. Fully deterministic.
function chooseCell(puz: Puzzle, grid: Int8Array): number {
  const { w, h } = puz;
  let bestIdx = -1;
  let bestCount = Infinity;
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    let first = -1;
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] === U) {
        cnt++;
        if (first < 0) first = y * w + x;
      }
    }
    if (cnt > 0 && cnt < bestCount) {
      bestCount = cnt;
      bestIdx = first;
    }
  }
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    let first = -1;
    for (let y = 0; y < h; y++) {
      if (grid[y * w + x] === U) {
        cnt++;
        if (first < 0) first = y * w + x;
      }
    }
    if (cnt > 0 && cnt < bestCount) {
      bestCount = cnt;
      bestIdx = first;
    }
  }
  return bestIdx;
}

// A transient Solver around an existing grid (shares the work budget
// and the scratch line buffers; owns a fresh queue).
function wrapSolver(
  puz: Puzzle,
  grid: Int8Array,
  unknowns: number,
  work: { used: number; limit: number; nodes: number },
  line: Int8Array,
  forced: Int8Array,
): Solver {
  return { puz, grid, unknowns, work, line, forced, queue: [], inQ: new Uint8Array(puz.h + puz.w), qHead: 0 };
}

interface ProbeLine {
  isRow: boolean;
  idx: number;
  cells: number[];
}

// The line (row or column) with the fewest unknown cells, and those cells.
function mostConstrainedLine(puz: Puzzle, grid: Int8Array): ProbeLine | null {
  const { w, h } = puz;
  let best: ProbeLine | null = null;
  let bestCount = Infinity;
  for (let y = 0; y < h; y++) {
    const cells: number[] = [];
    for (let x = 0; x < w; x++) if (grid[y * w + x] === U) cells.push(y * w + x);
    if (cells.length > 0 && cells.length < bestCount) {
      bestCount = cells.length;
      best = { isRow: true, idx: y, cells };
    }
  }
  for (let x = 0; x < w; x++) {
    const cells: number[] = [];
    for (let y = 0; y < h; y++) if (grid[y * w + x] === U) cells.push(y * w + x);
    if (cells.length > 0 && cells.length < bestCount) {
      bestCount = cells.length;
      best = { isRow: false, idx: x, cells };
    }
  }
  return best;
}

// Probing (lookahead): at a stuck node, test every unknown cell of the
// most-constrained line both ways. A value that contradicts proves the
// cell takes the other value — a sound deduction, kept in sv.grid.
// Returns 'solved' | 'contradiction' | 'progress' | 'none' | 'budget'.
function probe(sv: Solver): string {
  const { puz } = sv;
  const { w, h } = puz;
  const lineInfo = mostConstrainedLine(puz, sv.grid);
  if (!lineInfo) return 'none';
  for (const cell of lineInfo.cells) {
    if (sv.grid[cell] !== U) continue; // set by an earlier deduction
    for (const val of [F, E]) {
      if (sv.work.used >= sv.work.limit) return 'budget';
      const g = sv.grid.slice();
      g[cell] = val;
      const trial = wrapSolver(puz, g, sv.unknowns - 1, sv.work, sv.line, sv.forced);
      const y = Math.floor(cell / w);
      const x = cell % w;
      enqueue(trial, y);
      enqueue(trial, h + x);
      const r = propagate(trial, false);
      if (r === 'solved') {
        sv.grid.set(g);
        sv.unknowns = 0;
        return 'solved';
      }
      if (r === 'budget') return 'budget';
      if (r === 'contradiction') {
        const opp = val === F ? E : F;
        sv.grid[cell] = opp;
        sv.unknowns--;
        enqueue(sv, y);
        enqueue(sv, h + x);
        const r2 = propagate(sv, false);
        if (r2 === 'solved') return 'solved';
        if (r2 === 'contradiction') return 'contradiction';
        if (r2 === 'budget') return 'budget';
        return 'progress';
      }
      // 'stuck': no information from this value; try the other one.
    }
  }
  return 'none';
}

interface Frame {
  grid: Int8Array;
  idx: number;
  stage: number; // 0: try F next, 1: try E next, 2: done
  unknowns: number;
  probed: boolean;
}

// Depth-first search with propagation at every node and probing before
// branching. Guesses try FILLED first (planted density is 0.49-0.66).
// Returns the solved grid, or the best consistent partial grid when
// the work budget runs out (or the puzzle is unsatisfiable, which never
// happens for drawn sets).
function solvePuzzle(puz: Puzzle, workLimit: number): { grid: Int8Array; solved: boolean; used: number; nodes: number } {
  const sv = newSolver(puz, workLimit);
  const first = propagate(sv, true);
  if (first === 'solved') return { grid: sv.grid, solved: true, used: sv.work.used, nodes: sv.work.nodes };
  if (first === 'contradiction') return { grid: sv.grid, solved: false, used: sv.work.used, nodes: sv.work.nodes };
  // iterative DFS; each frame owns a grid snapshot
  const stack: Frame[] = [];
  let cell = chooseCell(puz, sv.grid);
  stack.push({ grid: sv.grid, idx: cell, stage: 0, unknowns: sv.unknowns, probed: false });
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (top.stage >= 2) {
      stack.pop();
      continue;
    }
    if (!top.probed) {
      const wrap = wrapSolver(puz, top.grid, top.unknowns, sv.work, sv.line, sv.forced);
      const pr = probe(wrap);
      top.unknowns = wrap.unknowns;
      if (pr === 'solved') return { grid: top.grid, solved: true, used: sv.work.used, nodes: sv.work.nodes };
      if (pr === 'contradiction') {
        top.stage = 2;
        continue;
      }
      if (pr === 'budget') return { grid: top.grid, solved: false, used: sv.work.used, nodes: sv.work.nodes };
      if (pr === 'progress') continue; // probe again on the improved grid
      top.probed = true; // 'none': fall through to branching
    }
    if (top.stage === 0 && (top.idx < 0 || top.grid[top.idx] !== U)) {
      top.idx = chooseCell(puz, top.grid);
    }
    const val = top.stage === 0 ? F : E;
    top.stage++;
    sv.work.nodes++;
    if (sv.work.used >= sv.work.limit) return { grid: top.grid, solved: false, used: sv.work.used, nodes: sv.work.nodes };
    const g = top.grid.slice();
    g[top.idx] = val;
    const child = wrapSolver(puz, g, top.unknowns - 1, sv.work, sv.line, sv.forced);
    const y = Math.floor(top.idx / puz.w);
    const x = top.idx % puz.w;
    enqueue(child, y);
    enqueue(child, puz.h + x);
    const r = propagate(child, false);
    if (r === 'solved') return { grid: g, solved: true, used: sv.work.used, nodes: sv.work.nodes };
    if (r === 'contradiction' || r === 'budget') continue;
    const c = chooseCell(puz, g);
    stack.push({ grid: g, idx: c, stage: 0, unknowns: child.unknowns, probed: false });
  }
  return { grid: sv.grid, solved: false, used: sv.work.used, nodes: sv.work.nodes };
}

// ---- driver ----------------------------------------------------------------
// Work budget: line-solves for the whole set, shared fairly — each
// puzzle gets the remaining budget divided by the puzzles left, so an
// easy puzzle leaves more for the harder ones behind it.
const TOTAL_WORK = 600000;

function gridText(puz: Puzzle, grid: Int8Array): string {
  const out: string[] = [];
  for (let y = 0; y < puz.h; y++) {
    let row = '';
    for (let x = 0; x < puz.w; x++) row += grid[y * puz.w + x] === F ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(I).sort();
let remaining = TOTAL_WORK;
const DEBUG = process.env.MAKEFUN_DEBUG === '1';
for (let k = 0; k < ids.length; k++) {
  const id = ids[k];
  const puz = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const share = Math.max(1000, Math.floor(remaining / (ids.length - k)));
  const { grid, used, solved, nodes } = solvePuzzle(puz, share);
  remaining -= used;
  if (DEBUG) console.error(`${id} ${puz.w}x${puz.h} solved=${solved} nodes=${nodes} lineSolves=${used} share=${share} remaining=${remaining}`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puz, grid));
}
