import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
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
import type { LiquidityAlertItem, LiquiditySnapshot } from '../types/terminal';
import { formatBillions, formatNumber, formatShortDate, formatSigned } from '../lib/format';
import { GLOSSARY } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';

interface LiquidityViewProps {
  data: LiquiditySnapshot | null;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onRetry: () => void;
}

interface AlertThresholds {
  netLiq1wB: number;
  tga1wB: number;
  rrp1wB: number;
  walcl1wB: number;
  sofrSpreadBps: number;
  hyOasChg1m: number;
}

const DEFAULT_THRESHOLDS: AlertThresholds = {
  netLiq1wB: 40,
  tga1wB: 30,
  rrp1wB: 20,
  walcl1wB: 25,
  sofrSpreadBps: 3,
  hyOasChg1m: 0.25,
};

const PRESETS: Record<'conservador' | 'estandar' | 'sensible', AlertThresholds> = {
  conservador: { netLiq1wB: 75, tga1wB: 60, rrp1wB: 40, walcl1wB: 50, sofrSpreadBps: 6, hyOasChg1m: 0.4 },
  estandar: DEFAULT_THRESHOLDS,
  sensible: { netLiq1wB: 15, tga1wB: 15, rrp1wB: 8, walcl1wB: 8, sofrSpreadBps: 2, hyOasChg1m: 0.15 },
};

const LS_THRESHOLDS_KEY = 'cauce:liq-thresholds';

export function LiquidityView({ data, loading, error, darkMode, onRetry }: LiquidityViewProps) {
  const [horizon, setHorizon] = useState<'6m' | '1y' | '2y'>('1y');
  const [showConfig, setShowConfig] = useState(false);
  const [thresholds, setThresholds] = useState<AlertThresholds>(() => {
    try {
      const saved = localStorage.getItem(LS_THRESHOLDS_KEY);
      return saved ? { ...DEFAULT_THRESHOLDS, ...(JSON.parse(saved) as Partial<AlertThresholds>) } : DEFAULT_THRESHOLDS;
    } catch {
      return DEFAULT_THRESHOLDS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LS_THRESHOLDS_KEY, JSON.stringify(thresholds));
    } catch {
      // ignore
    }
  }, [thresholds]);

  const gridColor = darkMode ? '#1C2432' : '#E2E8F0';
  const axisColor = darkMode ? '#7D899B' : '#64748B';
  const tooltipBg = darkMode ? '#11161F' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#273244' : '#CBD5E1';

  const netLiqSliced = useMemo(() => {
    if (!data?.netLiquidityHistory) return [];
    const list = data.netLiquidityHistory;
    if (horizon === '6m') return list.slice(-26);
    if (horizon === '1y') return list.slice(-52);
    return list;
  }, [data, horizon]);

  // Evaluate live shock alerts against user-editable thresholds
  const activeAlerts = useMemo<LiquidityAlertItem[]>(() => {
    if (!data) return [];
    const s = data.summary;
    const z = data.zScores;
    const lastDate = data.netLiquidityHistory[data.netLiquidityHistory.length - 1]?.date ?? s.tgaDate;
    const list: LiquidityAlertItem[] = [];

    if (Math.abs(s.netLiquidityChg1w) >= thresholds.netLiq1wB) {
      const injecting = s.netLiquidityChg1w > 0;
      list.push({
        id: 'u-netliq',
        metric: 'netLiquidity',
        label: 'Liquidez Neta Fed',
        severity: Math.abs(s.netLiquidityChg1w) >= thresholds.netLiq1wB * 1.8 ? 'critical' : 'warning',
        direction: injecting ? 'inyeccion' : 'drenaje',
        valueFormatted: formatBillions(s.netLiquidity),
        changeFormatted: `${formatBillions(s.netLiquidityChg1w, true)} (1s)`,
        zScore: z.netLiquidity1w,
        message: injecting
          ? 'Inyección neta por encima de tu umbral semanal hacia reservas bancarias.'
          : 'Drenaje neto por encima de tu umbral semanal desde reservas del sistema.',
        date: lastDate,
      });
    }

    if (Math.abs(s.tgaChg1w) >= thresholds.tga1wB) {
      const draining = s.tgaChg1w > 0;
      list.push({
        id: 'u-tga',
        metric: 'tga',
        label: 'Cuenta del Tesoro (TGA)',
        severity: Math.abs(s.tgaChg1w) >= thresholds.tga1wB * 1.8 ? 'critical' : 'warning',
        direction: draining ? 'drenaje' : 'inyeccion',
        valueFormatted: formatBillions(s.tga),
        changeFormatted: `${formatBillions(s.tgaChg1w, true)} (1s)`,
        zScore: z.tga1w,
        message: draining
          ? 'Acumulación rápida de caja en el Tesoro: drena reservas del mercado.'
          : 'Desembolso acelerado desde la TGA: inyecta liquidez al sector privado.',
        date: s.tgaDate || lastDate,
      });
    }

    if (Math.abs(s.walclChg1w) >= thresholds.walcl1wB) {
      const expanding = s.walclChg1w > 0;
      list.push({
        id: 'u-walcl',
        metric: 'walcl',
        label: 'Balance de la Fed (WALCL)',
        severity: Math.abs(s.walclChg1w) >= thresholds.walcl1wB * 2 ? 'critical' : 'warning',
        direction: expanding ? 'inyeccion' : 'drenaje',
        valueFormatted: formatBillions(s.walcl),
        changeFormatted: `${formatBillions(s.walclChg1w, true)} (1s)`,
        zScore: z.walcl1w,
        message: expanding
          ? 'Expansión semanal del balance de la Fed por encima del umbral configurado.'
          : 'Reducción acelerada (QT) del balance de la Fed en la última semana.',
        date: lastDate,
      });
    }

    if (s.rrp < 30 || Math.abs(s.rrpChg1w) >= thresholds.rrp1wB) {
      list.push({
        id: 'u-rrp',
        metric: 'rrp',
        label: 'Reverse Repo (ON RRP)',
        severity: s.rrp < 15 ? 'warning' : 'info',
        direction: s.rrpChg1w <= 0 ? 'inyeccion' : 'drenaje',
        valueFormatted: formatBillions(s.rrp),
        changeFormatted: `${formatBillions(s.rrpChg1w, true)} (1s)`,
        zScore: z.rrp1w,
        message:
          s.rrp < 30
            ? 'Colchón ON RRP casi vacío: cada emisión neta del Tesoro golpea directamente las reservas.'
            : s.rrpChg1w < 0
              ? 'Drenaje acelerado desde la ventanilla ON RRP.'
              : 'Repunte significativo de liquidez estacionada en ON RRP.',
        date: lastDate,
      });
    }

    if (s.sofrIorbSpreadBps !== null && s.sofrIorbSpreadBps >= thresholds.sofrSpreadBps) {
      list.push({
        id: 'u-sofr',
        metric: 'sofrSpread',
        label: 'Spread SOFR − IORB',
        severity: s.sofrIorbSpreadBps >= thresholds.sofrSpreadBps * 2 ? 'critical' : 'warning',
        direction: 'tension',
        valueFormatted: `${s.sofrIorbSpreadBps > 0 ? '+' : ''}${s.sofrIorbSpreadBps} pb`,
        changeFormatted: `Umbral +${thresholds.sofrSpreadBps} pb`,
        zScore: null,
        message: 'Presión alcista en la tasa repo overnight respecto al techo IORB.',
        date: lastDate,
      });
    }

    if (s.hyOasChg1m !== null && s.hyOasChg1m >= thresholds.hyOasChg1m) {
      list.push({
        id: 'u-hy',
        metric: 'hyOas',
        label: 'Spread Crédito HY OAS',
        severity: s.hyOasChg1m >= thresholds.hyOasChg1m * 1.8 ? 'critical' : 'warning',
        direction: 'tension',
        valueFormatted: s.hyOas !== null ? `${formatNumber(s.hyOas, 2)}%` : '—',
        changeFormatted: `+${Math.round(s.hyOasChg1m * 100)} pb (1m)`,
        zScore: null,
        message: 'Ampliación brusca del diferencial de crédito High Yield.',
        date: lastDate,
      });
    }

    return list;
  }, [data, thresholds]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse"
          />
        ))}
        <div className="h-96 md:col-span-2 lg:col-span-4 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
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
          Reintentar conexión FRED
        </button>
      </div>
    );
  }

  if (!data) return null;
  const s = data.summary;
  const z = data.zScores;

  const kpis = [
    {
      label: 'Liquidez Neta Fed',
      sub: 'WALCL − TGA − ON RRP',
      value: formatBillions(s.netLiquidity),
      delta: `${formatBillions(s.netLiquidityChg1w, true)} (1s)`,
      delta2: `${formatBillions(s.netLiquidityChg4w, true)} (4s)`,
      zScore: z.netLiquidity1w,
      positive: s.netLiquidityChg1w >= 0,
      alert: Math.abs(s.netLiquidityChg1w) >= thresholds.netLiq1wB,
      glossaryKey: 'netLiquidity',
    },
    {
      label: 'Balance de la Fed',
      sub: 'Serie WALCL semanal',
      value: formatBillions(s.walcl),
      delta: `${formatBillions(s.walclChg1w, true)} (1s)`,
      delta2: `${formatBillions(s.walclChg4w, true)} (4s)`,
      zScore: z.walcl1w,
      positive: s.walclChg1w >= 0,
      alert: Math.abs(s.walclChg1w) >= thresholds.walcl1wB,
      glossaryKey: 'walcl',
    },
    {
      label: 'Cuenta del Tesoro (TGA)',
      sub: s.tgaDate ? `Cierre oficial ${formatShortDate(s.tgaDate)}` : 'Tesoro USA',
      value: formatBillions(s.tga),
      delta: `${formatBillions(s.tgaChg1w, true)} (1s)`,
      delta2: `${formatBillions(s.tgaChg4w, true)} (4s)`,
      zScore: z.tga1w,
      positive: s.tgaChg1w <= 0,
      alert: Math.abs(s.tgaChg1w) >= thresholds.tga1wB,
      glossaryKey: 'tga',
    },
    {
      label: 'Reverse Repo (ON RRP)',
      sub: 'Colchón monetario RRPONTSYD',
      value: formatBillions(s.rrp),
      delta: `${formatBillions(s.rrpChg1w, true)} (1s)`,
      delta2: `${formatBillions(s.rrpChg4w, true)} (4s)`,
      zScore: z.rrp1w,
      positive: s.rrpChg1w <= 0,
      alert: s.rrp < 30 || Math.abs(s.rrpChg1w) >= thresholds.rrp1wB,
      glossaryKey: 'rrp',
    },
  ];

  const spreadStress =
    s.sofrIorbSpreadBps !== null
      ? s.sofrIorbSpreadBps >= 6
        ? 'Tensión elevada en repo'
        : s.sofrIorbSpreadBps >= 2
          ? 'Fricción moderada'
          : 'Condiciones holgadas'
      : 'Sin lectura';

  return (
    <div className="flex flex-col gap-6">
      {/* Top 4-col Plumbing KPIs with z-score & threshold alert cue */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className={`bg-white dark:bg-[#11161F] border rounded-xl p-4 flex flex-col gap-2 ${
              k.alert
                ? 'border-amber-400/70 dark:border-amber-500/50'
                : 'border-slate-200 dark:border-[#1E2633]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-slate-600 dark:text-[#9AA7B8]">{k.label}</span>
                <span className="text-[11px] text-slate-400 dark:text-[#667385]">{k.sub}</span>
              </div>
              {k.zScore !== null && (
                <span
                  className={`font-mono tabular-nums text-[11px] whitespace-nowrap ${
                    Math.abs(k.zScore) >= 1.5
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-400 dark:text-[#667385]'
                  }`}
                >
                  {formatSigned(k.zScore, 1)}σ
                </span>
              )}
            </div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
              {k.value}
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
              <span
                className={
                  k.positive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {k.delta}
              </span>
              <span className="text-slate-300 dark:text-[#2D3849]" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500 dark:text-[#8B98AB]">{k.delta2}</span>
            </div>
            <InfoDropdown info={GLOSSARY[k.glossaryKey]} className="pt-1 border-t border-slate-100 dark:border-[#1B2330]" />
          </div>
        ))}
      </div>

      {/* Live Liquidity Shock Alerts Monitor */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Alertas de Cambios Bruscos en Liquidez
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              {activeAlerts.length === 0
                ? 'Todas las tuberías operan dentro de tus umbrales normales.'
                : `${activeAlerts.length} ${activeAlerts.length === 1 ? 'alerta activa' : 'alertas activas'} frente a tus umbrales de sensibilidad`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
              {(['conservador', 'estandar', 'sensible'] as const).map((p) => {
                const match =
                  thresholds.netLiq1wB === PRESETS[p].netLiq1wB &&
                  thresholds.tga1wB === PRESETS[p].tga1wB &&
                  thresholds.sofrSpreadBps === PRESETS[p].sofrSpreadBps;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setThresholds(PRESETS[p])}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                      match
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB]'
                    }`}
                  >
                    {p === 'estandar' ? 'Estándar' : p}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Umbrales
            </button>
          </div>
        </div>

        {showConfig && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100 dark:border-[#1B2330] text-xs">
            {(
              [
                { key: 'netLiq1wB', label: 'Net Liq 1s ($B)' },
                { key: 'tga1wB', label: 'TGA 1s ($B)' },
                { key: 'walcl1wB', label: 'Balance Fed 1s ($B)' },
                { key: 'rrp1wB', label: 'ON RRP 1s ($B)' },
                { key: 'sofrSpreadBps', label: 'SOFR−IORB (pb)' },
                { key: 'hyOasChg1m', label: 'HY OAS 1m (%)' },
              ] as const
            ).map((cfg) => (
              <label key={cfg.key} className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-[#8B98AB]">{cfg.label}</span>
                <input
                  type="number"
                  step={cfg.key === 'hyOasChg1m' ? '0.05' : '1'}
                  min="0"
                  value={thresholds[cfg.key]}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0) {
                      setThresholds((prev) => ({ ...prev, [cfg.key]: v }));
                    }
                  }}
                  className="bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] rounded-md px-2.5 py-1.5 font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </label>
            ))}
          </div>
        )}

        {activeAlerts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 pt-1">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Sin anomalías de drenaje, inyección o tensión repo por encima de tus umbrales actuales.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {activeAlerts.map((al) => (
              <div
                key={al.id}
                className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/70 dark:bg-[#0E131B] p-3.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        al.severity === 'critical'
                          ? 'text-rose-500'
                          : al.severity === 'warning'
                            ? 'text-amber-500'
                            : 'text-blue-500'
                      }`}
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {al.label}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap ${
                      al.direction === 'inyeccion'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : al.direction === 'drenaje'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {al.changeFormatted}
                  </span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
                  Nivel: {al.valueFormatted}
                  {al.zScore !== null ? ` · Desv. ${formatSigned(al.zScore, 1)}σ` : ''}
                  {al.date ? ` · ${formatShortDate(al.date)}` : ''}
                </div>
                <p className="text-xs text-slate-600 dark:text-[#9AA7B8] leading-relaxed">
                  {al.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Chart: Net Liquidity vs S&P 500 */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Liquidez Neta de la Fed frente al S&P 500
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Ecuación real en miles de millones de USD (FRED: WALCL − WTREGEN − RRPONTSYD) vs cierre semanal SPX
            </p>
            <InfoDropdown info={GLOSSARY.netLiquidity} className="mt-1.5" />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(['6m', '1y', '2y'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizon(h)}
                className={`px-3 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  horizon === h
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {h === '6m' ? '6M' : h === '1y' ? '1A' : '2A'}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={netLiqSliced} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(d) => formatShortDate(String(d))}
                stroke={axisColor}
                tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                minTickGap={40}
              />
              <YAxis
                yAxisId="left"
                orientation="left"
                stroke="#3B82F6"
                domain={['auto', 'auto']}
                tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={64}
                tickFormatter={(v) => `$${(Number(v) / 1000).toFixed(2)}T`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#10B981"
                domain={['auto', 'auto']}
                tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={58}
                tickFormatter={(v) => formatNumber(Number(v), 0)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
                labelFormatter={(l) => `Fecha: ${String(l)}`}
                formatter={(value, name) => {
                  const n = Number(value);
                  if (String(name) === 'netLiquidity') return [formatBillions(n), 'Liquidez Neta'];
                  if (String(name) === 'spx') return [formatNumber(n, 1), 'S&P 500'];
                  return [formatNumber(n, 1), String(name)];
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', fontFamily: 'Plus Jakarta Sans' }}
                formatter={(value) => (value === 'netLiquidity' ? 'Liquidez Neta Fed ($T)' : 'S&P 500 (eje der.)')}
              />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="netLiquidity"
                stroke="#3B82F6"
                strokeWidth={2}
                fill="#3B82F6"
                fillOpacity={0.12}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="spx"
                stroke="#10B981"
                strokeWidth={1.75}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* NEW: Weekly Liquidity Flow Impulse Attribution */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Atribución de Flujo Semanal: ¿Qué Tubería Inyectó o Drenó?
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
            Impacto semanal directo en miles de millones de USD (positivo = inyección al sistema · negativo = drenaje)
          </p>
          <InfoDropdown info={GLOSSARY.weeklyFlows} className="mt-1.5" />
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.weeklyFlows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(d) => formatShortDate(String(d))}
                stroke={axisColor}
                tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                minTickGap={34}
              />
              <YAxis
                stroke={axisColor}
                tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={56}
                tickFormatter={(v) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}B`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
                formatter={(v, name) => {
                  const labels: Record<string, string> = {
                    deltaWalcl: 'Δ Balance Fed',
                    tgaImpact: '−Δ TGA',
                    rrpImpact: '−Δ ON RRP',
                    deltaNet: 'Δ Liquidez Neta',
                  };
                  return [formatBillions(Number(v), true), labels[String(name)] ?? String(name)];
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px' }}
                formatter={(v) =>
                  v === 'deltaWalcl'
                    ? 'Δ Balance Fed'
                    : v === 'tgaImpact'
                      ? '−Δ TGA'
                      : v === 'rrpImpact'
                        ? '−Δ ON RRP'
                        : 'Δ Liquidez Neta'
                }
              />
              <ReferenceLine y={0} stroke={axisColor} strokeWidth={1} />
              <Bar dataKey="deltaWalcl" stackId="a" fill="#3B82F6" fillOpacity={0.8} isAnimationActive={false} />
              <Bar dataKey="tgaImpact" stackId="a" fill="#F59E0B" fillOpacity={0.8} isAnimationActive={false} />
              <Bar dataKey="rrpImpact" stackId="a" fill="#8B5CF6" fillOpacity={0.8} isAnimationActive={false} />
              <Line
                type="monotone"
                dataKey="deltaNet"
                stroke={darkMode ? '#F8FAFC' : '#0F172A'}
                strokeWidth={1.75}
                dot={{ r: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Row: Yield Curve + Overnight Funding Corridor */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Curva de Tipos del Tesoro USA
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Comparativa temporal: actual frente a hace 1 mes, 3 meses y 1 año
              </p>
              <InfoDropdown info={GLOSSARY.yieldCurve} className="mt-1.5" />
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-slate-600 dark:text-[#9AA7B8]">
                10A−2A:{' '}
                <strong
                  className={
                    (s.t10y2y ?? 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {formatSigned(s.t10y2y, 2, '%')}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-[#2D3849]" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 dark:text-[#9AA7B8]">
                10A−3M:{' '}
                <strong
                  className={
                    (s.t10y3m ?? 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {formatSigned(s.t10y3m, 2, '%')}
                </strong>
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.yieldCurve} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="tenor"
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v, name) => {
                    const labels: Record<string, string> = {
                      current: 'Actual',
                      prev1m: 'Hace 1M',
                      prev3m: 'Hace 3M',
                      prev1y: 'Hace 1A',
                    };
                    return [`${Number(v).toFixed(2)}%`, labels[String(name)] ?? String(name)];
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px' }}
                  formatter={(v) =>
                    v === 'current'
                      ? 'Actual'
                      : v === 'prev1m'
                        ? 'Hace 1M'
                        : v === 'prev3m'
                          ? 'Hace 3M'
                          : 'Hace 1A'
                  }
                />
                <Line type="monotone" dataKey="current" stroke="#3B82F6" strokeWidth={2.5} dot={{ r: 3.5, fill: '#3B82F6' }} isAnimationActive={false} />
                <Line type="monotone" dataKey="prev1m" stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="prev3m" stroke="#8B5CF6" strokeWidth={1.25} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="prev1y" stroke={axisColor} strokeWidth={1.25} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-[#1B2330] text-xs">
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">Tipo real TIPS 10A</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {s.dfii10 !== null ? `${formatNumber(s.dfii10, 2)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">Breakeven inflación 10A</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {s.t10yie !== null ? `${formatNumber(s.t10yie, 2)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">Masa monetaria M2 (YoY)</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {s.m2YoY !== null ? formatSigned(s.m2YoY, 2, '%') : '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Corredor de Financiación Overnight
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                SOFR frente a EFFR e IORB — termómetro diario de reservas bancarias
              </p>
              <InfoDropdown info={GLOSSARY.fundingCorridor} className="mt-1.5" />
            </div>
            <div className="text-right">
              <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                SOFR − IORB:{' '}
                <span
                  className={
                    (s.sofrIorbSpreadBps ?? 0) >= 6
                      ? 'text-rose-600 dark:text-rose-400'
                      : (s.sofrIorbSpreadBps ?? 0) >= 2
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {s.sofrIorbSpreadBps !== null ? `${s.sofrIorbSpreadBps > 0 ? '+' : ''}${s.sofrIorbSpreadBps} pb` : '—'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">{spreadStress}</div>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.fundingHistory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatShortDate(String(d))}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={34}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v) => `${Number(v).toFixed(2)}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v, name) => [`${Number(v).toFixed(2)}%`, String(name).toUpperCase()]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="sofr" name="SOFR" stroke="#F59E0B" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="effr" name="EFFR" stroke="#10B981" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="iorb" name="IORB" stroke="#3B82F6" strokeWidth={1.6} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-[#1B2330] text-xs">
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">SOFR actual</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                {s.sofr !== null ? `${formatNumber(s.sofr, 2)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">EFFR actual</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {s.effr !== null ? `${formatNumber(s.effr, 2)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#8B98AB]">IORB techo</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                {s.iorb !== null ? `${formatNumber(s.iorb, 2)}%` : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Credit Stress + TGA vs RRP */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Crédito High Yield (HY OAS) y NFCI
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Spread ICE BofA High Yield (%) e índice de condiciones financieras Chicago Fed
              </p>
              <InfoDropdown info={GLOSSARY.hyOas} className="mt-1.5" />
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-slate-900 dark:text-slate-100 font-semibold">
                {s.hyOas !== null ? `${formatNumber(s.hyOas, 2)}%` : '—'}
              </span>
              {s.hyOasChg1m !== null && (
                <span
                  className={
                    s.hyOasChg1m <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {formatSigned(s.hyOasChg1m, 2)} (1m)
                </span>
              )}
              <span className="text-slate-300 dark:text-[#2D3849]" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 dark:text-[#9AA7B8]">
                NFCI: {s.nfci !== null ? formatSigned(s.nfci, 2) : '—'}
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.creditHistory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatShortDate(String(d))}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={38}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v, name) => [
                    name === 'hyOas' ? `${Number(v).toFixed(2)}%` : formatSigned(Number(v), 2),
                    name === 'hyOas' ? 'HY OAS' : 'NFCI',
                  ]}
                />
                <Area type="monotone" dataKey="hyOas" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={1.75} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Drenajes de Liquidez: TGA frente a ON RRP
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Evolución de los dos principales sumideros de reservas en miles de millones de USD
            </p>
            <InfoDropdown info={GLOSSARY.tga} className="mt-1.5" />
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={netLiqSliced} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatShortDate(String(d))}
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={38}
                />
                <YAxis
                  stroke={axisColor}
                  tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  width={54}
                  tickFormatter={(v) => `$${Number(v).toFixed(0)}B`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                  formatter={(v, name) => [formatBillions(Number(v)), name === 'tga' ? 'TGA Tesoro' : 'ON RRP']}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} formatter={(v) => (v === 'tga' ? 'TGA Tesoro' : 'ON RRP')} />
                <Area type="monotone" dataKey="tga" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.14} strokeWidth={1.75} isAnimationActive={false} />
                <Area type="monotone" dataKey="rrp" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.14} strokeWidth={1.75} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {data.errors.length > 0 && (
        <div className="text-xs text-slate-500 dark:text-[#6D7A8C] font-mono">
          Nota: algunas series secundarias no respondieron temporalmente ({data.errors.slice(0, 3).join(' · ')}).
        </div>
      )}
    </div>
  );
}
