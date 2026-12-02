[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

# Rubik's Cube Solver

Two-phase (Kociemba) solver that keeps searching for shorter solutions under a deterministic node budget, across twelve views of each cube: six whole-cube rotations (one per face on top) times the cube and its inverse. Shortest solution wins. Node budgets only, never the clock, so repeated runs write identical bytes.

Run: `MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<output> node main.ts` — reads `<input>/<id>/cube.txt`, writes `<output>/<id>/solution.txt`.

`cube.mjs` and `twophase.mjs` are make.fun's house-baseline code (derived from cubejs, MIT — see NOTICE and LICENSE).
