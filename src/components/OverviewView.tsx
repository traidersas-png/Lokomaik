import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ExternalLink,
} from 'lucide-react';
import type {
  CalendarEvent,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  NewsItem,
  OptionsFlowSnapshot,
  ViewId,
} from '../types/terminal';
import {
  formatBillions,
  formatCountdown,
  formatNumber,
  formatRelativeTime,
  formatSigned,
} from '../lib/format';
import { AssetChartPanel } from './AssetChartPanel';
import { AssetHoverTip } from './AssetHoverTip';
import { Sparkline } from './Sparkline';
import { GLOSSARY, explainCalendarEvent } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';

interface OverviewViewProps {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  moneyFlow?: MoneyFlowSnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  calendar: CalendarEvent[];
  news: NewsItem[];
  selectedSymbol: string;
  onSelectSymbol: (sym: string) => void;
  onNavigate: (view: ViewId, subTab?: string) => void;
  onJumpToOptions: (ticker: string) => void;
  darkMode: boolean;
}

const QUICK_SYMBOLS = ['^GSPC', '^NDX', 'DX-Y.NYB', '^TNX', 'HYG', 'GC=F', 'CL=F', 'BTC-USD'];

const PULSE_GROUPS: Array<{ title: string; symbols: string[] }> = [
  { title: 'Índices', symbols: ['^GSPC', '^NDX', '^RUT', '^STOXX50E', 'ES=F', 'NQ=F'] },
  { title: 'Bonos y Volatilidad', symbols: ['TLT', 'HYG', '^TNX', '^VIX'] },
  { title: 'Divisas', symbols: ['DX-Y.NYB', 'EURUSD=X', 'USDJPY=X'] },
  { title: 'Materias y Cripto', symbols: ['GC=F', 'CL=F', 'HG=F', 'BTC-USD', 'ETH-USD'] },
];

function RangeBar({
  ratio,
  tone,
  leftLabel,
  rightLabel,
}: {
  ratio: number; // 0..1
  tone: 'pos' | 'neg' | 'warn' | 'neutral';
  leftLabel: string;
  rightLabel: string;
}) {
  const pct = Math.max(4, Math.min(96, ratio * 100));
  const dotCls =
    tone === 'pos'
      ? 'bg-emerald-500 ring-emerald-500/25'
      : tone === 'neg'
        ? 'bg-rose-500 ring-rose-500/25'
        : tone === 'warn'
          ? 'bg-amber-500 ring-amber-500/25'
          : 'bg-slate-400 ring-slate-400/25';

  return (
    <div className="mt-1.5">
      <div className="relative h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-[#1E2736] overflow-visible">
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full ring-4 ${dotCls}`}
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-400 dark:text-[#6C7A8D] mt-1">
        <span>{leftLabel}</span>
        <span>{rightLabel}</span>
      </div>
    </div>
  );
}

export function OverviewView({
  quotes,
  liquidity,
  moneyFlow,
  spyOptions,
  calendar,
  news,
  selectedSymbol,
  onSelectSymbol,
  onNavigate,
  onJumpToOptions,
  darkMode,
}: OverviewViewProps) {
  const [feedTab, setFeedTab] = useState<'news' | 'calendar'>('news');
  const chartSectionRef = useRef<HTMLDivElement | null>(null);

  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const spx = bySymbol.get('^GSPC');
  const vix = bySymbol.get('^VIX');
  const us10y = bySymbol.get('^TNX');
  const dxy = bySymbol.get('DX-Y.NYB');
  const activeQuote = bySymbol.get(selectedSymbol);

  const upcomingHigh = calendar
    .filter((e) => Date.parse(e.date) >= Date.now() - 3600_000 && (e.impact === 'High' || e.impact === 'Medium'))
    .slice(0, 6);
  const headlineItems = news.slice(0, 6);

  const sortedFlow = moneyFlow?.sectors
    ? [...moneyFlow.sectors].sort((a, b) => b.rsVsSpy5d - a.rsVsSpy5d)
    : [];
  const topFlowIn = sortedFlow[0] ?? null;
  const topFlowOut = sortedFlow.length > 1 ? sortedFlow[sortedFlow.length - 1] : null;

  // Objective signal tally (no invented composite score!)
  const liqExpansive = liquidity ? liquidity.summary.netLiquidityChg4w >= 0 : null;
  const curvePos =
    liquidity?.summary.t10y2y !== null && liquidity?.summary.t10y2y !== undefined
      ? liquidity.summary.t10y2y >= 0
      : null;
  const creditCalm =
    liquidity?.summary.hyOas !== null && liquidity?.summary.hyOas !== undefined
      ? liquidity.summary.hyOas < 3.8
      : null;
  const gammaPos = spyOptions ? spyOptions.summary.netGexTotalM >= 0 : null;
  const vixCalm = vix && vix.price > 0 ? vix.price < 20 : null;
  const dxyHelpful = dxy && dxy.price > 0 ? dxy.changePercent <= 0.1 : null;

  const liveChecks = [liqExpansive, curvePos, creditCalm, gammaPos, vixCalm, dxyHelpful].filter(
    (v): v is boolean => v !== null
  );
  const greenCount = liveChecks.filter(Boolean).length;
  const totalChecks = liveChecks.length;
  const regimeRatio = totalChecks > 0 ? greenCount / totalChecks : 0.5;

  const regimeHeadline =
    totalChecks === 0
      ? 'Sincronizando señales de mercado...'
      : regimeRatio >= 0.67
        ? 'Entorno favorable para riesgo'
        : regimeRatio <= 0.34
          ? 'Entorno defensivo / cautela'
          : 'Mercado mixto y selectivo';

  const regimeSub =
    totalChecks === 0
      ? 'Consultando liquidez Fed, flujo sectorial, opciones SPY y volatilidad.'
      : regimeRatio >= 0.67
        ? 'La mayoría de filtros acompañan subidas en bolsa, crecimiento y activos cíclicos.'
        : regimeRatio <= 0.34
          ? 'Predomina la presión macro o defensiva; priorizar gestión de riesgo y coberturas.'
          : 'Señales divididas: conviene operar rotación sectorial y respetar rangos clave.';

  const regimeTone =
    totalChecks === 0
      ? 'neutral'
      : regimeRatio >= 0.67
        ? 'pos'
        : regimeRatio <= 0.34
          ? 'neg'
          : 'warn';

  // SPY Wall visual range calculation
  const spySpot = spyOptions?.spotPrice ?? 0;
  const spyPW = spyOptions?.summary.putWall ?? null;
  const spyCW = spyOptions?.summary.callWall ?? null;
  const spyFlip = spyOptions?.summary.gammaFlip ?? null;
  const wallSpan = spyPW !== null && spyCW !== null && spyCW > spyPW ? spyCW - spyPW : 0;
  const spotWallPct = wallSpan > 0 ? Math.max(2, Math.min(98, ((spySpot - spyPW!) / wallSpan) * 100)) : 50;
  const flipWallPct =
    wallSpan > 0 && spyFlip !== null ? Math.max(2, Math.min(98, ((spyFlip - spyPW!) / wallSpan) * 100)) : null;

  // Thermometer meters
  const thermometerItems = [
    {
      label: 'Liquidez Neta (4s)',
      value: liquidity ? formatBillions(liquidity.summary.netLiquidityChg4w, true) : '—',
      reading: !liquidity ? 'Cargando' : liquidity.summary.netLiquidityChg4w >= 0 ? 'Expansiva' : 'Contractiva',
      tone: (!liquidity ? 'neutral' : liquidity.summary.netLiquidityChg4w >= 0 ? 'pos' : 'neg') as
        | 'pos'
        | 'neg'
        | 'warn'
        | 'neutral',
      ratio: liquidity ? (liquidity.summary.netLiquidityChg4w + 180) / 360 : 0.5,
      left: '−180B',
      right: '+180B',
      gKey: 'netLiquidity' as const,
    },
    {
      label: 'Curva 10A − 2A',
      value:
        liquidity?.summary.t10y2y !== null && liquidity?.summary.t10y2y !== undefined
          ? formatSigned(liquidity.summary.t10y2y, 2, '%')
          : '—',
      reading:
        liquidity?.summary.t10y2y === null || liquidity?.summary.t10y2y === undefined
          ? 'Cargando'
          : liquidity.summary.t10y2y >= 0
            ? 'Normal'
            : 'Invertida',
      tone: (
        liquidity?.summary.t10y2y === null || liquidity?.summary.t10y2y === undefined
          ? 'neutral'
          : liquidity.summary.t10y2y >= 0
            ? 'pos'
            : 'neg'
      ) as 'pos' | 'neg' | 'warn' | 'neutral',
      ratio:
        liquidity?.summary.t10y2y !== null && liquidity?.summary.t10y2y !== undefined
          ? (liquidity.summary.t10y2y + 1) / 2.2
          : 0.5,
      left: '−1,0%',
      right: '+1,2%',
      gKey: 'yieldCurve' as const,
    },
    {
      label: 'Spread Crédito HY',
      value:
        liquidity?.summary.hyOas !== null && liquidity?.summary.hyOas !== undefined
          ? `${formatNumber(liquidity.summary.hyOas, 2)}%`
          : '—',
      reading:
        liquidity?.summary.hyOas === null || liquidity?.summary.hyOas === undefined
          ? 'Cargando'
          : liquidity.summary.hyOas < 3.5
            ? 'Calma'
            : liquidity.summary.hyOas < 4.5
              ? 'Alerta'
              : 'Estrés',
      tone: (
        liquidity?.summary.hyOas === null || liquidity?.summary.hyOas === undefined
          ? 'neutral'
          : liquidity.summary.hyOas < 3.5
            ? 'pos'
            : liquidity.summary.hyOas < 4.5
              ? 'warn'
              : 'neg'
      ) as 'pos' | 'neg' | 'warn' | 'neutral',
      ratio:
        liquidity?.summary.hyOas !== null && liquidity?.summary.hyOas !== undefined
          ? (liquidity.summary.hyOas - 2.2) / 3.8
          : 0.5,
      left: '2,2% sano',
      right: '6,0% estrés',
      gKey: 'hyOas' as const,
    },
    {
      label: 'SOFR − IORB',
      value:
        liquidity?.summary.sofrIorbSpreadBps !== null && liquidity?.summary.sofrIorbSpreadBps !== undefined
          ? `${liquidity.summary.sofrIorbSpreadBps > 0 ? '+' : ''}${liquidity.summary.sofrIorbSpreadBps} pb`
          : '—',
      reading:
        liquidity?.summary.sofrIorbSpreadBps === null || liquidity?.summary.sofrIorbSpreadBps === undefined
          ? 'Cargando'
          : liquidity.summary.sofrIorbSpreadBps <= 3
            ? 'Sin fricción'
            : 'Tensión repo',
      tone: (
        liquidity?.summary.sofrIorbSpreadBps === null || liquidity?.summary.sofrIorbSpreadBps === undefined
          ? 'neutral'
          : liquidity.summary.sofrIorbSpreadBps <= 3
            ? 'pos'
            : 'neg'
      ) as 'pos' | 'neg' | 'warn' | 'neutral',
      ratio:
        liquidity?.summary.sofrIorbSpreadBps !== null && liquidity?.summary.sofrIorbSpreadBps !== undefined
          ? (liquidity.summary.sofrIorbSpreadBps + 10) / 25
          : 0.5,
      left: '−10 pb',
      right: '+15 pb',
      gKey: 'fundingCorridor' as const,
    },
    {
      label: 'Régimen VIX',
      value: vix && vix.price > 0 ? formatNumber(vix.price, 2) : '—',
      reading: !vix || vix.price <= 0 ? 'Cargando' : vix.price < 18 ? 'Baja' : vix.price < 25 ? 'Media' : 'Alta',
      tone: (!vix || vix.price <= 0 ? 'neutral' : vix.price < 18 ? 'pos' : vix.price < 25 ? 'warn' : 'neg') as
        | 'pos'
        | 'neg'
        | 'warn'
        | 'neutral',
      ratio: vix && vix.price > 0 ? (vix.price - 10) / 25 : 0.4,
      left: '10 calma',
      right: '35 pánico',
      gKey: null,
    },
  ];

  const handleTilePick = (sym: string) => {
    onSelectSymbol(sym);
    chartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 1. HERO: Unified Market Traffic Light + 4 Key Anchors */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Left: Visual Semáforo de Mercado */}
          <div className="flex flex-col gap-2 min-w-0 max-w-xl">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8B98AB]">
              <span>Pulso general de hoy</span>
              {totalChecks > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {greenCount}/{totalChecks} filtros a favor
                  </span>
                </>
              )}
            </div>
            <h2
              className={`text-xl sm:text-2xl font-bold tracking-tight text-balance ${
                regimeTone === 'pos'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : regimeTone === 'neg'
                    ? 'text-rose-600 dark:text-rose-400'
                    : regimeTone === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {regimeHeadline}
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-[#9AA7B8] leading-relaxed">
              {regimeSub}
            </p>

            {/* Clean Visual Spectrum Bar */}
            <div className="mt-1 max-w-sm">
              <div className="relative h-2.5 w-full rounded-full overflow-hidden flex">
                <div className="flex-1 bg-rose-500/75" />
                <div className="flex-1 bg-amber-400/80" />
                <div className="flex-1 bg-emerald-500/80" />
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white dark:bg-[#0D1118] border-2 border-slate-900 dark:border-white shadow"
                  style={{ left: `${Math.max(5, Math.min(95, regimeRatio * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 dark:text-[#738196] mt-1">
                <span>Defensivo</span>
                <span>Selectivo</span>
                <span>Riesgo a favor</span>
              </div>
            </div>
          </div>

          {/* Right: 4 Consolidated Anchor KPIs (Zero Duplicate Strip!) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:min-w-[540px]">
            <button
              type="button"
              onClick={() => handleTilePick('^GSPC')}
              className="text-left rounded-xl bg-slate-50/90 dark:bg-[#151C28] border border-slate-200/80 dark:border-[#20293A] hover:border-blue-500/60 p-3.5 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] flex items-center justify-between">
                <span>S&P 500</span>
                <Sparkline
                  data={spx?.sparkline ?? []}
                  positive={(spx?.changePercent ?? 0) >= 0}
                  width={42}
                  height={16}
                />
              </div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50 leading-none">
                  {spx && spx.price > 0 ? formatNumber(spx.price, 0) : '—'}
                </div>
                <div
                  className={`font-mono tabular-nums text-[11px] font-semibold mt-1 ${
                    (spx?.changePercent ?? 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {spx ? formatSigned(spx.changePercent, 2, '%') : '—'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('liquidez')}
              className="text-left rounded-xl bg-slate-50/90 dark:bg-[#151C28] border border-slate-200/80 dark:border-[#20293A] hover:border-blue-500/60 p-3.5 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Liquidez Fed</div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50 leading-none">
                  {liquidity ? formatBillions(liquidity.summary.netLiquidity) : '—'}
                </div>
                <div
                  className={`font-mono tabular-nums text-[11px] font-semibold mt-1 ${
                    (liquidity?.summary.netLiquidityChg4w ?? 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {liquidity ? `${formatBillions(liquidity.summary.netLiquidityChg4w, true)} · 4s` : '—'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleTilePick('^TNX')}
              className="text-left rounded-xl bg-slate-50/90 dark:bg-[#151C28] border border-slate-200/80 dark:border-[#20293A] hover:border-blue-500/60 p-3.5 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Bono USA 10A</div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50 leading-none">
                  {us10y && us10y.price > 0 ? `${formatNumber(us10y.price, 2)}%` : '—'}
                </div>
                <div
                  className={`font-mono tabular-nums text-[11px] font-semibold mt-1 ${
                    (us10y?.change ?? 0) <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {us10y ? `${formatSigned(us10y.change * 100, 1)} pb` : '—'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onJumpToOptions('SPY')}
              className="text-left rounded-xl bg-slate-50/90 dark:bg-[#151C28] border border-slate-200/80 dark:border-[#20293A] hover:border-blue-500/60 p-3.5 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] flex items-center justify-between">
                <span>VIX</span>
                <Sparkline
                  data={vix?.sparkline ?? []}
                  positive={(vix?.changePercent ?? 0) <= 0}
                  width={42}
                  height={16}
                />
              </div>
              <div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50 leading-none">
                  {vix && vix.price > 0 ? formatNumber(vix.price, 2) : '—'}
                </div>
                <div
                  className={`font-mono tabular-nums text-[11px] font-semibold mt-1 ${
                    (vix?.changePercent ?? 0) <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {vix ? formatSigned(vix.changePercent, 2, '%') : '—'}
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* 2. FOUR VISUAL COMPASS CARDS (With real micro-visuals!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Liquidez Fed */}
        <button
          type="button"
          onClick={() => onNavigate('liquidez')}
          className="group text-left bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-[#8B98AB]">
            <span>Liquidez del sistema</span>
            <ArrowRight className="w-3.5 h-3.5 opacity-50 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div>
            <div
              className={`text-base font-bold flex items-center gap-1.5 ${
                liqExpansive === true
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : liqExpansive === false
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {liqExpansive === true ? (
                <>
                  <ArrowUp className="w-4 h-4" /> Entra dinero
                </>
              ) : liqExpansive === false ? (
                <>
                  <ArrowDown className="w-4 h-4" /> Sale dinero
                </>
              ) : (
                'Sincronizando'
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] mt-1 leading-snug">
              {liqExpansive === true
                ? 'Viento a favor para SPY, QQQ, Oro y BTC.'
                : liqExpansive === false
                  ? 'Más freno para tecnología y cripto.'
                  : 'Balance Fed − TGA − RRP.'}
            </div>
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums pt-2 border-t border-slate-100 dark:border-[#1B2330] text-slate-500 dark:text-[#8B98AB]">
            <span>TGA {liquidity ? formatBillions(liquidity.summary.tga) : '—'}</span>
            <span>RRP {liquidity ? formatBillions(liquidity.summary.rrp) : '—'}</span>
          </div>
        </button>

        {/* Card 2: Tug-of-war Rotación de Dinero */}
        <button
          type="button"
          onClick={() => onNavigate('capital', 'corrientes')}
          className="group text-left bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-[#8B98AB]">
            <span>Corriente de capital (5D)</span>
            <ArrowRight className="w-3.5 h-3.5 opacity-50 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {moneyFlow ? moneyFlow.regime.split(' (')[0] : 'Sincronizando'}
            </div>
            {topFlowIn && topFlowOut ? (
              <div className="mt-2 flex items-center gap-2 text-[11px] font-mono tabular-nums">
                <span className="text-rose-600 dark:text-rose-400 font-semibold shrink-0">
                  {topFlowOut.etf} ↓
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-gradient-to-r from-rose-500/70 via-slate-300 dark:via-[#263244] to-emerald-500/80 relative">
                  <ArrowRight className="w-3 h-3 text-slate-900 dark:text-white absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#11161F] rounded-full" />
                </div>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                  {topFlowIn.etf} ↑
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 mt-1">Midendo 11 sectores SPDR.</div>
            )}
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums pt-2 border-t border-slate-100 dark:border-[#1B2330] text-slate-500 dark:text-[#8B98AB]">
            <span>Amplitud 1D</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {moneyFlow ? `${moneyFlow.broadBreadth1dPct}% en verde` : '—'}
            </span>
          </div>
        </button>

        {/* Card 3: Live Visual SPY Gamma Wall Range Slider */}
        <button
          type="button"
          onClick={() => onJumpToOptions('SPY')}
          className="group text-left bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-[#8B98AB]">
            <span>Muros opciones SPY</span>
            <ArrowRight className="w-3.5 h-3.5 opacity-50 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div>
            <div
              className={`text-base font-bold ${
                gammaPos === true
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : gammaPos === false
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {gammaPos === true
                ? 'Rango amortiguado'
                : gammaPos === false
                  ? 'Volatilidad amplificada'
                  : 'Sincronizando'}
            </div>
            {/* Visual Wall Slider */}
            <div className="mt-2.5 relative h-2 rounded-full bg-gradient-to-r from-emerald-500/25 via-amber-400/20 to-rose-500/25">
              {flipWallPct !== null && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-500"
                  style={{ left: `${flipWallPct}%` }}
                  title={`Gamma Flip ${spyFlip}`}
                />
              )}
              {wallSpan > 0 && (
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-blue-600 border-2 border-white dark:border-[#11161F] shadow"
                  style={{ left: `${spotWallPct}%` }}
                  title={`Spot SPY ${spySpot}`}
                />
              )}
            </div>
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums pt-2 border-t border-slate-100 dark:border-[#1B2330]">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Suelo {spyPW ?? '—'}
            </span>
            <span className="text-amber-600 dark:text-amber-400">
              Flip {spyFlip !== null ? formatNumber(spyFlip, 0) : '—'}
            </span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              Techo {spyCW ?? '—'}
            </span>
          </div>
        </button>

        {/* Card 4: Dólar y Escenarios */}
        <button
          type="button"
          onClick={() => onNavigate('escenarios')}
          className="group text-left bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-[#8B98AB]">
            <span>Planes operativos</span>
            <ArrowRight className="w-3.5 h-3.5 opacity-50 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-slate-100">
              3 Intradía · 3 Sem. · 3 Swing
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] mt-1 leading-snug">
              {dxy && dxy.price > 0
                ? dxy.changePercent <= 0
                  ? 'Dólar cediendo: suele apoyar riesgo y oro.'
                  : 'Dólar firme: vigilar presión en tech y divisas.'
                : 'Configuraciones con entrada, stop y objetivo.'}
            </div>
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums pt-2 border-t border-slate-100 dark:border-[#1B2330] text-slate-500 dark:text-[#8B98AB]">
            <span>DXY {dxy && dxy.price > 0 ? formatNumber(dxy.price, 2) : '—'}</span>
            <span
              className={
                (dxy?.changePercent ?? 0) <= 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }
            >
              {dxy ? formatSigned(dxy.changePercent, 2, '%') : '—'}
            </span>
          </div>
        </button>
      </div>

      {/* 3. VISUAL 11-SECTOR HEATMAP STRIP WITH BREADTH BAR & HOVER CARDS */}
      {moneyFlow && moneyFlow.sectors.length > 0 && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Dónde está entrando el dinero hoy
              </h2>
              <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
                <div className="w-24 h-1.5 rounded-full bg-rose-500/70 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${moneyFlow.broadBreadth1dPct}%` }}
                  />
                </div>
                <span>{moneyFlow.broadBreadth1dPct}% verde</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('capital', 'heatmap')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Mapa completo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 xl:grid-cols-11 gap-2">
            {[...moneyFlow.sectors]
              .sort((a, b) => b.chg1dPct - a.chg1dPct)
              .map((s) => {
                const bg =
                  s.chg1dPct >= 1.5
                    ? 'bg-emerald-600 text-white'
                    : s.chg1dPct >= 0.4
                      ? 'bg-emerald-500/85 text-white'
                      : s.chg1dPct > 0
                        ? 'bg-emerald-500/22 text-emerald-900 dark:text-emerald-200'
                        : s.chg1dPct === 0
                          ? 'bg-slate-200 dark:bg-[#1D2430] text-slate-700 dark:text-slate-300'
                          : s.chg1dPct > -0.4
                            ? 'bg-rose-500/22 text-rose-900 dark:text-rose-200'
                            : s.chg1dPct > -1.5
                              ? 'bg-rose-500/85 text-white'
                              : 'bg-rose-600 text-white';
                return (
                  <AssetHoverTip
                    key={s.etf}
                    symbol={s.etf}
                    fallbackLabel={s.name}
                    as="div"
                    extraLines={[
                      {
                        label: 'Sesión 1D',
                        value: formatSigned(s.chg1dPct, 2, '%'),
                        tone: s.chg1dPct >= 0 ? 'pos' : 'neg',
                      },
                      {
                        label: 'Flujo 5D vs SPY',
                        value: formatSigned(s.rsVsSpy5d, 2, '%'),
                        tone: s.rsVsSpy5d >= 0 ? 'pos' : 'neg',
                      },
                      {
                        label: 'CMF 20D',
                        value: formatSigned(s.cmf20, 2),
                        tone: s.cmf20 >= 0 ? 'pos' : 'neg',
                      },
                    ]}
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('capital', 'heatmap')}
                      className={`w-full rounded-lg px-2 py-2.5 flex flex-col items-center justify-center transition-transform hover:-translate-y-0.5 ${bg}`}
                    >
                      <span className="font-mono font-bold text-xs leading-none">{s.etf}</span>
                      <span className="font-mono tabular-nums text-[10.5px] opacity-95 mt-1 leading-none">
                        {formatSigned(s.chg1dPct, 2, '%')}
                      </span>
                    </button>
                  </AssetHoverTip>
                );
              })}
          </div>
        </div>
      )}

      {/* 4. FOCAL CHART + VISUAL MACRO THERMOMETER */}
      <div ref={chartSectionRef} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 flex flex-col gap-2.5">
          {/* Quick Asset Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_SYMBOLS.map((sym) => {
              const q = bySymbol.get(sym);
              const active = sym === selectedSymbol;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onSelectSymbol(sym)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-[#11161F] border-slate-200 dark:border-[#1E2633] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-[#2E3A4D]'
                  }`}
                >
                  <span className="font-semibold">{q?.shortName ?? sym}</span>
                  {q && q.price > 0 && (
                    <span
                      className={
                        active
                          ? 'text-blue-100'
                          : q.changePercent >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      {formatSigned(q.changePercent, 2, '%')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <AssetChartPanel
            symbol={selectedSymbol}
            label={activeQuote?.label}
            decimals={activeQuote?.decimals ?? 2}
            unit={activeQuote?.unit ?? ''}
            darkMode={darkMode}
            onJumpToOptions={onJumpToOptions}
            height={340}
          />
        </div>

        {/* Visual Thermometer Card */}
        <div className="xl:col-span-4 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Termómetro Macro
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#8B98AB]">
                Posición actual frente a su zona habitual
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('liquidez')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Detalle
            </button>
          </div>

          <div className="flex flex-col gap-3.5 flex-1 justify-center">
            {thermometerItems.map((item) => (
              <div key={item.label} className="pb-2.5 border-b border-slate-100 dark:border-[#19212E] last:border-b-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {item.label}
                    </span>
                    <span
                      className={`text-[10.5px] font-medium shrink-0 ${
                        item.tone === 'pos'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.tone === 'neg'
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.tone === 'warn'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-400'
                      }`}
                    >
                      {item.reading}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                    {item.value}
                  </span>
                </div>
                <RangeBar
                  ratio={item.ratio}
                  tone={item.tone}
                  leftLabel={item.left}
                  rightLabel={item.right}
                />
                {item.gKey && (
                  <InfoDropdown info={GLOSSARY[item.gKey]} variant="row" label="Qué mueve" className="mt-1" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. BOTTOM VISUAL DUO: Multi-Market Mini-Tiles + Tabbed Spanish News & Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Visual Multi-Market Tile Grid */}
        <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Pulso Multi-Mercado
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#8B98AB]">
                Clic en cualquier activo para abrir su gráfico arriba
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('capital', 'heatmap')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Ver mapa calor
            </button>
          </div>

          <div className="flex flex-col gap-4">
            {PULSE_GROUPS.map((grp) => {
              const items = grp.symbols
                .map((s) => bySymbol.get(s))
                .filter((q): q is MarketQuote => Boolean(q));
              if (!items.length) return null;
              return (
                <div key={grp.title} className="flex flex-col gap-1.5">
                  <div className="text-[10.5px] font-semibold text-slate-400 dark:text-[#6C7A8D]">
                    {grp.title}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {items.map((q) => {
                      const pos = q.changePercent >= 0;
                      const active = q.symbol === selectedSymbol;
                      return (
                        <button
                          key={q.symbol}
                          type="button"
                          onClick={() => handleTilePick(q.symbol)}
                          className={`text-left rounded-lg border px-3 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-500/60'
                              : pos
                                ? 'bg-emerald-50/35 dark:bg-emerald-950/10 border-slate-200/80 dark:border-[#1E2736] hover:border-emerald-500/40'
                                : 'bg-rose-50/35 dark:bg-rose-950/10 border-slate-200/80 dark:border-[#1E2736] hover:border-rose-500/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                              {q.shortName}
                            </div>
                            <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-[#9AA7B8] mt-0.5">
                              {q.price > 0 ? `${formatNumber(q.price, q.decimals)}${q.unit ?? ''}` : '—'}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-0.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-[11px] font-semibold ${
                                pos
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {q.price > 0 ? formatSigned(q.changePercent, 2, '%') : '—'}
                            </span>
                            <Sparkline data={q.sparkline} positive={pos} width={48} height={15} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clean Tabbed Feed: Spanish Headlines OR Upcoming Catalysts */}
        <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
              <button
                type="button"
                onClick={() => setFeedTab('news')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  feedTab === 'news'
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                Noticias ES
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('calendar')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  feedTab === 'calendar'
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                Agenda ({upcomingHigh.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('macro', 'calendar')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Ver todo
            </button>
          </div>

          {feedTab === 'news' ? (
            <div className="divide-y divide-slate-100 dark:divide-[#19212E] flex-1">
              {headlineItems.length === 0 && (
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] py-6">
                  Cargando titulares en castellano...
                </p>
              )}
              {headlineItems.map((item) => {
                const imp = item.impact;
                return (
                  <div key={item.id} className="py-3 first:pt-1 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#8B98AB]">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">{item.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(item.timestamp)}</span>
                    </div>
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group text-xs leading-relaxed font-medium text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-start justify-between gap-2"
                    >
                      <span>{item.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 opacity-40 group-hover:opacity-100" />
                    </a>
                    {imp && imp.assetReactions && imp.assetReactions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {imp.assetReactions.slice(0, 4).map((rx) => {
                          const cls =
                            rx.direction === 'up'
                              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-900/50'
                              : rx.direction === 'down'
                                ? 'text-rose-700 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/25 border-rose-200/70 dark:border-rose-900/50'
                                : 'text-amber-700 dark:text-amber-400 bg-amber-50/80 dark:bg-amber-950/25 border-amber-200/70 dark:border-amber-900/50';
                          return (
                            <span
                              key={rx.asset}
                              title={`${rx.asset}: ${rx.whatHappens}`}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold ${cls}`}
                            >
                              {rx.asset}
                              {rx.direction === 'up' ? (
                                <ArrowUp className="w-2.5 h-2.5" />
                              ) : rx.direction === 'down' ? (
                                <ArrowDown className="w-2.5 h-2.5" />
                              ) : (
                                <ArrowLeftRight className="w-2.5 h-2.5" />
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {imp && (
                      <InfoDropdown
                        variant="row"
                        label="Qué pasa con cada activo"
                        reactions={imp.assetReactions}
                        info={{
                          title: `Impacto esperado (${imp.bias})`,
                          what: imp.meaning,
                          up: imp.upImpact,
                          down: imp.downImpact,
                          assets: imp.affectedAssets.join(', '),
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#19212E] flex-1">
              {upcomingHigh.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] py-6">
                  Sin eventos de alto impacto pendientes en la semana.
                </p>
              ) : (
                upcomingHigh.map((ev) => (
                  <div key={ev.id} className="py-3 first:pt-1 flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div className="min-w-0 truncate">
                        <span
                          className={`font-mono font-bold mr-1.5 ${
                            ev.impact === 'High'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {ev.country}
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">{ev.title}</span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#8B98AB] whitespace-nowrap shrink-0">
                        {formatCountdown(ev.date)}
                      </span>
                    </div>
                    <InfoDropdown
                      info={explainCalendarEvent(ev.title, ev.country)}
                      variant="row"
                      label="Qué activos mueve"
                    />
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
