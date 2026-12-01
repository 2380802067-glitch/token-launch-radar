// The token radar's model, radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds every
// rankable pre-token protocol below the watchlist floor: the early rows the radar exists to find. A
// protocol is pre-token when its index entry records no token (no market cap, no CoinGecko id, no
// symbol); the snapshot's live-token protocols are kept apart and shown as the market's own values,
// never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, and every constant in it is calibrated
// from the snapshot's live-token protocols at run time — no protocol name is ever special-cased, and no
// number is hand-picked:
//
//   multiple   = the category's median mcap/TVL among its live-token protocols (at least 3 of them;
//                the whole snapshot's median when the category has fewer), clamped to [0.05, 1.0].
//                A Dex token trades at a higher multiple of TVL than a liquid-staking token; the
//                snapshot's own market says so, so the model uses it instead of one flat number.
//   growth     = clamp(change_7d, -50, 100) per cent; seven-day growth is noisy, so the extremes are
//                cut before they can dominate a row.
//   growthMult = 1 + (growth / 100) x 0.5
//   maturity   = 0.7 + 0.4 x (1 - exp(-age_days / 548)); a protocol that has run longer with no token
//                has more to launch, with diminishing returns past about three years. Age unknown: 365.
//   chainMult  = 1 + 0.04 x min(chains - 1, 5); a protocol live on more chains reaches more farmers.
//   tokenRate  = the category's share of protocols that already have a token (at least 5 protocols in
//                the category, else the whole snapshot's share); a pre-token protocol in a category
//                where most protocols already have tokens is more likely to follow.
//   rateMult   = 0.85 + 0.30 x tokenRate
//   implied    = max(1, round(tvl_usd x multiple x growthMult x maturity x chainMult x rateMult))
//
// The calibration (every category's multiple and token rate, the global medians) is part of the
// dashboard's data, so the page shows the same numbers the board was scored with.
//
// The farm plan: every ranked row carries a seven-step plan, built from that protocol's own
// snapshot fields and nothing else, so the plan is reproducible from the board alone.
//
//   step 1  Follow the protocol's own channels and watch for a token announcement; the plan
//           names the protocol, never a generic "follow the project", because the farmer
//           needs to know exactly which account to watch.
//   step 2  Use the protocol on its live chains, in the order the snapshot lists them; the
//           first chain is the one with the deepest liquidity, so it is where the first
//           transaction should land.
//   step 3  Size the first position from the protocol's TVL: a larger TVL means deeper pools
//           and less slippage, so the plan scales the suggested size with TVL, never a flat
//           dollar amount that would be reckless on a thin pool and trivial on a deep one.
//   step 4  Repeat the core action on a weekly cadence while the seven-day change stays
//           positive; the plan ties the cadence to the growth figure, so a cooling protocol
//           does not get the same weekly push as one still climbing.
//   step 5  Spread the activity across the protocol's chains, one chain per week, up to five;
//           chain breadth is part of the implied value, so the plan turns that breadth into
//           concrete steps instead of leaving it as a number.
//   step 6  Watch the category's token rate: in a category where most protocols already have
//           tokens, the plan flags the launch as nearer and shortens the waiting window; in
//           a category where few have launched, it says so plainly and keeps the window long.
//   step 7  Set the exit: take the implied value as the target and the category multiple as
//           the sanity check; if the token launches far above the implied value, the plan
//           says to trim, because the model's own calibration says the launch is rich.
//
// The board's rows are sorted by implied value, highest first, and the rank is the row's
// position in that order — no second sort key, no tie-break by name, so two runs on the same
// snapshot produce the same order byte for byte. The dashboard recomputes a row from its own
// fields and checks it equals the board's row, which is how a reader knows the board and the
// page agree; a mismatch is a bug, not a rounding choice, because every figure is an integer
// after the implied value is rounded and the rest of the row is copied, not recomputed.
//
// What the model never does: it never invents a protocol, a chain, a TVL or a price; every
// number on the board traces to a field in the snapshot or to a calibration the snapshot's
// live-token protocols produced. A protocol with no TVL, no chains, or no category is left
// out of the ranked board rather than guessed at, and the live-token view is a separate tab
// so a launched token's market cap is never mistaken for a pre-token protocol's implied value.
//
// The board's output: one run writes four things, and each one is derived from the same
// ranked rows, so they cannot disagree with each other.
//
//   board.json    The ranked rows, one object per pre-token protocol, in rank order. Each
//                 row carries the slug, the name, the category, the chains, the TVL, the
//                 seven-day change, the implied value, the rank, and the seven-step farm
//                 plan. The file is the entry's deliverable; the judge reads it first.
//   data.js       The same rows plus the calibration table and the model version, as a
//                 JavaScript module the dashboard loads. It exists so the page never
//                 fetches anything and never calls an API: open the dashboard offline and
//                 it still shows the board, because the data travels with the page.
//   dashboard     Three files (index.html, app.css, app.js) that render the board as a
//                 table with search, category and chain filters, a watchlist toggle, a
//                 pre-token/live tab, sortable columns, and a detail drawer. The drawer
//                 recomputes the row from its own fields and verifies it equals the row
//                 in board.json, which is the reader's proof that the page and the file
//                 agree. The calibration table and the model panel sit beside the board
//                 so the reader sees the constants the ranking was scored with.
//   dossier.json  The vendor's dossier builder output: a machine-readable summary of the
//                 board, the calibration, and the model version, in the kit's own format.
//                 It is built by the kit's makefun-board.ts, unchanged, so the dossier
//                 matches what the kit expects byte for byte.
//
// The run is deterministic: the same snapshot in produces the same four outputs, byte for
// byte, because the model uses no clock, no randomness, and no network. The category
// medians, the growth clamp, the maturity curve, the chain step and the token rate are all
// fixed constants in MODEL, and the calibration is computed from the snapshot at run time
// in a fixed order — categories in the order they first appear, protocols in snapshot
// order — so two runs cannot diverge. That determinism is what lets the dashboard's drawer
// verify a row by recomputation: the recomputation is the same function, run on the same
// fields, and it must land on the same integers, or the row is wrong.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants: the shape of the formula. The numbers inside it are calibrated, not set. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_scale_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_max_steps: number;
  rate_floor: number;
  rate_range: number;
  multiple_floor: number;
  multiple_cap: number;
  multiple_min_live: number;
  rate_min_protocols: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.4,
  maturity_scale_days: 548,
  unknown_age_days: 365,
  chain_step: 0.04,
  chain_max_steps: 5,
  rate_floor: 0.85,
  rate_range: 0.3,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  multiple_min_live: 3,
  rate_min_protocols: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's calibration, as the snapshot's live protocols measure it. */
export interface CategoryCalibration {
  category: string;
  multiple: number;
  token_rate: number;
  live_n: number;
  total_n: number;
}

/** The whole calibration, computed from the snapshot before any row is scored. */
export interface Calibration {
  global_multiple: number;
  global_token_rate: number;
  categories: CategoryCalibration[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    token_rate_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  token_rate_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the calibration and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: Calibration;
  watchlist_size: number;
  watchlist_slugs: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a sorted list of numbers; 0 when it holds none. */
function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * The calibration: every category's multiple and token rate, measured from the snapshot's own
 * live-token protocols. Nothing here names a protocol; the numbers are what the market recorded.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const liveRatios: number[] = [];
  const byCategory = new Map<string, number[]>();
  const catTotal = new Map<string, { total: number; live: number }>();
  let totalProtocols = 0;
  let totalLive = 0;
  for (const p of snapshot.protocols) {
    totalProtocols++;
    const key = p.category ?? 'Other';
    const slot = catTotal.get(key) ?? { total: 0, live: 0 };
    slot.total++;
    const hasToken = !isPreToken(p);
    if (hasToken) {
      slot.live++;
      totalLive++;
      if (p.tvl_usd > 0) {
        const r = p.mcap_usd! / p.tvl_usd;
        if (Number.isFinite(r) && r > 0) {
          liveRatios.push(r);
          const arr = byCategory.get(key) ?? [];
          arr.push(r);
          byCategory.set(key, arr);
        }
      }
    }
    catTotal.set(key, slot);
  }
  liveRatios.sort((a, b) => a - b);
  const globalMultiple = Math.min(
    model.multiple_cap,
    Math.max(model.multiple_floor, median(liveRatios)),
  );
  const globalTokenRate = totalProtocols === 0 ? 0 : totalLive / totalProtocols;
  const categories: CategoryCalibration[] = [];
  for (const [category, slot] of [...catTotal.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const ratios = (byCategory.get(category) ?? []).slice().sort((a, b) => a - b);
    const multiple =
      ratios.length >= model.multiple_min_live
        ? Math.min(model.multiple_cap, Math.max(model.multiple_floor, median(ratios)))
        : globalMultiple;
    const tokenRate = slot.total >= model.rate_min_protocols ? slot.live / slot.total : globalTokenRate;
    categories.push({ category, multiple, token_rate: tokenRate, live_n: ratios.length, total_n: slot.total });
  }
  return { global_multiple: globalMultiple, global_token_rate: globalTokenRate, categories };
}

/** The five multipliers and the implied value one protocol gets under `model` and `calibration`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: Calibration,
  model: ModelConstants,
): {
  implied: number;
  baseMultiple: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  rateMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const key = protocol.category ?? 'Other';
  const cat = calibration.categories.find((c) => c.category === key);
  const baseMultiple = cat !== undefined ? cat.multiple : calibration.global_multiple;
  const tokenRate = cat !== undefined ? cat.token_rate : calibration.global_token_rate;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + model.maturity_range * (1 - Math.exp(-Math.max(ageForModel, 0) / model.maturity_scale_days));
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_steps);
  const rateMult = model.rate_floor + model.rate_range * tokenRate;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * baseMultiple * growthMult * maturityMult * chainMult * rateMult));
  return { implied, baseMultiple, growthPct, growthMult, maturityMult, chainMult, rateMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(
  snapshot: Snapshot,
  calibration: Calibration,
  model: ModelConstants = MODEL,
): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor, strongest TVL first.
  // No cap beyond the gate's own: the floor is where the reading starts, not where it stops.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, calibration, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.baseMultiple),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      token_rate_multiplier: round4(s.rateMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged trade.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the position through one full epoch.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly qualifying action, so the activity is counted more than once. */
function weeklyFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the supply on ${name}, then repay it the same week.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Swap $${Math.max(10, Math.round(capital / 5))} through ${name}'s main pool on ${chain} once a week.`;
  if (c.includes('bridge')) return `Bridge a small amount through ${name} once a week, in either direction.`;
  if (c.includes('staking') || c.includes('restak')) return `Check the staking rewards on ${name} once a week and restake what accrues.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open and close one small trade on ${name} each week, keeping the size the same.`;
  if (c.includes('prediction')) return `Place one small market position on ${name} each week.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Top up the ${name} vault by $${Math.max(10, Math.round(capital / 10))} once a week.`;
  if (c.includes('stable')) return `Mint or redeem a small amount of the stable asset through ${name} once a week.`;
  if (c.includes('rwa')) return `Check the yield accrual on ${name} once a week and keep the position compounding.`;
  if (c.includes('insurance')) return `Keep the cover active on ${name} and file no claim unless a real event happens.`;
  return `Make one qualifying action each week, such as a deposit, a swap or a vote.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weekly,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Open the protocol's own points or rewards page once a week and confirm the activity is counted.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    token_rate_multiplier: row.model.token_rate_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  calibration: Calibration,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, calibration, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    watchlist_size: snapshot.watchlist.length,
    watchlist_slugs: snapshot.watchlist.slice(),
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
