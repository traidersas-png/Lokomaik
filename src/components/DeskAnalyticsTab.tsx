import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, RefreshCw, Search } from 'lucide-react';
import type {
  AnalyticsSnapshot,
  AnalyticsUniverse,
  MoneyFlowSnapshot,
  MoneyFlowStock,
} from '../types/terminal';

interface DeskAnalyticsTabProps {
  analytics: AnalyticsSnapshot | null;
  loading: boolean;
  error: string | null;
  windowDays: 20 | 60 | 120;
  onChangeWindow: (days: 20 | 60 | 120) => void;
  universe: AnalyticsUniverse;
  onChangeUniverse: (u: AnalyticsUniverse) => void;
  onRetry: () => void;
  moneyFlow: MoneyFlowSnapshot | null;
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
}

type ScreenerPreset = 'all' | 'accum' | 'distrib' | 'unusual' | 'leading' | 'lagging';
type SortKey = 'symbol' | 'price' | 'chg1dPct' | 'chg5dPct' | 'chg20dPct' | 'rsVsSpy5d' | 'relVolume' | 'cmf20' | 'dollarVolumeM';

function corrCellStyle(val: number | null, darkMode: boolean): { bg: string; fg: string } {
  if (val === null) {
    return {
      bg: darkMode ? '#141B26' : '#F1F5F9',
      fg: darkMode ? '#64748B' : '#94A3B8',
    };
  }
  const abs = Math.min(1, Math.abs(val));
  if (val >= 0) {
    const alpha = darkMode ? 0.14 + abs * 0.52 : 0.1 + abs * 0.45;
    return {
      bg: `rgba(16, 185, 129, ${alpha.toFixed(2)})`,
      fg: abs > 0.55 ? (darkMode ? '#ECFDF5' : '#064E3B') : darkMode ? '#CBD5E1' : '#0F172A',
    };
  }
  const alpha = darkMode ? 0.14 + abs * 0.52 : 0.1 + abs * 0.45;
  return {
    bg: `rgba(244, 63, 94, ${alpha.toFixed(2)})`,
    fg: abs > 0.55 ? (darkMode ? '#FFF1F2' : '#881337') : darkMode ? '#CBD5E1' : '#0F172A',
  };
}

function fmtSigned(n: number | null | undefined, digits = 2, suffix = ''): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}${suffix}`;
}

function interpretCorr(r: number): string {
  if (r >= 0.75) return 'Muy ligados (riesgo duplicado)';
  if (r >= 0.45) return 'Movimiento en la misma dirección';
  if (r > 0.15) return 'Correlación positiva moderada';
  if (r >= -0.15) return 'Diversificación limpia (independientes)';
  if (r > -0.45) return 'Cobertura inversa moderada';
  return 'Cobertura inversa fuerte';
}

export function DeskAnalyticsTab({
  analytics,
  loading,
  error,
  windowDays,
  onChangeWindow,
  universe,
  onChangeUniverse,
  onRetry,
  moneyFlow,
  darkMode,
  onJumpToOptions,
}: DeskAnalyticsTabProps) {
  const [hoveredCell, setHoveredCell] = useState<{ r: number; c: number } | null>(null);
  const [selectedPair, setSelectedPair] = useState<{ r: number; c: number } | null>(null);
  const [search, setSearch] = useState('');
  const [preset, setPreset] = useState<ScreenerPreset>('all');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('rsVsSpy5d');
  const [sortAsc, setSortAsc] = useState(false);

  const allStocks = useMemo<MoneyFlowStock[]>(() => {
    const seen = new Set<string>();
    const list: MoneyFlowStock[] = [];
    for (const s of moneyFlow?.sectors ?? []) {
      for (const st of s.stocks) {
        if (seen.has(st.symbol)) continue;
        seen.add(st.symbol);
        list.push(st);
      }
    }
    return list;
  }, [moneyFlow]);

  const sectorOptions = useMemo(
    () => (moneyFlow?.sectors ?? []).map((s) => ({ etf: s.etf, name: s.name })),
    [moneyFlow]
  );

  // Extract unique correlation pairs for Top Positive, Top Hedges, and Most Decorrelated tables
  const pairsSummary = useMemo(() => {
    if (!analytics) return { pos: [], neg: [], neutral: [] };
    const pairs: Array<{ a: string; b: string; r: number; rIdx: number; cIdx: number }> = [];
    const n = analytics.correlationLabels.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = analytics.correlationMatrix[i]?.[j];
        if (val !== null && val !== undefined) {
          pairs.push({
            a: analytics.correlationLabels[i],
            b: analytics.correlationLabels[j],
            r: val,
            rIdx: i,
            cIdx: j,
          });
        }
      }
    }
    const pos = [...pairs].filter((p) => p.r > 0.1).sort((x, y) => y.r - x.r).slice(0, 6);
    const neg = [...pairs].filter((p) => p.r < -0.05).sort((x, y) => x.r - y.r).slice(0, 6);
    const neutral = [...pairs].sort((x, y) => Math.abs(x.r) - Math.abs(y.r)).slice(0, 6);
    return { pos, neg, neutral };
  }, [analytics]);

  const screened = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allStocks.filter((st) => {
      if (sectorFilter !== 'ALL' && st.sectorEtf !== sectorFilter) return false;
      if (q && !`${st.symbol} ${st.sectorName} ${st.sectorEtf} ${st.quadrant}`.toLowerCase().includes(q)) {
        return false;
      }
      if (preset === 'accum') return st.cmf20 >= 0.1;
      if (preset === 'distrib') return st.cmf20 <= -0.1;
      if (preset === 'unusual') return st.relVolume >= 1.2;
      if (preset === 'leading') return st.quadrant === 'Liderando';
      if (preset === 'lagging') return st.quadrant === 'Rezagado';
      return true;
    });

    return list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const na = Number(av) || 0;
      const nb = Number(bv) || 0;
      return sortAsc ? na - nb : nb - na;
    });
  }, [allStocks, search, sectorFilter, preset, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === 'symbol');
    }
  };

  const handleExportMatrixCsv = () => {
    if (!analytics) return;
    const header = ['Activo', ...analytics.correlationLabels].join(',');
    const rows = analytics.correlationMatrix.map((row, ri) =>
      [analytics.correlationLabels[ri], ...row.map((v) => (v !== null ? v.toFixed(2) : ''))].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cauce-correlacion-${universe}-${windowDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const headers = [
      'Ticker',
      'Sector',
      'ETF',
      'Precio',
      '1D%',
      '5D%',
      '20D%',
      'RS_vs_SPY_5D%',
      'RVol',
      'CMF20',
      'Cuadrante_RRG',
      'Vol_USD_M',
    ];
    const rows = screened.map((s) => [
      s.symbol,
      `"${s.sectorName}"`,
      s.sectorEtf,
      s.price.toFixed(2),
      s.chg1dPct.toFixed(2),
      s.chg5dPct.toFixed(2),
      s.chg20dPct.toFixed(2),
      s.rsVsSpy5d.toFixed(2),
      s.relVolume.toFixed(2),
      s.cmf20.toFixed(3),
      s.quadrant,
      s.dollarVolumeM.toFixed(1),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cauce-escaner-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeFocus = selectedPair ?? hoveredCell;
  const focusCorr =
    activeFocus && analytics
      ? analytics.correlationMatrix[activeFocus.r]?.[activeFocus.c] ?? null
      : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Matriz de correlación y riesgo cuantitativo
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
            Correlación de Pearson sobre retornos logarítmicos diarios reales · Pulsa una celda para inspeccionar el par y su r²
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Universe switcher */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
            {(
              [
                { id: 'macro', label: 'Multi-Activo' },
                { id: 'sectores', label: 'Sectores USA' },
                { id: 'bonos', label: 'Bonos y Crédito' },
              ] as const
            ).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setSelectedPair(null);
                  onChangeUniverse(u.id);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  universe === u.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>

          {/* Lookback switcher */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
            {([20, 60, 120] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onChangeWindow(w)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                  windowDays === w
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {w}D
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportMatrixCsv}
            disabled={!analytics}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#11161F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#18202D] disabled:opacity-50"
            title="Exportar matriz de correlación a CSV"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#11161F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#18202D] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recalcular
          </button>
        </div>
      </div>

      {/* Regime correlation readouts (Macro universe) */}
      {analytics && universe === 'macro' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: 'SPX vs Bonos (TLT)',
              val: analytics.regimeInsights.equityBondCorr,
              hint:
                (analytics.regimeInsights.equityBondCorr ?? 0) > 0.2
                  ? 'Correlación positiva (presión de tipos)'
                  : (analytics.regimeInsights.equityBondCorr ?? 0) < -0.2
                    ? 'Cobertura clásica activa'
                    : 'Desacoplamiento / transición',
            },
            {
              label: 'SPX vs Dólar (DXY)',
              val: analytics.regimeInsights.equityDollarCorr,
              hint:
                (analytics.regimeInsights.equityDollarCorr ?? 0) < -0.2
                  ? 'Dólar actúa como refugio'
                  : 'Sin presión cambiaria inversa',
            },
            {
              label: 'SPX vs Bitcoin (BTC)',
              val: analytics.regimeInsights.equityCryptoCorr,
              hint:
                (analytics.regimeInsights.equityCryptoCorr ?? 0) > 0.35
                  ? 'Cripto opera como beta de liquidez'
                  : 'Comportamiento idiosincrático',
            },
            {
              label: 'SPX vs Volatilidad (VIX)',
              val: analytics.regimeInsights.equityVixCorr,
              hint:
                (analytics.regimeInsights.equityVixCorr ?? 0) < -0.5
                  ? 'Estructura normal de cobertura'
                  : 'Anomalía de volatilidad spot',
            },
          ].map((card) => {
            const c = card.val;
            const tone =
              c === null
                ? 'text-slate-400'
                : c >= 0.3
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : c <= -0.3
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100';
            return (
              <div
                key={card.label}
                className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-4 py-3.5"
              >
                <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">{card.label}</div>
                <div className={`text-xl font-mono font-semibold tabular-nums mt-1 ${tone}`}>
                  {c !== null ? fmtSigned(c, 2) : '—'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#748398] mt-1">{card.hint}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Error or loading */}
      {error && !analytics && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20 p-5 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
          <span>No se pudo calcular la analítica cuantitativa: {error}</span>
          <button type="button" onClick={onRetry} className="font-semibold underline whitespace-nowrap">
            Reintentar
          </button>
        </div>
      )}

      {loading && !analytics && (
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-10 text-center text-xs text-slate-500 dark:text-[#8494A9]">
          Calculando retornos logarítmicos, volatilidad y correlaciones reales...
        </div>
      )}

      {/* Correlation Heatmap + Cross-Asset Risk Table */}
      {analytics && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Matrix */}
            <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 overflow-x-auto flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Matriz {universe === 'macro' ? 'multi-activo' : universe === 'sectores' ? 'sectorial USA' : 'de bonos y crédito'} ({analytics.lookbackDays} sesiones · {analytics.sampleSize} días)
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-[#7E8EA3]">
                  −1 inversa · 0 neutral · +1 directa
                </div>
              </div>

              <table className="w-full border-separate border-spacing-1 min-w-[540px]">
                <thead>
                  <tr>
                    <th className="w-12" />
                    {analytics.correlationLabels.map((lbl, ci) => (
                      <th
                        key={`col-${lbl}`}
                        className={`text-[10px] font-mono font-semibold pb-1 text-center transition-colors ${
                          activeFocus?.c === ci
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-[#8694A8]'
                        }`}
                      >
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {analytics.correlationMatrix.map((row, ri) => (
                    <tr key={`row-${analytics.correlationLabels[ri]}`}>
                      <th
                        className={`text-[10px] font-mono font-semibold pr-1.5 text-right whitespace-nowrap transition-colors ${
                          activeFocus?.r === ri
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-[#8694A8]'
                        }`}
                      >
                        {analytics.correlationLabels[ri]}
                      </th>
                      {row.map((val, ci) => {
                        const style = corrCellStyle(val, darkMode);
                        const isDiag = ri === ci;
                        const isSel = selectedPair?.r === ri && selectedPair?.c === ci;
                        const isHi = activeFocus?.r === ri || activeFocus?.c === ci;
                        return (
                          <td
                            key={`cell-${ri}-${ci}`}
                            onMouseEnter={() => setHoveredCell({ r: ri, c: ci })}
                            onMouseLeave={() => setHoveredCell(null)}
                            onClick={() => !isDiag && setSelectedPair(isSel ? null : { r: ri, c: ci })}
                            style={{ backgroundColor: style.bg, color: style.fg }}
                            className={`h-8 text-center text-[10px] font-mono tabular-nums rounded transition-opacity ${
                              isDiag ? 'opacity-50 font-semibold' : 'cursor-pointer'
                            } ${
                              isSel
                                ? 'ring-2 ring-blue-500'
                                : isHi && !isDiag
                                  ? 'ring-1 ring-slate-900/40 dark:ring-white/40'
                                  : ''
                            }`}
                          >
                            {val !== null ? (isDiag ? '1.00' : val.toFixed(2)) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Pair Inspector Strip */}
              {activeFocus && focusCorr !== null && activeFocus.r !== activeFocus.c && (
                <div className="pt-2.5 border-t border-slate-200 dark:border-[#1B2432] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {analytics.correlationLabels[activeFocus.r]} / {analytics.correlationLabels[activeFocus.c]}
                    </span>
                    <span className="ml-2 text-slate-500 dark:text-[#8B98AB]">
                      {interpretCorr(focusCorr)}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] flex items-center gap-3">
                    <span
                      className={
                        focusCorr >= 0
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-rose-600 dark:text-rose-400 font-semibold'
                      }
                    >
                      r = {fmtSigned(focusCorr, 2)}
                    </span>
                    <span className="text-slate-500 dark:text-[#8494A9]">
                      R² = {(focusCorr * focusCorr * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Risk Metrics Table */}
            <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432]">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Volatilidad, Beta y Drawdown (60D)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[11px] text-slate-500 dark:text-[#7E8EA3] border-b border-slate-200 dark:border-[#1B2432]">
                      <th className="text-left font-medium px-3 py-2">Activo</th>
                      <th className="text-right font-medium px-2 py-2">20D</th>
                      <th className="text-right font-medium px-2 py-2">Vol 20D</th>
                      <th className="text-right font-medium px-2 py-2">Beta</th>
                      <th className="text-right font-medium px-2 py-2">Max DD</th>
                      <th className="text-right font-medium px-3 py-2">Z-20D</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                    {analytics.assets.map((a) => (
                      <tr key={a.symbol} className="hover:bg-slate-50 dark:hover:bg-[#141C28] transition-colors">
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {a.shortName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-[#74849A]">
                            {a.label}
                          </div>
                        </td>
                        <td
                          className={`px-2 py-2 text-right font-mono tabular-nums ${
                            a.chg20dPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {fmtSigned(a.chg20dPct, 1, '%')}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {a.vol20dAnnPct.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {a.betaVsSpx !== null ? a.betaVsSpx.toFixed(2) : '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                          {a.maxDrawdown60dPct.toFixed(1)}%
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums ${
                            (a.zScore20d ?? 0) >= 1.5
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : (a.zScore20d ?? 0) <= -1.5
                                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                                : 'text-slate-600 dark:text-[#8E9DB2]'
                          }`}
                        >
                          {a.zScore20d !== null ? fmtSigned(a.zScore20d, 2) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 3-Column Correlation Pairs Breakdown Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Pares más correlacionados (+)',
                subtitle: 'Se mueven juntos · cuidado con duplicar riesgo',
                items: pairsSummary.pos,
                tone: 'text-emerald-600 dark:text-emerald-400',
              },
              {
                title: 'Mejores coberturas inversas (−)',
                subtitle: 'Relación opuesta · compensación en caídas',
                items: pairsSummary.neg,
                tone: 'text-rose-600 dark:text-rose-400',
              },
              {
                title: 'Pares más descorrelacionados (~0)',
                subtitle: 'Independientes · aportan diversificación real',
                items: pairsSummary.neutral,
                tone: 'text-sky-600 dark:text-sky-400',
              },
            ].map((col) => (
              <div
                key={col.title}
                className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {col.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                    {col.subtitle}
                  </div>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                    {col.items.length === 0 ? (
                      <tr>
                        <td className="px-4 py-5 text-center text-[11px] text-slate-500">
                          Sin pares en este rango.
                        </td>
                      </tr>
                    ) : (
                      col.items.map((p) => (
                        <tr
                          key={`${p.a}-${p.b}`}
                          onClick={() => setSelectedPair({ r: p.rIdx, c: p.cIdx })}
                          className="hover:bg-slate-50 dark:hover:bg-[#141C28] cursor-pointer"
                        >
                          <td className="px-4 py-2 font-mono font-medium text-slate-900 dark:text-slate-100">
                            {p.a} <span className="text-slate-400">/</span> {p.b}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[10px] text-slate-400">
                            R² {(p.r * p.r * 100).toFixed(0)}%
                          </td>
                          <td className={`px-4 py-2 text-right font-mono font-semibold tabular-nums ${col.tone}`}>
                            {fmtSigned(p.r, 2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Quantitative Equity Screener */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#1B2432] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Escáner cuantitativo multi-factor
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                {screened.length} de {allStocks.length} acciones filtradas · Fuerza relativa frente a SPY, flujo CMF(20) y volumen relativo
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={screened.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17202E] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar ticker o sector..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <select
              aria-label="Filtrar por sector"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">Todos los sectores</option>
              {sectorOptions.map((s) => (
                <option key={s.etf} value={s.etf}>
                  {s.etf} · {s.name}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
              {(
                [
                  { id: 'all', label: 'Todo' },
                  { id: 'accum', label: 'Acumulación' },
                  { id: 'distrib', label: 'Distribución' },
                  { id: 'unusual', label: 'Vol. inusual' },
                  { id: 'leading', label: 'Liderando' },
                  { id: 'lagging', label: 'Rezagado' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreset(p.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    preset === p.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#121822] border-b border-slate-200 dark:border-[#1E2736] text-[11px] text-slate-500 dark:text-[#8494A9]">
              <tr>
                {(
                  [
                    ['symbol', 'Ticker', 'left'],
                    ['price', 'Precio', 'right'],
                    ['chg1dPct', '1D', 'right'],
                    ['chg5dPct', '5D', 'right'],
                    ['chg20dPct', '20D', 'right'],
                    ['rsVsSpy5d', 'RS 5D', 'right'],
                    ['relVolume', 'RVol', 'right'],
                    ['cmf20', 'CMF 20', 'right'],
                    ['dollarVolumeM', 'Vol. $M', 'right'],
                  ] as Array<[SortKey, string, 'left' | 'right']>
                ).map(([k, label, align]) => (
                  <th
                    key={k}
                    className={`px-3 py-2.5 font-medium whitespace-nowrap ${
                      align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(k)}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ${
                        sortKey === k ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
                      }`}
                    >
                      {label}
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2.5 font-medium text-left whitespace-nowrap">Cuadrante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
              {screened.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500 dark:text-[#7E8EA3]">
                    {allStocks.length === 0
                      ? 'Esperando datos de flujo de capital...'
                      : 'Ningún activo cumple los filtros actuales.'}
                  </td>
                </tr>
              ) : (
                screened.map((st) => (
                  <tr
                    key={st.symbol}
                    onClick={() => onJumpToOptions(st.symbol)}
                    className="hover:bg-slate-50 dark:hover:bg-[#141C28] cursor-pointer transition-colors"
                    title="Abrir opciones y GEX de este ticker"
                  >
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {st.symbol}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-[#78889D]">
                        {st.sectorEtf}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      ${st.price.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums ${st.chg1dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {fmtSigned(st.chg1dPct, 2, '%')}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums ${st.chg5dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {fmtSigned(st.chg5dPct, 2, '%')}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums ${st.chg20dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {fmtSigned(st.chg20dPct, 1, '%')}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums font-medium ${st.rsVsSpy5d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {fmtSigned(st.rsVsSpy5d, 1, '%')}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums ${st.relVolume >= 1.3 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-700 dark:text-slate-300'}`}>
                      {st.relVolume.toFixed(2)}x
                    </td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums ${st.cmf20 >= 0.1 ? 'text-emerald-600 dark:text-emerald-400' : st.cmf20 <= -0.1 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-[#8E9DB2]'}`}>
                      {fmtSigned(st.cmf20, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#8E9DB2]">
                      {st.dollarVolumeM >= 1000 ? `${(st.dollarVolumeM / 1000).toFixed(2)}B` : `${st.dollarVolumeM.toFixed(0)}M`}
                    </td>
                    <td className={`px-3 py-2 whitespace-nowrap text-[11px] font-medium ${st.quadrant === 'Liderando' ? 'text-emerald-600 dark:text-emerald-400' : st.quadrant === 'Mejorando' ? 'text-sky-600 dark:text-sky-400' : st.quadrant === 'Debilitando' ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {st.quadrant}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
