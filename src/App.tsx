import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Briefcase,
  Landmark,
  Layers,
  Menu,
  Moon,
  Radar,
  RefreshCw,
  Search,
  Sun,
  Target,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  DarkPoolSnapshot,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  NewsItem,
  OptionsFlowSnapshot,
  RadarEconomyCode,
  SectorFlowSnapshot,
  ViewId,
  WatchlistAlert,
} from './types/terminal';
import { OverviewView } from './components/OverviewView';
import { ScenariosView } from './components/ScenariosView';
import { HeatmapView } from './components/HeatmapView';
import { LiquidityView } from './components/LiquidityView';
import { OptionsFlowView } from './components/OptionsFlowView';
import { DarkPoolView } from './components/DarkPoolView';
import { MoneyFlowView } from './components/MoneyFlowView';
import { CapitalStreamsView } from './components/CapitalStreamsView';
import { GlobalRadarView, type RadarSubTab } from './components/GlobalRadarView';
import { DeskView, type DeskSubTab } from './components/DeskView';
import { CommandPalette } from './components/CommandPalette';
import { OptionsStrategyTab } from './components/OptionsStrategyTab';
import { DiscoverHubView } from './components/DiscoverHubView';

type CapitalSubTab = 'corrientes' | 'heatmap' | 'rrg';
type OpcionesSubTab = 'gex' | 'darkpool' | 'estrategias';

const NAV_ITEMS: Array<{ id: ViewId; label: string; title: string; icon: typeof Activity }> = [
  { id: 'resumen', label: 'Resumen', title: 'Resumen de Mesa', icon: Activity },
  { id: 'buscador', label: 'Buscador', title: 'Buscador IA, Gráficos, Listas y Carteras', icon: Search },
  { id: 'escenarios', label: 'Escenarios', title: 'Escenarios Operativos', icon: Target },
  { id: 'capital', label: 'Capital y Flujo', title: 'Capital y Flujo', icon: ArrowLeftRight },
  { id: 'opciones', label: 'Opciones y Dark Pool', title: 'Opciones y Dark Pool', icon: Layers },
  { id: 'liquidez', label: 'Liquidez', title: 'Fontanería y Liquidez', icon: Landmark },
  { id: 'macro', label: 'Macro Global', title: 'Macro Global y Política', icon: Radar },
  { id: 'mesa', label: 'Mesa', title: 'Mesa Cuantitativa', icon: Briefcase },
];

const LS_KEYS = {
  theme: 'cauce:theme',
  alerts: 'cauce:alerts',
  autoRefresh: 'cauce:autorefresh',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState<ViewId>('resumen');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LS_KEYS.theme);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [selectedSymbol, setSelectedSymbol] = useState('^GSPC');
  const [optionsTicker, setOptionsTicker] = useState('SPY');
  const [capitalTab, setCapitalTab] = useState<CapitalSubTab>('corrientes');
  const [opcionesTab, setOpcionesTab] = useState<OpcionesSubTab>('gex');
  const [radarIntent, setRadarIntent] = useState<{
    subTab?: RadarSubTab;
    code?: RadarEconomyCode | null;
  } | null>(null);
  const [deskIntent, setDeskIntent] = useState<{
    subTab?: DeskSubTab;
    prompt?: string | null;
  } | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);

  // Live data states
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [liquidity, setLiquidity] = useState<LiquiditySnapshot | null>(null);
  const [spyOptions, setSpyOptions] = useState<OptionsFlowSnapshot | null>(null);
  const [darkPool, setDarkPool] = useState<DarkPoolSnapshot | null>(null);
  const [sectorFlow, setSectorFlow] = useState<SectorFlowSnapshot | null>(null);
  const [moneyFlow, setMoneyFlow] = useState<MoneyFlowSnapshot | null>(null);
  const [radar, setRadar] = useState<GlobalRadarSnapshot | null>(null);
  const [calendar, setCalendar] = useState<CalendarEvent[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);

  const [liqLoading, setLiqLoading] = useState(true);
  const [liqError, setLiqError] = useState<string | null>(null);
  const [dpLoading, setDpLoading] = useState(true);
  const [dpError, setDpError] = useState<string | null>(null);
  const [flowLoading, setFlowLoading] = useState(true);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [radarLoading, setRadarLoading] = useState(true);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [macroLoading, setMacroLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);

  const [autoRefreshCfg, setAutoRefreshCfg] = useState<{ enabled: boolean; sec: 15 | 30 | 60 }>(() => {
    const saved = readJson<{ enabled?: boolean; sec?: number }>(LS_KEYS.autoRefresh, {});
    const sec = saved.sec === 30 || saved.sec === 60 ? saved.sec : 15;
    return {
      enabled: typeof saved.enabled === 'boolean' ? saved.enabled : true,
      sec,
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.autoRefresh, JSON.stringify(autoRefreshCfg));
    } catch {
      // ignore storage errors
    }
  }, [autoRefreshCfg]);

  // Level alerts created from Options GEX (localStorage)
  const [alerts, setAlerts] = useState<WatchlistAlert[]>(() =>
    readJson<WatchlistAlert[]>(LS_KEYS.alerts, [])
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(LS_KEYS.theme, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.alerts, JSON.stringify(alerts));
    } catch {
      // ignore
    }
  }, [alerts]);

  // Global keyboard shortcut: Cmd+K / Ctrl+K opens Bloomberg-style command palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const fetchMarkets = useCallback(async (force = false) => {
    try {
      const r = await fetch(`/api/markets${force ? '?refresh=1' : ''}`);
      if (!r.ok) return;
      const json = (await r.json()) as { quotes: MarketQuote[]; updatedAt: number };
      if (Array.isArray(json.quotes)) {
        setQuotes(json.quotes);
        setLastSync(json.updatedAt || Date.now());
      }
    } catch {
      // keep previous quotes on transient error
    }
  }, []);

  const fetchLiquidity = useCallback(async (force = false, silent = false) => {
    if (!silent) {
      setLiqLoading(true);
      setLiqError(null);
    }
    try {
      const r = await fetch(`/api/liquidity${force ? '?refresh=1' : ''}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      setLiquidity(json as LiquiditySnapshot);
      setLiqError(null);
      setLastSync(Date.now());
    } catch (err) {
      if (!silent) {
        setLiqError(err instanceof Error ? err.message : 'Error consultando liquidez FRED.');
      }
    } finally {
      if (!silent) setLiqLoading(false);
    }
  }, []);

  const fetchMacro = useCallback(async (force = false, silent = false) => {
    if (!silent) setMacroLoading(true);
    try {
      const qs = force ? '?refresh=1' : '';
      const [calRes, newsRes] = await Promise.all([
        fetch(`/api/calendar${qs}`).then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/news${qs}`).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (calRes?.events) setCalendar(calRes.events as CalendarEvent[]);
      if (newsRes?.items) setNews(newsRes.items as NewsItem[]);
    } catch {
      // keep previous
    } finally {
      if (!silent) setMacroLoading(false);
    }
  }, []);

  const fetchNewsOnly = useCallback(async () => {
    try {
      const r = await fetch('/api/news');
      if (!r.ok) return;
      const json = (await r.json()) as { items?: NewsItem[] };
      if (Array.isArray(json.items)) setNews(json.items);
    } catch {
      // keep previous
    }
  }, []);

  const fetchSpyOptions = useCallback(async (force = false) => {
    try {
      const r = await fetch(`/api/options?symbol=SPY${force ? '&refresh=1' : ''}`);
      if (!r.ok) return;
      const json = (await r.json()) as OptionsFlowSnapshot;
      if (json?.summary) {
        setSpyOptions(json);
        setLastSync(Date.now());
      }
    } catch {
      // keep previous snapshot
    }
  }, []);

  const fetchDarkPoolAndSectors = useCallback(async (force = false, silent = false) => {
    if (!silent) {
      setDpLoading(true);
      setDpError(null);
    }
    const qs = force ? '?refresh=1' : '';
    try {
      const [dpRes, secRes] = await Promise.allSettled([
        fetch(`/api/darkpool${qs}`).then(async (r) => {
          const json = await r.json();
          if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
          return json as DarkPoolSnapshot;
        }),
        fetch(`/api/sector-flow${qs}`).then(async (r) => {
          const json = await r.json();
          if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
          return json as SectorFlowSnapshot;
        }),
      ]);
      if (dpRes.status === 'fulfilled') setDarkPool(dpRes.value);
      if (secRes.status === 'fulfilled') setSectorFlow(secRes.value);
      if (dpRes.status === 'rejected' && secRes.status === 'rejected' && !silent) {
        setDpError(
          dpRes.reason instanceof Error
            ? dpRes.reason.message
            : 'No se pudo conectar con FINRA/CBOE.'
        );
      } else if (dpRes.status === 'fulfilled' || secRes.status === 'fulfilled') {
        setDpError(null);
      }
    } catch (err) {
      if (!silent) {
        setDpError(err instanceof Error ? err.message : 'Error consultando Dark Pool.');
      }
    } finally {
      if (!silent) setDpLoading(false);
    }
  }, []);

  const fetchSectorFlowOnly = useCallback(async () => {
    try {
      const r = await fetch('/api/sector-flow');
      if (!r.ok) return;
      const json = (await r.json()) as SectorFlowSnapshot;
      if (json?.sectors) setSectorFlow(json);
    } catch {
      // keep previous
    }
  }, []);

  const fetchMoneyFlow = useCallback(async (force = false, silent = false) => {
    if (!silent) {
      setFlowLoading(true);
      setFlowError(null);
    }
    try {
      const r = await fetch(`/api/money-flow${force ? '?refresh=1' : ''}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      setMoneyFlow(json as MoneyFlowSnapshot);
      setFlowError(null);
      setLastSync(Date.now());
    } catch (err) {
      if (!silent) {
        setFlowError(err instanceof Error ? err.message : 'Error cargando flujo de dinero.');
      }
    } finally {
      if (!silent) setFlowLoading(false);
    }
  }, []);

  const fetchRadar = useCallback(async (force = false, silent = false) => {
    if (!silent) {
      setRadarLoading(true);
      setRadarError(null);
    }
    try {
      const r = await fetch(`/api/radar${force ? '?refresh=1' : ''}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
      setRadar(json as GlobalRadarSnapshot);
      setRadarError(null);
      setLastSync(Date.now());
    } catch (err) {
      if (!silent) {
        setRadarError(err instanceof Error ? err.message : 'Error consultando radar macro global.');
      }
    } finally {
      if (!silent) setRadarLoading(false);
    }
  }, []);

  // Initial load across all live feeds
  useEffect(() => {
    fetchMarkets(false);
    fetchLiquidity(false, false);
    fetchMoneyFlow(false, false);
    fetchSpyOptions(false);
    fetchDarkPoolAndSectors(false, false);
    fetchRadar(false, false);
    fetchMacro(false, false);
  }, [fetchMarkets, fetchLiquidity, fetchMoneyFlow, fetchSpyOptions, fetchDarkPoolAndSectors, fetchRadar, fetchMacro]);

  // Tiered continuous silent auto-refresh (pauses automatically when tab is hidden)
  useEffect(() => {
    if (!autoRefreshCfg.enabled) return;

    const isVisible = () => document.visibilityState === 'visible';

    const marketsTimer = window.setInterval(() => {
      if (isVisible()) fetchMarkets(false);
    }, autoRefreshCfg.sec * 1000);

    const fastFlowTimer = window.setInterval(() => {
      if (isVisible()) {
        fetchSpyOptions(false);
        fetchMoneyFlow(false, true);
        fetchSectorFlowOnly();
      }
    }, 60_000);

    const newsTimer = window.setInterval(() => {
      if (isVisible()) fetchNewsOnly();
    }, 2 * 60_000);

    const macroTimer = window.setInterval(() => {
      if (isVisible()) {
        fetchLiquidity(false, true);
        fetchRadar(false, true);
        fetchDarkPoolAndSectors(false, true);
        fetchMacro(false, true);
      }
    }, 5 * 60_000);

    const onFocusOrOnline = () => {
      if (document.visibilityState === 'visible') {
        fetchMarkets(false);
        fetchSpyOptions(false);
        fetchMoneyFlow(false, true);
        fetchRadar(false, true);
      }
    };

    document.addEventListener('visibilitychange', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);

    return () => {
      window.clearInterval(marketsTimer);
      window.clearInterval(fastFlowTimer);
      window.clearInterval(newsTimer);
      window.clearInterval(macroTimer);
      document.removeEventListener('visibilitychange', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
    };
  }, [
    autoRefreshCfg.enabled,
    autoRefreshCfg.sec,
    fetchMarkets,
    fetchSpyOptions,
    fetchMoneyFlow,
    fetchSectorFlowOnly,
    fetchNewsOnly,
    fetchLiquidity,
    fetchRadar,
    fetchDarkPoolAndSectors,
    fetchMacro,
  ]);

  const handleGlobalRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      fetchMarkets(true),
      fetchLiquidity(true, true),
      fetchMoneyFlow(true, true),
      fetchSpyOptions(true),
      fetchDarkPoolAndSectors(true, true),
      fetchRadar(true, true),
      fetchMacro(true, true),
    ]);
    setRefreshing(false);
  };

  const handleSelectSymbolAndView = (sym: string) => {
    setSelectedSymbol(sym);
  };

  const handleNavigate = (targetView: ViewId, subTab?: string) => {
    if (targetView === 'capital' && (subTab === 'corrientes' || subTab === 'heatmap' || subTab === 'rrg')) {
      setCapitalTab(subTab);
    } else if (
      targetView === 'opciones' &&
      (subTab === 'gex' || subTab === 'darkpool' || subTab === 'estrategias')
    ) {
      setOpcionesTab(subTab);
    } else if (
      targetView === 'macro' &&
      (subTab === 'radar' || subTab === 'heatmap' || subTab === 'dilema' || subTab === 'calendar')
    ) {
      setRadarIntent({ subTab });
    } else if (
      targetView === 'mesa' &&
      (subTab === 'correlacion' || subTab === 'comparativa' || subTab === 'copiloto')
    ) {
      setDeskIntent({ subTab });
    }
    setView(targetView);
  };

  const handleJumpToOptions = (ticker: string) => {
    setOptionsTicker(ticker);
    setOpcionesTab('gex');
    setView('opciones');
  };

  const handleAskCopilot = (prompt: string) => {
    setDeskIntent({ subTab: 'copiloto', prompt });
    setView('mesa');
  };

  const consumeRadarIntent = useCallback(() => {
    setRadarIntent(null);
  }, []);

  const consumeDeskIntent = useCallback(() => {
    setDeskIntent(null);
  }, []);

  const activeNav = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];

  const triggeredAlertsCount = alerts.filter((a) => {
    const q = quotes.find((item) => item.symbol.toUpperCase() === a.symbol.toUpperCase());
    if (!q || q.price <= 0) return false;
    return a.condition === 'above' ? q.price >= a.targetPrice : q.price <= a.targetPrice;
  }).length;

  const formattedSync = lastSync
    ? new Date(lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-[#0F172A] dark:bg-[#0A0D12] dark:text-[#E6EDF3]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[224px] shrink-0 flex-col border-r border-slate-200 dark:border-[#1B2330] bg-white dark:bg-[#0D1118] sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-[#1B2330]">
          <button
            type="button"
            onClick={() => setView('resumen')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap"
          >
            Cauce
          </button>
        </div>

        <nav className="flex-1 py-4 px-3 flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-[#172030] text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#141A24]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'liquidez' && (liquidity?.alerts?.filter((a) => a.severity !== 'info').length ?? 0) > 0 && (
                  <span className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                    {liquidity?.alerts?.filter((a) => a.severity !== 'info').length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-[#1B2330] text-[11px] text-slate-500 dark:text-[#667385] leading-relaxed">
          <div>Fuentes públicas</div>
          <div>FRED · Tesoro · FINRA · CBOE · World Bank · Yahoo</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0D1118] border-r border-slate-200 dark:border-[#1B2330] flex flex-col z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-[#1B2330]">
              <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Cauce
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                aria-label="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="py-4 px-3 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-[#172030] text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-100 dark:hover:bg-[#141A24]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Strict 3-zone layout) */}
        <header className="h-14 sticky top-0 z-30 bg-white/95 dark:bg-[#0D1118]/95 backdrop-blur border-b border-slate-200 dark:border-[#1B2330] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 dark:text-[#9AA7B8] hover:text-slate-900 dark:hover:text-white"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {activeNav.title}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-2.5 text-xs font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] whitespace-nowrap">
            {formattedSync ? (
              <span>Actualizado {formattedSync}</span>
            ) : (
              <span>Sincronizando...</span>
            )}
            <span className="h-3.5 w-px bg-slate-200 dark:bg-[#243041]" />
            <button
              type="button"
              onClick={() => setAutoRefreshCfg((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`font-sans text-[11px] font-medium transition-colors ${
                autoRefreshCfg.enabled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-[#6C7A8D] hover:text-slate-700 dark:hover:text-slate-200'
              }`}
              title="Activar o pausar la actualización automática continua"
            >
              {autoRefreshCfg.enabled ? 'Auto activo' : 'Auto en pausa'}
            </button>
            {autoRefreshCfg.enabled && (
              <select
                aria-label="Frecuencia de actualización automática"
                value={autoRefreshCfg.sec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val === 15 || val === 30 || val === 60) {
                    setAutoRefreshCfg((prev) => ({ ...prev, sec: val }));
                  }
                }}
                className="bg-transparent border border-slate-200 dark:border-[#273244] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value={15} className="bg-white dark:bg-[#11161F]">15s</option>
                <option value={30} className="bg-white dark:bg-[#11161F]">30s</option>
                <option value={60} className="bg-white dark:bg-[#11161F]">60s</option>
              </select>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141A24] text-xs text-slate-600 dark:text-[#9AA7B8] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              title="Abrir paleta de comandos (Ctrl+K / Cmd+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Comandos</span>
              <span className="hidden xl:inline font-mono text-[10px] opacity-65 ml-1">Ctrl+K</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="p-2 rounded-lg text-slate-600 dark:text-[#9AA7B8] hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors"
              aria-label={darkMode ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleGlobalRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </header>

        {/* Active View Canvas */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {triggeredAlertsCount > 0 && (
            <div className="mb-4 px-4 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-center justify-between gap-4 text-xs">
              <span className="text-amber-800 dark:text-amber-300 font-medium">
                {triggeredAlertsCount}{' '}
                {triggeredAlertsCount === 1
                  ? 'alerta de nivel de opciones ha alcanzado tu objetivo.'
                  : 'alertas de nivel de opciones han alcanzado tu objetivo.'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAlerts((prev) =>
                    prev.filter((a) => {
                      const q = quotes.find((item) => item.symbol.toUpperCase() === a.symbol.toUpperCase());
                      if (!q || q.price <= 0) return true;
                      return !(a.condition === 'above' ? q.price >= a.targetPrice : q.price <= a.targetPrice);
                    })
                  )
                }
                className="text-amber-900 dark:text-amber-200 font-semibold hover:underline whitespace-nowrap"
              >
                Descartar
              </button>
            </div>
          )}

          {(liquidity?.alerts?.filter((a) => a.severity === 'critical' || a.severity === 'warning').length ?? 0) > 0 &&
            view !== 'liquidez' && (
              <div className="mb-4 px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-[#141B26] border border-amber-300/70 dark:border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-800 dark:text-slate-200">
                  <strong className="text-amber-600 dark:text-amber-400 font-semibold">
                    Alerta de liquidez:
                  </strong>{' '}
                  {liquidity!.alerts
                    .filter((a) => a.severity !== 'info')
                    .slice(0, 2)
                    .map((a) => `${a.label} (${a.changeFormatted})`)
                    .join(' · ')}
                </span>
                <button
                  type="button"
                  onClick={() => setView('liquidez')}
                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline whitespace-nowrap"
                >
                  Ver panel
                </button>
              </div>
            )}

          {view === 'resumen' && (
            <OverviewView
              quotes={quotes}
              liquidity={liquidity}
              moneyFlow={moneyFlow}
              spyOptions={spyOptions}
              calendar={calendar}
              news={news}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={handleSelectSymbolAndView}
              onNavigate={handleNavigate}
              onJumpToOptions={handleJumpToOptions}
              darkMode={darkMode}
            />
          )}

          {view === 'escenarios' && (
            <ScenariosView
              quotes={quotes}
              liquidity={liquidity}
              spyOptions={spyOptions}
              darkPool={darkPool}
              moneyFlow={moneyFlow}
              radar={radar}
              calendar={calendar}
              loading={liqLoading && flowLoading}
              darkMode={darkMode}
              onJumpToOptions={handleJumpToOptions}
            />
          )}

          {view === 'capital' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633] self-start">
                {(
                  [
                    { id: 'corrientes', label: 'Corrientes en Vivo' },
                    { id: 'heatmap', label: 'Mapa de Calor' },
                    { id: 'rrg', label: 'Rotación RRG' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCapitalTab(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      capitalTab === t.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {capitalTab === 'corrientes' && (
                <CapitalStreamsView
                  quotes={quotes}
                  moneyFlow={moneyFlow}
                  sectorFlow={sectorFlow}
                  loading={flowLoading && dpLoading}
                  darkMode={darkMode}
                  onJumpToOptions={handleJumpToOptions}
                />
              )}

              {capitalTab === 'heatmap' && (
                <HeatmapView
                  moneyFlow={moneyFlow}
                  quotes={quotes}
                  loading={flowLoading}
                  error={flowError}
                  darkMode={darkMode}
                  onJumpToOptions={handleJumpToOptions}
                  onRetry={() => fetchMoneyFlow(true)}
                />
              )}

              {capitalTab === 'rrg' && (
                <MoneyFlowView
                  data={moneyFlow}
                  loading={flowLoading}
                  error={flowError}
                  darkMode={darkMode}
                  onJumpToOptions={handleJumpToOptions}
                  onSelectSymbol={(sym) => {
                    setSelectedSymbol(sym);
                    setView('resumen');
                  }}
                  onRetry={() => fetchMoneyFlow(true)}
                />
              )}
            </div>
          )}

          {view === 'opciones' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633] self-start">
                {(
                  [
                    { id: 'gex', label: 'Opciones y GEX' },
                    { id: 'darkpool', label: 'Dark Pool y Sectores' },
                    { id: 'estrategias', label: 'Estrategias y Vol.' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOpcionesTab(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      opcionesTab === t.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {opcionesTab === 'gex' && (
                <OptionsFlowView
                  ticker={optionsTicker}
                  onChangeTicker={setOptionsTicker}
                  autoRefresh={autoRefreshCfg.enabled}
                  onCreateAlert={(symbol, targetPrice, condition, note) => {
                    setAlerts((prev) => [
                      {
                        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        symbol,
                        targetPrice,
                        condition,
                        note,
                        createdAt: Date.now(),
                      },
                      ...prev,
                    ]);
                  }}
                  darkMode={darkMode}
                />
              )}

              {opcionesTab === 'darkpool' && (
                <DarkPoolView
                  darkPool={darkPool}
                  sectorFlow={sectorFlow}
                  liquidity={liquidity}
                  spyOptions={spyOptions}
                  loading={dpLoading}
                  error={dpError}
                  darkMode={darkMode}
                  onJumpToOptions={handleJumpToOptions}
                  onCreateAlert={(symbol, targetPrice, condition, note) => {
                    setAlerts((prev) => [
                      {
                        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        symbol,
                        targetPrice,
                        condition,
                        note,
                        createdAt: Date.now(),
                      },
                      ...prev,
                    ]);
                  }}
                  onRetry={() => fetchDarkPoolAndSectors(true)}
                />
              )}

              {opcionesTab === 'estrategias' && (
                <OptionsStrategyTab
                  ticker={optionsTicker}
                  onChangeTicker={setOptionsTicker}
                  darkMode={darkMode}
                  spyOptions={spyOptions}
                />
              )}
            </div>
          )}

          {view === 'liquidez' && (
            <LiquidityView
              data={liquidity}
              loading={liqLoading}
              error={liqError}
              darkMode={darkMode}
              onRetry={() => fetchLiquidity(true)}
            />
          )}

          {view === 'macro' && (
            <GlobalRadarView
              data={radar}
              loading={radarLoading}
              error={radarError}
              calendar={calendar}
              news={news}
              macroLoading={macroLoading}
              darkMode={darkMode}
              onRetry={() => fetchRadar(true)}
              initialSubTab={radarIntent?.subTab}
              initialDilemaCode={radarIntent?.code ?? null}
              onConsumeIntent={consumeRadarIntent}
            />
          )}

          {view === 'buscador' && (
            <DiscoverHubView
              quotes={quotes}
              darkMode={darkMode}
              onJumpToOptions={handleJumpToOptions}
            />
          )}

          {view === 'mesa' && (
            <DeskView
              quotes={quotes}
              liquidity={liquidity}
              spyOptions={spyOptions}
              moneyFlow={moneyFlow}
              radar={radar}
              calendar={calendar}
              news={news}
              onJumpToOptions={handleJumpToOptions}
              darkMode={darkMode}
              initialSubTab={deskIntent?.subTab}
              initialPrompt={deskIntent?.prompt ?? null}
              onConsumeIntent={consumeDeskIntent}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        quotes={quotes}
        moneyFlow={moneyFlow}
        darkMode={darkMode}
        onNavigate={handleNavigate}
        onSelectSymbol={handleSelectSymbolAndView}
        onJumpToOptions={handleJumpToOptions}
        onAskCopilot={handleAskCopilot}
        onToggleTheme={() => setDarkMode((v) => !v)}
        onRefreshAll={handleGlobalRefresh}
      />
    </div>
  );
}
