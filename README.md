# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/2380802067-glitch/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/2380802067-glitch/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for [token-radar-01](https://make.fun/bounty/token-radar-01): every pre-token protocol in a DefiLlama snapshot, ranked by what its token would be worth if the protocol's record stayed as it is, with a concrete farm plan for each one.

## What it is

- **The board** (`main.ts` → `/output/board.json`): 226 rows — the snapshot's 40-protocol watchlist (TVL ≥ $50M, no token) plus 186 rankable pre-token protocols below that floor. Each row carries an implied value and a 7-step farm plan.
- **The dashboard** (`dashboard/`): a static page (no build step, no network) with the ranked board, a live-token view, search, category and chain filters, a watchlist-only toggle, a per-protocol detail drawer, and the model's calibration.
- **The model (radar-2)**: implied value is calibrated from the snapshot's own live-token market, not hand-picked:
  - **Category multiple** = the median market-cap-to-TVL of the category's live-token protocols (global median when a category has fewer than three), clamped to [0.05, 1.0].
  - **Growth** = 1 + 0.5 × clamp(7-day change, −50%, +100%).
  - **Maturity** = 0.7 + 0.4 × (1 − exp(−age/548 days)); a protocol that has run longer with no token has more to launch. Unknown age = 365 days.
  - **Chain breadth** = 1 + 0.04 × min(chains − 1, 5).
  - **Token rate** = 0.85 + 0.30 × the category's share of protocols that already have a token.
  - `implied = round(TVL × multiple × growth × maturity × chain × token rate)`.
- **Farm plans**: 7 steps per protocol, derived from its own record (category, chains, TVL, age) — the action, the capital, the hold and every cost and time. No protocol name is special-cased.

## Run it

Node.js 22.18+ (standard library only, no packages, no network):

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Reads `/input/snapshot.json` by default (or `--input <file|dir>`). Writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/` and `/output/dossier.json`. Run it twice on the same snapshot and every output byte is identical — the program is fully deterministic.

## Files

| File | What it is |
| --- | --- |
| `main.ts` | Entry point: reads the snapshot, calibrates, scores, writes the board, data, dashboard, screenshots and dossier |
| `lib/model.ts` | The radar-2 model: calibration, implied value, farm plans, board validation, snapshot parsing |
| `vendor/makefun-board.ts` | The kit's vendored dossier builder, copied byte-for-byte |
| `dashboard/index.html` | The page shell |
| `dashboard/app.css` | Dark console theme |
| `dashboard/app.js` | The board, filters, detail drawer, and the model recomputed in the page |
| `screenshots/` | 3 real renders of the dashboard (board, detail, filtered) |
| `LICENSE` | MIT (SPDX tag) |

## Scores

There is no local score for this competition: the server grades every entry with an AI judge (pairwise, Bradley–Terry). The kit's `check` command is the local validation — it passes everything except the transcript bundle, which is attached at submission time.

---

<sub>Entered on [make.fun](https://make.fun/?ref=89k0z65b&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
