import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bot,
  Briefcase,
  CornerDownLeft,
  Landmark,
  Layers,
  Moon,
  Radar,
  RefreshCw,
  Search,
  Sun,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { MarketQuote, MoneyFlowSnapshot, ViewId } from '../types/terminal';

interface CommandItem {
  id: string;
  group: 'Vistas' | 'Mercados' | 'Opciones GEX' | 'Acciones en Seguimiento' | 'Acciones';
  title: string;
  subtitle: string;
  code: string;
  rightText?: string;
  rightTone?: 'up' | 'down' | 'muted';
  icon: typeof Activity;
  keywords: string;
  onSelect: () => void;
}

const OPTIONS_QUICK_LIST = [
  'SPY',
  'QQQ',
  'IWM',
  'SPX',
  'NDX',
  'NVDA',
  'AAPL',
  'MSFT',
  'TSLA',
  'META',
  'AMZN',
  'TLT',
  'GLD',
  'HYG',
  'XLK',
  'XLF',
  'XLE',
  'XLV',
  'XLY',
  'XLI',
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  quotes: MarketQuote[];
  moneyFlow: MoneyFlowSnapshot | null;
  darkMode: boolean;
  onNavigate: (view: ViewId, subTab?: string) => void;
  onSelectSymbol: (sym: string) => void;
  onJumpToOptions: (ticker: string) => void;
  onAskCopilot: (prompt: string) => void;
  onToggleTheme: () => void;
  onRefreshAll: () => void;
}

export function CommandPalette({
  open,
  onClose,
  quotes,
  moneyFlow,
  darkMode,
  onNavigate,
  onSelectSymbol,
  onJumpToOptions,
  onAskCopilot,
  onToggleTheme,
  onRefreshAll,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const baseItems = useMemo<CommandItem[]>(() => {
    const views: CommandItem[] = [
      {
        id: 'v-res',
        group: 'Vistas',
        title: 'Resumen de Mesa',
        subtitle: 'Semáforo de mercado, niveles clave y agenda del día',
        code: 'RES',
        icon: Activity,
        keywords: 'resumen overview inicio home portada go',
        onSelect: () => onNavigate('resumen'),
      },
      {
        id: 'v-esc',
        group: 'Vistas',
        title: 'Escenarios Operativos',
        subtitle: 'Lectura táctica multi-factor y planes alternativos',
        code: 'ESC',
        icon: Target,
        keywords: 'escenarios playbook tactical sesgo plan',
        onSelect: () => onNavigate('escenarios'),
      },
      {
        id: 'v-cap',
        group: 'Vistas',
        title: 'Corrientes de Capital en Vivo',
        subtitle: 'Hacia dónde se mueve el dinero ahora mismo',
        code: 'CAP',
        icon: ArrowLeftRight,
        keywords: 'capital flujo corrientes dinero streams rotacion',
        onSelect: () => onNavigate('capital', 'corrientes'),
      },
      {
        id: 'v-map',
        group: 'Vistas',
        title: 'Mapa de Calor Sectorial',
        subtitle: 'Rendimiento relativo y volumen por sector y acción',
        code: 'MAP',
        icon: ArrowLeftRight,
        keywords: 'mapa calor heatmap sectores treemap',
        onSelect: () => onNavigate('capital', 'heatmap'),
      },
      {
        id: 'v-rrg',
        group: 'Vistas',
        title: 'Rotación Relativa RRG',
        subtitle: 'Cuadrantes Liderando, Mejorando, Debilitando, Rezagado',
        code: 'RRG',
        icon: ArrowLeftRight,
        keywords: 'rrg rotacion relativa cmf momentum acumulacion',
        onSelect: () => onNavigate('capital', 'rrg'),
      },
      {
        id: 'v-opt',
        group: 'Vistas',
        title: 'Opciones y GEX',
        subtitle: 'Exposición gamma, Call/Put Wall, Gamma Flip y contratos inusuales',
        code: 'OPT',
        icon: Layers,
        keywords: 'opciones options gex gamma wall flip volumen oculto',
        onSelect: () => onNavigate('opciones', 'gex'),
      },
      {
        id: 'v-dp',
        group: 'Vistas',
        title: 'Dark Pool y Flujo Sectorial',
        subtitle: 'Ratio corto FINRA, nodos de volumen y rotación en opciones',
        code: 'DP',
        icon: Layers,
        keywords: 'dark pool finra short ratio sectores poc volumen',
        onSelect: () => onNavigate('opciones', 'darkpool'),
      },
      {
        id: 'v-strat',
        group: 'Vistas',
        title: 'Opciones · Estrategias y Volatilidad',
        subtitle: 'Payoff Black-Scholes, Griegas, IV Smile y estructura temporal',
        code: 'STRAT',
        icon: Layers,
        keywords: 'opciones estrategias payoff greeks griegas iv smile volatilidad condor straddle spread',
        onSelect: () => onNavigate('opciones', 'estrategias'),
      },
      {
        id: 'v-liq',
        group: 'Vistas',
        title: 'Fontanería y Liquidez USD',
        subtitle: 'Balance Fed (WALCL), TGA, RRP, curva de tipos, SOFR y crédito',
        code: 'LIQ',
        icon: Landmark,
        keywords: 'liquidez fred fed tga rrp walcl sofr curva tipos bonos hy oas',
        onSelect: () => onNavigate('liquidez'),
      },
      {
        id: 'v-rad',
        group: 'Vistas',
        title: 'Radar Macro Global',
        subtitle: 'Comparativa de 10 economías, bancos centrales y puntuación',
        code: 'RAD',
        icon: Radar,
        keywords: 'radar macro global economias paises bancos centrales',
        onSelect: () => onNavigate('macro', 'radar'),
      },
      {
        id: 'v-mcal',
        group: 'Vistas',
        title: 'Calendario y Noticias ES',
        subtitle: 'Agenda macroeconómica de alto impacto y titulares en castellano',
        code: 'CAL',
        icon: Radar,
        keywords: 'calendario noticias agenda eventos news castellano macro',
        onSelect: () => onNavigate('macro', 'calendar'),
      },
      {
        id: 'v-corr',
        group: 'Vistas',
        title: 'Mesa · Correlación y Escáner',
        subtitle: 'Matriz Pearson multi-activo, volatilidad, beta y screener cuantitativo',
        code: 'CORR',
        icon: Briefcase,
        keywords: 'mesa correlacion matriz pearson beta volatilidad screener escaner cuantitativo',
        onSelect: () => onNavigate('mesa', 'correlacion'),
      },
      {
        id: 'v-comp',
        group: 'Vistas',
        title: 'Mesa · Comparativa, Bonos y On-Chain',
        subtitle: 'Base 100 multi-activo, duración/DV01 y pulso Bitcoin/cripto en vivo',
        code: 'COMP',
        icon: Briefcase,
        keywords: 'mesa comparativa base 100 bonos renta fija duracion dv01 cripto onchain bitcoin fear greed',
        onSelect: () => onNavigate('mesa', 'comparativa'),
      },
      {
        id: 'v-ia',
        group: 'Vistas',
        title: 'Mesa · Copiloto IA',
        subtitle: 'Análisis macro, detección de anomalías y tesis sobre datos en vivo',
        code: 'IA',
        icon: Bot,
        keywords: 'mesa ia ai copiloto copilot gemini analisis tesis anomalias',
        onSelect: () => onNavigate('mesa', 'copiloto'),
      },
      {
        id: 'v-buscador',
        group: 'Vistas',
        title: 'Buscador IA · Gráficos, Listas y Carteras',
        subtitle: 'Búsqueda universal multi-activo por motivo con IA, multi-gráfico y listas',
        code: 'FIND',
        icon: Bot,
        keywords: 'buscador buscar ia descubrir listas watchlist carteras portfolio graficos tradingview',
        onSelect: () => onNavigate('buscador'),
      },
    ];

    const marketItems: CommandItem[] = quotes.map((q) => {
      const up = q.changePercent >= 0;
      const sign = up ? '+' : '';
      return {
        id: `q-${q.symbol}`,
        group: 'Mercados',
        title: `${q.shortName} · ${q.label}`,
        subtitle: `Abrir en Resumen (${q.symbol})`,
        code: q.category.toUpperCase(),
        rightText:
          q.price > 0
            ? `${q.price.toFixed(q.decimals)}${q.unit ?? ''} (${sign}${q.changePercent.toFixed(2)}%)`
            : undefined,
        rightTone: up ? 'up' : 'down',
        icon: up ? TrendingUp : TrendingDown,
        keywords: `${q.symbol} ${q.shortName} ${q.label} ${q.category}`,
        onSelect: () => {
          onSelectSymbol(q.symbol);
          onNavigate('resumen');
        },
      };
    });

    const optionItems: CommandItem[] = OPTIONS_QUICK_LIST.map((t) => ({
      id: `opt-${t}`,
      group: 'Opciones GEX',
      title: `Opciones y GEX · ${t}`,
      subtitle: 'Cadena de opciones, muros Gamma y perfil de volumen oculto',
      code: 'OPT',
      icon: Layers,
      keywords: `opciones gex gamma ${t}`,
      onSelect: () => onJumpToOptions(t),
    }));

    const stocksSeen = new Set<string>();
    const stockItems: CommandItem[] = [];
    for (const sec of moneyFlow?.sectors ?? []) {
      for (const st of sec.stocks) {
        if (stocksSeen.has(st.symbol)) continue;
        stocksSeen.add(st.symbol);
        const up = st.chg1dPct >= 0;
        stockItems.push({
          id: `st-${st.symbol}`,
          group: 'Acciones en Seguimiento',
          title: `${st.symbol} · ${st.sectorName}`,
          subtitle: `RRG: ${st.quadrant} · RS 5D ${st.rsVsSpy5d >= 0 ? '+' : ''}${st.rsVsSpy5d.toFixed(1)}% · RVol ${st.relVolume.toFixed(2)}x`,
          code: sec.etf,
          rightText: `$${st.price.toFixed(2)} (${up ? '+' : ''}${st.chg1dPct.toFixed(2)}%)`,
          rightTone: up ? 'up' : 'down',
          icon: up ? TrendingUp : TrendingDown,
          keywords: `${st.symbol} ${st.sectorName} ${st.sectorEtf} ${st.quadrant}`,
          onSelect: () => onJumpToOptions(st.symbol),
        });
      }
    }

    const actions: CommandItem[] = [
      {
        id: 'act-refresh',
        group: 'Acciones',
        title: 'Actualizar todos los feeds en vivo',
        subtitle: 'Forzar refresco de mercados, liquidez, opciones, radar y noticias',
        code: 'REF',
        icon: RefreshCw,
        keywords: 'actualizar refresh sync recargar',
        onSelect: () => onRefreshAll(),
      },
      {
        id: 'act-theme',
        group: 'Acciones',
        title: darkMode ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro',
        subtitle: 'Alternar entre modo nocturno y diurno',
        code: 'TEMA',
        icon: darkMode ? Sun : Moon,
        keywords: 'tema claro oscuro dark light mode',
        onSelect: () => onToggleTheme(),
      },
    ];

    return [...views, ...actions, ...optionItems, ...marketItems, ...stockItems];
  }, [quotes, moneyFlow, darkMode, onNavigate, onSelectSymbol, onJumpToOptions, onToggleTheme, onRefreshAll]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Default curated view: all views + actions + top 6 markets
      return baseItems.filter((item) => item.group === 'Vistas' || item.group === 'Acciones');
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = baseItems
      .map((item) => {
        const hay = `${item.code} ${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        if (!tokens.every((tk) => hay.includes(tk))) return null;
        let score = 0;
        if (item.code.toLowerCase() === q) score += 100;
        if (item.title.toLowerCase().startsWith(q)) score += 60;
        if (item.group === 'Vistas') score += 15;
        if (item.group === 'Mercados') score += 12;
        if (item.group === 'Opciones GEX') score += 10;
        return { item, score };
      })
      .filter((x): x is { item: CommandItem; score: number } => x !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 24)
      .map((x) => x.item);

    // Dynamic Bloomberg-style actions for free text
    const upper = query.trim().toUpperCase();
    if (/^[A-Z0-9.\-^]{1,8}$/.test(upper)) {
      scored.push({
        id: `dyn-opt-${upper}`,
        group: 'Opciones GEX',
        title: `Abrir Opciones y GEX para ${upper}`,
        subtitle: 'Consultar cadena en vivo si está disponible en CBOE/Yahoo',
        code: `${upper} OPT`,
        icon: Layers,
        keywords: upper,
        onSelect: () => onJumpToOptions(upper),
      });
    }

    scored.push({
      id: `dyn-ai-${q}`,
      group: 'Acciones',
      title: `Preguntar al Copiloto IA: "${query.trim()}"`,
      subtitle: 'Enviar esta consulta con el contexto actual del mercado',
      code: 'IA GO',
      icon: Bot,
      keywords: q,
      onSelect: () => onAskCopilot(query.trim()),
    });

    return scored;
  }, [query, baseItems, onJumpToOptions, onAskCopilot]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIdx, onClose]);

  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.querySelector<HTMLButtonElement>(`[data-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos de Cauce"
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#0E131B] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-[#1D2736]">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#6E7E94] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ir a vista, ticker, código (RES, OPT, LIQ, CORR, PORT, IA) o preguntar..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-[#627287] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-mono text-slate-500 dark:text-[#8494A9] px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#263244] hover:text-slate-900 dark:hover:text-white"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[58vh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-[#7E8EA3]">
              No hay coincidencias para "{query}".
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isActive = idx === activeIdx;
              const showGroup = idx === 0 || filtered[idx - 1].group !== item.group;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="px-4 pt-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-[#68788E]">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-[#172133] text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141C28]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400 dark:text-[#6F8096]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-[#7C8CA1] truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.rightText && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            item.rightTone === 'up'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : item.rightTone === 'down'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500 dark:text-[#8494A9]'
                          }`}
                        >
                          {item.rightText}
                        </span>
                      )}
                      <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-[#8B9BB0] min-w-[38px] text-right">
                        {item.code}
                      </span>
                      {isActive && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      )}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer keyboard legend */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-[#1D2736] bg-slate-50/70 dark:bg-[#0B0F16] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#74849A]">
          <div className="flex items-center gap-3">
            <span>↑↓ Navegar</span>
            <span aria-hidden="true">·</span>
            <span>Enter Abrir</span>
            <span aria-hidden="true">·</span>
            <span>Esc Cerrar</span>
          </div>
          <span className="font-mono text-[10px]">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
}
