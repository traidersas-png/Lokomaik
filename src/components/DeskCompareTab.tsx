import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CompareSnapshot,
  CryptoOnchainSnapshot,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
  MarketQuote,
} from '../types/terminal';
import { BondsComparisonPanel } from './BondsComparisonPanel';

const LINE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#F43F5E', '#8B5CF6', '#06B6D4'];

const COMPARE_PRESETS = [
  { id: 'macro', label: 'Macro Core', syms: ['^GSPC', 'TLT', 'GC=F', 'DX-Y.NYB'] },
  { id: 'eq', label: 'Índices USA', syms: ['^GSPC', '^NDX', '^RUT', '^DJI'] },
  { id: 'crypto', label: 'Cripto vs SPX', syms: ['BTC-USD', 'ETH-USD', 'SOL-USD', '^GSPC'] },
  { id: 'infla', label: 'Inflación y Materias', syms: ['GC=F', 'CL=F', 'HG=F', 'TLT'] },
];

function computeBondMetrics(par: number, couponPct: number, ytmPct: number, years: number, freq: 1 | 2) {
  const c = ((couponPct / 100) * par) / freq;
  const y = ytmPct / 100 / freq;
  const n = Math.max(1, Math.round(years * freq));

  let price = 0;
  let macNum = 0;
  let convNum = 0;

  for (let t = 1; t <= n; t++) {
    const cf = t === n ? c + par : c;
    const disc = Math.pow(1 + y, t);
    const pv = cf / disc;
    price += pv;
    const tYears = t / freq;
    macNum += tYears * pv;
    convNum += (t * (t + 1) * pv) / Math.pow(1 + y, 2) / (freq * freq);
  }

  const macDuration = price > 0 ? macNum / price : 0;
  const modDuration = macDuration / (1 + y);
  const convexity = price > 0 ? convNum / price : 0;
  // DV01 per $1,000,000 face value
  const dv01Per1M = (modDuration * (price / par) * 1_000_000) / 10_000;

  const shocksBps = [-200, -100, -50, -25, 25, 50, 100, 200];
  const shockTable = shocksBps.map((bps) => {
    const dy = bps / 10_000;
    const pctChg = (-modDuration * dy + 0.5 * convexity * dy * dy) * 100;
    const newPrice = price * (1 + pctChg / 100);
    return { bps, pctChg, newPrice, pnlPer1M: ((newPrice - price) / par) * 1_000_000 };
  });

  return { price, macDuration, modDuration, convexity, dv01Per1M, shockTable };
}

interface DeskCompareTabProps {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  radar: GlobalRadarSnapshot | null;
  darkMode: boolean;
}

export function DeskCompareTab({ quotes, liquidity, radar, darkMode }: DeskCompareTabProps) {
  const [symbols, setSymbols] = useState<string[]>(['^GSPC', 'TLT', 'GC=F', 'DX-Y.NYB']);
  const [symInput, setSymInput] = useState('');
  const [range, setRange] = useState<'1mo' | '3mo' | '6mo' | 'ytd' | '1y'>('6mo');
  const [compare, setCompare] = useState<CompareSnapshot | null>(null);
  const [compLoading, setCompLoading] = useState(true);
  const [compError, setCompError] = useState<string | null>(null);

  // Crypto / On-Chain
  const [onchain, setOnchain] = useState<CryptoOnchainSnapshot | null>(null);
  const [onchainLoading, setOnchainLoading] = useState(true);

  // Bond calculator seeded with live US10Y yield
  const live10y = useMemo(() => {
    const fromCurve = liquidity?.yieldCurve?.find((p) => p.tenor === '10A' || p.tenor === '10Y')?.current;
    if (fromCurve && fromCurve > 0) return Number(fromCurve.toFixed(2));
    const q10 = quotes.find((q) => q.symbol === '^TNX')?.price;
    return q10 && q10 > 0 ? Number(q10.toFixed(2)) : 4.25;
  }, [liquidity, quotes]);

  const [couponPct, setCouponPct] = useState(4.25);
  const [ytmPct, setYtmPct] = useState(live10y);
  const [years, setYears] = useState(10);
  const [freq, setFreq] = useState<1 | 2>(2);

  useEffect(() => {
    setYtmPct(live10y);
  }, [live10y]);

  const bondMetrics = useMemo(
    () => computeBondMetrics(100, couponPct, Math.max(0.05, ytmPct), Math.max(0.5, years), freq),
    [couponPct, ytmPct, years, freq]
  );

  const fetchCompare = useCallback(async (syms: string[], rng: string, force = false) => {
    if (syms.length === 0) return;
    setCompLoading(true);
    setCompError(null);
    try {
      const r = await fetch(
        `/api/compare?symbols=${encodeURIComponent(syms.join(','))}&range=${rng}${force ? '&refresh=1' : ''}`
      );
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      setCompare(json as CompareSnapshot);
    } catch (err) {
      setCompError(err instanceof Error ? err.message : 'Error cargando comparativa.');
    } finally {
      setCompLoading(false);
    }
  }, []);

  const fetchOnchain = useCallback(async (force = false) => {
    setOnchainLoading(true);
    try {
      const r = await fetch(`/api/crypto-onchain${force ? '?refresh=1' : ''}`);
      if (!r.ok) return;
      const json = (await r.json()) as CryptoOnchainSnapshot;
      setOnchain(json);
    } catch {
      // keep previous
    } finally {
      setOnchainLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompare(symbols, range, false);
  }, [symbols, range, fetchCompare]);

  useEffect(() => {
    fetchOnchain(false);
  }, [fetchOnchain]);

  const handleAddSym = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = symInput.trim().toUpperCase();
    if (!clean || !/^[A-Z0-9._=\-^]{1,14}$/.test(clean)) return;
    if (symbols.includes(clean) || symbols.length >= 6) return;
    setSymbols((prev) => [...prev, clean]);
    setSymInput('');
  };

  const gridColor = darkMode ? '#1E2736' : '#E2E8F0';
  const tickColor = darkMode ? '#7E8EA3' : '#64748B';

  return (
    <div className="flex flex-col gap-6">
      {/* 0. Comparative Bond & Credit Hub */}
      <BondsComparisonPanel liquidity={liquidity} radar={radar} darkMode={darkMode} />

      {/* 1. Multi-Asset Base-100 Comparison */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Comparativa multi-activo (Base 100)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
              Rendimiento relativo normalizado al inicio del periodo · Hasta 6 instrumentos simultáneos
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {COMPARE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSymbols(p.syms)}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#17202E]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {symbols.map((sym, idx) => (
              <span
                key={sym}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-800 dark:text-slate-200"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                />
                {sym}
                {symbols.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSymbols((prev) => prev.filter((s) => s !== sym))}
                    className="text-slate-400 hover:text-rose-500"
                    aria-label={`Quitar ${sym}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}

            {symbols.length < 6 && (
              <form onSubmit={handleAddSym} className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={symInput}
                  onChange={(e) => setSymInput(e.target.value.toUpperCase())}
                  placeholder="+ Ticker"
                  className="w-24 px-2 py-1 text-xs font-mono rounded-md border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="p-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700"
                  aria-label="Añadir ticker"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </form>
            )}
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
            {(['1mo', '3mo', '6mo', 'ytd', '1y'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-[11px] font-mono uppercase rounded-md transition-colors ${
                  range === r
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-[#8494A9]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {compError && (
          <div className="text-xs text-rose-600 dark:text-rose-400">{compError}</div>
        )}

        <div className="h-[300px] w-full">
          {compLoading && !compare ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Cargando series normalizadas...
            </div>
          ) : compare && compare.series.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={compare.series} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: tickColor }}
                  tickFormatter={(d) => String(d).slice(5)}
                  minTickGap={28}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 10, fill: tickColor }}
                  tickFormatter={(v) => `${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                    borderColor: darkMode ? '#243041' : '#E2E8F0',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                />
                <ReferenceLine y={100} stroke={darkMode ? '#475569' : '#94A3B8'} strokeDasharray="4 4" />
                {compare.symbols.map((sym, idx) => (
                  <Line
                    key={sym}
                    type="monotone"
                    dataKey={sym}
                    name={sym}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          ) : null}
        </div>

        {compare && compare.summaries.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-200 dark:border-[#1B2432] pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">
                  <th className="text-left font-medium pb-2">Activo</th>
                  <th className="text-right font-medium pb-2">Inicio</th>
                  <th className="text-right font-medium pb-2">Actual</th>
                  <th className="text-right font-medium pb-2">Retorno</th>
                  <th className="text-right font-medium pb-2">Vol. anual</th>
                  <th className="text-right font-medium pb-2">Max DD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                {compare.summaries.map((s, idx) => (
                  <tr key={s.symbol}>
                    <td className="py-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-2"
                        style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                      />
                      {s.symbol}{' '}
                      <span className="font-sans font-normal text-[11px] text-slate-500 dark:text-[#7E8EA3]">
                        {s.name}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-600 dark:text-[#8E9DB2]">
                      {s.startPrice.toFixed(2)}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {s.endPrice.toFixed(2)}
                    </td>
                    <td
                      className={`py-1.5 text-right font-mono tabular-nums font-semibold ${
                        s.returnPct >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {s.returnPct >= 0 ? '+' : ''}
                      {s.returnPct.toFixed(2)}%
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {s.annVolPct.toFixed(1)}%
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {s.maxDrawdownPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Split: Bond Calculator (DV01/Duration/Convexity) + Crypto/On-Chain Live */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Bond Analytics */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Renta fija · Duración, convexidad y DV01
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
              Tir inicial anclada al bono USA 10A en vivo ({live10y.toFixed(2)}%)
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Cupón %</span>
              <input
                type="number"
                step="0.125"
                value={couponPct}
                onChange={(e) => setCouponPct(Number(e.target.value) || 0)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">TIR / YTM %</span>
              <input
                type="number"
                step="0.05"
                value={ytmPct}
                onChange={(e) => setYtmPct(Number(e.target.value) || 0)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Plazo (años)</span>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="40"
                value={years}
                onChange={(e) => setYears(Number(e.target.value) || 1)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Pagos / año</span>
              <select
                value={freq}
                onChange={(e) => setFreq(Number(e.target.value) === 1 ? 1 : 2)}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26]"
              >
                <option value={2}>Semestral</option>
                <option value={1}>Anual</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Precio (% par)', val: bondMetrics.price.toFixed(2) },
              { label: 'Dur. Modificada', val: `${bondMetrics.modDuration.toFixed(2)} a` },
              { label: 'Convexidad', val: bondMetrics.convexity.toFixed(1) },
              { label: 'DV01 / $1M', val: `$${Math.round(bondMetrics.dv01Per1M).toLocaleString('es-ES')}` },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-3 py-2.5"
              >
                <div className="text-[10px] text-slate-500 dark:text-[#7E8EA3]">{k.label}</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[11px] text-slate-500 dark:text-[#7E8EA3] border-b border-slate-200 dark:border-[#1B2432]">
                  <th className="text-left font-medium py-1.5">Choque tipos</th>
                  <th className="text-right font-medium py-1.5">Nuevo precio</th>
                  <th className="text-right font-medium py-1.5">Variación %</th>
                  <th className="text-right font-medium py-1.5">P&L / $1M</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#17202E] font-mono tabular-nums">
                {bondMetrics.shockTable.map((row) => (
                  <tr key={row.bps}>
                    <td className="py-1.5 text-slate-700 dark:text-slate-300">
                      {row.bps > 0 ? `+${row.bps}` : row.bps} bps
                    </td>
                    <td className="py-1.5 text-right text-slate-900 dark:text-slate-100">
                      {row.newPrice.toFixed(2)}
                    </td>
                    <td
                      className={`py-1.5 text-right ${
                        row.pctChg >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.pctChg >= 0 ? '+' : ''}
                      {row.pctChg.toFixed(2)}%
                    </td>
                    <td
                      className={`py-1.5 text-right ${
                        row.pnlPer1M >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.pnlPer1M >= 0 ? '+' : '−'}$
                      {Math.abs(Math.round(row.pnlPer1M)).toLocaleString('es-ES')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Crypto & Bitcoin On-Chain Live */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pulso cripto y red Bitcoin on-chain
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                CoinGecko · Alternative.me Fear & Greed · Mempool.space
              </p>
            </div>
            <button
              type="button"
              onClick={() => fetchOnchain(true)}
              disabled={onchainLoading}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#243041] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17202E]"
              aria-label="Actualizar on-chain"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${onchainLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-3 py-2.5">
              <div className="text-[10px] text-slate-500 dark:text-[#7E8EA3]">Cap. global cripto</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {onchain?.global ? `$${(onchain.global.totalMarketCapUsd / 1e12).toFixed(2)}T` : '—'}
              </div>
              {onchain?.global && (
                <div
                  className={`text-[10px] font-mono ${
                    onchain.global.marketCapChg24hPct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {onchain.global.marketCapChg24hPct >= 0 ? '+' : ''}
                  {onchain.global.marketCapChg24hPct.toFixed(2)}% 24h
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-3 py-2.5">
              <div className="text-[10px] text-slate-500 dark:text-[#7E8EA3]">Dominancia BTC / ETH</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {onchain?.global
                  ? `${onchain.global.btcDominancePct.toFixed(1)}% / ${onchain.global.ethDominancePct.toFixed(1)}%`
                  : '—'}
              </div>
              {onchain?.global && (
                <div className="text-[10px] font-mono text-slate-500 dark:text-[#74849A]">
                  Vol 24h: ${(onchain.global.totalVolume24hUsd / 1e9).toFixed(1)}B
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-3 py-2.5 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-slate-500 dark:text-[#7E8EA3]">Fear & Greed</div>
              <div
                className={`text-sm font-mono font-semibold tabular-nums mt-0.5 ${
                  (onchain?.fearGreed?.value ?? 50) >= 60
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : (onchain?.fearGreed?.value ?? 50) <= 40
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {onchain?.fearGreed ? `${onchain.fearGreed.value} · ${onchain.fearGreed.classification}` : '—'}
              </div>
            </div>
          </div>

          {onchain?.fearGreed && onchain.fearGreed.history.length > 0 && (
            <div>
              <div className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mb-1.5">
                Sentimiento últimos 14 días (0 miedo extremo · 100 codicia extrema)
              </div>
              <div className="h-[130px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={onchain.fearGreed.history} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: tickColor }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: tickColor }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                        borderColor: darkMode ? '#243041' : '#E2E8F0',
                        fontSize: 11,
                      }}
                    />
                    <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                      {onchain.fearGreed.history.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.value >= 60 ? '#10B981' : entry.value <= 40 ? '#F43F5E' : '#F59E0B'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-[#1B2432] grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                label: 'Altura bloque BTC',
                val: onchain?.bitcoinOnchain?.blockHeight
                  ? `#${onchain.bitcoinOnchain.blockHeight.toLocaleString('es-ES')}`
                  : '—',
              },
              {
                label: 'Fee rápida',
                val:
                  onchain?.bitcoinOnchain?.fastestFeeSat !== null &&
                  onchain?.bitcoinOnchain?.fastestFeeSat !== undefined
                    ? `${onchain.bitcoinOnchain.fastestFeeSat} sat/vB`
                    : '—',
              },
              {
                label: 'Fee 1 hora',
                val:
                  onchain?.bitcoinOnchain?.hourFeeSat !== null &&
                  onchain?.bitcoinOnchain?.hourFeeSat !== undefined
                    ? `${onchain.bitcoinOnchain.hourFeeSat} sat/vB`
                    : '—',
              },
              {
                label: 'Cola Mempool',
                val: onchain?.bitcoinOnchain?.mempoolTxCount
                  ? `${(onchain.bitcoinOnchain.mempoolTxCount / 1000).toFixed(1)}k tx`
                  : '—',
              },
            ].map((b) => (
              <div key={b.label}>
                <div className="text-[10px] text-slate-500 dark:text-[#7E8EA3]">{b.label}</div>
                <div className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {b.val}
                </div>
              </div>
            ))}
          </div>

          {onchain?.errors && onchain.errors.length > 0 && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400">
              Aviso parcial: {onchain.errors.join(' · ')}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
