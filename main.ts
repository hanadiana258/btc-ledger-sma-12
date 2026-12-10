// BTC Ledger entry: dual SMA crossover with a confirmation buffer, small fixed position size.
// The protocol (agent-fun/btc-ledger/v1): one JSON candle line per line in, one JSON decision line out, lockstep.
// Decisions come from closes only, as exact BigInt integers, so both runs answer identically (no randomness).

const STEP_MS = 15 * 60_000;
const FAST = 6;
const SLOW = 24;
const BUY_PCT = 20;
const SELL_PCT = 100;
const HOLD = { action: 'hold' } as const;

interface AssetView {
  closes: bigint[];
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
}

const views = new Map<string, AssetView>();

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

function sma(xs: bigint[], n: number): bigint | null {
  if (xs.length < n) return null;
  let s = 0n;
  for (let i = xs.length - n; i < xs.length; i++) s += xs[i];
  return s / BigInt(n);
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try { c = JSON.parse(line); } catch { return HOLD; }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, pending: null }));
  if (v.pending !== null && (t as number) === v.pending.t + STEP_MS) v.held = v.pending.side === 'buy';
  v.pending = null;
  v.closes.push(BigInt(close));
  if (v.closes.length > 64) v.closes.shift();
  const f = sma(v.closes, FAST);
  const s = sma(v.closes, SLOW);
  if (f === null || s === null) return HOLD;
  // Crossover with a half-percent hysteresis band so noise near parity does not churn fees.
  const band = s / 100n; // 0.5% of the slow SMA
  if (f > s + band && !v.held) {
    v.pending = { side: 'buy', t: t as number };
    return { action: 'buy', pct: BUY_PCT };
  }
  if (f < s - band && v.held) {
    v.pending = { side: 'sell', t: t as number };
    return { action: 'sell', pct: SELL_PCT };
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
