import { useCallback, useEffect, useState } from 'react';
import type {
  AnalyticsSnapshot,
  AnalyticsUniverse,
  CalendarEvent,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  NewsItem,
  OptionsFlowSnapshot,
} from '../types/terminal';
import { DeskAnalyticsTab } from './DeskAnalyticsTab';
import { DeskCopilotTab } from './DeskCopilotTab';
import { DeskCompareTab } from './DeskCompareTab';

export type DeskSubTab =
  | 'correlacion'
  | 'comparativa'
  | 'copiloto';

interface DeskViewProps {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  moneyFlow: MoneyFlowSnapshot | null;
  radar: GlobalRadarSnapshot | null;
  calendar: CalendarEvent[];
  news: NewsItem[];
  onJumpToOptions: (ticker: string) => void;
  darkMode: boolean;
  initialSubTab?: DeskSubTab;
  initialPrompt?: string | null;
  onConsumeIntent?: () => void;
}

export function DeskView({
  quotes,
  liquidity,
  spyOptions,
  moneyFlow,
  radar,
  calendar,
  news,
  onJumpToOptions,
  darkMode,
  initialSubTab,
  initialPrompt,
  onConsumeIntent,
}: DeskViewProps) {
  const [subTab, setSubTab] = useState<DeskSubTab>(initialSubTab ?? 'correlacion');
  const [windowDays, setWindowDays] = useState<20 | 60 | 120>(60);
  const [universe, setUniverse] = useState<AnalyticsUniverse>('macro');
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
    if (initialPrompt) {
      setSubTab('copiloto');
      setPendingPrompt(initialPrompt);
    }
    if (initialSubTab || initialPrompt) onConsumeIntent?.();
  }, [initialSubTab, initialPrompt, onConsumeIntent]);

  const fetchAnalytics = useCallback(
    async (win: 20 | 60 | 120, uni: AnalyticsUniverse, force = false) => {
      setLoading(true);
      setError(null);
      try {
        const r = await fetch(
          `/api/analytics?window=${win}&universe=${uni}${force ? '&refresh=1' : ''}`
        );
        const json = await r.json();
        if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
        setAnalytics(json as AnalyticsSnapshot);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error consultando analítica.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchAnalytics(windowDays, universe, false);
  }, [windowDays, universe, fetchAnalytics]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
          {(
            [
              { id: 'correlacion', label: 'Correlación y Escáner' },
              { id: 'comparativa', label: 'Comparativa y On-Chain' },
              { id: 'copiloto', label: 'Copiloto IA' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'correlacion' && (
        <DeskAnalyticsTab
          analytics={analytics}
          loading={loading}
          error={error}
          windowDays={windowDays}
          onChangeWindow={setWindowDays}
          universe={universe}
          onChangeUniverse={setUniverse}
          onRetry={() => fetchAnalytics(windowDays, universe, true)}
          moneyFlow={moneyFlow}
          darkMode={darkMode}
          onJumpToOptions={onJumpToOptions}
        />
      )}

      {subTab === 'comparativa' && (
        <DeskCompareTab
          quotes={quotes}
          liquidity={liquidity}
          radar={radar}
          darkMode={darkMode}
        />
      )}

      {subTab === 'copiloto' && (
        <DeskCopilotTab
          quotes={quotes}
          liquidity={liquidity}
          spyOptions={spyOptions}
          moneyFlow={moneyFlow}
          analytics={analytics}
          calendar={calendar}
          news={news}
          initialPrompt={pendingPrompt}
          onConsumeInitialPrompt={() => setPendingPrompt(null)}
        />
      )}
    </div>
  );
}
