import { Fragment, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, ExternalLink, Search } from 'lucide-react';
import type { CalendarEvent, NewsItem } from '../types/terminal';
import { formatCountdown, formatRelativeTime } from '../lib/format';
import { explainCalendarEvent } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';

interface MacroPolicyViewProps {
  calendar: CalendarEvent[];
  news: NewsItem[];
  loading: boolean;
}

const CURRENCIES = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CHF', 'CAD', 'AUD', 'NZD'];

export function MacroPolicyView({ calendar, news, loading }: MacroPolicyViewProps) {
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'High' | 'Medium'>('High');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [newsCategory, setNewsCategory] = useState<'ALL' | NewsItem['category']>('ALL');
  const [newsQuery, setNewsQuery] = useState('');

  const nextHighEvent = useMemo(() => {
    const now = Date.now();
    return calendar.find((e) => e.impact === 'High' && Date.parse(e.date) > now) ?? null;
  }, [calendar]);

  const filteredCalendar = useMemo(() => {
    return calendar.filter((e) => {
      if (impactFilter === 'High' && e.impact !== 'High') return false;
      if (impactFilter === 'Medium' && e.impact !== 'High' && e.impact !== 'Medium') return false;
      if (currencyFilter !== 'ALL' && e.country !== currencyFilter) return false;
      return true;
    });
  }, [calendar, impactFilter, currencyFilter]);

  const filteredNews = useMemo(() => {
    const q = newsQuery.trim().toLowerCase();
    return news.filter((item) => {
      if (newsCategory !== 'ALL' && item.category !== newsCategory) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          (item.impact?.affectedAssets ?? []).some((a) => a.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [news, newsCategory, newsQuery]);

  const formatEventTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-ES', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Next High Impact Banner */}
      {nextHighEvent && (
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                Próximo evento de alto impacto · {nextHighEvent.country}
              </div>
              <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {nextHighEvent.title}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#8B98AB] mt-1 font-mono">
                {formatEventTime(nextHighEvent.date)}
                {nextHighEvent.forecast && ` · Previsión: ${nextHighEvent.forecast}`}
                {nextHighEvent.previous && ` · Anterior: ${nextHighEvent.previous}`}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {formatCountdown(nextHighEvent.date)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">hora local</div>
            </div>
          </div>
          <InfoDropdown
            info={explainCalendarEvent(nextHighEvent.title, nextHighEvent.country)}
            label="¿Qué significa este dato y qué activos mueve?"
          />
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Economic Calendar */}
        <div className="xl:col-span-6 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl flex flex-col overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Calendario Macro Semanal
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Despliega cualquier evento para ver qué activos mueve si sorprende al alza o baja
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                {(
                  [
                    { id: 'High', label: 'Alto impacto' },
                    { id: 'Medium', label: 'Alto + Medio' },
                    { id: 'ALL', label: 'Todos' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setImpactFilter(f.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      impactFilter === f.id
                        ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-[#8B98AB]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {CURRENCIES.map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrencyFilter(cur)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    currencyFilter === cur
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-100 dark:hover:bg-[#19212E]'
                  }`}
                >
                  {cur === 'ALL' ? 'Todas' : cur}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[620px]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">Fecha / Hora</th>
                  <th className="text-left font-medium px-2.5 py-2.5">Div.</th>
                  <th className="text-left font-medium px-2.5 py-2.5">Evento</th>
                  <th className="text-right font-medium px-2.5 py-2.5">Prev.</th>
                  <th className="text-right font-medium px-4 py-2.5">Ant.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#19212E]">
                {loading && calendar.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-[#8B98AB]">
                      Cargando calendario macro...
                    </td>
                  </tr>
                )}
                {!loading && filteredCalendar.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-[#8B98AB]">
                      Sin eventos para los filtros seleccionados.
                    </td>
                  </tr>
                )}
                {filteredCalendar.map((ev) => {
                  const isPast = Date.parse(ev.date) < Date.now();
                  return (
                    <Fragment key={ev.id}>
                      <tr
                        className={`hover:bg-slate-50 dark:hover:bg-[#161D29] transition-colors ${
                          isPast ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap align-top">
                          <div>{formatEventTime(ev.date)}</div>
                          <div
                            className={`text-[10px] font-sans font-medium ${
                              ev.impact === 'High'
                                ? 'text-rose-600 dark:text-rose-400'
                                : ev.impact === 'Medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {ev.impact === 'High'
                              ? 'Alto impacto'
                              : ev.impact === 'Medium'
                                ? 'Medio'
                                : ev.impact === 'Holiday'
                                  ? 'Festivo'
                                  : 'Bajo'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                          {ev.country}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-800 dark:text-slate-200 min-w-[180px] align-top">
                          <div>{ev.title}</div>
                          <InfoDropdown
                            info={explainCalendarEvent(ev.title, ev.country)}
                            variant="row"
                            label="Qué es y qué mueve"
                            className="mt-1"
                          />
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                          {ev.forecast || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] whitespace-nowrap align-top">
                          {ev.previous || '—'}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Central Banks & Policy Feed with Asset Impact */}
        <div className="xl:col-span-6 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl flex flex-col overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-col gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Política Monetaria y Noticias (Activos Afectados)
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>Fed, BCE, G10/PBoC y macro con dirección estimada por activo:</span>
                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                  <ArrowUp className="w-3 h-3" /> sube
                </span>
                <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-medium">
                  <ArrowDown className="w-3 h-3" /> baja
                </span>
                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                  <ArrowLeftRight className="w-3 h-3" /> mixto
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(['ALL', 'Bancos Centrales', 'Política', 'Macro'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewsCategory(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      newsCategory === cat
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-100 dark:hover:bg-[#19212E]'
                    }`}
                  >
                    {cat === 'ALL' ? 'Todas' : cat}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={newsQuery}
                  onChange={(e) => setNewsQuery(e.target.value)}
                  placeholder="Buscar titular o activo (ej. Oro, JPY)..."
                  className="w-full bg-slate-50 dark:bg-[#171E2A] border border-slate-200 dark:border-[#273244] rounded-lg pl-8 pr-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#19212E] overflow-y-auto max-h-[620px] px-5">
            {filteredNews.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-[#8B98AB]">
                Sin noticias que coincidan con el filtro.
              </div>
            )}
            {filteredNews.map((item) => {
              const impact = item.impact ?? {
                affectedAssets: ['SPY', 'DXY', 'US10Y'],
                bias: 'Mixto' as const,
                meaning: 'Noticia macro con impacto potencial en expectativas de tipos y divisas.',
                upImpact: 'Tono duro: DXY/Yields ↑ · Bolsa y Oro ↓',
                downImpact: 'Tono suave: Bolsa y Oro ↑ · DXY ↓',
              };
              const biasColor =
                impact.bias === 'Alcista riesgo'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : impact.bias === 'Bajista riesgo'
                    ? 'text-rose-600 dark:text-rose-400'
                    : impact.bias === 'Presión tasas'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-[#8B98AB]';

              return (
                <div key={item.id} className="py-3.5 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8B98AB]">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-blue-600 dark:text-blue-400">{item.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(item.timestamp)}</span>
                    </div>
                    <span className={`font-medium ${biasColor}`}>{impact.bias}</span>
                  </div>

                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-start justify-between gap-2 leading-snug"
                  >
                    <span>{item.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-40 group-hover:opacity-100" />
                  </a>

                  {item.summary && (
                    <p className="text-xs text-slate-500 dark:text-[#8B98AB] line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>
                  )}

                  {impact.assetReactions && impact.assetReactions.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {impact.assetReactions.map((rx) => {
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
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-mono font-semibold ${cls}`}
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
                  ) : (
                    <div className="text-[11px] font-mono text-slate-600 dark:text-[#9AA7B8]">
                      <span className="font-sans text-slate-400 dark:text-[#667385] mr-1">Mueve:</span>
                      <span className="text-slate-800 dark:text-slate-200 font-medium">
                        {impact.affectedAssets.join(' · ')}
                      </span>
                    </div>
                  )}

                  <InfoDropdown
                    variant="row"
                    label="Ver qué pasa con cada activo"
                    reactions={impact.assetReactions}
                    info={{
                      title: `Lectura de mercado (${impact.bias})`,
                      what: impact.meaning,
                      up: impact.upImpact,
                      down: impact.downImpact,
                      assets: impact.affectedAssets.join(', '),
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
