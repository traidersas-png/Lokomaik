import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Search, X } from 'lucide-react';
import type {
  AssetCategory,
  MarketQuote,
  MoneyFlowSector,
  MoneyFlowSnapshot,
  MoneyFlowStock,
} from '../types/terminal';
import { computeSquarifiedTreemap } from '../lib/treemap';
import { formatNumber, formatSigned } from '../lib/format';
import { AssetChartPanel } from './AssetChartPanel';

interface HeatmapViewProps {
  moneyFlow: MoneyFlowSnapshot | null;
  quotes: MarketQuote[];
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
  onRetry: () => void;
}

type HeatmapMode = 'sectors' | 'multi';
type ColorMetric = '1d' | '5d' | '20d' | 'rs5d' | 'cmf20';
type SizeMetric = 'dollarVol' | 'relVol' | 'equal';

interface HoverInfo {
  x: number;
  y: number;
  symbol: string;
  title: string;
  groupLabel: string;
  price: string;
  primaryLabel: string;
  primaryVal: number;
  primaryText: string;
  lines: Array<{ k: string; v: string; cls?: string }>;
  verdict: string;
}

const SUPPORTED_OPTIONS = new Set([
  'SPY',
  'QQQ',
  'IWM',
  'DIA',
  'TLT',
  'HYG',
  'GLD',
  'SLV',
  'USO',
  'NVDA',
  'AAPL',
  'MSFT',
  'TSLA',
  'AMD',
  'META',
  'AMZN',
  'XLK',
  'XLC',
  'XLY',
  'XLP',
  'XLF',
  'XLV',
  'XLE',
  'XLI',
  'XLB',
  'XLU',
  'XLRE',
]);

const CATEGORY_LABELS: Record<AssetCategory, string> = {
  indices: 'Índices',
  volatilidad: 'Volatilidad',
  tipos: 'Tipos y Bonos',
  credito: 'Crédito',
  divisas: 'Divisas',
  materias: 'Materias Primas',
  cripto: 'Cripto',
};

function interpolateColor(val: number, maxAbs: number, darkMode: boolean): { bg: string; fg: string } {
  const clamped = Math.max(-1, Math.min(1, maxAbs > 0 ? val / maxAbs : 0));
  const abs = Math.abs(clamped);

  if (abs < 0.04) {
    return darkMode
      ? { bg: '#212834', fg: '#D1D9E6' }
      : { bg: '#E2E8F0', fg: '#1E293B' };
  }

  if (clamped > 0) {
    // Neutral -> rich institutional emerald
    const stopsDark = [
      [33, 40, 52],
      [20, 83, 62],
      [6, 128, 86],
      [5, 150, 105],
    ];
    const stopsLight = [
      [226, 232, 240],
      [134, 239, 172],
      [34, 197, 94],
      [21, 128, 61],
    ];
    const stops = darkMode ? stopsDark : stopsLight;
    const t = abs * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    const f = t - i;
    const rgb = stops[i].map((c, idx) => Math.round(c + (stops[i + 1][idx] - c) * f));
    return {
      bg: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
      fg: darkMode ? '#F8FAFC' : abs > 0.45 ? '#FFFFFF' : '#064E3B',
    };
  }

  // Neutral -> rich institutional crimson
  const stopsDark = [
    [33, 40, 52],
    [108, 34, 42],
    [153, 27, 40],
    [185, 28, 44],
  ];
  const stopsLight = [
    [226, 232, 240],
    [252, 165, 165],
    [239, 68, 68],
    [153, 27, 27],
  ];
  const stops = darkMode ? stopsDark : stopsLight;
  const t = abs * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  const f = t - i;
  const rgb = stops[i].map((c, idx) => Math.round(c + (stops[i + 1][idx] - c) * f));
  return {
    bg: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
    fg: darkMode ? '#F8FAFC' : abs > 0.45 ? '#FFFFFF' : '#7F1D1D',
  };
}

function getStockColorValue(st: MoneyFlowStock, metric: ColorMetric): number {
  if (metric === '1d') return st.chg1dPct;
  if (metric === '5d') return st.chg5dPct;
  if (metric === '20d') return st.chg20dPct;
  if (metric === 'rs5d') return st.rsVsSpy5d;
  return st.cmf20;
}

function getSectorColorValue(sec: MoneyFlowSector, metric: ColorMetric): number {
  if (metric === '1d') return sec.chg1dPct;
  if (metric === '5d') return sec.chg5dPct;
  if (metric === '20d') return sec.chg20dPct;
  if (metric === 'rs5d') return sec.rsVsSpy5d;
  return sec.cmf20;
}

function formatMetric(val: number, metric: ColorMetric): string {
  if (metric === 'cmf20') return formatSigned(val, 2);
  return formatSigned(val, 2, '%');
}

function metricScaleMax(metric: ColorMetric): number {
  if (metric === '1d') return 3.2;
  if (metric === '5d') return 6.0;
  if (metric === '20d') return 12.0;
  if (metric === 'rs5d') return 5.0;
  return 0.25;
}

function stockVerdict(st: MoneyFlowStock): string {
  if (st.cmf20 >= 0.1 && st.chg1dPct > 0) return 'Fuerte acumulación institucional y momentum comprador.';
  if (st.cmf20 >= 0.05) return 'Entrada neta de dinero sostenida (CMF positivo).';
  if (st.cmf20 <= -0.1 && st.chg1dPct < 0) return 'Distribución activa con presión vendedora.';
  if (st.cmf20 <= -0.05) return 'Salida gradual de capital; vigilar soportes.';
  if (st.relVolume >= 1.4) return 'Volumen anómalo frente a la media: movimiento institucional.';
  return 'Flujo equilibrado sin sesgo extremo en 20D.';
}

export function HeatmapView({
  moneyFlow,
  quotes,
  loading,
  error,
  darkMode,
  onJumpToOptions,
  onRetry,
}: HeatmapViewProps) {
  const [mode, setMode] = useState<HeatmapMode>('sectors');
  const [colorMetric, setColorMetric] = useState<ColorMetric>('1d');
  const [sizeMetric, setSizeMetric] = useState<SizeMetric>('dollarVol');
  const [zoomSector, setZoomSector] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedTile, setSelectedTile] = useState<{
    symbol: string;
    label: string;
    decimals: number;
    unit: string;
    sectorEtf?: string;
    price?: number;
    subline?: string;
  } | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 1200, h: 600 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100) {
        const height = rect.width < 640 ? 520 : Math.max(540, Math.min(680, Math.round(rect.width * 0.48)));
        setDims({ w: Math.round(rect.width), h: height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, zoomSector]);

  const query = search.trim().toLowerCase();
  const maxAbs = mode === 'multi' ? 2.5 : metricScaleMax(colorMetric);

  // All flattened stocks for summary KPIs & top/bottom movers
  const allStocks = useMemo(() => {
    if (!moneyFlow) return [];
    const list = zoomSector
      ? moneyFlow.sectors.find((s) => s.etf === zoomSector)?.stocks ?? []
      : moneyFlow.sectors.flatMap((s) => s.stocks);
    return list;
  }, [moneyFlow, zoomSector]);

  const sectorStats = useMemo(() => {
    if (!allStocks.length) return { up: 0, down: 0, flat: 0, breadthPct: 0, totalVolB: 0 };
    let up = 0;
    let down = 0;
    let flat = 0;
    let totalVolM = 0;
    for (const st of allStocks) {
      const v = getStockColorValue(st, colorMetric);
      if (v > 0) up++;
      else if (v < 0) down++;
      else flat++;
      totalVolM += st.dollarVolumeM;
    }
    return {
      up,
      down,
      flat,
      breadthPct: Math.round((up / allStocks.length) * 100),
      totalVolB: totalVolM / 1000,
    };
  }, [allStocks, colorMetric]);

  const topMovers = useMemo(() => {
    if (mode === 'multi') {
      const valid = quotes.filter((q) => q.price > 0);
      const sorted = [...valid].sort((a, b) => b.changePercent - a.changePercent);
      return {
        gainers: sorted.slice(0, 5).map((q) => ({
          symbol: q.shortName,
          chartSym: q.symbol,
          sub: CATEGORY_LABELS[q.category],
          val: q.changePercent,
          text: formatSigned(q.changePercent, 2, '%'),
        })),
        losers: sorted
          .slice(-5)
          .reverse()
          .map((q) => ({
            symbol: q.shortName,
            chartSym: q.symbol,
            sub: CATEGORY_LABELS[q.category],
            val: q.changePercent,
            text: formatSigned(q.changePercent, 2, '%'),
          })),
      };
    }

    const sorted = [...allStocks].sort(
      (a, b) => getStockColorValue(b, colorMetric) - getStockColorValue(a, colorMetric)
    );
    return {
      gainers: sorted.slice(0, 5).map((st) => ({
        symbol: st.symbol,
        chartSym: st.symbol,
        sub: st.sectorEtf,
        val: getStockColorValue(st, colorMetric),
        text: formatMetric(getStockColorValue(st, colorMetric), colorMetric),
      })),
      losers: sorted
        .slice(-5)
        .reverse()
        .map((st) => ({
          symbol: st.symbol,
          chartSym: st.symbol,
          sub: st.sectorEtf,
          val: getStockColorValue(st, colorMetric),
          text: formatMetric(getStockColorValue(st, colorMetric), colorMetric),
        })),
    };
  }, [mode, quotes, allStocks, colorMetric]);

  // Compute outer + inner squarified treemap rects
  const sectorLayout = useMemo(() => {
    if (mode !== 'sectors' || !moneyFlow || !moneyFlow.sectors.length) return [];

    const activeSectors = zoomSector
      ? moneyFlow.sectors.filter((s) => s.etf === zoomSector)
      : moneyFlow.sectors;

    const outerInputs = activeSectors.map((sec) => {
      const value =
        sizeMetric === 'dollarVol'
          ? Math.max(100, sec.totalStocksDollarVolM)
          : sizeMetric === 'relVol'
            ? sec.stocks.reduce((acc, st) => acc + Math.max(0.4, st.relVolume), 0)
            : sec.stocks.length;
      return { id: sec.etf, value, sector: sec };
    });

    const outerRects = computeSquarifiedTreemap(outerInputs, dims.w, dims.h);
    const pad = 2;

    return outerRects.map((oRect) => {
      const sec = oRect.item.sector;
      const headerH = oRect.h >= 78 && oRect.w >= 90 ? 22 : oRect.h >= 48 ? 17 : 0;
      const innerX = oRect.x + pad;
      const innerY = oRect.y + headerH + pad;
      const innerW = Math.max(0, oRect.w - pad * 2);
      const innerH = Math.max(0, oRect.h - headerH - pad * 2);

      const innerInputs = sec.stocks.map((st) => {
        const value =
          sizeMetric === 'dollarVol'
            ? Math.max(25, st.dollarVolumeM)
            : sizeMetric === 'relVol'
              ? Math.max(0.3, st.relVolume)
              : 1;
        return { id: st.symbol, value, stock: st };
      });

      const tiles = computeSquarifiedTreemap(innerInputs, innerW, innerH).map((t) => ({
        ...t,
        x: t.x + innerX,
        y: t.y + innerY,
      }));

      return {
        sector: sec,
        x: oRect.x,
        y: oRect.y,
        w: oRect.w,
        h: oRect.h,
        headerH,
        tiles,
      };
    });
  }, [mode, moneyFlow, zoomSector, sizeMetric, dims]);

  const multiLayout = useMemo(() => {
    if (mode !== 'multi' || !quotes.length) return [];
    const grouped = new Map<AssetCategory, MarketQuote[]>();
    for (const q of quotes) {
      if (q.price <= 0) continue;
      const list = grouped.get(q.category) ?? [];
      list.push(q);
      grouped.set(q.category, list);
    }

    const outerInputs = Array.from(grouped.entries()).map(([cat, list]) => ({
      id: cat,
      value: sizeMetric === 'equal' ? list.length : Math.max(2, list.length * 1.1),
      cat,
      list,
    }));

    const outerRects = computeSquarifiedTreemap(outerInputs, dims.w, dims.h);
    const pad = 2;

    return outerRects.map((oRect) => {
      const headerH = oRect.h >= 64 ? 22 : 17;
      const innerX = oRect.x + pad;
      const innerY = oRect.y + headerH + pad;
      const innerW = Math.max(0, oRect.w - pad * 2);
      const innerH = Math.max(0, oRect.h - headerH - pad * 2);

      const innerInputs = oRect.item.list.map((q) => ({
        id: q.symbol,
        value: sizeMetric === 'relVol' ? Math.max(0.4, Math.abs(q.changePercent) + 0.4) : 1,
        quote: q,
      }));

      const tiles = computeSquarifiedTreemap(innerInputs, innerW, innerH).map((t) => ({
        ...t,
        x: t.x + innerX,
        y: t.y + innerY,
      }));

      return {
        category: oRect.item.cat,
        label: CATEGORY_LABELS[oRect.item.cat],
        avgPct:
          oRect.item.list.reduce((acc, q) => acc + q.changePercent, 0) / oRect.item.list.length,
        x: oRect.x,
        y: oRect.y,
        w: oRect.w,
        h: oRect.h,
        headerH,
        tiles,
      };
    });
  }, [mode, quotes, sizeMetric, dims]);

  const handleMouseMove = (
    e: React.MouseEvent,
    info: Omit<HoverInfo, 'x' | 'y'>
  ) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setHover({
      ...info,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  if (mode === 'sectors' && loading && !moneyFlow) {
    return (
      <div className="flex flex-col gap-4">
        <div className="h-14 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
        <div className="h-[560px] rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
      </div>
    );
  }

  if (mode === 'sectors' && error && !moneyFlow) {
    return (
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-4">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Reintentar mapa de calor
        </button>
      </div>
    );
  }

  const metricLabel =
    colorMetric === '1d'
      ? '1D'
      : colorMetric === '5d'
        ? '5D'
        : colorMetric === '20d'
          ? '20D'
          : colorMetric === 'rs5d'
            ? 'RS vs SPY 5D'
            : 'CMF 20D';

  const legendStops =
    mode === 'multi'
      ? ['-2.5%', '-1.2%', '0%', '+1.2%', '+2.5%']
      : colorMetric === 'cmf20'
        ? ['-0.25', '-0.12', '0.00', '+0.12', '+0.25']
        : [`-${maxAbs}%`, `-${(maxAbs / 2).toFixed(1)}%`, '0%', `+${(maxAbs / 2).toFixed(1)}%`, `+${maxAbs}%`];

  return (
    <div className="flex flex-col gap-5">
      {/* Control Toolbar */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Mode Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            <button
              type="button"
              onClick={() => {
                setMode('sectors');
                setZoomSector(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'sectors'
                  ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#8B98AB]'
              }`}
            >
              Sectores y Líderes ({moneyFlow?.totalTrackedStocks ?? 110})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('multi');
                setZoomSector(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'multi'
                  ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#8B98AB]'
              }`}
            >
              Multi-Mercado ({quotes.filter((q) => q.price > 0).length})
            </button>
          </div>

          {/* Search */}
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar ticker (ej. NVDA, XLE, Oro)..."
              className="w-full bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Second row: Color metric, Size metric & Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <div className="flex flex-wrap items-center gap-3">
            {mode === 'sectors' && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                {(
                  [
                    { id: '1d', label: '1D' },
                    { id: '5d', label: '5D' },
                    { id: '20d', label: '20D' },
                    { id: 'rs5d', label: 'RS vs SPY' },
                    { id: 'cmf20', label: 'CMF 20D' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setColorMetric(m.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                      colorMetric === m.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
              <span className="text-[10px] text-slate-400 px-1.5 hidden sm:inline">Tamaño:</span>
              {(
                mode === 'sectors'
                  ? ([
                      { id: 'dollarVol', label: 'Volumen $' },
                      { id: 'relVol', label: 'Vol. Rel.' },
                      { id: 'equal', label: 'Igual' },
                    ] as const)
                  : ([
                      { id: 'equal', label: 'Igual' },
                      { id: 'relVol', label: 'Magnitud %' },
                    ] as const)
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSizeMetric(s.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    sizeMetric === s.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Breadth + Color Scale Legend */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums">
            {mode === 'sectors' && (
              <div className="text-slate-600 dark:text-[#9AA7B8]">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{sectorStats.up}↑</span>
                <span className="mx-1 text-slate-400">/</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">{sectorStats.down}↓</span>
                <span className="ml-2 text-slate-500 dark:text-[#8B98AB]">
                  ({sectorStats.breadthPct}% verde · ${formatNumber(sectorStats.totalVolB, 1)}B)
                </span>
              </div>
            )}
            <div className="flex items-center gap-1">
              {legendStops.map((lbl, idx) => {
                const v = (idx - 2) * (maxAbs / 2);
                const c = interpolateColor(v, maxAbs, darkMode);
                return (
                  <span
                    key={lbl}
                    className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-medium"
                    style={{ backgroundColor: c.bg, color: c.fg }}
                  >
                    {lbl}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sector Zoom Back Bar */}
        {mode === 'sectors' && zoomSector && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#1B2330] text-xs">
            <button
              type="button"
              onClick={() => setZoomSector(null)}
              className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a los 11 sectores
            </button>
            <span className="font-mono text-slate-500 dark:text-[#8B98AB]">
              Zoom activo: <strong className="text-slate-900 dark:text-slate-100">{zoomSector}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Main Full-Width Proportional Treemap Canvas */}
      <div className="bg-white dark:bg-[#0D1118] border border-slate-200 dark:border-[#1E2633] rounded-xl p-2 sm:p-2.5 overflow-hidden">
        <div
          ref={containerRef}
          className="relative w-full select-none overflow-hidden rounded-lg"
          style={{ height: `${dims.h}px`, backgroundColor: darkMode ? '#090C11' : '#F1F5F9' }}
          onMouseLeave={() => setHover(null)}
        >
          {mode === 'sectors' &&
            sectorLayout.map((secBox) => {
              const secVal = getSectorColorValue(secBox.sector, colorMetric);
              const secTextCls =
                secVal > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : secVal < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-[#8B98AB]';
              const showHeader = secBox.headerH > 0;
              return (
                <div key={secBox.sector.etf}>
                  {/* Sector Container Outline */}
                  <div
                    style={{
                      position: 'absolute',
                      left: secBox.x,
                      top: secBox.y,
                      width: secBox.w,
                      height: secBox.h,
                    }}
                    className="border border-slate-300/80 dark:border-[#1D2533] pointer-events-none"
                  />
                  {/* Interactive Sector Header (click to zoom) */}
                  {showHeader && (
                    <button
                      type="button"
                      onClick={() =>
                        setZoomSector((prev) =>
                          prev === secBox.sector.etf ? null : secBox.sector.etf
                        )
                      }
                      style={{
                        position: 'absolute',
                        left: secBox.x + 1,
                        top: secBox.y + 1,
                        width: Math.max(0, secBox.w - 2),
                        height: secBox.headerH - 1,
                      }}
                      title={`Clic para ${zoomSector === secBox.sector.etf ? 'ver todos los sectores' : `hacer zoom en ${secBox.sector.name}`}`}
                      className="px-1.5 flex items-center justify-between gap-1 bg-slate-100/95 dark:bg-[#121823] hover:bg-slate-200 dark:hover:bg-[#1A2332] transition-colors overflow-hidden text-left z-10"
                    >
                      <span className="text-[10px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-mono">{secBox.sector.etf}</span>
                        {secBox.w >= 175 && ` · ${secBox.sector.name}`}
                      </span>
                      {secBox.w >= 86 && (
                        <span className={`text-[10px] font-mono tabular-nums font-semibold shrink-0 ${secTextCls}`}>
                          {formatMetric(secVal, colorMetric)}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Stock Tiles */}
                  {secBox.tiles.map((t) => {
                    const st = t.item.stock;
                    const val = getStockColorValue(st, colorMetric);
                    const c = interpolateColor(val, maxAbs, darkMode);
                    const isMatch =
                      !query ||
                      st.symbol.toLowerCase().includes(query) ||
                      st.sectorEtf.toLowerCase().includes(query) ||
                      st.sectorName.toLowerCase().includes(query);
                    const isSelected = selectedTile?.symbol === st.symbol;
                    const area = t.w * t.h;
                    const showTicker = t.w >= 28 && t.h >= 18;
                    const showValue = t.w >= 44 && t.h >= 34;
                    const showSub = t.w >= 86 && t.h >= 62;
                    const tickerSize =
                      area >= 12000 ? 'text-lg' : area >= 4500 ? 'text-sm' : area >= 1600 ? 'text-[11px]' : 'text-[9.5px]';

                    return (
                      <button
                        key={st.symbol}
                        type="button"
                        onClick={() =>
                          setSelectedTile({
                            symbol: st.symbol,
                            label: `${st.symbol} · ${st.sectorName}`,
                            decimals: 2,
                            unit: '$',
                            sectorEtf: st.sectorEtf,
                            price: st.price,
                            subline: `${st.quadrant} · CMF ${formatSigned(st.cmf20, 2)} · Vol Rel ${formatNumber(st.relVolume, 2)}x · $${formatNumber(st.dollarVolumeM, 0)}M`,
                          })
                        }
                        onMouseMove={(e) =>
                          handleMouseMove(e, {
                            symbol: st.symbol,
                            title: st.sectorName,
                            groupLabel: `${st.sectorEtf} · ${st.quadrant}`,
                            price: `$${formatNumber(st.price, 2)}`,
                            primaryLabel: metricLabel,
                            primaryVal: val,
                            primaryText: formatMetric(val, colorMetric),
                            lines: [
                              {
                                k: '1D / 5D / 20D',
                                v: `${formatSigned(st.chg1dPct, 2, '%')} / ${formatSigned(st.chg5dPct, 2, '%')} / ${formatSigned(st.chg20dPct, 2, '%')}`,
                              },
                              {
                                k: 'RS vs SPY 5D',
                                v: formatSigned(st.rsVsSpy5d, 2, '%'),
                                cls: st.rsVsSpy5d >= 0 ? 'text-emerald-400' : 'text-rose-400',
                              },
                              {
                                k: 'CMF 20D (Flujo)',
                                v: formatSigned(st.cmf20, 2),
                                cls: st.cmf20 >= 0.05 ? 'text-emerald-400' : st.cmf20 <= -0.05 ? 'text-rose-400' : undefined,
                              },
                              {
                                k: 'Volumen / Rel.',
                                v: `$${formatNumber(st.dollarVolumeM, 0)}M · ${formatNumber(st.relVolume, 2)}x`,
                              },
                            ],
                            verdict: stockVerdict(st),
                          })
                        }
                        style={{
                          position: 'absolute',
                          left: t.x + 1,
                          top: t.y + 1,
                          width: Math.max(0, t.w - 2),
                          height: Math.max(0, t.h - 2),
                          backgroundColor: c.bg,
                          color: c.fg,
                          opacity: isMatch ? 1 : 0.16,
                        }}
                        className={`flex flex-col items-center justify-center p-0.5 text-center leading-tight transition-opacity overflow-hidden hover:brightness-110 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                          isSelected ? 'ring-2 ring-white dark:ring-sky-300 z-20' : ''
                        }`}
                      >
                        {showTicker && (
                          <span className={`font-mono font-bold tracking-tight ${tickerSize}`}>
                            {st.symbol}
                          </span>
                        )}
                        {showValue && (
                          <span className="font-mono tabular-nums text-[10px] opacity-95 mt-0.5">
                            {formatMetric(val, colorMetric)}
                          </span>
                        )}
                        {showSub && (
                          <span className="font-mono tabular-nums text-[9px] opacity-75 mt-0.5">
                            ${formatNumber(st.price, 2)} · CMF {formatSigned(st.cmf20, 2)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}

          {mode === 'multi' &&
            multiLayout.map((catBox) => {
              const cls =
                catBox.avgPct > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : catBox.avgPct < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500';
              return (
                <div key={catBox.category}>
                  <div
                    style={{
                      position: 'absolute',
                      left: catBox.x,
                      top: catBox.y,
                      width: catBox.w,
                      height: catBox.h,
                    }}
                    className="border border-slate-300/80 dark:border-[#1D2533] pointer-events-none"
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: catBox.x + 1,
                      top: catBox.y + 1,
                      width: Math.max(0, catBox.w - 2),
                      height: catBox.headerH - 1,
                    }}
                    className="px-2 flex items-center justify-between gap-1 bg-slate-100/95 dark:bg-[#121823] text-[10px] z-10 overflow-hidden"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {catBox.label}
                    </span>
                    <span className={`font-mono tabular-nums font-semibold shrink-0 ${cls}`}>
                      {formatSigned(catBox.avgPct, 2, '%')}
                    </span>
                  </div>
                  {catBox.tiles.map((t) => {
                    const q = t.item.quote;
                    const c = interpolateColor(q.changePercent, maxAbs, darkMode);
                    const isMatch =
                      !query ||
                      q.shortName.toLowerCase().includes(query) ||
                      q.label.toLowerCase().includes(query) ||
                      q.symbol.toLowerCase().includes(query);
                    const isSelected = selectedTile?.symbol === q.symbol;
                    const showValue = t.w >= 48 && t.h >= 34;
                    const showPrice = t.w >= 86 && t.h >= 56;
                    return (
                      <button
                        key={q.symbol}
                        type="button"
                        onClick={() =>
                          setSelectedTile({
                            symbol: q.symbol,
                            label: `${q.shortName} · ${q.label}`,
                            decimals: q.decimals,
                            unit: q.unit ?? '',
                            price: q.price,
                            subline: `${CATEGORY_LABELS[q.category]} · Sesión ${formatSigned(q.changePercent, 2, '%')}`,
                          })
                        }
                        onMouseMove={(e) =>
                          handleMouseMove(e, {
                            symbol: q.shortName,
                            title: q.label,
                            groupLabel: CATEGORY_LABELS[q.category],
                            price: `${formatNumber(q.price, q.decimals)}${q.unit ?? ''}`,
                            primaryLabel: 'Sesión',
                            primaryVal: q.changePercent,
                            primaryText: formatSigned(q.changePercent, 2, '%'),
                            lines: [
                              { k: 'Ticker Yahoo', v: q.symbol },
                              { k: 'Cierre previo', v: `${formatNumber(q.previousClose, q.decimals)}${q.unit ?? ''}` },
                              { k: 'Variación', v: formatSigned(q.change, q.decimals) },
                            ],
                            verdict:
                              q.changePercent > 0.3
                                ? 'Movimiento alcista en la sesión.'
                                : q.changePercent < -0.3
                                  ? 'Presión bajista en la sesión.'
                                  : 'Sesión lateral / rango estrecho.',
                          })
                        }
                        style={{
                          position: 'absolute',
                          left: t.x + 1,
                          top: t.y + 1,
                          width: Math.max(0, t.w - 2),
                          height: Math.max(0, t.h - 2),
                          backgroundColor: c.bg,
                          color: c.fg,
                          opacity: isMatch ? 1 : 0.16,
                        }}
                        className={`flex flex-col items-center justify-center p-1 text-center leading-tight transition-opacity overflow-hidden hover:brightness-110 ${
                          isSelected ? 'ring-2 ring-white dark:ring-sky-300 z-20' : ''
                        }`}
                      >
                        <span className="font-mono font-bold text-xs truncate max-w-full">
                          {q.shortName}
                        </span>
                        {showValue && (
                          <span className="font-mono tabular-nums text-[11px] opacity-95 mt-0.5">
                            {formatSigned(q.changePercent, 2, '%')}
                          </span>
                        )}
                        {showPrice && (
                          <span className="font-mono tabular-nums text-[9.5px] opacity-75 mt-0.5">
                            {formatNumber(q.price, q.decimals)}
                            {q.unit ?? ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}

          {/* Rich Floating Tooltip */}
          {hover && (
            <div
              style={{
                position: 'absolute',
                left: Math.min(Math.max(10, hover.x + 16), Math.max(10, dims.w - 270)),
                top: Math.min(Math.max(10, hover.y + 16), Math.max(10, dims.h - 200)),
              }}
              className="pointer-events-none z-40 w-[256px] rounded-xl bg-slate-950/95 text-slate-100 border border-slate-700/80 shadow-xl p-3 text-[11px] flex flex-col gap-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-sm text-white leading-none">
                    {hover.symbol}
                  </div>
                  <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                    {hover.groupLabel}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="font-semibold text-white">{hover.price}</div>
                  <div
                    className={`text-[11px] font-semibold ${
                      hover.primaryVal > 0
                        ? 'text-emerald-400'
                        : hover.primaryVal < 0
                          ? 'text-rose-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {hover.primaryText}
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-800 pt-1.5 flex flex-col gap-1 font-mono tabular-nums text-[10.5px]">
                {hover.lines.map((ln) => (
                  <div key={ln.k} className="flex items-center justify-between gap-2">
                    <span className="font-sans text-slate-400">{ln.k}</span>
                    <span className={ln.cls ?? 'text-slate-100'}>{ln.v}</span>
                  </div>
                ))}
              </div>
              <div className="text-[10.5px] text-slate-300 border-t border-slate-800 pt-1.5 leading-snug">
                {hover.verdict}
              </div>
            </div>
          )}
        </div>
        <div className="px-2 pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8B98AB]">
          <span>
            {mode === 'sectors'
              ? 'Clic en la cabecera de un sector para hacer zoom · Clic en cualquier acción para ver su gráfico en vivo'
              : 'Mapa global en tiempo real de índices, bonos, divisas, materias primas y cripto'}
          </span>
          <span className="font-mono">
            {mode === 'sectors' ? 'Fuente: Yahoo Finance · 11 ETFs SPDR' : 'Fuente: Yahoo Finance'}
          </span>
        </div>
      </div>

      {/* Selected Tile Focal Live Chart Panel */}
      {selectedTile && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="text-xs text-slate-600 dark:text-[#9AA7B8]">
              <strong className="font-mono text-slate-900 dark:text-slate-100">{selectedTile.label}</strong>
              {selectedTile.subline && <span className="ml-2 font-mono">{selectedTile.subline}</span>}
            </div>
            <div className="flex items-center gap-3">
              {(SUPPORTED_OPTIONS.has(selectedTile.symbol) ||
                (selectedTile.sectorEtf && SUPPORTED_OPTIONS.has(selectedTile.sectorEtf))) && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToOptions(
                      SUPPORTED_OPTIONS.has(selectedTile.symbol)
                        ? selectedTile.symbol
                        : selectedTile.sectorEtf!
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Opciones{' '}
                  {SUPPORTED_OPTIONS.has(selectedTile.symbol)
                    ? selectedTile.symbol
                    : selectedTile.sectorEtf}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTile(null)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
                Cerrar
              </button>
            </div>
          </div>
          <AssetChartPanel
            symbol={selectedTile.symbol}
            label={selectedTile.label}
            decimals={selectedTile.decimals}
            unit={selectedTile.unit}
            darkMode={darkMode}
            onJumpToOptions={onJumpToOptions}
            height={300}
          />
        </div>
      )}

      {/* Top 5 Gainers & Top 5 Losers Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
          <h3 className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 mb-3">
            Mayor entrada / avance ({mode === 'multi' ? 'Sesión' : metricLabel})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-[#1B2330] text-xs font-mono tabular-nums">
            {topMovers.gainers.map((m) => (
              <button
                key={m.chartSym}
                type="button"
                onClick={() =>
                  setSelectedTile({
                    symbol: m.chartSym,
                    label: `${m.symbol} · ${m.sub}`,
                    decimals: 2,
                    unit: mode === 'sectors' ? '$' : '',
                  })
                }
                className="w-full py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#161D29] px-1 rounded transition-colors"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{m.symbol}</span>
                  <span className="font-sans text-[11px] text-slate-500 dark:text-[#8B98AB]">{m.sub}</span>
                </div>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">{m.text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
          <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400 mb-3">
            Mayor salida / caída ({mode === 'multi' ? 'Sesión' : metricLabel})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-[#1B2330] text-xs font-mono tabular-nums">
            {topMovers.losers.map((m) => (
              <button
                key={m.chartSym}
                type="button"
                onClick={() =>
                  setSelectedTile({
                    symbol: m.chartSym,
                    label: `${m.symbol} · ${m.sub}`,
                    decimals: 2,
                    unit: mode === 'sectors' ? '$' : '',
                  })
                }
                className="w-full py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#161D29] px-1 rounded transition-colors"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{m.symbol}</span>
                  <span className="font-sans text-[11px] text-slate-500 dark:text-[#8B98AB]">{m.sub}</span>
                </div>
                <span className="font-semibold text-rose-600 dark:text-rose-400">{m.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
