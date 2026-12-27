import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Download, RefreshCw } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BondEtfRow,
  BondsComparisonSnapshot,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
} from '../types/terminal';
import { Sparkline } from './Sparkline';

interface BondsComparisonPanelProps {
  liquidity: LiquiditySnapshot | null;
  radar: GlobalRadarSnapshot | null;
  darkMode: boolean;
}

type EtfSortKey =
  | 'estDurationYears'
  | 'price'
  | 'chg1dPct'
  | 'chg1mPct'
  | 'chg3mPct'
  | 'chgYtdPct'
  | 'chg1yPct'
  | 'annVol60dPct'
  | 'maxDrawdown1yPct'
  | 'betaVsSpx'
  | 'sharpe1y';

type SovSortKey = 'yield10y' | 'policyRate' | 'slope10y3m' | 'realRateExPost' | 'spreadVsUsaBps';

function fmtSigned(n: number | null | undefined, digits = 2, suffix = ''): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}${suffix}`;
}

function fmtBps(diffPct: number | null): string {
  if (diffPct === null || !Number.isFinite(diffPct)) return '—';
  const bps = Math.round(diffPct * 100);
  return `${bps > 0 ? '+' : ''}${bps} bps`;
}

export function BondsComparisonPanel({ liquidity, radar, darkMode }: BondsComparisonPanelProps) {
  const [bonds, setBonds] = useState<BondsComparisonSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL');
  const [etfSort, setEtfSort] = useState<{ key: EtfSortKey; asc: boolean }>({
    key: 'chg1yPct',
    asc: false,
  });
  const [sovSort, setSovSort] = useState<{ key: SovSortKey; asc: boolean }>({
    key: 'yield10y',
    asc: false,
  });

  const fetchBonds = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/bonds${force ? '?refresh=1' : ''}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      setBonds(json as BondsComparisonSnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando comparativa de bonos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBonds(false);
  }, [fetchBonds]);

  // US Treasury Curve & Key Slopes
  const curve = liquidity?.yieldCurve ?? [];
  const findTenor = (t: string[]) => curve.find((p) => t.includes(p.tenor.toUpperCase()))?.current ?? null;
  const slopes = useMemo(() => {
    const y3m = findTenor(['3M', '3MO']);
    const y2 = findTenor(['2A', '2Y', '2YR']);
    const y5 = findTenor(['5A', '5Y', '5YR']);
    const y10 = findTenor(['10A', '10Y', '10YR']);
    const y30 = findTenor(['30A', '30Y', '30YR']);
    const calc = (longY: number | null, shortY: number | null) =>
      longY !== null && shortY !== null ? (longY - shortY) * 100 : null;
    return [
      { label: '2s10s', bps: calc(y10, y2) },
      { label: '3m10s', bps: calc(y10, y3m) },
      { label: '5s30s', bps: calc(y30, y5) },
      { label: '2s30s', bps: calc(y30, y2) },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curve]);

  // Sovereign 10Y International Comparison from Global Radar
  const sovereignRows = useMemo(() => {
    const economies = radar?.economies ?? [];
    const usa10 = economies.find((e) => e.code === 'USA')?.raw.yield10y ?? null;
    return economies
      .filter((e) => e.raw.yield10y !== null || e.raw.policyRate !== null)
      .map((e) => ({
        code: e.code,
        name: e.name,
        currency: e.currency,
        centralBank: e.centralBank,
        yield10y: e.raw.yield10y,
        policyRate: e.raw.policyRate,
        rate3m: e.raw.rate3m,
        slope10y3m: e.raw.slope10y3m,
        inflation: e.raw.inflation,
        realRateExPost: e.raw.realRateExPost,
        spreadVsUsaBps:
          e.raw.yield10y !== null && usa10 !== null ? Math.round((e.raw.yield10y - usa10) * 100) : null,
      }))
      .sort((a, b) => {
        const av = a[sovSort.key] ?? -999;
        const bv = b[sovSort.key] ?? -999;
        return sovSort.asc ? av - bv : bv - av;
      });
  }, [radar, sovSort]);

  const maxYield = useMemo(() => {
    const vals = sovereignRows.map((r) => r.yield10y ?? 0);
    return Math.max(1, ...vals);
  }, [sovereignRows]);

  // Filtered & sorted bond ETFs
  const filteredEtfs = useMemo<BondEtfRow[]>(() => {
    const list = (bonds?.etfs ?? []).filter(
      (e) =>
        segmentFilter === 'ALL' ||
        (segmentFilter === 'TESORO' && e.segment.startsWith('Tesoro')) ||
        (segmentFilter === 'CREDITO' && (e.segment === 'Grado Inversión' || e.segment === 'High Yield' || e.segment === 'Emergentes')) ||
        (segmentFilter === 'OTROS' && (e.segment === 'Inflación' || e.segment === 'Municipales' || e.segment === 'Agregado'))
    );
    return [...list].sort((a, b) => {
      const av = a[etfSort.key] ?? -999;
      const bv = b[etfSort.key] ?? -999;
      return etfSort.asc ? av - bv : bv - av;
    });
  }, [bonds, segmentFilter, etfSort]);

  const toggleEtfSort = (key: EtfSortKey) => {
    setEtfSort((prev) => ({ key, asc: prev.key === key ? !prev.asc : false }));
  };

  const toggleSovSort = (key: SovSortKey) => {
    setSovSort((prev) => ({ key, asc: prev.key === key ? !prev.asc : false }));
  };

  const handleExportEtfs = () => {
    const headers = [
      'Ticker',
      'Nombre',
      'Segmento',
      'Calidad',
      'DuracionEst',
      'Precio',
      '1D%',
      '1M%',
      '3M%',
      'YTD%',
      '1A%',
      'Vol60D%',
      'MaxDD1A%',
      'DistMax52S%',
      'BetaSPX',
      'Sharpe1A',
    ];
    const rows = filteredEtfs.map((e) => [
      e.symbol,
      `"${e.name}"`,
      `"${e.segment}"`,
      `"${e.creditQuality}"`,
      e.estDurationYears.toFixed(1),
      e.price.toFixed(2),
      e.chg1dPct.toFixed(2),
      e.chg1mPct.toFixed(2),
      e.chg3mPct.toFixed(2),
      e.chgYtdPct.toFixed(2),
      e.chg1yPct.toFixed(2),
      e.annVol60dPct.toFixed(2),
      e.maxDrawdown1yPct.toFixed(2),
      e.dist52wHighPct.toFixed(2),
      e.betaVsSpx ?? '',
      e.sharpe1y ?? '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cauce-bonos-credito-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gridColor = darkMode ? '#1E2736' : '#E2E8F0';
  const tickColor = darkMode ? '#7E8EA3' : '#64748B';

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Comparative Bond & Credit ETF Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#1B2432] flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tabla comparativa de bonos y crédito (ETFs líquidos)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
              Rendimientos reales, duración efectiva de referencia, volatilidad anualizada 60D, beta frente a S&P 500 y ratio retorno/riesgo
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'TESORO', label: 'Tesoro' },
                  { id: 'CREDITO', label: 'Crédito' },
                  { id: 'OTROS', label: 'TIPS / Otros' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSegmentFilter(t.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    segmentFilter === t.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleExportEtfs}
              disabled={filteredEtfs.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17202E] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => fetchBonds(true)}
              disabled={loading}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#243041] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17202E]"
              aria-label="Actualizar tabla de bonos"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {error && !bonds && (
          <div className="p-6 text-center text-xs text-rose-600 dark:text-rose-400">{error}</div>
        )}

        {loading && !bonds && (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-[#7E8EA3]">
            Cargando comparativa de bonos y crédito...
          </div>
        )}

        {bonds && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#121822] border-b border-slate-200 dark:border-[#1E2736] text-[11px] text-slate-500 dark:text-[#8494A9]">
                <tr>
                  <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">Bono / ETF</th>
                  <th className="text-center font-medium px-2 py-2.5 whitespace-nowrap">Tend. 1M</th>
                  {(
                    [
                      ['estDurationYears', 'Duración'],
                      ['price', 'Precio'],
                      ['chg1dPct', '1D'],
                      ['chg1mPct', '1M'],
                      ['chg3mPct', '3M'],
                      ['chgYtdPct', 'YTD'],
                      ['chg1yPct', '1A'],
                      ['annVol60dPct', 'Vol 60D'],
                      ['maxDrawdown1yPct', 'Max DD'],
                      ['betaVsSpx', 'Beta SPX'],
                      ['sharpe1y', 'Ret/Vol'],
                    ] as Array<[EtfSortKey, string]>
                  ).map(([k, lbl]) => (
                    <th key={k} className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleEtfSort(k)}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ${
                          etfSort.key === k ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
                        }`}
                      >
                        {lbl}
                        <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                {filteredEtfs.map((e) => (
                  <tr key={e.symbol} className="hover:bg-slate-50 dark:hover:bg-[#141C28] transition-colors">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {e.symbol}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">{e.creditQuality}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-[#708096]">
                        {e.name} · {e.segment}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="w-14 h-5 mx-auto">
                        <Sparkline
                          data={e.sparkline}
                          positive={e.chg1mPct >= 0}
                          width={56}
                          height={20}
                        />
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {e.estDurationYears.toFixed(1)}a
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      ${e.price.toFixed(2)}
                    </td>
                    {([e.chg1dPct, e.chg1mPct, e.chg3mPct, e.chgYtdPct, e.chg1yPct] as number[]).map(
                      (v, idx) => (
                        <td
                          key={idx}
                          className={`px-2.5 py-2 text-right font-mono tabular-nums ${
                            idx === 4 ? 'font-semibold' : ''
                          } ${
                            v >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {fmtSigned(v, 2, '%')}
                        </td>
                      )
                    )}
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {e.annVol60dPct.toFixed(1)}%
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {e.maxDrawdown1yPct.toFixed(1)}%
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {e.betaVsSpx !== null ? fmtSigned(e.betaVsSpx, 2) : '—'}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono tabular-nums font-semibold ${
                        (e.sharpe1y ?? 0) >= 0.5
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : (e.sharpe1y ?? 0) < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-600 dark:text-[#8E9DB2]'
                      }`}
                    >
                      {e.sharpe1y !== null ? fmtSigned(e.sharpe1y, 2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Split: US Treasury Curve Comparison + International 10Y Sovereign Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* US Treasury Yield Curve Table + Chart */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Curva del Tesoro EE.UU. (comparativa histórica)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                Actual frente a hace 1 mes, 3 meses y 1 año (variación en puntos básicos)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {slopes.map((sl) => (
              <div
                key={sl.label}
                className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-2.5 py-2"
              >
                <div className="text-[10px] font-mono text-slate-500 dark:text-[#7E8EA3]">{sl.label}</div>
                <div
                  className={`text-xs font-mono font-semibold tabular-nums mt-0.5 ${
                    sl.bps === null
                      ? 'text-slate-400'
                      : sl.bps < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {sl.bps !== null ? `${sl.bps >= 0 ? '+' : ''}${Math.round(sl.bps)} bps` : '—'}
                </div>
              </div>
            ))}
          </div>

          {curve.length > 0 && (
            <>
              <div className="h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={curve} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="tenor" tick={{ fontSize: 10, fill: tickColor }} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10, fill: tickColor }}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: darkMode ? '#0F1520' : '#FFFFFF',
                        borderColor: darkMode ? '#243041' : '#E2E8F0',
                        fontSize: 11,
                      }}
                    />
                    <Line type="monotone" dataKey="current" name="Actual" stroke="#3B82F6" strokeWidth={2.2} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="prev1m" name="Hace 1M" stroke="#10B981" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
                    <Line type="monotone" dataKey="prev1y" name="Hace 1A" stroke="#94A3B8" strokeWidth={1.4} strokeDasharray="2 3" dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="font-sans text-[11px] text-slate-500 dark:text-[#7E8EA3] border-b border-slate-200 dark:border-[#1B2432]">
                      <th className="text-left font-medium py-1.5">Tramo</th>
                      <th className="text-right font-medium py-1.5">Actual</th>
                      <th className="text-right font-medium py-1.5">−1M</th>
                      <th className="text-right font-medium py-1.5">Δ 1M</th>
                      <th className="text-right font-medium py-1.5">−1A</th>
                      <th className="text-right font-medium py-1.5">Δ 1A</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                    {curve.map((p) => {
                      const d1m = p.prev1m !== null ? p.current - p.prev1m : null;
                      const d1y = p.prev1y !== null ? p.current - p.prev1y : null;
                      return (
                        <tr key={p.tenor}>
                          <td className="py-1.5 font-semibold text-slate-900 dark:text-slate-100">{p.tenor}</td>
                          <td className="py-1.5 text-right text-slate-900 dark:text-slate-100">
                            {p.current.toFixed(2)}%
                          </td>
                          <td className="py-1.5 text-right text-slate-500 dark:text-[#8494A9]">
                            {p.prev1m !== null ? `${p.prev1m.toFixed(2)}%` : '—'}
                          </td>
                          <td
                            className={`py-1.5 text-right ${
                              d1m === null
                                ? 'text-slate-400'
                                : d1m > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : d1m < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500'
                            }`}
                          >
                            {fmtBps(d1m)}
                          </td>
                          <td className="py-1.5 text-right text-slate-500 dark:text-[#8494A9]">
                            {p.prev1y !== null ? `${p.prev1y.toFixed(2)}%` : '—'}
                          </td>
                          <td
                            className={`py-1.5 text-right ${
                              d1y === null
                                ? 'text-slate-400'
                                : d1y > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : d1y < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500'
                            }`}
                          >
                            {fmtBps(d1y)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* International Sovereign 10Y Bonds Table */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-[#1B2432]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Bonos soberanos 10A internacionales
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
              Rentabilidad, tipo de banco central, pendiente 10a–3m, tipo real y diferencial frente al Tesoro de EE.UU.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#121822] border-b border-slate-200 dark:border-[#1E2736] text-[11px] text-slate-500 dark:text-[#8494A9]">
                <tr>
                  <th className="text-left font-medium px-3 py-2.5">País / Divisa</th>
                  {(
                    [
                      ['yield10y', 'TIR 10A'],
                      ['policyRate', 'Tipo BC'],
                      ['slope10y3m', '10a–3m'],
                      ['realRateExPost', 'Tipo Real'],
                      ['spreadVsUsaBps', 'vs USA'],
                    ] as Array<[SovSortKey, string]>
                  ).map(([k, lbl]) => (
                    <th key={k} className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSovSort(k)}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ${
                          sovSort.key === k ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
                        }`}
                      >
                        {lbl}
                        <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                {sovereignRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      Esperando datos de bonos soberanos del Radar Macro...
                    </td>
                  </tr>
                ) : (
                  sovereignRows.map((r) => (
                    <tr key={r.code} className="hover:bg-slate-50 dark:hover:bg-[#141C28]">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {r.name}{' '}
                          <span className="font-mono text-[10px] text-slate-400">{r.currency}</span>
                        </div>
                        <div className="mt-1 h-1 w-24 rounded-full bg-slate-100 dark:bg-[#192231] overflow-hidden">
                          <div
                            className="h-full bg-blue-500/80"
                            style={{ width: `${Math.max(4, ((r.yield10y ?? 0) / maxYield) * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {r.yield10y !== null ? `${r.yield10y.toFixed(2)}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-[#8E9DB2]">
                        {r.policyRate !== null ? `${r.policyRate.toFixed(2)}%` : '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono tabular-nums ${
                          r.slope10y3m === null
                            ? 'text-slate-400'
                            : r.slope10y3m < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {r.slope10y3m !== null ? `${r.slope10y3m >= 0 ? '+' : ''}${Math.round(r.slope10y3m * 100)} bp` : '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono tabular-nums ${
                          (r.realRateExPost ?? 0) > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {r.realRateExPost !== null ? `${fmtSigned(r.realRateExPost, 2, '%')}` : '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono tabular-nums font-medium ${
                          r.spreadVsUsaBps === null || r.code === 'USA'
                            ? 'text-slate-400'
                            : r.spreadVsUsaBps > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {r.code === 'USA'
                          ? 'Base'
                          : r.spreadVsUsaBps !== null
                            ? `${r.spreadVsUsaBps > 0 ? '+' : ''}${r.spreadVsUsaBps} bp`
                            : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
