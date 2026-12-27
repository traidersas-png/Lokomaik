import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OptionsFlowSnapshot } from '../types/terminal';

interface StrategyLeg {
  id: string;
  side: 'COMPRA' | 'VENTA';
  type: 'CALL' | 'PUT';
  strike: number;
  premium: number;
  contracts: number;
}

const TICKERS = ['SPY', 'QQQ', 'IWM', 'NVDA', 'AAPL', 'MSFT', 'TSLA', 'META', 'AMZN', 'TLT', 'GLD', 'HYG'];

const PRESETS = [
  { id: 'call', label: 'Call larga' },
  { id: 'put', label: 'Put larga' },
  { id: 'bull_call', label: 'Bull Call Spread' },
  { id: 'bear_put', label: 'Bear Put Spread' },
  { id: 'straddle', label: 'Straddle largo' },
  { id: 'strangle', label: 'Strangle largo' },
  { id: 'iron_condor', label: 'Iron Condor' },
] as const;

type PresetId = (typeof PRESETS)[number]['id'];

// Standard normal PDF & CDF (Abramowitz & Stegun approximation)
function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

function bsPriceAndGreeks(
  S: number,
  K: number,
  T: number,
  r: number,
  sigma: number,
  type: 'CALL' | 'PUT'
) {
  if (T <= 0.0001 || sigma <= 0.0001 || S <= 0 || K <= 0) {
    const intrinsic = type === 'CALL' ? Math.max(0, S - K) : Math.max(0, K - S);
    const delta = type === 'CALL' ? (S > K ? 1 : 0) : S < K ? -1 : 0;
    return { price: intrinsic, delta, gamma: 0, theta: 0, vega: 0 };
  }
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-r * T);
  const pdf = normPdf(d1);

  const price =
    type === 'CALL'
      ? S * normCdf(d1) - K * disc * normCdf(d2)
      : K * disc * normCdf(-d2) - S * normCdf(-d1);
  const delta = type === 'CALL' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdf / (S * sigma * sqrtT);
  const theta =
    type === 'CALL'
      ? (-(S * pdf * sigma) / (2 * sqrtT) - r * K * disc * normCdf(d2)) / 365
      : (-(S * pdf * sigma) / (2 * sqrtT) + r * K * disc * normCdf(-d2)) / 365;
  const vega = (S * pdf * sqrtT) / 100; // per +1% IV
  return { price, delta, gamma, theta, vega };
}

function pickNearestStrike(snap: OptionsFlowSnapshot | null, target: number): number {
  if (!snap || snap.strikes.length === 0) return Math.round(target);
  let best = snap.strikes[0].strike;
  let bestDist = Math.abs(best - target);
  for (const s of snap.strikes) {
    const d = Math.abs(s.strike - target);
    if (d < bestDist) {
      bestDist = d;
      best = s.strike;
    }
  }
  return best;
}

function estPremium(spot: number, strike: number, type: 'CALL' | 'PUT', ivPct: number, dte: number): number {
  const sigma = Math.max(0.08, ivPct / 100);
  const T = Math.max(1 / 365, dte / 365);
  const { price } = bsPriceAndGreeks(spot, strike, T, 0.043, sigma, type);
  return Number(Math.max(0.05, price).toFixed(2));
}

function buildPreset(preset: PresetId, snap: OptionsFlowSnapshot | null): StrategyLeg[] {
  const spot = snap?.spotPrice && snap.spotPrice > 0 ? snap.spotPrice : 580;
  const iv = snap?.iv30 && snap.iv30 > 0 ? snap.iv30 : 20;
  const dte = 30;
  const atm = pickNearestStrike(snap, spot);
  const callUp = pickNearestStrike(snap, snap?.summary.callWall && snap.summary.callWall > spot ? snap.summary.callWall : spot * 1.03);
  const putDn = pickNearestStrike(snap, snap?.summary.putWall && snap.summary.putWall < spot ? snap.summary.putWall : spot * 0.97);
  const callFar = pickNearestStrike(snap, spot * 1.06);
  const putFar = pickNearestStrike(snap, spot * 0.94);

  const mk = (side: 'COMPRA' | 'VENTA', type: 'CALL' | 'PUT', strike: number): StrategyLeg => ({
    id: `${preset}-${side}-${type}-${strike}-${Math.random().toString(36).slice(2, 5)}`,
    side,
    type,
    strike,
    premium: estPremium(spot, strike, type, iv, dte),
    contracts: 1,
  });

  switch (preset) {
    case 'call':
      return [mk('COMPRA', 'CALL', atm)];
    case 'put':
      return [mk('COMPRA', 'PUT', atm)];
    case 'bull_call':
      return [mk('COMPRA', 'CALL', atm), mk('VENTA', 'CALL', Math.max(callUp, atm + 1))];
    case 'bear_put':
      return [mk('COMPRA', 'PUT', atm), mk('VENTA', 'PUT', Math.min(putDn, atm - 1))];
    case 'straddle':
      return [mk('COMPRA', 'CALL', atm), mk('COMPRA', 'PUT', atm)];
    case 'strangle':
      return [mk('COMPRA', 'CALL', callUp), mk('COMPRA', 'PUT', putDn)];
    case 'iron_condor':
      return [
        mk('VENTA', 'PUT', putDn),
        mk('COMPRA', 'PUT', Math.min(putFar, putDn - 1)),
        mk('VENTA', 'CALL', callUp),
        mk('COMPRA', 'CALL', Math.max(callFar, callUp + 1)),
      ];
  }
}

export function OptionsStrategyTab({
  ticker,
  onChangeTicker,
  darkMode,
  spyOptions,
}: {
  ticker: string;
  onChangeTicker: (t: string) => void;
  darkMode: boolean;
  spyOptions: OptionsFlowSnapshot | null;
}) {
  const [chain, setChain] = useState<OptionsFlowSnapshot | null>(ticker === 'SPY' ? spyOptions : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [preset, setPreset] = useState<PresetId>('bull_call');
  const [legs, setLegs] = useState<StrategyLeg[]>(() => buildPreset('bull_call', ticker === 'SPY' ? spyOptions : null));
  const [dte, setDte] = useState(30);
  const [ivShift, setIvShift] = useState(0);

  const loadChain = async (sym: string, force = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/options?symbol=${encodeURIComponent(sym)}${force ? '&refresh=1' : ''}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      const snap = json as OptionsFlowSnapshot;
      setChain(snap);
      setLegs(buildPreset(preset, snap));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la cadena de opciones.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ticker === 'SPY' && spyOptions && !chain) {
      setChain(spyOptions);
      setLegs(buildPreset(preset, spyOptions));
      return;
    }
    loadChain(ticker, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker]);

  const spot = chain?.spotPrice && chain.spotPrice > 0 ? chain.spotPrice : 580;
  const baseIvPct = chain?.iv30 && chain.iv30 > 0 ? chain.iv30 : 20;
  const effIvPct = Math.max(5, baseIvPct + ivShift);

  const payoffAnalysis = useMemo(() => {
    const minP = spot * 0.85;
    const maxP = spot * 1.15;
    const steps = 60;
    const points: Array<{ price: number; expiryPnl: number; todayPnl: number }> = [];
    const r = 0.043;
    const T = Math.max(1 / 365, dte / 365);
    const sigma = effIvPct / 100;

    let minExp = Infinity;
    let maxExp = -Infinity;

    for (let i = 0; i <= steps; i++) {
      const p = minP + ((maxP - minP) * i) / steps;
      let expiryPnl = 0;
      let todayPnl = 0;
      for (const leg of legs) {
        const dir = leg.side === 'COMPRA' ? 1 : -1;
        const mult = 100 * leg.contracts;
        const intrinsic = leg.type === 'CALL' ? Math.max(0, p - leg.strike) : Math.max(0, leg.strike - p);
        expiryPnl += (intrinsic - leg.premium) * dir * mult;
        const bs = bsPriceAndGreeks(p, leg.strike, T, r, sigma, leg.type);
        todayPnl += (bs.price - leg.premium) * dir * mult;
      }
      if (expiryPnl < minExp) minExp = expiryPnl;
      if (expiryPnl > maxExp) maxExp = expiryPnl;
      points.push({
        price: Number(p.toFixed(2)),
        expiryPnl: Math.round(expiryPnl),
        todayPnl: Math.round(todayPnl),
      });
    }

    // Approximate breakevens from sign changes
    const breakevens: number[] = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if ((a.expiryPnl < 0 && b.expiryPnl >= 0) || (a.expiryPnl > 0 && b.expiryPnl <= 0)) {
        const t = Math.abs(a.expiryPnl) / (Math.abs(a.expiryPnl) + Math.abs(b.expiryPnl) || 1);
        breakevens.push(Number((a.price + (b.price - a.price) * t).toFixed(2)));
      }
    }

    // Net Greeks at current spot
    let netDelta = 0;
    let netGamma = 0;
    let netTheta = 0;
    let netVega = 0;
    let netDebit = 0;
    for (const leg of legs) {
      const dir = leg.side === 'COMPRA' ? 1 : -1;
      const mult = 100 * leg.contracts;
      const g = bsPriceAndGreeks(spot, leg.strike, T, r, sigma, leg.type);
      netDelta += g.delta * dir * mult;
      netGamma += g.gamma * dir * mult;
      netTheta += g.theta * dir * mult;
      netVega += g.vega * dir * mult;
      netDebit += leg.premium * dir * mult;
    }

    return {
      points,
      maxGain: maxExp,
      maxLoss: minExp,
      breakevens,
      netDelta,
      netGamma,
      netTheta,
      netVega,
      netDebit,
    };
  }, [legs, spot, dte, effIvPct]);

  // Real IV Smile from loaded chain
  const smileData = useMemo(() => {
    if (!chain?.strikes?.length) return [];
    const low = spot * 0.88;
    const high = spot * 1.12;
    return chain.strikes
      .filter((s) => s.strike >= low && s.strike <= high && (s.avgCallIv || s.avgPutIv))
      .map((s) => ({
        strike: s.strike,
        callIv: s.avgCallIv ? Number(s.avgCallIv.toFixed(1)) : null,
        putIv: s.avgPutIv ? Number(s.avgPutIv.toFixed(1)) : null,
      }));
  }, [chain, spot]);

  // Real Term Structure from loaded expirations
  const termData = useMemo(() => {
    if (!chain?.expirations?.length) return [];
    return chain.expirations
      .filter((e) => e.atmIv !== null && e.atmIv > 0)
      .slice(0, 12)
      .map((e) => ({
        label: `${e.dte}d`,
        date: e.expiration.slice(5),
        iv: Number((e.atmIv ?? 0).toFixed(1)),
      }));
  }, [chain]);

  const applyPreset = (id: PresetId) => {
    setPreset(id);
    setLegs(buildPreset(id, chain));
  };

  const updateLeg = (id: string, patch: Partial<StrategyLeg>) => {
    setLegs((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLeg = () => {
    const k = pickNearestStrike(chain, spot);
    setLegs((prev) => [
      ...prev,
      {
        id: `leg-${Date.now()}`,
        side: 'COMPRA',
        type: 'CALL',
        strike: k,
        premium: estPremium(spot, k, 'CALL', effIvPct, dte),
        contracts: 1,
      },
    ]);
  };

  const gridColor = darkMode ? '#1E2736' : '#E2E8F0';
  const tickColor = darkMode ? '#7E8EA3' : '#64748B';

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Subyacente de opciones"
            value={TICKERS.includes(ticker) ? ticker : 'SPY'}
            onChange={(e) => onChangeTicker(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#0F141C] text-xs font-mono font-semibold text-slate-900 dark:text-slate-100"
          >
            {TICKERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-[#8B98AB]">
            Spot ${spot.toFixed(2)} · IV30 {baseIvPct.toFixed(1)}%
            {chain?.summary.putWall ? ` · Put Wall ${chain.summary.putWall}` : ''}
            {chain?.summary.callWall ? ` · Call Wall ${chain.summary.callWall}` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={() => loadChain(ticker, true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#0F141C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17202E] disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar cadena
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/20 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          Aviso de datos: {error} (se usa referencia Black-Scholes local para la simulación).
        </div>
      )}

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              preset === p.id
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-slate-200 dark:border-[#243041] bg-white dark:bg-[#0F141C] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#161F2D]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* KPI Strip: Greeks & Payoff Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          {
            label: payoffAnalysis.netDebit >= 0 ? 'Débito neto' : 'Crédito neto',
            val: `$${Math.abs(Math.round(payoffAnalysis.netDebit)).toLocaleString('es-ES')}`,
            cls: 'text-slate-900 dark:text-slate-100',
          },
          {
            label: 'Ganancia máx. (rango)',
            val: `${payoffAnalysis.maxGain >= 0 ? '+' : ''}$${Math.round(payoffAnalysis.maxGain).toLocaleString('es-ES')}`,
            cls: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Pérdida máx. (rango)',
            val: `$${Math.round(payoffAnalysis.maxLoss).toLocaleString('es-ES')}`,
            cls: 'text-rose-600 dark:text-rose-400',
          },
          {
            label: 'Delta neta',
            val: `${payoffAnalysis.netDelta >= 0 ? '+' : ''}${payoffAnalysis.netDelta.toFixed(1)}`,
            cls: 'text-slate-900 dark:text-slate-100',
          },
          {
            label: 'Theta ($/día)',
            val: `${payoffAnalysis.netTheta >= 0 ? '+' : ''}$${payoffAnalysis.netTheta.toFixed(1)}`,
            cls: payoffAnalysis.netTheta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
          },
          {
            label: 'Vega ($/+1% IV)',
            val: `${payoffAnalysis.netVega >= 0 ? '+' : ''}$${payoffAnalysis.netVega.toFixed(1)}`,
            cls: 'text-slate-900 dark:text-slate-100',
          },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-3.5 py-3"
          >
            <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">{k.label}</div>
            <div className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${k.cls}`}>
              {k.val}
            </div>
          </div>
        ))}
      </div>

      {/* Main grid: Payoff Chart + Legs Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Diagrama de payoff · Al vencimiento vs Hoy (Black-Scholes)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5 font-mono">
                Equilibrio (Breakeven):{' '}
                {payoffAnalysis.breakevens.length > 0
                  ? payoffAnalysis.breakevens.map((b) => `$${b.toFixed(2)}`).join(' · ')
                  : 'N/D en rango ±15%'}
              </p>
            </div>
          </div>

          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={payoffAnalysis.points} margin={{ top: 10, right: 16, bottom: 0, left: 4 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="price"
                  tick={{ fontSize: 10, fill: tickColor }}
                  tickFormatter={(v) => `$${v}`}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: tickColor }}
                  tickFormatter={(v) => `$${v}`}
                  width={56}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                    borderColor: darkMode ? '#243041' : '#E2E8F0',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `$${Number(value).toLocaleString('es-ES')}`,
                    name === 'expiryPnl' ? 'Al vencimiento' : 'Hoy (T+0)',
                  ]}
                  labelFormatter={(lbl) => `Precio subyacente: $${lbl}`}
                />
                <ReferenceLine y={0} stroke={darkMode ? '#475569' : '#94A3B8'} strokeWidth={1.2} />
                <ReferenceLine
                  x={Number(spot.toFixed(2))}
                  stroke="#3B82F6"
                  strokeDasharray="4 4"
                  label={{ value: 'Spot', position: 'insideTopRight', fill: '#3B82F6', fontSize: 10 }}
                />
                <Area
                  type="monotone"
                  dataKey="expiryPnl"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="#10B981"
                  fillOpacity={0.12}
                />
                <Line
                  type="monotone"
                  dataKey="todayPnl"
                  stroke="#F59E0B"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-[#1B2432]">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 dark:text-[#8B98AB]">Días al vencimiento (DTE)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{dte} días</span>
              </div>
              <input
                type="range"
                min={1}
                max={180}
                value={dte}
                onChange={(e) => setDte(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 dark:text-[#8B98AB]">Desplazamiento IV</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {ivShift >= 0 ? '+' : ''}
                  {ivShift}% (IV {effIvPct.toFixed(1)}%)
                </span>
              </div>
              <input
                type="range"
                min={-15}
                max={30}
                value={ivShift}
                onChange={(e) => setIvShift(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        </div>

        {/* Legs editor */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Patas de la estrategia ({legs.length})
            </h3>
            <button
              type="button"
              onClick={addLeg}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Añadir pata
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#17202E]">
            {legs.map((leg) => (
              <div key={leg.id} className="p-3 grid grid-cols-12 gap-2 items-center text-xs">
                <select
                  aria-label="Lado"
                  value={leg.side}
                  onChange={(e) => updateLeg(leg.id, { side: e.target.value as 'COMPRA' | 'VENTA' })}
                  className="col-span-3 px-1.5 py-1 rounded border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-medium"
                >
                  <option value="COMPRA">Compra</option>
                  <option value="VENTA">Venta</option>
                </select>
                <select
                  aria-label="Tipo"
                  value={leg.type}
                  onChange={(e) => updateLeg(leg.id, { type: e.target.value as 'CALL' | 'PUT' })}
                  className="col-span-2 px-1.5 py-1 rounded border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono"
                >
                  <option value="CALL">Call</option>
                  <option value="PUT">Put</option>
                </select>
                <div className="col-span-2">
                  <input
                    type="number"
                    step="0.5"
                    aria-label="Strike"
                    value={leg.strike}
                    onChange={(e) => updateLeg(leg.id, { strike: Number(e.target.value) || 0 })}
                    className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums text-right"
                    title="Strike"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="number"
                    step="0.05"
                    aria-label="Prima"
                    value={leg.premium}
                    onChange={(e) => updateLeg(leg.id, { premium: Number(e.target.value) || 0 })}
                    className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums text-right"
                    title="Prima por acción ($)"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="number"
                    min="1"
                    aria-label="Contratos"
                    value={leg.contracts}
                    onChange={(e) =>
                      updateLeg(leg.id, { contracts: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                    }
                    className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums text-right"
                    title="Contratos"
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={legs.length <= 1}
                    onClick={() => setLegs((prev) => prev.filter((x) => x.id !== leg.id))}
                    className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-30"
                    aria-label="Eliminar pata"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="px-4 py-2 bg-slate-50 dark:bg-[#0B0F16] border-t border-slate-200 dark:border-[#1B2432] text-[10px] text-slate-500 dark:text-[#74849A]">
            Columnas: Operación · Tipo · Strike · Prima ($) · Contratos (×100 acciones)
          </div>
        </div>
      </div>

      {/* Volatility Smile & Term Structure */}
      {(smileData.length > 0 || termData.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {smileData.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Smile de volatilidad implícita ({ticker})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mb-3">
                IV media de Calls (verde) frente a Puts (rojo) por strike cercano al spot
              </p>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={smileData} margin={{ top: 5, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="strike" tick={{ fontSize: 10, fill: tickColor }} />
                    <YAxis tick={{ fontSize: 10, fill: tickColor }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                        borderColor: darkMode ? '#243041' : '#E2E8F0',
                        fontSize: 11,
                      }}
                    />
                    <ReferenceLine x={pickNearestStrike(chain, spot)} stroke="#3B82F6" strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="callIv" name="Call IV %" stroke="#10B981" strokeWidth={2} dot={false} connectNulls />
                    <Line type="monotone" dataKey="putIv" name="Put IV %" stroke="#F43F5E" strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {termData.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Estructura temporal ATM IV ({ticker})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mb-3">
                Pendiente de volatilidad implícita por vencimiento (contango vs backwardation)
              </p>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={termData} margin={{ top: 5, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: tickColor }} />
                    <YAxis tick={{ fontSize: 10, fill: tickColor }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                        borderColor: darkMode ? '#243041' : '#E2E8F0',
                        fontSize: 11,
                      }}
                    />
                    <Line type="monotone" dataKey="iv" name="ATM IV %" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
