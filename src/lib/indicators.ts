import type { ChartCandle } from '../types/terminal';

export interface TimeframePreset {
  id: string;
  label: string;
  range: string;
  interval: string;
  hint: string;
  defaultBars: number;
  intraday: boolean;
}

export const TIMEFRAME_PRESETS: TimeframePreset[] = [
  { id: '1m', label: '1m', range: '1d', interval: '1m', hint: '1 minuto · 1D', defaultBars: 120, intraday: true },
  { id: '5m', label: '5m', range: '5d', interval: '5m', hint: '5 minutos · 5D', defaultBars: 110, intraday: true },
  { id: '15m', label: '15m', range: '5d', interval: '15m', hint: '15 minutos · 5D', defaultBars: 100, intraday: true },
  { id: '30m', label: '30m', range: '1mo', interval: '30m', hint: '30 minutos · 1M', defaultBars: 100, intraday: true },
  { id: '1h', label: '1H', range: '3mo', interval: '60m', hint: '1 hora · 3M', defaultBars: 120, intraday: true },
  { id: '4h', label: '4H', range: '1y', interval: '4h', hint: '4 horas · 1A', defaultBars: 120, intraday: true },
  { id: '1d', label: '1D', range: '1y', interval: '1d', hint: 'Diario · 1A', defaultBars: 120, intraday: false },
  { id: '1wk', label: '1S', range: '5y', interval: '1wk', hint: 'Semanal · 5A', defaultBars: 120, intraday: false },
  { id: '1mo', label: '1M', range: 'max', interval: '1mo', hint: 'Mensual · Hist.', defaultBars: 120, intraday: false },
];

export interface QuickRangePreset {
  id: string;
  label: string;
  range: string;
  interval: string;
  tfId: string;
}

export const QUICK_RANGE_PRESETS: QuickRangePreset[] = [
  { id: '1d', label: '1D', range: '1d', interval: '5m', tfId: '5m' },
  { id: '5d', label: '5D', range: '5d', interval: '15m', tfId: '15m' },
  { id: '1mo', label: '1M', range: '1mo', interval: '60m', tfId: '1h' },
  { id: '3mo', label: '3M', range: '3mo', interval: '1d', tfId: '1d' },
  { id: '6mo', label: '6M', range: '6mo', interval: '1d', tfId: '1d' },
  { id: 'ytd', label: 'YTD', range: 'ytd', interval: '1d', tfId: '1d' },
  { id: '1y', label: '1A', range: '1y', interval: '1d', tfId: '1d' },
  { id: '2y', label: '2A', range: '2y', interval: '1wk', tfId: '1wk' },
  { id: '5y', label: '5A', range: '5y', interval: '1wk', tfId: '1wk' },
  { id: 'max', label: 'MÁX', range: 'max', interval: '1mo', tfId: '1mo' },
];

export function computeSMAValues(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function computeEMAValues(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function computeBollinger(
  candles: ChartCandle[],
  period = 20,
  mult = 2
): { upper: Array<number | null>; middle: Array<number | null>; lower: Array<number | null> } {
  const closes = candles.map((c) => c.close);
  const middle = computeSMAValues(closes, period);
  const upper: Array<number | null> = new Array(closes.length).fill(null);
  const lower: Array<number | null> = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = middle[i];
    if (m === null) continue;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = closes[j] - m;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { upper, middle, lower };
}

export function computeVWAP(candles: ChartCandle[], resetByDay = true): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let prevDay = '';
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const dayKey = c.date.slice(0, 10);
    if (resetByDay && dayKey !== prevDay) {
      cumPV = 0;
      cumV = 0;
      prevDay = dayKey;
    }
    const tp = (c.high + c.low + c.close) / 3;
    const v = c.volume > 0 ? c.volume : 0;
    cumPV += tp * v;
    cumV += v;
    out[i] = cumV > 0 ? cumPV / cumV : null;
  }
  return out;
}

export function computeRSI(candles: ChartCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const g = diff >= 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function computeMACD(
  candles: ChartCandle[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  histogram: Array<number | null>;
} {
  const closes = candles.map((c) => c.close);
  const emaFast = computeEMAValues(closes, fast);
  const emaSlow = computeEMAValues(closes, slow);

  const macd: Array<number | null> = new Array(closes.length).fill(null);
  const macdOnly: number[] = [];
  const macdIndices: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const val = (emaFast[i] as number) - (emaSlow[i] as number);
      macd[i] = val;
      macdOnly.push(val);
      macdIndices.push(i);
    }
  }

  const sigCompact = computeEMAValues(macdOnly, signalPeriod);
  const signal: Array<number | null> = new Array(closes.length).fill(null);
  const histogram: Array<number | null> = new Array(closes.length).fill(null);

  for (let k = 0; k < macdIndices.length; k++) {
    const idx = macdIndices[k];
    const s = sigCompact[k];
    if (s !== null && macd[idx] !== null) {
      signal[idx] = s;
      histogram[idx] = (macd[idx] as number) - s;
    }
  }

  return { macd, signal, histogram };
}

export function toHeikinAshi(candles: ChartCandle[]): ChartCandle[] {
  if (candles.length === 0) return [];
  const out: ChartCandle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const prev = out[i - 1];
    const haOpen = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ...c,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    });
  }
  return out;
}

export function formatDurationES(seconds: number): string {
  const abs = Math.abs(Math.round(seconds));
  if (abs < 3600) return `${Math.max(1, Math.round(abs / 60))} min`;
  if (abs < 86400) return `${(abs / 3600).toFixed(1)} h`;
  const days = abs / 86400;
  if (days < 60) return `${days.toFixed(days < 10 ? 1 : 0)} d`;
  if (days < 365) return `${(days / 30.4).toFixed(1)} m`;
  return `${(days / 365.25).toFixed(1)} a`;
}
