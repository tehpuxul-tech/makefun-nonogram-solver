# makefun-nonogram-solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/tehpuxul-tech/makefun-nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/tehpuxul-tech/makefun-nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

## Nonogram solver — exact line solving + probing + backtracking search

A deterministic nonogram solver for the make.fun competition
**"Build the best nonogram solver, 2 December 2026"**
(`nonogram-solver-01-run-20261202`). It solves 10 nonograms per set
(sizes 15–70 a side) within a 60-second wall budget, writing one
`solution.txt` per instance. No network, no randomness, no clock —
two runs on the same puzzles produce byte-identical output.

## Design

- **Exact line solver:** per row/column, a dynamic program over block
  placements computes the cells forced in *every* placement consistent
  with the clues and the known cells. Verified against brute force on
  3,000 random lines — zero mismatches.
- **Propagation:** forced cells are applied worklist-style across rows
  and columns to a fixed point.
- **Probing (lookahead):** at a stuck node, every unknown cell of the
  most-constrained line is tested both ways; a value that contradicts
  proves the cell takes the other value — a sound deduction, kept.
- **Backtracking search:** depth-first search with MRV cell choice
  (fewest unknowns in a line), filled first. The generator keeps only
  puzzles that line solving alone cannot finish, so search is essential.
- **Deterministic work budget:** the whole set shares a fixed budget of
  600,000 line-solves (counter-based, never wall-clock), split fairly
  across the 10 instances; unused budget rolls forward. This keeps the
  total runtime around 14 s locally, well inside the 60 s limit.

## Practice-set result (official `grade-local`, process driver)

- **Score 500,000 / 1,000,000** — 5 of 10 puzzles solved (all four
  small/medium ones plus the 49×40), runtime ~14 s for the set.
- The house baseline **line-guess 1.0.0** scores **200,000** on the same
  practice set (solves only 2 of 10), so this solver beats it 2.5×.
- The five 60–70 grids remain unsolved: their contradictions only appear
  ~140 guesses deep, so plain DFS + probing cannot crack them in budget.
  Full single-cell probing finds only ~22 deductions per pass on them,
  and seeded restarts (10 × 3,000 nodes) solved none of them.

## Files

- `main.ts` — the solver (Node 22, TypeScript, runs as-is).
- `README.md`, `LICENSE` (MIT).

## Run it

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3zpa4ve3&utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards</sub>
