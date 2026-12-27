import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Check,
  Download,
  FolderPlus,
  Grid2X2,
  LineChart as LineChartIcon,
  ListPlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AiDiscoverAsset,
  AiDiscoverResponse,
  CustomWatchlist,
  MarketQuote,
  NamedPortfolio,
  PortfolioPosition,
  SearchAssetResult,
} from '../types/terminal';
import { formatNumber, formatSigned } from '../lib/format';
import { AssetChartPanel } from './AssetChartPanel';
import { Sparkline } from './Sparkline';

interface DiscoverHubViewProps {
  quotes: MarketQuote[];
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
}

type HubSubTab = 'buscar' | 'listas' | 'carteras';
type GridLayout = '1' | '2' | '4';

interface BatchQuoteItem {
  symbol: string;
  name: string;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency?: string;
  sparkline: number[];
  dayHigh?: number;
  dayLow?: number;
  hasOptionsLikely: boolean;
}

const LS_WATCHLISTS = 'cauce:watchlists-v1';
const LS_PORTFOLIOS = 'cauce:portfolios-v1';
const LS_LEGACY_PORTFOLIO = 'cauce:portfolio-v1';
const LS_PINNED_CHARTS = 'cauce:hub-charts-v1';

const DEFAULT_WATCHLISTS: CustomWatchlist[] = [
  { id: 'wl-fav', name: 'Favoritos', symbols: ['^GSPC', '^NDX', 'NVDA', 'AAPL', 'TLT', 'GC=F', 'BTC-USD'], createdAt: Date.now() },
  { id: 'wl-ia', name: 'IA y Semis', symbols: ['NVDA', 'MSFT', 'GOOGL', 'META', 'AVGO', 'AMD', 'SMH', 'TSM'], createdAt: Date.now() },
  { id: 'wl-hedge', name: 'Coberturas Macro', symbols: ['TLT', 'SHY', 'GLD', 'SLV', 'UUP', '^VIX', 'HYG', 'XLU'], createdAt: Date.now() },
];

const AI_QUICK_PROMPTS = [
  'Empresas beneficiadas por centros de datos de IA y energía nuclear',
  'Coberturas defensivas si sube la inflación y cae la bolsa',
  'Acciones españolas y europeas líquidas con alto dividendo',
  'Activos ligados a cobre, oro, plata y uranio',
  'Beneficiarios si la Fed baja tipos de interés rápido',
  'Tecnológicas de ciberseguridad y software cloud con opciones',
];

const EXPLORE_GROUPS: Array<{ id: string; label: string; symbols: string[] }> = [
  { id: 'indices', label: 'Índices', symbols: ['^GSPC', '^NDX', '^DJI', '^RUT', '^IBEX', '^STOXX50E', '^N225', '^VIX'] },
  { id: 'tech', label: 'Tech e IA', symbols: ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'TSLA', 'PLTR'] },
  { id: 'semis', label: 'Semis', symbols: ['SMH', 'SOXX', 'AVGO', 'AMD', 'TSM', 'ASML', 'MU', 'ARM'] },
  { id: 'bonos', label: 'Bonos', symbols: ['SHY', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'EMB', 'BND'] },
  { id: 'materias', label: 'Materias', symbols: ['GC=F', 'SI=F', 'CL=F', 'HG=F', 'GLD', 'SLV', 'URA', 'COPX'] },
  { id: 'divisas', label: 'Divisas', symbols: ['EURUSD=X', 'GBPUSD=X', 'USDJPY=X', 'USDCHF=X', 'DX-Y.NYB', 'MXN=X'] },
  { id: 'cripto', label: 'Cripto', symbols: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'IBIT', 'ETHA', 'COIN', 'MSTR'] },
  { id: 'espana', label: 'España / EU', symbols: ['SAN.MC', 'BBVA.MC', 'IBE.MC', 'ITX.MC', 'REP.MC', 'TEF.MC', 'ASML.AS', 'SAP.DE'] },
];

const ASSET_CLASSES: PortfolioPosition['assetClass'][] = [
  'Renta Variable',
  'Bonos / Crédito',
  'Divisas',
  'Materias Primas',
  'Cripto',
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore
  }
}

function loadInitialPortfolios(): NamedPortfolio[] {
  const existing = readJson<NamedPortfolio[] | null>(LS_PORTFOLIOS, null);
  if (existing && existing.length > 0) return existing;
  const legacy = readJson<PortfolioPosition[]>(LS_LEGACY_PORTFOLIO, []);
  return [
    {
      id: 'pf-main',
      name: 'Cartera Principal',
      positions: Array.isArray(legacy) ? legacy : [],
      createdAt: Date.now(),
    },
  ];
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function mapOptionsSymbol(sym: string): string {
  const u = sym.toUpperCase();
  if (u === '^GSPC') return 'SPX';
  if (u === '^NDX') return 'NDX';
  if (u === '^VIX') return 'VIX';
  if (u === '^RUT') return 'RUT';
  return u;
}

export function DiscoverHubView({ quotes, darkMode, onJumpToOptions }: DiscoverHubViewProps) {
  const [subTab, setSubTab] = useState<HubSubTab>('buscar');
  const [searchMode, setSearchMode] = useState<'ai' | 'direct'>('ai');
  const [query, setQuery] = useState('');
  const [exploreGroup, setExploreGroup] = useState('indices');

  // Search results state
  const [directResults, setDirectResults] = useState<SearchAssetResult[]>([]);
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  const [aiResult, setAiResult] = useState<AiDiscoverResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Multi-chart TradingView workspace
  const [pinnedCharts, setPinnedCharts] = useState<string[]>(() => {
    const saved = readJson<string[]>(LS_PINNED_CHARTS, []);
    return saved.length > 0 ? saved.slice(0, 4) : ['^GSPC'];
  });
  const [gridLayout, setGridLayout] = useState<GridLayout>('1');
  const chartSectionRef = useRef<HTMLDivElement | null>(null);

  // Watchlists
  const [watchlists, setWatchlists] = useState<CustomWatchlist[]>(() =>
    readJson<CustomWatchlist[]>(LS_WATCHLISTS, DEFAULT_WATCHLISTS)
  );
  const [activeWlId, setActiveWlId] = useState<string>(() => {
    const loaded = readJson<CustomWatchlist[]>(LS_WATCHLISTS, DEFAULT_WATCHLISTS);
    return loaded[0]?.id ?? 'wl-fav';
  });
  const [newWlName, setNewWlName] = useState('');
  const [wlAddInput, setWlAddInput] = useState('');

  // Portfolios
  const [portfolios, setPortfolios] = useState<NamedPortfolio[]>(loadInitialPortfolios);
  const [activePfId, setActivePfId] = useState<string>(() => loadInitialPortfolios()[0]?.id ?? 'pf-main');
  const [newPfName, setNewPfName] = useState('');

  // Add-to-portfolio modal
  const [modalPos, setModalPos] = useState<{
    symbol: string;
    name: string;
    price: number;
    assetClass: PortfolioPosition['assetClass'];
  } | null>(null);
  const [posSide, setPosSide] = useState<'largo' | 'corto'>('largo');
  const [posShares, setPosShares] = useState('10');
  const [posCost, setPosCost] = useState('');
  const [posNote, setPosNote] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Batch quotes cache for explore + active watchlist + active portfolio
  const [batchMap, setBatchMap] = useState<Record<string, BatchQuoteItem>>({});
  const [batchLoading, setBatchLoading] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2400);
  }, []);

  // Persist watchlists, portfolios, pinned charts
  useEffect(() => writeJson(LS_WATCHLISTS, watchlists), [watchlists]);
  useEffect(() => writeJson(LS_PORTFOLIOS, portfolios), [portfolios]);
  useEffect(() => writeJson(LS_PINNED_CHARTS, pinnedCharts), [pinnedCharts]);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === activeWlId) ?? watchlists[0] ?? null,
    [watchlists, activeWlId]
  );

  const activePortfolio = useMemo(
    () => portfolios.find((p) => p.id === activePfId) ?? portfolios[0] ?? null,
    [portfolios, activePfId]
  );

  // Fetch batch quotes for visible symbols
  const fetchBatchQuotes = useCallback(async (symbols: string[]) => {
    const uniq = Array.from(new Set(symbols.map((s) => s.toUpperCase()).filter(Boolean))).slice(0, 30);
    if (uniq.length === 0) return;
    setBatchLoading(true);
    try {
      const r = await fetch(`/api/quotes/batch?symbols=${encodeURIComponent(uniq.join(','))}`);
      const json = (await r.json()) as { quotes?: BatchQuoteItem[] };
      if (Array.isArray(json.quotes)) {
        setBatchMap((prev) => {
          const next = { ...prev };
          for (const q of json.quotes!) next[q.symbol.toUpperCase()] = q;
          return next;
        });
      }
    } catch {
      // ignore transient error
    } finally {
      setBatchLoading(false);
    }
  }, []);

  useEffect(() => {
    const syms: string[] = [];
    const exp = EXPLORE_GROUPS.find((g) => g.id === exploreGroup);
    if (subTab === 'buscar' && exp) syms.push(...exp.symbols);
    if (subTab === 'listas' && activeWatchlist) syms.push(...activeWatchlist.symbols);
    if (subTab === 'carteras' && activePortfolio) syms.push(...activePortfolio.positions.map((p) => p.symbol));
    if (syms.length > 0) fetchBatchQuotes(syms);
  }, [subTab, exploreGroup, activeWatchlist, activePortfolio, fetchBatchQuotes]);

  // Helper to resolve live price from either global quotes or batchMap
  const getQuoteFor = useCallback(
    (sym: string): { name: string; price: number | null; changePercent: number | null; sparkline: number[]; currency?: string } => {
      const u = sym.toUpperCase();
      const b = batchMap[u];
      if (b) return { name: b.name, price: b.price, changePercent: b.changePercent, sparkline: b.sparkline, currency: b.currency };
      const g = quotes.find((q) => q.symbol.toUpperCase() === u);
      if (g) return { name: g.label, price: g.price, changePercent: g.changePercent, sparkline: g.sparkline, currency: g.currency };
      return { name: u, price: null, changePercent: null, sparkline: [] };
    },
    [batchMap, quotes]
  );

  // Actions: Open Chart / Pin to Multi-Chart Grid
  const openChart = (sym: string, addToGrid = false) => {
    const u = sym.trim().toUpperCase();
    if (!u) return;
    setPinnedCharts((prev) => {
      if (addToGrid) {
        if (prev.includes(u)) return prev;
        const next = [...prev, u].slice(-4);
        if (next.length >= 2 && gridLayout === '1') setGridLayout('2');
        if (next.length >= 3) setGridLayout('4');
        return next;
      }
      if (gridLayout === '1') return [u];
      if (prev.includes(u)) return prev;
      return [u, ...prev.slice(0, gridLayout === '2' ? 1 : 3)];
    });
    setSubTab('buscar');
    window.setTimeout(() => chartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
  };

  const removePinnedChart = (sym: string) => {
    setPinnedCharts((prev) => {
      const next = prev.filter((s) => s !== sym);
      return next.length > 0 ? next : ['^GSPC'];
    });
  };

  // Actions: Watchlists
  const addSymbolToWatchlist = (sym: string, wlId?: string) => {
    const u = sym.trim().toUpperCase();
    const targetId = wlId ?? activeWatchlist?.id;
    if (!u || !targetId) return;
    setWatchlists((prev) =>
      prev.map((w) =>
        w.id === targetId && !w.symbols.includes(u) ? { ...w, symbols: [...w.symbols, u] } : w
      )
    );
    const wlName = watchlists.find((w) => w.id === targetId)?.name ?? 'lista';
    showToast(`${u} añadido a "${wlName}"`);
  };

  const removeSymbolFromWatchlist = (wlId: string, sym: string) => {
    setWatchlists((prev) =>
      prev.map((w) => (w.id === wlId ? { ...w, symbols: w.symbols.filter((s) => s !== sym) } : w))
    );
  };

  const createWatchlist = () => {
    const name = newWlName.trim();
    if (!name) return;
    const id = `wl-${Date.now()}`;
    setWatchlists((prev) => [...prev, { id, name, symbols: [], createdAt: Date.now() }]);
    setActiveWlId(id);
    setNewWlName('');
    showToast(`Lista "${name}" creada`);
  };

  const deleteWatchlist = (id: string) => {
    if (watchlists.length <= 1) return;
    const next = watchlists.filter((w) => w.id !== id);
    setWatchlists(next);
    if (activeWlId === id) setActiveWlId(next[0].id);
  };

  // Actions: Portfolios
  const openAddPositionModal = (
    symbol: string,
    name: string,
    price: number | null,
    assetClass: PortfolioPosition['assetClass'] = 'Renta Variable'
  ) => {
    const p = price && price > 0 ? price : getQuoteFor(symbol).price ?? 0;
    setModalPos({ symbol: symbol.toUpperCase(), name, price: p, assetClass });
    setPosSide('largo');
    setPosShares('10');
    setPosCost(p > 0 ? p.toFixed(2) : '');
    setPosNote('');
  };

  const confirmAddPosition = () => {
    if (!modalPos || !activePortfolio) return;
    const shares = Number(posShares);
    const avgCost = Number(posCost);
    if (!Number.isFinite(shares) || shares <= 0 || !Number.isFinite(avgCost) || avgCost <= 0) return;
    const newPos: PortfolioPosition = {
      id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: modalPos.symbol,
      name: modalPos.name,
      side: posSide,
      assetClass: modalPos.assetClass,
      shares,
      avgCost,
      note: posNote.trim() || undefined,
      addedAt: Date.now(),
    };
    setPortfolios((prev) =>
      prev.map((pf) => (pf.id === activePortfolio.id ? { ...pf, positions: [newPos, ...pf.positions] } : pf))
    );
    showToast(`${modalPos.symbol} añadido a "${activePortfolio.name}"`);
    setModalPos(null);
    fetchBatchQuotes([modalPos.symbol]);
  };

  const removePosition = (pfId: string, posId: string) => {
    setPortfolios((prev) =>
      prev.map((pf) => (pf.id === pfId ? { ...pf, positions: pf.positions.filter((x) => x.id !== posId) } : pf))
    );
  };

  const createPortfolio = () => {
    const name = newPfName.trim();
    if (!name) return;
    const id = `pf-${Date.now()}`;
    setPortfolios((prev) => [...prev, { id, name, positions: [], createdAt: Date.now() }]);
    setActivePfId(id);
    setNewPfName('');
    showToast(`Cartera "${name}" creada`);
  };

  const deletePortfolio = (id: string) => {
    if (portfolios.length <= 1) return;
    const next = portfolios.filter((p) => p.id !== id);
    setPortfolios(next);
    if (activePfId === id) setActivePfId(next[0].id);
  };

  // Run Direct or AI Search
  const runDirectSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setDirectLoading(true);
    setDirectError(null);
    try {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const j = (await r.json()) as { results?: SearchAssetResult[]; error?: string };
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setDirectResults(j.results ?? []);
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : 'Error buscando activos.');
    } finally {
      setDirectLoading(false);
    }
  };

  const runAiDiscover = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const r = await fetch('/api/ai/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const j = (await r.json()) as AiDiscoverResponse & { error?: string };
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setAiResult(j);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error ejecutando la búsqueda IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    if (searchMode === 'ai') runAiDiscover(query);
    else runDirectSearch(query);
  };

  // Portfolio live valuation metrics
  const portfolioMetrics = useMemo(() => {
    const rows = (activePortfolio?.positions ?? []).map((p) => {
      const q = getQuoteFor(p.symbol);
      const current = q.price ?? p.avgCost;
      const mult = p.side === 'largo' ? 1 : -1;
      const marketValue = current * p.shares;
      const costBasis = p.avgCost * p.shares;
      const pnl = (current - p.avgCost) * p.shares * mult;
      const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : 0;
      const dayPct = q.changePercent ?? 0;
      const dayPnl = (marketValue * dayPct) / 100 * mult;
      return { pos: p, current, marketValue, costBasis, pnl, pnlPct, dayPct, dayPnl };
    });

    const totalVal = rows.reduce((s, r) => s + r.marketValue, 0);
    const totalCost = rows.reduce((s, r) => s + r.costBasis, 0);
    const totalPnl = rows.reduce((s, r) => s + r.pnl, 0);
    const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
    const totalDayPnl = rows.reduce((s, r) => s + r.dayPnl, 0);

    const byClass: Record<string, number> = {};
    for (const r of rows) {
      byClass[r.pos.assetClass] = (byClass[r.pos.assetClass] ?? 0) + r.marketValue;
    }

    return { rows, totalVal, totalCost, totalPnl, totalPnlPct, totalDayPnl, byClass };
  }, [activePortfolio, getQuoteFor]);

  const displayedCharts = useMemo(() => {
    const cap = gridLayout === '1' ? 1 : gridLayout === '2' ? 2 : 4;
    return pinnedCharts.slice(0, cap);
  }, [pinnedCharts, gridLayout]);

  const classColor: Record<string, string> = {
    'Renta Variable': 'bg-blue-500',
    'Bonos / Crédito': 'bg-emerald-500',
    Divisas: 'bg-amber-500',
    'Materias Primas': 'bg-orange-500',
    Cripto: 'bg-violet-500',
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Toast feedback */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium shadow-xl flex items-center gap-2">
          <Check className="w-3.5 h-3.5" />
          {toast}
        </div>
      )}

      {/* Top Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
          {(
            [
              { id: 'buscar', label: 'Buscador IA y Gráficos', icon: Sparkles },
              { id: 'listas', label: `Listas (${watchlists.length})`, icon: ListPlus },
              { id: 'carteras', label: `Carteras (${portfolios.length})`, icon: Wallet },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subTab === tab.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            const all = [
              ...(activeWatchlist?.symbols ?? []),
              ...(activePortfolio?.positions.map((p) => p.symbol) ?? []),
              ...(EXPLORE_GROUPS.find((g) => g.id === exploreGroup)?.symbols ?? []),
            ];
            fetchBatchQuotes(all);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#243041] text-slate-600 dark:text-[#98A6B8] hover:bg-slate-100 dark:hover:bg-[#171E2A]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${batchLoading ? 'animate-spin' : ''}`} />
          Actualizar precios
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: BUSCADOR IA, DIRECTO & CUADRÍCULA DE GRÁFICOS TRADINGVIEW    */}
      {/* =================================================================== */}
      {subTab === 'buscar' && (
        <div className="flex flex-col gap-5">
          {/* Unified Search Hero */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Buscador Universal Multi-Activo con IA
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Busca por ticker, empresa o describe cualquier tesis, sector o motivo macro y abre sus gráficos en vivo.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                <button
                  type="button"
                  onClick={() => setSearchMode('ai')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    searchMode === 'ai'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  Por motivo (IA)
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode('direct')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    searchMode === 'direct'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  Ticker / Empresa
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitSearch} className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#273244] bg-slate-50 dark:bg-[#151C27] focus-within:ring-2 focus-within:ring-blue-500">
                {searchMode === 'ai' ? (
                  <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
                ) : (
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    searchMode === 'ai'
                      ? 'Ej: Activos para cubrirme si repunta la inflación y el petróleo sube...'
                      : 'Ej: NVDA, AAPL, Santander, Inditex, bitcoin, oro, S&P 500, TLT...'
                  }
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button type="button" onClick={() => setQuery('')} className="text-slate-400 hover:text-slate-700">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={aiLoading || directLoading || !query.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {(aiLoading || directLoading) && <Loader2 className="w-4 h-4 animate-spin" />}
                {searchMode === 'ai' ? 'Buscar con IA' : 'Buscar'}
              </button>
            </form>

            {/* Quick AI Idea Chips */}
            {searchMode === 'ai' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {AI_QUICK_PROMPTS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => {
                      setQuery(idea);
                      runAiDiscover(idea);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-full border border-slate-200 dark:border-[#243041] text-slate-600 dark:text-[#98A6B8] hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* AI Search Error / Results */}
          {aiError && searchMode === 'ai' && (
            <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              {aiError}
            </div>
          )}

          {aiResult && searchMode === 'ai' && (
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      Selección IA
                    </span>
                    {aiResult.themeTags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#1A2230] text-slate-600 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {aiResult.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const name = aiResult.themeTags[0] || `IA · ${aiResult.query.slice(0, 20)}`;
                    const id = `wl-${Date.now()}`;
                    setWatchlists((prev) => [
                      ...prev,
                      { id, name, symbols: aiResult.assets.map((a) => a.symbol), createdAt: Date.now() },
                    ]);
                    setActiveWlId(id);
                    showToast(`Lista "${name}" creada con ${aiResult.assets.length} activos`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] whitespace-nowrap"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Guardar selección como lista
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {aiResult.assets.map((a: AiDiscoverAsset) => {
                  const up = (a.changePercent ?? 0) >= 0;
                  const biasCls =
                    a.bias === 'Alcista'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : a.bias === 'Cobertura'
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-[#1A2230] text-slate-600 dark:text-slate-300';
                  return (
                    <div
                      key={a.symbol}
                      className="rounded-xl border border-slate-200 dark:border-[#202B3B] bg-slate-50/50 dark:bg-[#0D121A] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                                {a.symbol}
                              </span>
                              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${biasCls}`}>
                                {a.bias}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#8B98AB] truncate">{a.name}</div>
                          </div>
                          {a.price !== null && (
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {formatNumber(a.price, a.price >= 1000 ? 1 : 2)}
                              </div>
                              <div className={`text-[11px] font-medium ${up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {formatSigned(a.changePercent ?? 0, 2, '%')}
                              </div>
                            </div>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">{a.reason}</p>
                        {a.sparkline && a.sparkline.length > 2 && (
                          <Sparkline data={a.sparkline} positive={up} width={140} height={24} />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-[#1B2432]">
                        <button
                          type="button"
                          onClick={() => openChart(a.symbol, false)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700"
                        >
                          <LineChartIcon className="w-3 h-3" />
                          Gráfico
                        </button>
                        <button
                          type="button"
                          onClick={() => openChart(a.symbol, true)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#273244] text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]"
                          title="Añadir a cuadrícula multi-gráfico"
                        >
                          <Grid2X2 className="w-3 h-3" />
                          +Grid
                        </button>
                        {a.hasOptionsLikely && (
                          <button
                            type="button"
                            onClick={() => onJumpToOptions(mapOptionsSymbol(a.symbol))}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-slate-200 dark:border-[#273244] text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]"
                          >
                            Opc.
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => addSymbolToWatchlist(a.symbol)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#273244] text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]"
                        >
                          + Lista
                        </button>
                        <button
                          type="button"
                          onClick={() => openAddPositionModal(a.symbol, a.name, a.price, a.assetClass)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#273244] text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]"
                        >
                          + Cartera
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Direct Search Error / Results */}
          {directError && searchMode === 'direct' && (
            <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              {directError}
            </div>
          )}

          {directResults.length > 0 && searchMode === 'direct' && (
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 dark:border-[#1B2330] text-xs font-semibold text-slate-700 dark:text-slate-200">
                Resultados en vivo ({directResults.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0D121A] text-slate-500 dark:text-[#7D899B] text-[11px]">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Activo</th>
                      <th className="text-left px-3 py-2 font-medium">Tipo / Bolsa</th>
                      <th className="text-right px-3 py-2 font-medium">Precio</th>
                      <th className="text-right px-3 py-2 font-medium">1D %</th>
                      <th className="text-center px-3 py-2 font-medium">Tendencia</th>
                      <th className="text-right px-4 py-2 font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                    {directResults.map((r) => {
                      const up = (r.changePercent ?? 0) >= 0;
                      return (
                        <tr key={r.symbol} className="hover:bg-slate-50 dark:hover:bg-[#141B26]">
                          <td className="px-4 py-2.5">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.symbol}</div>
                            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] truncate max-w-[240px]">{r.name}</div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {r.typeLabel} {r.exchange ? `· ${r.exchange}` : ''}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {r.price !== null ? formatNumber(r.price, r.price >= 1000 ? 1 : 2) : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono tabular-nums font-medium ${
                              up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.changePercent !== null ? formatSigned(r.changePercent, 2, '%') : '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            {r.sparkline && r.sparkline.length > 2 ? (
                              <div className="flex justify-center">
                                <Sparkline data={r.sparkline} positive={up} width={60} height={20} />
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openChart(r.symbol, false)}
                                className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700"
                              >
                                Gráfico
                              </button>
                              <button
                                type="button"
                                onClick={() => openChart(r.symbol, true)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px] hover:bg-slate-100 dark:hover:bg-[#19212E]"
                              >
                                +Grid
                              </button>
                              {r.hasOptionsLikely && (
                                <button
                                  type="button"
                                  onClick={() => onJumpToOptions(mapOptionsSymbol(r.symbol))}
                                  className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px] hover:bg-slate-100 dark:hover:bg-[#19212E]"
                                >
                                  Opc.
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => addSymbolToWatchlist(r.symbol)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px] hover:bg-slate-100 dark:hover:bg-[#19212E]"
                              >
                                +Lista
                              </button>
                              <button
                                type="button"
                                onClick={() => openAddPositionModal(r.symbol, r.name, r.price)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px] hover:bg-slate-100 dark:hover:bg-[#19212E]"
                              >
                                +Cartera
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Quick Category Explorer Strip */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {EXPLORE_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setExploreGroup(g.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    exploreGroup === g.id
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-[#171E2A] text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
              {(EXPLORE_GROUPS.find((g) => g.id === exploreGroup)?.symbols ?? []).map((sym) => {
                const q = getQuoteFor(sym);
                const up = (q.changePercent ?? 0) >= 0;
                const active = pinnedCharts.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => openChart(sym, false)}
                    className={`text-left p-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-[#202B3B] hover:border-blue-400/60 hover:bg-slate-50 dark:hover:bg-[#151D2A]'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {sym}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-[#8B98AB] truncate">{q.name}</div>
                    <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums text-[11px]">
                      <span className="text-slate-800 dark:text-slate-200">
                        {q.price !== null ? formatNumber(q.price, q.price >= 1000 ? 0 : 2) : '—'}
                      </span>
                      <span className={up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                        {q.changePercent !== null ? formatSigned(q.changePercent, 1, '%') : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Chart TradingView Grid */}
          <div ref={chartSectionRef} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Gráficos en pantalla
                </span>
                {pinnedCharts.map((sym) => (
                  <span
                    key={sym}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#141A24] border border-slate-200 dark:border-[#243041] font-mono text-[11px]"
                  >
                    {sym}
                    {pinnedCharts.length > 1 && (
                      <button type="button" onClick={() => removePinnedChart(sym)} className="text-slate-400 hover:text-rose-500">
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24]">
                {(
                  [
                    { id: '1', label: '1 Gráfico' },
                    { id: '2', label: '2×1' },
                    { id: '4', label: '2×2' },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setGridLayout(l.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      gridLayout === l.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid gap-4 ${gridLayout === '1' ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'}`}>
              {displayedCharts.map((sym) => {
                const q = getQuoteFor(sym);
                return (
                  <AssetChartPanel
                    key={sym}
                    symbol={sym}
                    label={q.name !== sym ? q.name : undefined}
                    decimals={q.price && q.price >= 1000 ? 1 : q.price && q.price < 5 ? 4 : 2}
                    darkMode={darkMode}
                    onJumpToOptions={onJumpToOptions}
                    height={gridLayout === '4' ? 280 : gridLayout === '2' ? 320 : 400}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: LISTAS PERSONALIZADAS (WATCHLISTS)                           */}
      {/* =================================================================== */}
      {subTab === 'listas' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Watchlist selector sidebar */}
          <div className="xl:col-span-3 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Mis Listas</div>
            <div className="flex flex-col gap-1">
              {watchlists.map((wl) => (
                <div
                  key={wl.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                    activeWatchlist?.id === wl.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-100 dark:hover:bg-[#171E2A]'
                  }`}
                  onClick={() => setActiveWlId(wl.id)}
                >
                  <span className="truncate">{wl.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[10px] opacity-70">{wl.symbols.length}</span>
                    {watchlists.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteWatchlist(wl.id);
                        }}
                        className="hover:text-rose-500"
                        title="Eliminar lista"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createWatchlist();
              }}
              className="flex gap-1.5 pt-2 border-t border-slate-100 dark:border-[#1B2330]"
            >
              <input
                type="text"
                value={newWlName}
                onChange={(e) => setNewWlName(e.target.value)}
                placeholder="Nueva lista..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newWlName.trim()}
                className="p-1.5 rounded-lg bg-blue-600 text-white disabled:opacity-40"
                title="Crear lista"
              >
                <FolderPlus className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Active Watchlist Live Table */}
          <div className="xl:col-span-9 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeWatchlist?.name ?? 'Lista'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (wlAddInput.trim()) {
                      addSymbolToWatchlist(wlAddInput);
                      fetchBatchQuotes([wlAddInput.trim().toUpperCase()]);
                      setWlAddInput('');
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={wlAddInput}
                    onChange={(e) => setWlAddInput(e.target.value)}
                    placeholder="Añadir ticker (ej. AMD)"
                    className="w-40 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir
                  </button>
                </form>

                {activeWatchlist && activeWatchlist.symbols.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `lista-${activeWatchlist.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
                        ['Ticker', 'Nombre', 'Precio', 'Cambio 1D %'],
                        activeWatchlist.symbols.map((s) => {
                          const q = getQuoteFor(s);
                          return [s, q.name, q.price ?? '', q.changePercent ?? ''];
                        })
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#273244] text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#19212E]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                )}
              </div>
            </div>

            {activeWatchlist && activeWatchlist.symbols.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0D121A] text-slate-500 dark:text-[#7D899B] text-[11px]">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Activo</th>
                      <th className="text-right px-3 py-2 font-medium">Precio</th>
                      <th className="text-right px-3 py-2 font-medium">1D %</th>
                      <th className="text-center px-3 py-2 font-medium">Tendencia</th>
                      <th className="text-right px-4 py-2 font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                    {activeWatchlist.symbols.map((sym) => {
                      const q = getQuoteFor(sym);
                      const up = (q.changePercent ?? 0) >= 0;
                      return (
                        <tr key={sym} className="hover:bg-slate-50 dark:hover:bg-[#141B26]">
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => openChart(sym, false)}
                              className="text-left group"
                            >
                              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-500">
                                {sym}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] truncate max-w-[220px]">
                                {q.name}
                              </div>
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {q.price !== null ? formatNumber(q.price, q.price >= 1000 ? 1 : 2) : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono tabular-nums font-medium ${
                              up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {q.changePercent !== null ? formatSigned(q.changePercent, 2, '%') : '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            {q.sparkline.length > 2 ? (
                              <div className="flex justify-center">
                                <Sparkline data={q.sparkline} positive={up} width={64} height={20} />
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openChart(sym, false)}
                                className="px-2 py-1 rounded bg-blue-600 text-white text-[11px]"
                              >
                                Gráfico
                              </button>
                              <button
                                type="button"
                                onClick={() => openChart(sym, true)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px]"
                              >
                                +Grid
                              </button>
                              <button
                                type="button"
                                onClick={() => openAddPositionModal(sym, q.name, q.price)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-[#273244] text-[11px]"
                              >
                                +Cartera
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSymbolFromWatchlist(activeWatchlist.id, sym)}
                                className="p-1 text-slate-400 hover:text-rose-500"
                                title="Quitar de la lista"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-[#8B98AB]">
                Esta lista está vacía. Añade un ticker arriba o desde el Buscador IA.
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: CARTERAS PERSONALIZADAS (PORTFOLIOS)                         */}
      {/* =================================================================== */}
      {subTab === 'carteras' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Portfolio selector sidebar */}
          <div className="xl:col-span-3 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Mis Carteras</div>
            <div className="flex flex-col gap-1">
              {portfolios.map((pf) => (
                <div
                  key={pf.id}
                  onClick={() => setActivePfId(pf.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                    activePortfolio?.id === pf.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-100 dark:hover:bg-[#171E2A]'
                  }`}
                >
                  <span className="truncate">{pf.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[10px] opacity-70">{pf.positions.length}</span>
                    {portfolios.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deletePortfolio(pf.id);
                        }}
                        className="hover:text-rose-500"
                        title="Eliminar cartera"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createPortfolio();
              }}
              className="flex gap-1.5 pt-2 border-t border-slate-100 dark:border-[#1B2330]"
            >
              <input
                type="text"
                value={newPfName}
                onChange={(e) => setNewPfName(e.target.value)}
                placeholder="Nueva cartera..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newPfName.trim()}
                className="p-1.5 rounded-lg bg-blue-600 text-white disabled:opacity-40"
                title="Crear cartera"
              >
                <FolderPlus className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Active Portfolio Summary & Positions Table */}
          <div className="xl:col-span-9 flex flex-col gap-4">
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Valor de mercado</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatNumber(portfolioMetrics.totalVal, 2)}
                </div>
              </div>
              <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">P&L No Realizado</div>
                <div
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    portfolioMetrics.totalPnl >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatSigned(portfolioMetrics.totalPnl, 2)} ({formatSigned(portfolioMetrics.totalPnlPct, 2, '%')})
                </div>
              </div>
              <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">P&L Sesión (1D)</div>
                <div
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    portfolioMetrics.totalDayPnl >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatSigned(portfolioMetrics.totalDayPnl, 2)}
                </div>
              </div>
              <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4">
                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Posiciones</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {activePortfolio?.positions.length ?? 0}
                </div>
              </div>
            </div>

            {/* Allocation bar */}
            {portfolioMetrics.totalVal > 0 && (
              <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-200">Distribución por clase</div>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-[#1A2230]">
                  {Object.entries(portfolioMetrics.byClass).map(([cls, val]) => (
                    <div
                      key={cls}
                      style={{ width: `${(val / portfolioMetrics.totalVal) * 100}%` }}
                      className={classColor[cls] ?? 'bg-blue-500'}
                      title={`${cls}: ${((val / portfolioMetrics.totalVal) * 100).toFixed(1)}%`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-[#8B98AB]">
                  {Object.entries(portfolioMetrics.byClass).map(([cls, val]) => (
                    <span key={cls} className="inline-flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${classColor[cls] ?? 'bg-blue-500'}`} />
                      {cls}: <strong className="font-mono text-slate-700 dark:text-slate-200">{((val / portfolioMetrics.totalVal) * 100).toFixed(1)}%</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Positions table */}
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activePortfolio?.name ?? 'Cartera'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddPositionModal('SPY', 'SPDR S&P 500 ETF', getQuoteFor('SPY').price)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nueva posición
                  </button>
                  {portfolioMetrics.rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          `cartera-${(activePortfolio?.name ?? 'principal').toLowerCase().replace(/\s+/g, '-')}.csv`,
                          ['Ticker', 'Lado', 'Clase', 'Cantidad', 'Coste Medio', 'Precio Actual', 'Valor', 'P&L', 'P&L %'],
                          portfolioMetrics.rows.map((r) => [
                            r.pos.symbol,
                            r.pos.side,
                            r.pos.assetClass,
                            r.pos.shares,
                            r.pos.avgCost,
                            r.current,
                            r.marketValue.toFixed(2),
                            r.pnl.toFixed(2),
                            r.pnlPct.toFixed(2),
                          ])
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#273244] text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CSV
                    </button>
                  )}
                </div>
              </div>

              {portfolioMetrics.rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-[#0D121A] text-slate-500 dark:text-[#7D899B] text-[11px]">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium">Activo</th>
                        <th className="text-left px-2 py-2 font-medium">Lado</th>
                        <th className="text-right px-3 py-2 font-medium">Cant.</th>
                        <th className="text-right px-3 py-2 font-medium">Coste</th>
                        <th className="text-right px-3 py-2 font-medium">Actual</th>
                        <th className="text-right px-3 py-2 font-medium">Valor</th>
                        <th className="text-right px-3 py-2 font-medium">P&L</th>
                        <th className="text-right px-4 py-2 font-medium">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                      {portfolioMetrics.rows.map((r) => {
                        const up = r.pnl >= 0;
                        return (
                          <tr key={r.pos.id} className="hover:bg-slate-50 dark:hover:bg-[#141B26]">
                            <td className="px-4 py-2.5">
                              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {r.pos.symbol}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">
                                {r.pos.assetClass}
                                {r.pos.note ? ` · ${r.pos.note}` : ''}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded uppercase ${
                                  r.pos.side === 'largo'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {r.pos.side}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.pos.shares}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.pos.avgCost, 2)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatNumber(r.current, 2)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.marketValue, 2)}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-mono tabular-nums font-medium ${
                                up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatSigned(r.pnl, 2)} ({formatSigned(r.pnlPct, 1, '%')})
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openChart(r.pos.symbol, false)}
                                  className="px-2 py-1 rounded bg-blue-600 text-white text-[11px]"
                                >
                                  Gráfico
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removePosition(activePortfolio!.id, r.pos.id)}
                                  className="p-1 text-slate-400 hover:text-rose-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-[#8B98AB]">
                  Sin posiciones todavía en esta cartera. Pulsa «Nueva posición» o añádelas desde el Buscador IA o Listas.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Position Modal */}
      {modalPos && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#273244] rounded-xl p-5 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Añadir posición a «{activePortfolio?.name}»
              </h3>
              <button type="button" onClick={() => setModalPos(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-slate-500">Ticker</span>
                <input
                  type="text"
                  value={modalPos.symbol}
                  onChange={(e) => setModalPos({ ...modalPos, symbol: e.target.value.toUpperCase() })}
                  className="px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-500">Lado</span>
                <select
                  value={posSide}
                  onChange={(e) => setPosSide(e.target.value as 'largo' | 'corto')}
                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                >
                  <option value="largo">Largo (Compra)</option>
                  <option value="corto">Corto (Venta)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-500">Cantidad</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={posShares}
                  onChange={(e) => setPosShares(e.target.value)}
                  className="px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-500">Precio medio</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={posCost}
                  onChange={(e) => setPosCost(e.target.value)}
                  className="px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                />
              </label>
              <label className="flex flex-col gap-1 col-span-2">
                <span className="text-slate-500">Clase de activo</span>
                <select
                  value={modalPos.assetClass}
                  onChange={(e) => setModalPos({ ...modalPos, assetClass: e.target.value as PortfolioPosition['assetClass'] })}
                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                >
                  {ASSET_CLASSES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 col-span-2">
                <span className="text-slate-500">Nota (opcional)</span>
                <input
                  type="text"
                  value={posNote}
                  onChange={(e) => setPosNote(e.target.value)}
                  placeholder="Motivo de entrada o tesis..."
                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalPos(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#273244] text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmAddPosition}
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                Guardar en cartera
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
