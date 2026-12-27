import { useEffect, useMemo, useRef, useState } from 'react';
import { BellPlus, Check, ChevronDown, Copy, Loader2, Search, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OptionsFlowSnapshot, OptionsUniverseGroup, SearchAssetResult } from '../types/terminal';
import { formatCompactUsd, formatNumber, formatShortDate, formatSigned } from '../lib/format';
import { GLOSSARY } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';
import { AssetHoverTip } from './AssetHoverTip';
import { VolumeZonesChart } from './VolumeZonesChart';

interface OptionsFlowViewProps {
  ticker: string;
  onChangeTicker: (ticker: string) => void;
  onCreateAlert?: (symbol: string, targetPrice: number, condition: 'above' | 'below', note: string) => void;
  darkMode: boolean;
  autoRefresh?: boolean;
}

const SUPPORTED_TICKERS = [
  'SPY',
  'QQQ',
  'IWM',
  'SPX',
  'NDX',
  'NVDA',
  'AAPL',
  'TSLA',
  'TLT',
  'GLD',
  'HYG',
  'XLK',
  'XLC',
  'XLF',
  'XLI',
  'XLY',
  'XLE',
  'XLV',
  'XLP',
  'XLB',
  'XLU',
  'XLRE',
];

function getHeatmapColor(val: number, maxAbs: number, darkMode: boolean): string {
  if (!val || maxAbs <= 0) return 'transparent';
  const ratio = Math.min(1, Math.sqrt(Math.abs(val) / maxAbs));
  const alpha = 0.08 + ratio * 0.58;
  if (val > 0) {
    return darkMode
      ? `rgba(16, 185, 129, ${alpha.toFixed(2)})`
      : `rgba(5, 150, 105, ${(alpha * 0.85).toFixed(2)})`;
  }
  return darkMode
    ? `rgba(239, 68, 68, ${alpha.toFixed(2)})`
    : `rgba(220, 38, 38, ${(alpha * 0.85).toFixed(2)})`;
}

export function OptionsFlowView({ ticker, onChangeTicker, onCreateAlert, darkMode, autoRefresh = true }: OptionsFlowViewProps) {
  const [expiration, setExpiration] = useState<string>('ALL');
  const [chartMode, setChartMode] = useState<'gex' | 'cum' | 'oi' | 'vol' | 'iv'>('gex');
  const [flowFilter, setFlowFilter] = useState<'ALL' | 'CALL' | 'PUT' | 'UNUSUAL'>('ALL');
  const [data, setData] = useState<OptionsFlowSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    strike: number;
    exp: string;
    dte: number;
    netGex: number;
    callGex: number;
    putGex: number;
    callOi: number;
    putOi: number;
  } | null>(null);
  const [alertSavedKey, setAlertSavedKey] = useState<string | null>(null);
  const [copiedPine, setCopiedPine] = useState(false);
  const [expMetric, setExpMetric] = useState<'oi' | 'vol'>('oi');

  // Universal options lookup & full catalog state
  const [universeGroups, setUniverseGroups] = useState<OptionsUniverseGroup[]>([]);
  const [showCatalog, setShowCatalog] = useState(false);
  const [optSearch, setOptSearch] = useState('');
  const [searchResults, setSearchResults] = useState<SearchAssetResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/options/universe')
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j?.groups)) setUniverseGroups(j.groups as OptionsUniverseGroup[]);
      })
      .catch(() => {
        // fallback silently to preset strip
      });
  }, []);

  useEffect(() => {
    const q = optSearch.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const t = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((j) => {
          if (!active) return;
          const items = Array.isArray(j?.results) ? (j.results as SearchAssetResult[]) : [];
          setSearchResults(items.filter((it) => it.hasOptionsLikely || ['EQUITY', 'ETF', 'INDEX'].includes(it.quoteType)));
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [optSearch]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const pickTicker = (rawSym: string) => {
    const clean = rawSym
      .trim()
      .toUpperCase()
      .replace(/^\^GSPC$/, 'SPX')
      .replace(/^\^NDX$/, 'NDX')
      .replace(/^\^VIX$/, 'VIX')
      .replace(/^\^RUT$/, 'RUT');
    if (!clean) return;
    onChangeTicker(clean);
    setOptSearch('');
    setSearchOpen(false);
    setShowCatalog(false);
  };

  useEffect(() => {
    setExpiration('ALL');
    setHoveredCell(null);
  }, [ticker]);

  useEffect(() => {
    let active = true;

    const load = (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }

      fetch(
        `/api/options?symbol=${encodeURIComponent(ticker)}&expiration=${encodeURIComponent(expiration)}`
      )
        .then(async (r) => {
          const json = await r.json();
          if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
          return json as OptionsFlowSnapshot;
        })
        .then((res) => {
          if (active) {
            setData(res);
            setError(null);
            if (!silent) setLoading(false);
          }
        })
        .catch((err) => {
          if (active && !silent) {
            setError(err instanceof Error ? err.message : 'Error consultando opciones.');
            setLoading(false);
          }
        });
    };

    load(false);

    if (!autoRefresh) {
      return () => {
        active = false;
      };
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        load(true);
      }
    }, 45_000);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        load(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ticker, expiration, autoRefresh]);

  const filteredFlow = useMemo(() => {
    if (!data) return [];
    return data.unusualContracts.filter((c) => {
      if (flowFilter === 'CALL') return c.type === 'CALL';
      if (flowFilter === 'PUT') return c.type === 'PUT';
      if (flowFilter === 'UNUSUAL') return c.volOiRatio >= 1.5;
      return true;
    });
  }, [data, flowFilter]);

  const nearestSpotStrike = useMemo(() => {
    if (!data || data.strikes.length === 0) return null;
    return data.strikes.reduce((best, cur) =>
      Math.abs(cur.strike - data.spotPrice) < Math.abs(best.strike - data.spotPrice) ? cur : best
    ).strike;
  }, [data]);

  const expInsights = useMemo(() => {
    const list = data?.expirations ?? [];
    if (list.length === 0) {
      return {
        byExp: new Map<string, { totalOi: number; totalVol: number; dte: number; netGex: number }>(),
        maxOiExp: null as string | null,
        maxOiVal: 0,
        maxVolExp: null as string | null,
        maxVolVal: 0,
        ordered: [] as Array<{ expiration: string; dte: number; totalOi: number; totalVol: number; netGex: number }>,
      };
    }
    const byExp = new Map<string, { totalOi: number; totalVol: number; dte: number; netGex: number }>();
    let maxOiExp: string | null = null;
    let maxOiVal = 0;
    let maxVolExp: string | null = null;
    let maxVolVal = 0;
    const ordered = list.map((e) => {
      const totalOi = (e.callOi ?? 0) + (e.putOi ?? 0);
      const totalVol = (e.callVol ?? 0) + (e.putVol ?? 0);
      byExp.set(e.expiration, { totalOi, totalVol, dte: e.dte, netGex: e.netGex });
      if (totalOi > maxOiVal) {
        maxOiVal = totalOi;
        maxOiExp = e.expiration;
      }
      if (totalVol > maxVolVal) {
        maxVolVal = totalVol;
        maxVolExp = e.expiration;
      }
      return { expiration: e.expiration, dte: e.dte, totalOi, totalVol, netGex: e.netGex };
    });
    return { byExp, maxOiExp, maxOiVal, maxVolExp, maxVolVal, ordered };
  }, [data?.expirations]);

  const fmtContracts = (n: number): string => {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace('.', ',')}M`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
    return String(Math.round(n));
  };

  const handleQuickAlert = (strike: number, role: string, distanceUsd: number) => {
    if (!onCreateAlert || !data) return;
    const alertSym = data.symbol === 'SPX' ? '^GSPC' : data.symbol === 'NDX' ? '^NDX' : data.symbol;
    const cond = distanceUsd >= 0 ? 'above' : 'below';
    onCreateAlert(alertSym, strike, cond, `${role} ${data.symbol} (${expiration === 'ALL' ? '0–60 DTE' : expiration})`);
    const k = `${role}-${strike}`;
    setAlertSavedKey(k);
    window.setTimeout(() => setAlertSavedKey((prev) => (prev === k ? null : prev)), 2200);
  };

  const handleCopyPineScript = async () => {
    if (!data) return;
    const lines = [
      `//@version=5`,
      `indicator("Cauce GEX ${data.symbol} (${expiration === 'ALL' ? '0-60D' : expiration})", overlay=true)`,
    ];
    if (data.summary.callWall !== null) {
      lines.push(
        `plot(${data.summary.callWall}, title="Call Wall", color=color.new(color.green, 0), linewidth=2)`
      );
    }
    if (data.summary.putWall !== null) {
      lines.push(
        `plot(${data.summary.putWall}, title="Put Wall", color=color.new(color.red, 0), linewidth=2)`
      );
    }
    if (data.summary.gammaFlip !== null) {
      lines.push(
        `plot(${data.summary.gammaFlip}, title="Gamma Flip", color=color.new(color.orange, 0), linewidth=2)`
      );
    }
    if (data.summary.maxPain !== null) {
      lines.push(
        `plot(${data.summary.maxPain}, title="Max Pain", color=color.new(color.blue, 30), linewidth=1, style=plot.style_linebr)`
      );
    }
    data.hedgingLevels
      .filter(
        (lvl) =>
          lvl.role !== 'Call Wall' &&
          lvl.role !== 'Put Wall' &&
          lvl.role !== 'Gamma Flip'
      )
      .slice(0, 4)
      .forEach((lvl) => {
        const col = lvl.polarity === 'positive' ? 'color.teal' : 'color.maroon';
        lines.push(
          `plot(${lvl.strike}, title="${lvl.role} (${lvl.netGex >= 0 ? '+' : ''}${Math.round(lvl.netGex)}M)", color=color.new(${col}, 35), linewidth=1)`
        );
      });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPine(true);
      window.setTimeout(() => setCopiedPine(false), 2400);
    } catch {
      // clipboard unavailable
    }
  };

  const gridColor = darkMode ? '#1C2432' : '#E2E8F0';
  const axisColor = darkMode ? '#7D899B' : '#64748B';
  const tooltipBg = darkMode ? '#11161F' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#273244' : '#CBD5E1';

  return (
    <div className="flex flex-col gap-6">
      {/* Selector Bar + Universal CBOE Lookup */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Universal Search Input */}
          <div ref={searchBoxRef} className="relative flex-1 min-w-[230px] max-w-md">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (optSearch.trim()) pickTicker(optSearch);
              }}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] focus-within:ring-2 focus-within:ring-blue-500"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={optSearch}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setOptSearch(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Buscar cualquier opción (AMD, COIN, VIX, SMH, JPM, PLTR...)"
                className="w-full bg-transparent text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:outline-none"
              />
              {searching && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0" />}
              {optSearch && !searching && (
                <button
                  type="button"
                  onClick={() => {
                    setOptSearch('');
                    setSearchResults([]);
                  }}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {searchOpen && optSearch.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl border border-slate-200 dark:border-[#273244] bg-white dark:bg-[#11161F] shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1C2432]">
                <button
                  type="button"
                  onClick={() => pickTicker(optSearch)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-between gap-2"
                >
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    Consultar CBOE: {optSearch.trim().toUpperCase()}
                  </span>
                  <span className="text-[10px] text-slate-400">Enter ↵</span>
                </button>
                {searchResults.map((r) => (
                  <button
                    key={r.symbol}
                    type="button"
                    onClick={() => pickTicker(r.symbol)}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#171E2A] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.symbol}</span>
                        <span className="text-[10px] text-slate-400 uppercase">{r.typeLabel}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] truncate">{r.name}</div>
                    </div>
                    {r.price !== null && (
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-slate-900 dark:text-slate-100">{formatNumber(r.price, 2)}</div>
                        <div
                          className={
                            (r.changePercent ?? 0) >= 0
                              ? 'text-[10px] text-emerald-600 dark:text-emerald-400'
                              : 'text-[10px] text-rose-600 dark:text-rose-400'
                          }
                        >
                          {formatSigned(r.changePercent ?? 0, 2, '%')}
                        </div>
                      </div>
                    )}
                  </button>
                ))}
                {!searching && searchResults.length === 0 && (
                  <div className="px-3 py-2.5 text-xs text-slate-500">
                    Sin sugerencias. Pulsa Enter para consultar directamente en CBOE.
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCatalog((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                showCatalog
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]'
              }`}
            >
              Todos los activos
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showCatalog ? 'rotate-180' : ''}`} />
            </button>

            <div className="flex items-center gap-2">
              <label htmlFor="exp-select" className="text-xs text-slate-500 dark:text-[#8B98AB]">
                Vencimiento:
              </label>
          <select
            id="exp-select"
            value={expiration}
            onChange={(e) => setExpiration(e.target.value)}
            className="bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Agregado (0–60 DTE)</option>
            {data?.availableExpirations.map((exp) => {
              const st = expInsights.byExp.get(exp);
              const isMaxOi = expInsights.maxOiExp === exp && expInsights.maxOiVal > 0;
              const isMaxVol = expInsights.maxVolExp === exp && expInsights.maxVolVal > 0;
              const badge =
                isMaxOi && isMaxVol
                  ? ' · ★ Mayor OI y Vol'
                  : isMaxOi
                    ? ' · ★ Mayor OI'
                    : isMaxVol
                      ? ' · ⚡ Mayor Vol'
                      : '';
              const qtyLabel = st
                ? expMetric === 'oi'
                  ? ` · OI ${fmtContracts(st.totalOi)}`
                  : ` · Vol ${fmtContracts(st.totalVol)}`
                : '';
              return (
                <option key={exp} value={exp}>
                  {exp} ({st?.dte ?? 0} DTE){qtyLabel}{badge}
                </option>
              );
            })}
            </select>
            </div>

            <button
              type="button"
              onClick={handleCopyPineScript}
              disabled={!data}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              title="Copiar indicador Pine Script v5 para TradingView"
            >
              {copiedPine ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPine ? 'Copiado' : 'TradingView'}
            </button>
          </div>
        </div>

        {/* Visual Expiration Concentration Strip (shows which date has the highest quantity) */}
        {expInsights.ordered.length > 0 && (
          <div className="border-t border-slate-100 dark:border-[#1B2330] pt-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-[#8B98AB]">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Concentración por fecha:
                </span>
                {expInsights.maxOiExp && (
                  <button
                    type="button"
                    onClick={() => setExpiration(expInsights.maxOiExp!)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-mono hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors"
                    title="Clic para seleccionar la fecha con mayor interés abierto"
                  >
                    ★ Mayor OI: <strong>{formatShortDate(expInsights.maxOiExp)}</strong> ({fmtContracts(expInsights.maxOiVal)})
                  </button>
                )}
                {expInsights.maxVolExp && (
                  <button
                    type="button"
                    onClick={() => setExpiration(expInsights.maxVolExp!)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-mono hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors"
                    title="Clic para seleccionar la fecha con mayor volumen hoy"
                  >
                    Mayor Vol: <strong>{formatShortDate(expInsights.maxVolExp)}</strong> ({fmtContracts(expInsights.maxVolVal)})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 dark:bg-[#171E2A] text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => setExpMetric('oi')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    expMetric === 'oi'
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm font-semibold'
                      : 'text-slate-500 dark:text-[#8B98AB]'
                  }`}
                >
                  OI
                </button>
                <button
                  type="button"
                  onClick={() => setExpMetric('vol')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    expMetric === 'vol'
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm font-semibold'
                      : 'text-slate-500 dark:text-[#8B98AB]'
                  }`}
                >
                  Vol
                </button>
              </div>
            </div>

            <div className="flex items-stretch gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setExpiration('ALL')}
                className={`px-2.5 py-1.5 rounded-lg border text-left shrink-0 transition-colors min-w-[78px] flex flex-col justify-between ${
                  expiration === 'ALL'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                    : 'border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#151C27] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <span className="text-[11px] font-semibold">Todas</span>
                <span className="text-[10px] font-mono opacity-75">0–60 DTE</span>
              </button>

              {expInsights.ordered.map((e) => {
                const val = expMetric === 'oi' ? e.totalOi : e.totalVol;
                const maxVal = expMetric === 'oi' ? expInsights.maxOiVal : expInsights.maxVolVal;
                const pct = maxVal > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0;
                const isPeak =
                  (expMetric === 'oi' && e.expiration === expInsights.maxOiExp && maxVal > 0) ||
                  (expMetric === 'vol' && e.expiration === expInsights.maxVolExp && maxVal > 0);
                const isSelected = expiration === e.expiration;

                return (
                  <button
                    key={e.expiration}
                    type="button"
                    onClick={() => setExpiration(e.expiration)}
                    title={`${e.expiration} (${e.dte} DTE) · OI: ${fmtContracts(e.totalOi)} · Vol: ${fmtContracts(e.totalVol)}`}
                    className={`px-2.5 py-1.5 rounded-lg border text-left shrink-0 min-w-[96px] flex flex-col gap-1 transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-100'
                        : isPeak
                          ? 'border-amber-400/80 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100'
                          : 'border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#151C27] text-slate-700 dark:text-slate-200 hover:border-blue-400/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono leading-none">
                      <span className="font-semibold">
                        {isPeak && <span className="text-amber-500 mr-0.5">★</span>}
                        {formatShortDate(e.expiration)}
                      </span>
                      <span className="text-[10px] opacity-65">{e.dte}d</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono leading-none">
                      <span className={isPeak ? 'font-bold text-amber-700 dark:text-amber-300' : 'opacity-80'}>
                        {fmtContracts(val)}
                      </span>
                      {isPeak && (
                        <span className="text-[9px] font-sans font-semibold uppercase text-amber-700 dark:text-amber-300">
                          Máx
                        </span>
                      )}
                    </div>
                    <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-[#232D3F] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isSelected
                            ? 'bg-blue-500'
                            : isPeak
                              ? 'bg-amber-500'
                              : 'bg-slate-400 dark:bg-slate-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Preset Strip (always includes active custom ticker) */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 border-t border-slate-100 dark:border-[#1B2330] pt-2.5">
          {!SUPPORTED_TICKERS.includes(ticker) && (
            <button
              type="button"
              onClick={() => onChangeTicker(ticker)}
              className="px-3 py-1 text-xs font-mono font-semibold rounded-lg bg-blue-600 text-white whitespace-nowrap shrink-0"
            >
              {ticker}
            </button>
          )}
          {SUPPORTED_TICKERS.map((sym) => (
            <AssetHoverTip key={sym} symbol={sym} as="span" className="shrink-0">
              <button
                type="button"
                onClick={() => onChangeTicker(sym)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  ticker === sym
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#19212E]'
                }`}
              >
                {sym}
              </button>
            </AssetHoverTip>
          ))}
        </div>

        {/* Expandable Full Grouped CBOE Options Catalog */}
        {showCatalog && universeGroups.length > 0 && (
          <div className="border-t border-slate-100 dark:border-[#1B2330] pt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {universeGroups.map((grp) => (
              <div key={grp.category} className="flex flex-col gap-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {grp.category}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {grp.items.map((it) => (
                    <button
                      key={it.symbol}
                      type="button"
                      onClick={() => pickTicker(it.symbol)}
                      title={it.name}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                        ticker === it.symbol
                          ? 'border-blue-500 bg-blue-600 text-white font-semibold'
                          : 'border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#161D29] text-slate-700 dark:text-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {it.symbol}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {loading && !data && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse"
            />
          ))}
        </div>
      )}

      {error && !loading && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center text-sm text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-[#8B98AB]">
                Spot {data.symbol} · {data.summary.regime}
              </div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
                {formatNumber(data.spotPrice, 2)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums mt-1 ${
                  data.changePercent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatSigned(data.changePercent, 2, '%')}
                {data.iv30 !== null && (
                  <span className="text-slate-500 dark:text-[#8B98AB]">
                    {' '}
                    · IV30 {formatNumber(data.iv30, 1)}%
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Gamma Flip (Cero)</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-1">
                {data.summary.gammaFlip !== null ? formatNumber(data.summary.gammaFlip, 1) : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-1">
                {data.summary.gammaFlip !== null
                  ? data.spotPrice >= data.summary.gammaFlip
                    ? 'Sobre Flip · amortigua rango'
                    : 'Bajo Flip · amplifica rango'
                  : 'Cruce fuera de rango'}
              </div>
              <InfoDropdown info={GLOSSARY.gammaFlip} className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#1B2330]" />
            </div>

            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Call Wall / Put Wall</div>
              <div className="font-mono tabular-nums text-xl font-semibold mt-1 flex items-baseline gap-2">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {data.summary.callWall !== null ? formatNumber(data.summary.callWall, 0) : '—'}
                </span>
                <span className="text-slate-400 text-sm">/</span>
                <span className="text-rose-600 dark:text-rose-400">
                  {data.summary.putWall !== null ? formatNumber(data.summary.putWall, 0) : '—'}
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-1">
                Max Pain: {data.summary.maxPain !== null ? formatNumber(data.summary.maxPain, 0) : '—'}
              </div>
              <InfoDropdown info={GLOSSARY.callPutWall} className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#1B2330]" />
            </div>

            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Net GEX (por 1%)</div>
              <div
                className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                  data.summary.netGexTotalM >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatSigned(data.summary.netGexTotalM, 0, 'M')}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-1">
                C {formatSigned(data.summary.totalCallGexM, 0)} · P {formatSigned(data.summary.totalPutGexM, 0)}
              </div>
              <InfoDropdown info={GLOSSARY.netGex} className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#1B2330]" />
            </div>

            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 col-span-2 lg:col-span-1">
              <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Put / Call Ratio</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
                {formatNumber(data.summary.pcVolRatio, 2)}
                <span className="text-xs font-normal text-slate-500 dark:text-[#8B98AB] ml-1.5">vol</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-1">
                OI: {formatNumber(data.summary.pcOiRatio, 2)} · C {formatNumber(data.summary.callPremiumM, 1)}M / P {formatNumber(data.summary.putPremiumM, 1)}M
              </div>
              <InfoDropdown info={GLOSSARY.pcRatio} className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#1B2330]" />
            </div>
          </div>

          {/* Visual Candlestick + Hidden Volume & GEX Zones Map */}
          <VolumeZonesChart
            symbol={data.symbol}
            darkMode={darkMode}
            callWall={data.summary.callWall}
            putWall={data.summary.putWall}
            gammaFlip={data.summary.gammaFlip}
            strikes={data.strikes}
            autoRefresh={autoRefresh}
            modeLabel="volumen real + muros GEX"
            title={`Mapa Visual de Zonas — ${data.symbol} (Opciones y Volumen)`}
            onCreateAlert={onCreateAlert}
          />

          {/* Primary Strike Exposure Profile */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {chartMode === 'gex'
                    ? `Exposición Gamma Neta (GEX) por Strike — ${data.symbol}`
                    : chartMode === 'cum'
                      ? `Curva de Gamma Acumulada (Cruce Cero / Flip) — ${data.symbol}`
                      : chartMode === 'oi'
                        ? `Open Interest Calls vs Puts por Strike — ${data.symbol}`
                        : chartMode === 'vol'
                          ? `Volumen de la Sesión Calls vs Puts — ${data.symbol}`
                          : `Smile de Volatilidad Implícita (IV) — ${data.symbol}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  CBOE Delayed Quotes · {expiration === 'ALL' ? 'Agregado 0–60 DTE' : `Vencimiento ${expiration}`} · Spot {formatNumber(data.spotPrice, 2)}
                </p>
                <InfoDropdown info={GLOSSARY.gexProfile} className="mt-1.5" />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A] overflow-x-auto">
                {(
                  [
                    { id: 'gex', label: 'Gamma GEX' },
                    { id: 'cum', label: 'Acumulada' },
                    { id: 'oi', label: 'Open Int.' },
                    { id: 'vol', label: 'Volumen' },
                    { id: 'iv', label: 'Smile IV' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChartMode(tab.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      chartMode === tab.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[320px] w-full relative">
              {loading && (
                <div className="absolute inset-0 bg-white/50 dark:bg-[#11161F]/50 z-10 flex items-center justify-center text-xs font-mono text-slate-500">
                  Recalculando cadena...
                </div>
              )}

              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'gex' ? (
                  <BarChart data={data.strikes} margin={{ top: 14, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="strike"
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}M`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                      labelFormatter={(s) => `Strike ${s}`}
                      formatter={(v, name) => {
                        const map: Record<string, string> = {
                          netGex: 'Net GEX',
                        };
                        return [`${formatSigned(Number(v), 1, 'M')} USD`, map[String(name)] ?? String(name)];
                      }}
                    />
                    <ReferenceLine y={0} stroke={axisColor} strokeWidth={1} />
                    {nearestSpotStrike !== null && (
                      <ReferenceLine
                        x={nearestSpotStrike}
                        stroke="#3B82F6"
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        label={{ value: 'Spot', position: 'top', fill: '#3B82F6', fontSize: 11 }}
                      />
                    )}
                    {data.summary.callWall !== null && (
                      <ReferenceLine
                        x={data.summary.callWall}
                        stroke="#10B981"
                        strokeWidth={1}
                        strokeDasharray="2 3"
                        label={{ value: 'CW', position: 'insideTopRight', fill: '#10B981', fontSize: 10 }}
                      />
                    )}
                    {data.summary.putWall !== null && (
                      <ReferenceLine
                        x={data.summary.putWall}
                        stroke="#EF4444"
                        strokeWidth={1}
                        strokeDasharray="2 3"
                        label={{ value: 'PW', position: 'insideBottomLeft', fill: '#EF4444', fontSize: 10 }}
                      />
                    )}
                    <Bar dataKey="netGex" isAnimationActive={false} radius={[2, 2, 0, 0]}>
                      {data.strikes.map((entry) => (
                        <Cell
                          key={`cell-${entry.strike}`}
                          fill={entry.netGex >= 0 ? '#10B981' : '#EF4444'}
                          fillOpacity={0.85}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                ) : chartMode === 'cum' ? (
                  <AreaChart data={data.strikes} margin={{ top: 14, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="strike"
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={62}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}M`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                      labelFormatter={(s) => `Strike ${s}`}
                      formatter={(v) => [`${formatSigned(Number(v), 1, 'M')} USD`, 'Gamma Acumulada']}
                    />
                    <ReferenceLine y={0} stroke="#F59E0B" strokeWidth={1.25} strokeDasharray="4 3" />
                    {nearestSpotStrike !== null && (
                      <ReferenceLine
                        x={nearestSpotStrike}
                        stroke="#3B82F6"
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        label={{ value: 'Spot', position: 'top', fill: '#3B82F6', fontSize: 11 }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="cumGex"
                      stroke="#3B82F6"
                      fill="#3B82F6"
                      fillOpacity={0.14}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                ) : chartMode === 'oi' || chartMode === 'vol' ? (
                  <BarChart data={data.strikes} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="strike"
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v) => (Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(0)}k` : String(v))}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                      labelFormatter={(s) => `Strike ${s}`}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey={chartMode === 'oi' ? 'callOi' : 'callVol'}
                      name="Calls"
                      fill="#10B981"
                      fillOpacity={0.85}
                      isAnimationActive={false}
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey={chartMode === 'oi' ? 'putOi' : 'putVol'}
                      name="Puts"
                      fill="#EF4444"
                      fillOpacity={0.85}
                      isAnimationActive={false}
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                ) : (
                  <LineChart data={data.strikes} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="strike"
                      stroke={axisColor}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                    />
                    <YAxis
                      stroke={axisColor}
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={50}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                      formatter={(v, name) => [`${Number(v).toFixed(1)}%`, name]}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="avgCallIv"
                      name="IV Calls"
                      stroke="#10B981"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgPutIv"
                      name="IV Puts"
                      stroke="#EF4444"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Dealer Hedging Levels + Strike × Expiration GEX Matrix */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Dealer Hedging Levels */}
            <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl flex flex-col overflow-hidden">
              <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330]">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Niveles de Cobertura de Creadores
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Strikes críticos donde los dealers ajustan delta en futuros/spot
                </p>
                <InfoDropdown info={GLOSSARY.hedgingLevels} className="mt-1.5" />
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#19212E] flex-1">
                {data.hedgingLevels.map((lvl) => {
                  const key = `${lvl.role}-${lvl.strike}`;
                  const saved = alertSavedKey === key;
                  return (
                    <div key={key} className="px-5 py-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <span className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-50">
                            {formatNumber(lvl.strike, lvl.role === 'Gamma Flip' ? 1 : 0)}
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              lvl.polarity === 'positive'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : lvl.polarity === 'negative'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {lvl.role}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
                            {formatSigned(lvl.distancePct, 2, '%')}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {lvl.role !== 'Gamma Flip' && (
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                lvl.netGex >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatSigned(lvl.netGex, 0, 'M')}
                            </span>
                          )}
                          {onCreateAlert && (
                            <button
                              type="button"
                              onClick={() => handleQuickAlert(lvl.strike, lvl.role, lvl.distanceUsd)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors"
                              title="Guardar como alerta en Cuaderno"
                              aria-label={`Crear alerta en ${lvl.strike}`}
                            >
                              {saved ? (
                                <span className="text-[10px] font-sans font-semibold text-emerald-500">Guardada</span>
                              ) : (
                                <BellPlus className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#8B98AB] leading-relaxed">
                        {lvl.hedgingBehavior}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* GEX Matrix Heatmap (Strike × Expiration) */}
            <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl flex flex-col overflow-hidden">
              <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Matriz Gamma por Strike y Expiración ($M / 1%)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                    Verde = amortiguación dealer (+GEX) · Rojo = aceleración dealer (−GEX) · Clic en fecha para filtrar
                  </p>
                  <InfoDropdown info={GLOSSARY.gexMatrix} className="mt-1.5" />
                </div>
                {hoveredCell ? (
                  <div className="text-right font-mono tabular-nums text-[11px] leading-snug">
                    <div className="text-slate-900 dark:text-slate-100 font-semibold">
                      Strike {hoveredCell.strike} · {formatShortDate(hoveredCell.exp)} ({hoveredCell.dte}d)
                    </div>
                    <div className="text-slate-500 dark:text-[#8B98AB]">
                      Net {formatSigned(hoveredCell.netGex, 1, 'M')} · C {formatSigned(hoveredCell.callGex, 1)} · P {formatSigned(hoveredCell.putGex, 1)}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 dark:text-[#667385] font-mono">
                    Pasa el cursor sobre una celda
                  </div>
                )}
              </div>

              <div className="overflow-x-auto max-h-[430px]">
                <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0E131B] border-b border-slate-200 dark:border-[#1E2633]">
                    <tr>
                      <th className="text-left font-medium text-slate-500 dark:text-[#8B98AB] px-3 py-2 sticky left-0 bg-slate-50 dark:bg-[#0E131B] whitespace-nowrap">
                        Strike
                      </th>
                      {data.gexMatrix.expirations.map((ex) => {
                        const selected = expiration === ex.expiration;
                        return (
                          <th key={ex.expiration} className="px-1.5 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setExpiration(selected ? 'ALL' : ex.expiration)
                              }
                              className={`px-1.5 py-0.5 rounded transition-colors ${
                                selected
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-600 dark:text-[#9AA7B8] hover:bg-slate-200 dark:hover:bg-[#1E2633]'
                              }`}
                            >
                              <div>{formatShortDate(ex.expiration)}</div>
                              <div className="text-[10px] opacity-75">{ex.dte}d</div>
                            </button>
                          </th>
                        );
                      })}
                      <th className="text-right font-medium text-slate-500 dark:text-[#8B98AB] px-3 py-2 whitespace-nowrap">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#171E2A]">
                    {data.gexMatrix.rows.map((row) => {
                      const isNearSpot =
                        nearestSpotStrike !== null && row.strike === nearestSpotStrike;
                      return (
                        <tr
                          key={row.strike}
                          className={
                            isNearSpot ? 'ring-1 ring-inset ring-blue-500/60' : ''
                          }
                        >
                          <td className="px-3 py-1.5 font-semibold sticky left-0 bg-white dark:bg-[#11161F] whitespace-nowrap">
                            <span
                              className={
                                isNearSpot
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }
                            >
                              {formatNumber(row.strike, 0)}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-[#667385] ml-1">
                              {formatSigned(row.distancePct, 1, '%')}
                            </span>
                          </td>
                          {data.gexMatrix.expirations.map((ex) => {
                            const cell = row.cells[ex.expiration];
                            const val = cell?.netGex ?? 0;
                            return (
                              <td
                                key={ex.expiration}
                                onMouseEnter={() =>
                                  cell
                                    ? setHoveredCell({
                                        strike: row.strike,
                                        exp: ex.expiration,
                                        dte: ex.dte,
                                        ...cell,
                                      })
                                    : setHoveredCell(null)
                                }
                                onMouseLeave={() => setHoveredCell(null)}
                                style={{
                                  backgroundColor: getHeatmapColor(
                                    val,
                                    data.gexMatrix.maxAbsCellGex,
                                    darkMode
                                  ),
                                }}
                                className="px-2 py-1.5 text-center whitespace-nowrap text-slate-800 dark:text-slate-100 cursor-default"
                              >
                                {cell && Math.abs(val) >= 0.5
                                  ? `${val > 0 ? '+' : ''}${Math.round(val)}`
                                  : '·'}
                              </td>
                            );
                          })}
                          <td
                            className={`px-3 py-1.5 text-right font-semibold whitespace-nowrap ${
                              row.totalNetGex >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatSigned(row.totalNetGex, 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Term Structure + Unusual Flow Table */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Term structure */}
            <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Estructura Temporal (IV y GEX)
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Volatilidad ATM (%) y exposición gamma por vencimiento próximo
                </p>
                <InfoDropdown info={GLOSSARY.termStructure} className="mt-1.5" />
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.expirations} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="expiration"
                      tickFormatter={(e) => formatShortDate(String(e))}
                      stroke={axisColor}
                      tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      stroke={axisColor}
                      tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={48}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}M`}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#F59E0B"
                      tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={42}
                      tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                    />
                    <ReferenceLine yAxisId="left" y={0} stroke={axisColor} strokeWidth={1} />
                    <Bar yAxisId="left" dataKey="netGex" name="Net GEX ($M)" isAnimationActive={false} radius={[2, 2, 0, 0]}>
                      {data.expirations.map((e) => (
                        <Cell key={e.expiration} fill={e.netGex >= 0 ? '#10B981' : '#EF4444'} fillOpacity={0.7} />
                      ))}
                    </Bar>
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="atmIv"
                      name="IV ATM (%)"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Unusual Options Flow Table */}
            <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl flex flex-col overflow-hidden">
              <div className="p-5 pb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1B2330]">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Flujo de Mayor Prima en la Sesión
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                    Contratos activos ordenados por prima nocional estimada (Vol × Último × 100)
                  </p>
                  <InfoDropdown info={GLOSSARY.unusualFlow} className="mt-1.5" />
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                  {(
                    [
                      { id: 'ALL', label: 'Todos' },
                      { id: 'CALL', label: 'Calls' },
                      { id: 'PUT', label: 'Puts' },
                      { id: 'UNUSUAL', label: 'Vol/OI ≥ 1.5x' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFlowFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        flowFilter === f.id
                          ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-[#8B98AB]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto max-h-[300px]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">Tipo / Strike</th>
                      <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">Venc.</th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Prima Est.</th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Volumen</th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">OI</th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Vol/OI</th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">IV</th>
                      <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
                    {filteredFlow.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center font-sans text-slate-500 dark:text-[#8B98AB]">
                          Sin contratos que cumplan este filtro.
                        </td>
                      </tr>
                    )}
                    {filteredFlow.map((c) => (
                      <tr
                        key={c.contractSymbol}
                        className="hover:bg-slate-50 dark:hover:bg-[#161D29] transition-colors"
                      >
                        <td className="px-4 py-2 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              c.type === 'CALL'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {c.type === 'CALL' ? 'C' : 'P'} {formatNumber(c.strike, 0)}
                          </span>
                          <span className="text-slate-400 dark:text-[#667385] ml-1.5 text-[11px]">
                            ({formatSigned(c.moneynessPct, 1, '%')})
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                          {formatShortDate(c.expiration)} · {c.dte}d
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCompactUsd(c.premiumUsd)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatNumber(c.volume, 0)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-500 dark:text-[#8B98AB] whitespace-nowrap">
                          {formatNumber(c.openInterest, 0)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right whitespace-nowrap ${
                            c.volOiRatio >= 2
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-600 dark:text-[#9AA7B8]'
                          }`}
                        >
                          {formatNumber(c.volOiRatio, 2)}x
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                          {formatNumber(c.iv, 1)}%
                        </td>
                        <td className="px-4 py-2 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                          {formatSigned(c.delta, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
