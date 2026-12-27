import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Circle,
  LineChart,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  DarkPoolSnapshot,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  OptionsFlowSnapshot,
} from '../types/terminal';
import {
  buildAllScenarios,
  type ScenarioDirection,
  type ScenarioHorizon,
  type TradingScenario,
} from '../lib/scenarios';
import { formatNumber } from '../lib/format';
import { AssetChartPanel } from './AssetChartPanel';

interface ScenariosViewProps {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  darkPool: DarkPoolSnapshot | null;
  moneyFlow: MoneyFlowSnapshot | null;
  radar: GlobalRadarSnapshot | null;
  calendar: CalendarEvent[];
  loading: boolean;
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
}

function directionMeta(dir: ScenarioDirection) {
  if (dir === 'LARGO') {
    return {
      label: 'Largo',
      textCls: 'text-emerald-600 dark:text-emerald-400',
      icon: <ArrowUp className="w-3.5 h-3.5 shrink-0" />,
    };
  }
  if (dir === 'CORTO') {
    return {
      label: 'Corto',
      textCls: 'text-rose-600 dark:text-rose-400',
      icon: <ArrowDown className="w-3.5 h-3.5 shrink-0" />,
    };
  }
  if (dir === 'PAR') {
    return {
      label: 'Par L/C',
      textCls: 'text-blue-600 dark:text-blue-400',
      icon: <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />,
    };
  }
  return {
    label: 'Rango',
    textCls: 'text-amber-600 dark:text-amber-400',
    icon: <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />,
  };
}

function PriceMapBar({ scenario }: { scenario: TradingScenario }) {
  const { currentPrice, invalidation, target1, target2, priceDecimals, priceUnit } = scenario;
  if (currentPrice === null || invalidation === null || target2 === null) {
    return (
      <div className="py-2.5 border-y border-slate-100 dark:border-[#1B2330] text-[11px] text-slate-500 dark:text-[#8B98AB] leading-snug">
        <span className="font-medium text-slate-700 dark:text-slate-300">Entrada / estructura: </span>
        {scenario.entryZone}
      </div>
    );
  }

  const minVal = Math.min(invalidation, currentPrice, target1 ?? currentPrice, target2);
  const maxVal = Math.max(invalidation, currentPrice, target1 ?? currentPrice, target2);
  const span = maxVal - minVal || 1;
  const pct = (v: number) => Math.max(2, Math.min(98, ((v - minVal) / span) * 100));

  const stopX = pct(invalidation);
  const curX = pct(currentPrice);
  const t2X = pct(target2);
  const riskLeft = Math.min(stopX, curX);
  const riskWidth = Math.abs(curX - stopX);
  const rewardLeft = Math.min(curX, t2X);
  const rewardWidth = Math.abs(t2X - curX);

  const fmt = (v: number) => `${priceUnit}${formatNumber(v, priceDecimals)}`;

  return (
    <div className="py-2.5 border-y border-slate-100 dark:border-[#1B2330] flex flex-col gap-2">
      <div className="relative h-2 rounded-full bg-slate-100 dark:bg-[#1A2230] overflow-visible">
        <div
          className="absolute top-0 bottom-0 rounded-full bg-rose-500/45 dark:bg-rose-500/40"
          style={{ left: `${riskLeft}%`, width: `${riskWidth}%` }}
        />
        <div
          className="absolute top-0 bottom-0 rounded-full bg-emerald-500/55 dark:bg-emerald-500/50"
          style={{ left: `${rewardLeft}%`, width: `${rewardWidth}%` }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-slate-900 dark:bg-white border-2 border-white dark:border-[#11161F]"
          style={{ left: `${curX}%` }}
          title={`Precio actual: ${fmt(currentPrice)}`}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 text-[10.5px] font-mono tabular-nums">
        <div className="text-left">
          <div className="font-sans text-[10px] text-slate-400 dark:text-[#667385]">Invalidación</div>
          <div className="font-semibold text-rose-600 dark:text-rose-400">{fmt(invalidation)}</div>
        </div>
        <div className="text-center">
          <div className="font-sans text-[10px] text-slate-400 dark:text-[#667385]">Actual / Obj. 1</div>
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            {target1 !== null ? fmt(target1) : fmt(currentPrice)}
          </div>
        </div>
        <div className="text-right">
          <div className="font-sans text-[10px] text-slate-400 dark:text-[#667385]">Objetivo 2</div>
          <div className="font-semibold text-emerald-600 dark:text-emerald-400">{fmt(target2)}</div>
        </div>
      </div>
    </div>
  );
}

function ScenarioCard({
  scenario,
  isChartActive,
  onShowChart,
  onJumpToOptions,
}: {
  scenario: TradingScenario;
  isChartActive: boolean;
  onShowChart: (sym: string, label: string, decimals: number, unit: string) => void;
  onJumpToOptions: (ticker: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const dir = directionMeta(scenario.direction);

  const barColor =
    scenario.confluencePct >= 75
      ? 'bg-emerald-500'
      : scenario.confluencePct >= 50
        ? 'bg-amber-500'
        : 'bg-slate-400';

  const confTextColor =
    scenario.confluencePct >= 75
      ? 'text-emerald-600 dark:text-emerald-400'
      : scenario.confluencePct >= 50
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-slate-600 dark:text-[#8B98AB]';

  return (
    <article
      className={`bg-white dark:bg-[#11161F] border rounded-xl p-5 flex flex-col gap-3.5 transition-colors ${
        isChartActive
          ? 'border-blue-500/80 ring-1 ring-blue-500/25'
          : 'border-slate-200 dark:border-[#1E2633] hover:border-slate-300 dark:hover:border-[#2C394E]'
      }`}
    >
      {/* Top kicker line (zero static pills) */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-500 dark:text-[#8B98AB] min-w-0 truncate">
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            #{scenario.rank}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{scenario.setupType}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums whitespace-nowrap">R:R {scenario.rrRatio}</span>
        </div>
        <div className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${dir.textCls}`}>
          {dir.icon}
          {dir.label}
        </div>
      </div>

      {/* Title & live price */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 leading-snug">
            {scenario.title}
          </h3>
          <div className="text-[11px] font-mono text-slate-500 dark:text-[#8B98AB] mt-0.5 truncate">
            {scenario.drivers.join(' · ')}
          </div>
        </div>
        {scenario.currentPrice !== null && (
          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {scenario.priceUnit}
              {formatNumber(scenario.currentPrice, scenario.priceDecimals)}
            </div>
            <div className="text-[10px] font-sans text-slate-400 dark:text-[#667385]">actual</div>
          </div>
        )}
      </div>

      {/* Confluence Progress Bar */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-500 dark:text-[#8B98AB]">Confluencia en vivo</span>
          <span className={`font-mono tabular-nums font-semibold ${confTextColor}`}>
            {scenario.confluencePct}% ({scenario.checksMet}/{scenario.checksTotal} señales)
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#1A2230] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-200 ${barColor}`}
            style={{ width: `${scenario.confluencePct}%` }}
          />
        </div>
      </div>

      {/* Price Map Visualizer */}
      <PriceMapBar scenario={scenario} />

      {/* Thesis */}
      <p className="text-xs text-slate-600 dark:text-[#A3B0C2] leading-relaxed">{scenario.thesis}</p>

      {/* Outcome Split: What happens if it works vs fails */}
      <div className="grid grid-cols-1 gap-1.5 text-[11px] leading-snug">
        <div className="flex items-start gap-2">
          <span className="font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
            Si cumple:
          </span>
          <span className="text-slate-700 dark:text-slate-300">{scenario.ifWorks}</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
            Si falla:
          </span>
          <span className="text-slate-700 dark:text-slate-300">{scenario.ifFails}</span>
        </div>
      </div>

      {/* Expandable Confluence Checklist */}
      <div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-[#8B98AB] hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          aria-expanded={expanded}
        >
          <span>
            {expanded
              ? 'Ocultar señales verificadas'
              : `Ver ${scenario.checksTotal} señales y riesgo de evento`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>

        {expanded && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1B2330] flex flex-col gap-2 text-[11px]">
            <div className="text-slate-500 dark:text-[#8B98AB]">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Entrada ideal: </span>
              {scenario.entryZone}
            </div>
            <div className="flex flex-col gap-1.5">
              {scenario.checks.map((ch) => (
                <div key={ch.label} className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-1.5 min-w-0">
                    {ch.met ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-slate-300 dark:text-[#3A465A] shrink-0 mt-0.5" />
                    )}
                    <span
                      className={
                        ch.met
                          ? 'text-slate-800 dark:text-slate-200'
                          : 'text-slate-400 dark:text-[#667385]'
                      }
                    >
                      {ch.label}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[10.5px] text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap shrink-0">
                    {ch.value}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-[10.5px] text-amber-700 dark:text-amber-400 pt-1 border-t border-slate-100 dark:border-[#1B2330]">
              Riesgo / catalizador: {scenario.catalystRisk}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="mt-auto pt-3 border-t border-slate-100 dark:border-[#1B2330] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            onShowChart(scenario.chartSymbol, scenario.symbol, scenario.priceDecimals, scenario.priceUnit)
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            isChartActive
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 dark:bg-[#171E2A] text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#222C3D]'
          }`}
        >
          <LineChart className="w-3.5 h-3.5" />
          {isChartActive ? 'Viendo gráfico' : 'Ver gráfico'}
        </button>

        {scenario.optionsTicker && (
          <button
            type="button"
            onClick={() => onJumpToOptions(scenario.optionsTicker!)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap"
          >
            Opciones {scenario.optionsTicker}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </article>
  );
}

const HORIZON_META: Record<
  ScenarioHorizon,
  { index: string; title: string; subtitle: string }
> = {
  intradia: {
    index: '01',
    title: 'Escenarios Intradía',
    subtitle: 'Próximas horas · GEX SPY, volumen relativo, POC FINRA y flujo comprador/vendedor de sesión',
  },
  semanal: {
    index: '02',
    title: 'Escenarios Semanales',
    subtitle: '3–7 días · Rotación sectorial 5D, liquidez neta semanal, spreads y riesgo de calendario',
  },
  swing: {
    index: '03',
    title: 'Escenarios Swing',
    subtitle: '2–8 semanas · Acumulación CMF 20D, ciclo de liquidez 4s y divergencia del Radar Global',
  },
};

export function ScenariosView({
  quotes,
  liquidity,
  spyOptions,
  darkPool,
  moneyFlow,
  radar,
  calendar,
  loading,
  darkMode,
  onJumpToOptions,
}: ScenariosViewProps) {
  const [horizonFilter, setHorizonFilter] = useState<'all' | ScenarioHorizon>('all');
  const [focusedChart, setFocusedChart] = useState<{
    symbol: string;
    label: string;
    decimals: number;
    unit: string;
  } | null>(null);

  const all = useMemo(
    () =>
      buildAllScenarios({
        quotes,
        liquidity,
        spyOptions,
        darkPool,
        moneyFlow,
        radar,
        calendar,
      }),
    [quotes, liquidity, spyOptions, darkPool, moneyFlow, radar, calendar]
  );

  const totalCount = all.intradia.length + all.semanal.length + all.swing.length;
  const topPicks: Array<{ horizon: ScenarioHorizon; label: string; item: TradingScenario | null }> = [
    { horizon: 'intradia', label: 'Mejor Intradía', item: all.intradia[0] ?? null },
    { horizon: 'semanal', label: 'Mejor Semanal', item: all.semanal[0] ?? null },
    { horizon: 'swing', label: 'Mejor Swing', item: all.swing[0] ?? null },
  ];

  const handleToggleChart = (symbol: string, label: string, decimals: number, unit: string) => {
    setFocusedChart((prev) =>
      prev?.symbol === symbol ? null : { symbol, label, decimals, unit }
    );
  };

  if (loading && totalCount === 0) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-72 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse"
          />
        ))}
      </div>
    );
  }

  const visibleHorizons: ScenarioHorizon[] =
    horizonFilter === 'all' ? ['intradia', 'semanal', 'swing'] : [horizonFilter];

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Horizon Segmented Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Escenarios Operativos por Horizonte
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
            3 intradía, 3 semanales y 3 swing ordenados por número de confluencias reales en vivo · solo informativo, no es asesoramiento financiero
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#171E2A]">
          {(
            [
              { id: 'all', label: `Todos (${totalCount})` },
              { id: 'intradia', label: `Intradía (${all.intradia.length})` },
              { id: 'semanal', label: `Semanal (${all.semanal.length})` },
              { id: 'swing', label: `Swing (${all.swing.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHorizonFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                horizonFilter === tab.id
                  ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Top-1 Pick Strip (3 seconds to read the #1 setup of each horizon) */}
      {horizonFilter === 'all' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topPicks.map(({ horizon, label, item }) => {
            if (!item) return null;
            const d = directionMeta(item.direction);
            return (
              <button
                key={horizon}
                type="button"
                onClick={() => setHorizonFilter(horizon)}
                className="text-left bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] hover:border-blue-500/50 rounded-xl p-4 transition-colors flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-[#8B98AB] font-medium">{label}</span>
                  <span className={`inline-flex items-center gap-0.5 font-semibold ${d.textCls}`}>
                    {d.icon}
                    {d.label}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono font-bold text-base text-slate-900 dark:text-slate-50 truncate">
                    {item.symbol}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {item.confluencePct}% ({item.checksMet}/{item.checksTotal})
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] truncate">
                  {item.setupType} · R:R {item.rrRatio}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Focal Chart Drawer (replaces needing a separate Markets tab) */}
      {focusedChart && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-medium text-slate-600 dark:text-[#9AA7B8]">
              Gráfico en vivo: <strong className="font-mono text-slate-900 dark:text-slate-100">{focusedChart.label}</strong>
            </span>
            <button
              type="button"
              onClick={() => setFocusedChart(null)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
              Cerrar gráfico
            </button>
          </div>
          <AssetChartPanel
            symbol={focusedChart.symbol}
            label={focusedChart.label}
            decimals={focusedChart.decimals}
            unit={focusedChart.unit}
            darkMode={darkMode}
            onJumpToOptions={onJumpToOptions}
            height={320}
          />
        </div>
      )}

      {/* Empty State */}
      {totalCount === 0 && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center text-sm text-slate-500 dark:text-[#8B98AB]">
          Sincronizando cotizaciones, liquidez, opciones y flujo sectorial para calcular los escenarios...
        </div>
      )}

      {/* Grouped Horizon Sections */}
      {visibleHorizons.map((h) => {
        const list = all[h];
        if (list.length === 0) return null;
        const meta = HORIZON_META[h];
        return (
          <section key={h} className="flex flex-col gap-3">
            <div className="border-b border-slate-200 dark:border-[#1E2633] pb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {meta.index}. {meta.title}
              </h3>
              <span className="text-xs text-slate-500 dark:text-[#8B98AB]">{meta.subtitle}</span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-stretch">
              {list.map((sc) => (
                <ScenarioCard
                  key={sc.id}
                  scenario={sc}
                  isChartActive={focusedChart?.symbol === sc.chartSymbol}
                  onShowChart={handleToggleChart}
                  onJumpToOptions={onJumpToOptions}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
