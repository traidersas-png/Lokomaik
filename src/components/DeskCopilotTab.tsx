import { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Bot, Check, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import type {
  AnalyticsSnapshot,
  CalendarEvent,
  CopilotMessage,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  NewsItem,
  OptionsFlowSnapshot,
  PortfolioPosition,
  ThesisNote,
} from '../types/terminal';

interface DeskCopilotTabProps {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  moneyFlow: MoneyFlowSnapshot | null;
  analytics: AnalyticsSnapshot | null;
  calendar: CalendarEvent[];
  news: NewsItem[];
  positions?: PortfolioPosition[];
  notes?: ThesisNote[];
  initialPrompt: string | null;
  onConsumeInitialPrompt: () => void;
  onSaveAsNote?: (note: Omit<ThesisNote, 'id' | 'updatedAt'>) => void;
}

const QUICK_PROMPTS = [
  '¿Qué está moviendo el mercado ahora mismo y qué divergencias ves?',
  'Detecta anomalías en liquidez, crédito, opciones GEX y flujo sectorial.',
  '¿Cuál es la mejor cobertura ahora según correlaciones, bonos y volatilidad?',
  'Compara sectores cíclicos frente a defensivos y resume dónde entra dinero.',
  '¿Cuáles son los próximos catalizadores macro clave de la semana?',
];

function renderSafeFormatted(text: string) {
  // Pure React rendering (no dangerouslySetInnerHTML)
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;
    const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ');
    const isHeading = /^#{1,3}\s+/.test(trimmed);
    const clean = trimmed.replace(/^#{1,3}\s+/, '').replace(/^[-*•]\s+/, '');

    // Split **bold** segments safely
    const parts = clean.split(/(\*\*[^*]+\*\*)/g).map((part, pi) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={pi} className="font-semibold text-slate-900 dark:text-slate-100">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={pi}>{part}</span>;
    });

    if (isHeading) {
      return (
        <div key={i} className="text-xs font-semibold text-slate-900 dark:text-slate-100 pt-2 first:pt-0">
          {parts}
        </div>
      );
    }
    if (isBullet) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <span className="text-blue-500 mt-0.5 shrink-0">·</span>
          <span>{parts}</span>
        </div>
      );
    }
    return (
      <p key={i} className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
        {parts}
      </p>
    );
  });
}

export function DeskCopilotTab({
  quotes,
  liquidity,
  spyOptions,
  moneyFlow,
  analytics,
  calendar,
  news,
  positions = [],
  notes = [],
  initialPrompt,
  onConsumeInitialPrompt,
  onSaveAsNote,
}: DeskCopilotTabProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const liveContext = useMemo(() => {
    const keyQuotes = quotes
      .filter((q) =>
        ['^GSPC', '^NDX', '^RUT', '^VIX', '^MOVE', '^TNX', '^IRX', 'DX-Y.NYB', 'EURUSD=X', 'GC=F', 'CL=F', 'BTC-USD', 'HYG', 'TLT'].includes(q.symbol)
      )
      .map((q) => ({ s: q.shortName, p: q.price, chgPct: Number(q.changePercent.toFixed(2)) }));

    const upcomingHigh = calendar
      .filter((e) => e.impact === 'High')
      .slice(0, 6)
      .map((e) => ({ date: e.date, country: e.country, title: e.title, forecast: e.forecast, prev: e.previous }));

    const topNews = news.slice(0, 6).map((n) => ({
      title: n.title,
      source: n.source,
      bias: n.impact.bias,
    }));

    return {
      mercados: keyQuotes,
      opcionesSPY: spyOptions
        ? {
            spot: spyOptions.spotPrice,
            regimen: spyOptions.summary.regime,
            netGexM: spyOptions.summary.netGexTotalM,
            callWall: spyOptions.summary.callWall,
            putWall: spyOptions.summary.putWall,
            gammaFlip: spyOptions.summary.gammaFlip,
            pcVolRatio: spyOptions.summary.pcVolRatio,
          }
        : null,
      liquidezUSD: liquidity
        ? {
            netaB: liquidity.summary.netLiquidity,
            chg1wB: liquidity.summary.netLiquidityChg1w,
            tgaB: liquidity.summary.tga,
            rrpB: liquidity.summary.rrp,
            hyOas: liquidity.summary.hyOas,
            t10y2y: liquidity.summary.t10y2y,
            nfci: liquidity.summary.nfci,
          }
        : null,
      flujoCapital: moneyFlow
        ? {
            regimen: moneyFlow.regime,
            spreadCiclDef5d: moneyFlow.cyclicalVsDefensive5dSpread,
            amplitud1dPct: moneyFlow.broadBreadth1dPct,
            topAcumulacion: moneyFlow.topAccumulation.slice(0, 4).map((x) => `${x.symbol} (${x.cmf20.toFixed(2)})`),
            topDistribucion: moneyFlow.topDistribution.slice(0, 4).map((x) => `${x.symbol} (${x.cmf20.toFixed(2)})`),
          }
        : null,
      correlaciones: analytics?.regimeInsights ?? null,
      agendaAltoImpacto: upcomingHigh,
      noticiasES: topNews,
      carteraUsuario: positions.slice(0, 12).map((p) => ({
        sym: p.symbol,
        lado: p.side,
        clase: p.assetClass,
        cant: p.shares,
        coste: p.avgCost,
      })),
      tesisRecientes: notes.slice(0, 4).map((n) => ({ sym: n.symbol, sesgo: n.bias, titulo: n.title })),
    };
  }, [quotes, liquidity, spyOptions, moneyFlow, analytics, calendar, news, positions, notes]);

  const ask = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || loading) return;
    setInput('');
    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const r = await fetch('/api/ai/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, context: liveContext }),
      });
      const json = (await r.json()) as { answer?: string; error?: string; model?: string };
      if (!r.ok || !json.answer) {
        throw new Error(json.error || `HTTP ${r.status}`);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: json.answer!,
          timestamp: Date.now(),
          model: json.model,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Error consultando el Copiloto IA.',
          timestamp: Date.now(),
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      const p = initialPrompt;
      onConsumeInitialPrompt();
      ask(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore
    }
  };

  const contextSummary = [
    quotes.length > 0 ? `${quotes.length} cotizaciones` : null,
    spyOptions ? 'GEX SPY' : null,
    liquidity ? 'Liquidez FRED' : null,
    moneyFlow ? 'Flujo sectorial' : null,
    analytics ? `Correlaciones ${analytics.lookbackDays}D` : null,
    positions.length > 0 ? `${positions.length} posiciones` : null,
    news.length > 0 ? `${Math.min(6, news.length)} noticias ES` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main chat canvas */}
      <div className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] flex flex-col min-h-[520px] max-h-[72vh] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Copiloto de Mesa
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7E8EA3] truncate">
                Contexto conectado: {contextSummary || 'Sincronizando...'}
              </div>
            </div>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-500 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              Limpiar
            </button>
          )}
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {messages.length === 0 ? (
            <div className="m-auto max-w-md text-center flex flex-col items-center gap-3 py-8">
              <Bot className="w-7 h-7 text-slate-400 dark:text-[#66768C]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pregunta sobre el mercado en tiempo real
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8494A9] mt-1 leading-relaxed">
                  Analiza cotizaciones vivas, niveles GEX, liquidez USD, rotaciones sectoriales, agenda macro, noticias en español y correlaciones multi-activo.
                </p>
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-4 py-3 ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white text-xs leading-relaxed'
                      : m.error
                        ? 'bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs'
                        : 'bg-slate-50 dark:bg-[#141B26] border border-slate-200 dark:border-[#202B3B] w-full flex flex-col gap-1'
                  }`}
                >
                  {m.role === 'user' || m.error ? m.content : renderSafeFormatted(m.content)}
                </div>
                {m.role === 'assistant' && !m.error && (
                  <div className="flex items-center gap-3 px-1 text-[11px] text-slate-500 dark:text-[#78889D]">
                    <button
                      type="button"
                      onClick={() => handleCopy(m.id, m.content)}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === m.id ? 'Copiado' : 'Copiar'}
                    </button>
                    {onSaveAsNote && (
                      <button
                        type="button"
                        onClick={() => {
                          onSaveAsNote({
                            symbol: 'MESA',
                            horizon: 'Intradía',
                            bias: 'Neutral',
                            title: `Síntesis Copiloto (${new Date(m.timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })})`,
                            body: m.content,
                            keyLevels: spyOptions?.summary.callWall && spyOptions?.summary.putWall
                              ? `SPY Put ${spyOptions.summary.putWall} / Call ${spyOptions.summary.callWall}`
                              : '',
                          });
                          setSavedId(m.id);
                          window.setTimeout(() => setSavedId((prev) => (prev === m.id ? null : prev)), 2000);
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        {savedId === m.id ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <BookmarkPlus className="w-3 h-3" />
                        )}
                        {savedId === m.id ? 'Guardado en Notas' : 'Guardar como nota'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8494A9] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Analizando datos en vivo...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="p-3 border-t border-slate-200 dark:border-[#1B2432] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ej. Explica si el VIX y el crédito HY están confirmando la subida del S&P 500..."
            className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Analizar
          </button>
        </form>
      </div>

      {/* Right sidebar: quick prompts */}
      <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Consultas rápidas de decisión
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
            Envían el estado completo actual del terminal para generar una lectura estructurada.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              disabled={loading}
              onClick={() => ask(p)}
              className="text-left px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#202B3B] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#151D2A] hover:border-blue-400/50 disabled:opacity-50 transition-colors leading-snug"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-[#1B2432] text-[11px] text-slate-500 dark:text-[#74849A] leading-relaxed">
          Análisis informativo basado exclusivamente en los datos capturados por el terminal; no constituye asesoramiento financiero personalizado.
        </div>
      </div>
    </div>
  );
}
