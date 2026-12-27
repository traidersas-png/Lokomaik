import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type { MoneyFlowSector, MoneyFlowSnapshot, RrgQuadrant } from '../types/terminal';
import { formatNumber, formatSigned } from '../lib/format';
import { GLOSSARY } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';
import { Sparkline } from './Sparkline';

interface MoneyFlowViewProps {
  data: MoneyFlowSnapshot | null;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onJumpToOptions: (etf: string) => void;
  onSelectSymbol: (sym: string) => void;
  onRetry: () => void;
}

const QUADRANT_COLOR: Record<RrgQuadrant, string> = {
  Liderando: '#10B981',
  Mejorando: '#3B82F6',
  Debilitando: '#F59E0B',
  Rezagado: '#EF4444',
};

function tileColorClass(pct: number): string {
  if (pct >= 2.5) return 'bg-emerald-600/90 text-white';
  if (pct >= 1.0) return 'bg-emerald-500/75 text-white';
  if (pct > 0) return 'bg-emerald-500/25 text-emerald-900 dark:text-emerald-200';
  if (pct === 0) return 'bg-slate-200/70 dark:bg-[#1E2633] text-slate-700 dark:text-slate-300';
  if (pct > -1.0) return 'bg-rose-500/25 text-rose-900 dark:text-rose-200';
  if (pct > -2.5) return 'bg-rose-500/75 text-white';
  return 'bg-rose-600/90 text-white';
}

export function MoneyFlowView({
  data,
  loading,
  error,
  darkMode,
  onJumpToOptions,
  onSelectSymbol,
  onRetry,
}: MoneyFlowViewProps) {
  const [tf, setTf] = useState<'1d' | '5d' | '20d'>('5d');
  const [selectedEtf, setSelectedEtf] = useState<string>('XLK');
  const [activeTab, setActiveTab] = useState<'acc' | 'dist' | 'vol'>('acc');

  const gridColor = darkMode ? '#1C2432' : '#E2E8F0';
  const axisColor = darkMode ? '#7D899B' : '#64748B';
  const tooltipBg = darkMode ? '#11161F' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#273244' : '#CBD5E1';

  const activeSector: MoneyFlowSector | null = useMemo(() => {
    if (!data?.sectors?.length) return null;
    return data.sectors.find((s) => s.etf === selectedEtf) ?? data.sectors[0];
  }, [data, selectedEtf]);

  const sortedSectors = useMemo(() => {
    if (!data) return [];
    const key = tf === '1d' ? 'rsVsSpy1d' : tf === '5d' ? 'rsVsSpy5d' : 'rsVsSpy20d';
    return [...data.sectors].sort((a, b) => b[key] - a[key]);
  }, [data, tf]);

  const leader = sortedSectors[0] ?? null;
  const laggard = sortedSectors[sortedSectors.length - 1] ?? null;

  const rrgPoints = useMemo(() => {
    if (!data) return [];
    return data.sectors.map((s) => ({
      etf: s.etf,
      name: s.name,
      x: s.rsVsSpy20d,
      y: s.rsVsSpy5d,
      z: Math.max(120, Math.min(900, s.totalStocksDollarVolM / 18)),
      quadrant: s.quadrant,
      cmf20: s.cmf20,
      breadth: tf === '1d' ? s.breadth1dPct : tf === '5d' ? s.breadth5dPct : s.breadth20dPct,
      dollarVol: s.totalStocksDollarVolM,
    }));
  }, [data, tf]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse"
          />
        ))}
        <div className="h-96 md:col-span-2 xl:col-span-4 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-4">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Reintentar flujo sectorial
        </button>
      </div>
    );
  }

  if (!data) return null;

  const broadBreadth =
    tf === '1d' ? data.broadBreadth1dPct : tf === '5d' ? data.broadBreadth5dPct : data.broadBreadth20dPct;
  const spyChg = tf === '1d' ? data.spyChg1d : tf === '5d' ? data.spyChg5d : data.spyChg20d;
  const rsKey = tf === '1d' ? 'rsVsSpy1d' : tf === '5d' ? 'rsVsSpy5d' : 'rsVsSpy20d';
  const chgKey = tf === '1d' ? 'chg1dPct' : tf === '5d' ? 'chg5dPct' : 'chg20dPct';
  const breadthKey = tf === '1d' ? 'breadth1dPct' : tf === '5d' ? 'breadth5dPct' : 'breadth20dPct';

  const scannerRows =
    activeTab === 'acc'
      ? data.topAccumulation
      : activeTab === 'dist'
        ? data.topDistribution
        : data.unusualVolume;

  return (
    <div className="flex flex-col gap-6">
      {/* Top 4 KPI Verdict Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-1.5">
          <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Régimen de Rotación (5D)</div>
          <div
            className={`text-lg font-semibold leading-tight ${
              data.regime.startsWith('Risk-On')
                ? 'text-emerald-600 dark:text-emerald-400'
                : data.regime.startsWith('Risk-Off')
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {data.regime}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
            Cíclicos − Defensivos: {formatSigned(data.cyclicalVsDefensive5dSpread, 2, '%')}
          </div>
          <InfoDropdown info={GLOSSARY.moneyFlow} className="pt-1 border-t border-slate-100 dark:border-[#1B2330]" />
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-1.5">
          <div className="text-xs text-slate-500 dark:text-[#8B98AB]">
            Amplitud ({tf.toUpperCase()}) · {data.totalTrackedStocks} líderes
          </div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {broadBreadth}%
            <span className="text-xs font-normal text-slate-500 dark:text-[#8B98AB] ml-1.5">en verde</span>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
            SPY ({tf.toUpperCase()}): {formatSigned(spyChg, 2, '%')}
          </div>
          <InfoDropdown info={GLOSSARY.sectorBreadth} className="pt-1 border-t border-slate-100 dark:border-[#1B2330]" />
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-1.5">
          <div className="text-xs text-slate-500 dark:text-[#8B98AB]">Capital Negociado (Sesión)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
            ${formatNumber(data.totalDollarVolumeB, 1)}B
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
            11 ETFs SPDR + {data.totalTrackedStocks} acciones clave
          </div>
          <InfoDropdown info={GLOSSARY.unusualVolume} className="pt-1 border-t border-slate-100 dark:border-[#1B2330]" />
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-1.5">
          <div className="text-xs text-slate-500 dark:text-[#8B98AB]">
            Entrada vs Salida ({tf.toUpperCase()} vs SPY)
          </div>
          <div className="font-mono tabular-nums text-sm font-semibold flex flex-col gap-0.5 mt-0.5">
            {leader && (
              <span className="text-emerald-600 dark:text-emerald-400">
                ↑ {leader.etf} ({formatSigned(leader[rsKey], 2, '%')}) · {leader.name}
              </span>
            )}
            {laggard && (
              <span className="text-rose-600 dark:text-rose-400">
                ↓ {laggard.etf} ({formatSigned(laggard[rsKey], 2, '%')}) · {laggard.name}
              </span>
            )}
          </div>
          <InfoDropdown info={GLOSSARY.relativeStrength} className="pt-1 border-t border-slate-100 dark:border-[#1B2330]" />
        </div>
      </div>

      {/* Plain-Spanish Instant Verdict Strip */}
      {leader && laggard && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700 dark:text-slate-200 leading-relaxed">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Lectura rápida:</span>
            <span>El dinero está entrando en</span>
            <button
              type="button"
              onClick={() => setSelectedEtf(leader.etf)}
              className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              {leader.etf} ({leader.name}, {formatSigned(leader[rsKey], 2, '%')})
            </button>
            <span>y saliendo de</span>
            <button
              type="button"
              onClick={() => setSelectedEtf(laggard.etf)}
              className="font-mono font-semibold text-rose-600 dark:text-rose-400 hover:underline"
            >
              {laggard.etf} ({laggard.name}, {formatSigned(laggard[rsKey], 2, '%')})
            </button>
            <span className="text-slate-500 dark:text-[#8B98AB]">
              ·{' '}
              {data.regime.startsWith('Risk-On')
                ? 'Favorece riesgo, cíclicos y crecimiento.'
                : data.regime.startsWith('Risk-Off')
                  ? 'Favorece refugios, defensivos y cautela en beta alta.'
                  : 'Rotación selectiva: prioriza sectores en cuadrante Liderando o Mejorando.'}
            </span>
          </div>
        </div>
      )}

      {/* Timeframe Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-[#8B98AB]">
          Horizonte activo para fuerza relativa, amplitud y mapa de calor sectorial:
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#171E2A]">
          {(['1d', '5d', '20d'] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setTf(h)}
              className={`px-3 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                tf === h
                  ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#8B98AB]'
              }`}
            >
              {h.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Visual Row 1: RRG Scatter + Relative Strength Horizontal Bar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Mapa de Rotación Relativa (RRG frente a SPY)
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Eje X: RS 20D · Eje Y: Momento 5D · Tamaño = volumen en dólares · Clic para explorar sector
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
              {(['Liderando', 'Mejorando', 'Debilitando', 'Rezagado'] as const).map((q) => (
                <span key={q} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#9AA7B8]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: QUADRANT_COLOR[q] }} />
                  {q}
                </span>
              ))}
            </div>
          </div>
          <InfoDropdown info={GLOSSARY.rrgQuadrant} />

          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 20, left: 0, bottom: 10 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="RS 20D"
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="RS 5D"
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  width={52}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <ZAxis type="number" dataKey="z" range={[110, 520]} />
                <ReferenceLine x={0} stroke={axisColor} strokeWidth={1.25} strokeDasharray="4 3" />
                <ReferenceLine y={0} stroke={axisColor} strokeWidth={1.25} strokeDasharray="4 3" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof rrgPoints)[number];
                    return (
                      <div
                        style={{ backgroundColor: tooltipBg, border: `1px solid ${tooltipBorder}` }}
                        className="rounded-lg px-3 py-2 text-xs font-mono tabular-nums shadow-lg"
                      >
                        <div className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                          {p.etf} · {p.name}
                        </div>
                        <div style={{ color: QUADRANT_COLOR[p.quadrant] }} className="font-sans text-[11px] mb-1">
                          {p.quadrant}
                        </div>
                        <div>RS 20D: {formatSigned(p.x, 2, '%')}</div>
                        <div>RS 5D: {formatSigned(p.y, 2, '%')}</div>
                        <div>CMF 20D: {formatSigned(p.cmf20, 2)}</div>
                        <div>Amplitud: {p.breadth}%</div>
                        <div>Vol. líderes: ${formatNumber(p.dollarVol / 1000, 1)}B</div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  data={rrgPoints}
                  isAnimationActive={false}
                  onClick={(pt) => {
                    const p = pt?.payload as { etf?: string } | undefined;
                    if (p?.etf) setSelectedEtf(p.etf);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {rrgPoints.map((pt) => (
                    <Cell
                      key={pt.etf}
                      fill={QUADRANT_COLOR[pt.quadrant]}
                      fillOpacity={selectedEtf === pt.etf ? 0.95 : 0.72}
                      stroke={selectedEtf === pt.etf ? (darkMode ? '#FFFFFF' : '#0F172A') : 'transparent'}
                      strokeWidth={selectedEtf === pt.etf ? 2 : 0}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
            {data.sectors.map((s) => (
              <button
                key={s.etf}
                type="button"
                onClick={() => setSelectedEtf(s.etf)}
                className={`px-2 py-0.5 rounded border transition-colors ${
                  selectedEtf === s.etf
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 font-semibold'
                    : 'border-slate-200 dark:border-[#243041] text-slate-500 dark:text-[#8B98AB]'
                }`}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-1"
                  style={{ backgroundColor: QUADRANT_COLOR[s.quadrant] }}
                />
                {s.etf}
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Fuerza Relativa por Sector ({tf.toUpperCase()} vs SPY)
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Ordenado de mayor entrada relativa a mayor salida relativa de capital
            </p>
          </div>
          <InfoDropdown info={GLOSSARY.cmf20} label="¿Cómo leer la acumulación CMF?" />
          <div className="h-[325px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sortedSectors}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
              >
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  stroke={axisColor}
                  tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <YAxis
                  type="category"
                  dataKey="etf"
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono', fontWeight: 600 }}
                  tickLine={false}
                  axisLine={false}
                  width={46}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v) => [formatSigned(Number(v), 2, '%'), `RS ${tf.toUpperCase()} vs SPY`]}
                />
                <ReferenceLine x={0} stroke={axisColor} strokeWidth={1} />
                <Bar
                  dataKey={rsKey}
                  isAnimationActive={false}
                  radius={[0, 3, 3, 0]}
                  onClick={(bar) => {
                    const p = bar?.payload as { etf?: string } | undefined;
                    if (p?.etf) setSelectedEtf(p.etf);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {sortedSectors.map((s) => (
                    <Cell
                      key={s.etf}
                      fill={s[rsKey] >= 0 ? '#10B981' : '#EF4444'}
                      fillOpacity={selectedEtf === s.etf ? 0.98 : 0.72}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Heatmap Bento Grid: 11 Sector Cards with Constituent Tiles */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mapa de Calor de Capital por Sector ({tf.toUpperCase()})
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Clic en un sector para abrir su detalle completo o en cualquier acción para ver su gráfico
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {sortedSectors.map((s) => {
            const active = selectedEtf === s.etf;
            const etfChg = s[chgKey];
            const breadth = s[breadthKey];
            return (
              <div
                key={s.etf}
                onClick={() => setSelectedEtf(s.etf)}
                className={`rounded-xl border p-4 bg-white dark:bg-[#11161F] cursor-pointer transition-colors flex flex-col gap-3 ${
                  active
                    ? 'border-blue-500/80 ring-1 ring-blue-500/30'
                    : 'border-slate-200 dark:border-[#1E2633] hover:border-slate-300 dark:hover:border-[#2E3A4D]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-50">
                        {s.etf}
                      </span>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        {s.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] mt-0.5">
                      {s.group} ·{' '}
                      <span style={{ color: QUADRANT_COLOR[s.quadrant] }} className="font-medium">
                        {s.quadrant}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={`text-sm font-semibold ${
                        etfChg >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSigned(etfChg, 2, '%')}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-[#8B98AB]">
                      CMF {formatSigned(s.cmf20, 2)}
                    </div>
                  </div>
                </div>

                {/* Mini heatmap tiles of constituent leaders */}
                <div className="flex flex-wrap gap-1">
                  {s.stocks.slice(0, 12).map((st) => (
                    <button
                      key={st.symbol}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSymbol(st.symbol);
                      }}
                      title={`${st.symbol}: ${formatSigned(st[chgKey], 2, '%')} · CMF ${formatSigned(st.cmf20, 2)} · Vol ${formatNumber(st.relVolume, 2)}x`}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium transition-opacity hover:opacity-85 ${tileColorClass(st[chgKey])}`}
                    >
                      {st.symbol}
                    </button>
                  ))}
                  {s.stocks.length > 12 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
                      +{s.stocks.length - 12}
                    </span>
                  )}
                </div>

                {/* Breadth bar */}
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums pt-1 border-t border-slate-100 dark:border-[#1B2330]">
                  <span className="text-slate-500 dark:text-[#8B98AB]">Amplitud {breadth}%</span>
                  <div className="flex-1 h-1.5 bg-slate-100 dark:bg-[#1A2230] rounded overflow-hidden">
                    <div
                      className={`h-full rounded ${breadth >= 50 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                      style={{ width: `${breadth}%` }}
                    />
                  </div>
                  <span className="text-slate-500 dark:text-[#8B98AB]">
                    ${formatNumber(s.totalStocksDollarVolM / 1000, 1)}B
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Drill-down Table for Selected Sector */}
      {activeSector && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Detalle Interno: {activeSector.etf} · {activeSector.name} ({activeSector.stocks.length} líderes)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Acumulación real (CMF 20D), fuerza relativa frente a SPY y volumen relativo frente a la media 20D
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpToOptions(activeSector.etf)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors whitespace-nowrap"
            >
              Ver Opciones y GEX de {activeSector.etf}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                <tr>
                  <th className="text-left font-medium px-5 py-2.5">Ticker</th>
                  <th className="text-right font-medium px-3 py-2.5">Precio</th>
                  <th className="text-right font-medium px-3 py-2.5">1D</th>
                  <th className="text-right font-medium px-3 py-2.5">5D</th>
                  <th className="text-right font-medium px-3 py-2.5">20D</th>
                  <th className="text-right font-medium px-3 py-2.5">RS 5D</th>
                  <th className="text-right font-medium px-3 py-2.5">CMF 20D</th>
                  <th className="text-right font-medium px-3 py-2.5">Vol Rel.</th>
                  <th className="text-right font-medium px-3 py-2.5">Vol $M</th>
                  <th className="text-right font-medium px-5 py-2.5">10D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
                {activeSector.stocks.map((st) => (
                  <tr
                    key={st.symbol}
                    onClick={() => onSelectSymbol(st.symbol)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#161D29] transition-colors"
                  >
                    <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {st.symbol}
                      <span
                        className="ml-2 text-[10px] font-sans font-medium"
                        style={{ color: QUADRANT_COLOR[st.quadrant] }}
                      >
                        {st.quadrant}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      ${formatNumber(st.price, 2)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-medium whitespace-nowrap ${
                        st.chg1dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSigned(st.chg1dPct, 2, '%')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        st.chg5dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSigned(st.chg5dPct, 2, '%')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        st.chg20dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSigned(st.chg20dPct, 2, '%')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        st.rsVsSpy5d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSigned(st.rsVsSpy5d, 2, '%')}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap ${
                        st.cmf20 >= 0.08
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : st.cmf20 <= -0.08
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-[#8B98AB]'
                      }`}
                    >
                      {formatSigned(st.cmf20, 2)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${
                        st.relVolume >= 1.35
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-slate-600 dark:text-[#9AA7B8]'
                      }`}
                    >
                      {formatNumber(st.relVolume, 2)}x
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                      ${formatNumber(st.dollarVolumeM, 0)}M
                    </td>
                    <td className="px-5 py-2 flex justify-end">
                      <Sparkline data={st.sparkline} positive={st.chg5dPct >= 0} width={68} height={20} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cross-Sector Scanner: Where Big Money Is Accumulating / Distributing / Surging */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Radar de Acumulación, Distribución y Volumen Inusual
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Top 10 global entre las {data.totalTrackedStocks} acciones líderes de los 11 sectores
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(
              [
                { id: 'acc', label: 'Mayor Acumulación' },
                { id: 'dist', label: 'Mayor Distribución' },
                { id: 'vol', label: 'Volumen Anómalo' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Activo</th>
                <th className="text-left font-medium px-3 py-2.5">Sector</th>
                <th className="text-right font-medium px-3 py-2.5">Precio</th>
                <th className="text-right font-medium px-3 py-2.5">1D</th>
                <th className="text-right font-medium px-3 py-2.5">RS 5D vs SPY</th>
                <th className="text-right font-medium px-3 py-2.5">CMF 20D</th>
                <th className="text-right font-medium px-3 py-2.5">Vol Rel.</th>
                <th className="text-right font-medium px-5 py-2.5">Vol. $</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
              {scannerRows.map((st) => (
                <tr
                  key={st.symbol}
                  onClick={() => onSelectSymbol(st.symbol)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#161D29] transition-colors"
                >
                  <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {st.symbol}
                  </td>
                  <td className="px-3 py-2.5 font-sans text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEtf(st.sectorEtf);
                      }}
                      className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      <span className="font-mono font-medium">{st.sectorEtf}</span>
                      <span>· {st.sectorName}</span>
                      <ChevronDown className="w-3 h-3 -rotate-90 opacity-50" />
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-800 dark:text-slate-200">
                    ${formatNumber(st.price, 2)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right whitespace-nowrap ${
                      st.chg1dPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatSigned(st.chg1dPct, 2, '%')}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right whitespace-nowrap font-medium ${
                      st.rsVsSpy5d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatSigned(st.rsVsSpy5d, 2, '%')}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap ${
                      st.cmf20 >= 0.08
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : st.cmf20 <= -0.08
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-[#8B98AB]'
                    }`}
                  >
                    {formatSigned(st.cmf20, 2)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right whitespace-nowrap ${
                      st.relVolume >= 1.35
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-slate-600 dark:text-[#9AA7B8]'
                    }`}
                  >
                    {formatNumber(st.relVolume, 2)}x
                  </td>
                  <td className="px-5 py-2.5 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                    ${formatNumber(st.dollarVolumeM, 0)}M
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
