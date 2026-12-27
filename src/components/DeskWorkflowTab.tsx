import { useEffect, useState } from 'react';
import { Bell, Check, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  ChecklistItem,
  MarketQuote,
  ThesisNote,
  WatchlistAlert,
} from '../types/terminal';

const LS_CHECKLIST = 'cauce:checklist-v1';

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'c1', text: 'Revisar calendario macro de alto impacto y subastas del Tesoro', done: false, category: 'Macro' },
  { id: 'c2', text: 'Comprobar tendencia de liquidez neta (WALCL − TGA − RRP) y crédito HY OAS', done: false, category: 'Macro' },
  { id: 'c3', text: 'Ubicar Put Wall, Gamma Flip y Call Wall en SPY / QQQ', done: false, category: 'Flujo' },
  { id: 'c4', text: 'Verificar rotación cíclicos vs defensivos y anomalías de Dark Pool', done: false, category: 'Flujo' },
  { id: 'c5', text: 'Validar exposición neta, VaR diario y niveles de invalidación en cartera', done: false, category: 'Riesgo' },
  { id: 'c6', text: 'Confirmar que cada idea operativa tiene ratio riesgo/beneficio definido', done: false, category: 'Ejecución' },
];

interface DeskWorkflowTabProps {
  quotes: MarketQuote[];
  notes: ThesisNote[];
  onChangeNotes: (next: ThesisNote[]) => void;
  alerts: WatchlistAlert[];
  onCreateAlert: (symbol: string, targetPrice: number, condition: 'above' | 'below', note: string) => void;
  onDeleteAlert: (id: string) => void;
}

export function DeskWorkflowTab({
  quotes,
  notes,
  onChangeNotes,
  alerts,
  onCreateAlert,
  onDeleteAlert,
}: DeskWorkflowTabProps) {
  // Notes form
  const [noteSymbol, setNoteSymbol] = useState('SPY');
  const [noteHorizon, setNoteHorizon] = useState<ThesisNote['horizon']>('Swing');
  const [noteBias, setNoteBias] = useState<ThesisNote['bias']>('Alcista');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteLevels, setNoteLevels] = useState('');
  const [biasFilter, setBiasFilter] = useState<'ALL' | ThesisNote['bias']>('ALL');

  // Checklist
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() => {
    try {
      const raw = localStorage.getItem(LS_CHECKLIST);
      if (raw) {
        const parsed = JSON.parse(raw) as ChecklistItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_CHECKLIST;
  });
  const [newCheckText, setNewCheckText] = useState('');
  const [newCheckCat, setNewCheckCat] = useState<ChecklistItem['category']>('Macro');

  // Alerts form
  const [alertSymbol, setAlertSymbol] = useState('SPY');
  const [alertCond, setAlertCond] = useState<'above' | 'below'>('above');
  const [alertTarget, setAlertTarget] = useState('');
  const [alertNote, setAlertNote] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(LS_CHECKLIST, JSON.stringify(checklist));
    } catch {
      // ignore
    }
  }, [checklist]);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteBody.trim()) return;
    const item: ThesisNote = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: (noteSymbol.trim() || 'GENERAL').toUpperCase(),
      horizon: noteHorizon,
      bias: noteBias,
      title: noteTitle.trim() || `Nota sobre ${noteSymbol.trim().toUpperCase()}`,
      body: noteBody.trim(),
      keyLevels: noteLevels.trim(),
      updatedAt: Date.now(),
    };
    onChangeNotes([item, ...notes]);
    setNoteTitle('');
    setNoteBody('');
    setNoteLevels('');
  };

  const handleAddCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckText.trim()) return;
    setChecklist((prev) => [
      ...prev,
      { id: `${Date.now()}`, text: newCheckText.trim(), done: false, category: newCheckCat },
    ]);
    setNewCheckText('');
  };

  const handleAddAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(alertTarget);
    const sym = alertSymbol.trim().toUpperCase();
    if (!sym || !Number.isFinite(target) || target <= 0) return;
    onCreateAlert(sym, target, alertCond, alertNote.trim() || 'Alerta manual desde Mesa');
    setAlertTarget('');
    setAlertNote('');
  };

  const filteredNotes = notes.filter((n) => biasFilter === 'ALL' || n.bias === biasFilter);
  const doneCount = checklist.filter((c) => c.done).length;
  const pctDone = checklist.length > 0 ? Math.round((doneCount / checklist.length) * 100) : 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Thesis Journal / Notes */}
      <div className="xl:col-span-7 flex flex-col gap-4">
        <form
          onSubmit={handleAddNote}
          className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3"
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Nueva tesis o nota operativa
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={noteSymbol}
              onChange={(e) => setNoteSymbol(e.target.value.toUpperCase())}
              placeholder="Ticker"
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <select
              aria-label="Horizonte"
              value={noteHorizon}
              onChange={(e) => setNoteHorizon(e.target.value as ThesisNote['horizon'])}
              className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              <option value="Intradía">Intradía</option>
              <option value="Semanal">Semanal</option>
              <option value="Swing">Swing</option>
            </select>
            <select
              aria-label="Sesgo"
              value={noteBias}
              onChange={(e) => setNoteBias(e.target.value as ThesisNote['bias'])}
              className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              <option value="Alcista">Alcista</option>
              <option value="Neutral">Neutral</option>
              <option value="Bajista">Bajista</option>
            </select>
            <input
              type="text"
              value={noteLevels}
              onChange={(e) => setNoteLevels(e.target.value)}
              placeholder="Niveles (ej. 585 / 600)"
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Título breve de la tesis..."
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            rows={3}
            placeholder="Catalizador, invalidación, gestión del riesgo y plan alternativo..."
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-y"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Guardar tesis
            </button>
          </div>
        </form>

        {/* Notes list */}
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Diario de tesis ({filteredNotes.length})
            </h3>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A24]">
              {(['ALL', 'Alcista', 'Neutral', 'Bajista'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBiasFilter(b)}
                  className={`px-2 py-0.5 text-[11px] rounded-md transition-colors ${
                    biasFilter === b
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-[#8494A9]'
                  }`}
                >
                  {b === 'ALL' ? 'Todas' : b}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#17202E]">
            {filteredNotes.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-[#7E8EA3]">
                No hay tesis guardadas todavía. Registra tus ideas o guarda un análisis directamente desde el Copiloto IA.
              </div>
            ) : (
              filteredNotes.map((n) => (
                <div key={n.id} className="p-4 flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-[#7E8EA3]">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {n.symbol}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{n.horizon}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            n.bias === 'Alcista'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : n.bias === 'Bajista'
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-slate-500 font-medium'
                          }
                        >
                          {n.bias}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(n.updatedAt).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h4 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 mt-1">
                        {n.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onChangeNotes(notes.filter((x) => x.id !== n.id))}
                      className="p-1 text-slate-400 hover:text-rose-500 transition-colors shrink-0"
                      aria-label="Eliminar nota"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {n.body && (
                    <p className="text-xs text-slate-600 dark:text-[#A0B0C4] whitespace-pre-wrap leading-relaxed">
                      {n.body}
                    </p>
                  )}
                  {n.keyLevels && (
                    <div className="text-[11px] font-mono text-slate-500 dark:text-[#8494A9] pt-1">
                      Niveles clave: {n.keyLevels}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right: Pre-market Checklist + Level Alerts */}
      <div className="xl:col-span-5 flex flex-col gap-5">
        {/* Checklist */}
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Checklist pre-mercado
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] font-mono tabular-nums mt-0.5">
                {doneCount}/{checklist.length} completadas ({pctDone}%)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChecklist((prev) => prev.map((c) => ({ ...c, done: false })))}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
              title="Reiniciar checklist para una nueva sesión"
            >
              <RotateCcw className="w-3 h-3" />
              Reiniciar
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#192231] overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${pctDone}%` }}
            />
          </div>

          <div className="flex flex-col divide-y divide-slate-100 dark:divide-[#17202E]">
            {checklist.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-2 py-2">
                <button
                  type="button"
                  onClick={() =>
                    setChecklist((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x))
                    )
                  }
                  className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      item.done
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-300 dark:border-[#334155]'
                    }`}
                  >
                    {item.done && <Check className="w-3 h-3" />}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`text-xs leading-snug block ${
                        item.done
                          ? 'line-through text-slate-400 dark:text-[#607085]'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {item.text}
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-[#6B7B91]">
                      {item.category}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setChecklist((prev) => prev.filter((x) => x.id !== item.id))}
                  className="p-1 text-slate-300 dark:text-[#4C5C72] hover:text-rose-500 transition-colors"
                  aria-label="Eliminar tarea"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCheck} className="flex items-center gap-2 pt-1">
            <select
              aria-label="Categoría"
              value={newCheckCat}
              onChange={(e) => setNewCheckCat(e.target.value as ChecklistItem['category'])}
              className="px-2 py-1.5 text-[11px] rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-800 dark:text-slate-200"
            >
              <option value="Macro">Macro</option>
              <option value="Flujo">Flujo</option>
              <option value="Riesgo">Riesgo</option>
              <option value="Ejecución">Ejecución</option>
            </select>
            <input
              type="text"
              value={newCheckText}
              onChange={(e) => setNewCheckText(e.target.value)}
              placeholder="Añadir punto de control..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="submit"
              className="p-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90"
              aria-label="Añadir tarea"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Level Alerts */}
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-3.5 h-3.5 text-slate-500 dark:text-[#8494A9]" />
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Alertas de nivel ({alerts.length})
            </h3>
          </div>

          <form onSubmit={handleAddAlert} className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={alertSymbol}
              onChange={(e) => setAlertSymbol(e.target.value.toUpperCase())}
              placeholder="Ticker"
              className="px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Condición"
              value={alertCond}
              onChange={(e) => setAlertCond(e.target.value as 'above' | 'below')}
              className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100"
            >
              <option value="above">Sube de</option>
              <option value="below">Baja de</option>
            </select>
            <input
              type="number"
              step="any"
              value={alertTarget}
              onChange={(e) => setAlertTarget(e.target.value)}
              placeholder="Precio"
              className="px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              placeholder="Nota (ej. Call Wall / ruptura)"
              className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
            >
              Crear
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-[#17202E]">
            {alerts.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 dark:text-[#7E8EA3]">
                Sin alertas activas. Puedes crearlas aquí o haciendo clic en zonas de Opciones/Volumen Oculto.
              </div>
            ) : (
              alerts.map((a) => {
                const q = quotes.find(
                  (item) =>
                    item.symbol.toUpperCase() === a.symbol.toUpperCase() ||
                    item.shortName.toUpperCase() === a.symbol.toUpperCase()
                );
                const triggered =
                  q && q.price > 0
                    ? a.condition === 'above'
                      ? q.price >= a.targetPrice
                      : q.price <= a.targetPrice
                    : false;
                const distPct =
                  q && q.price > 0 ? ((a.targetPrice - q.price) / q.price) * 100 : null;
                return (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {a.symbol}
                        </span>
                        <span className="text-slate-500 dark:text-[#8494A9]">
                          {a.condition === 'above' ? '≥' : '≤'} {a.targetPrice.toFixed(2)}
                        </span>
                        {triggered && (
                          <span className="font-sans text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            Alcanzada
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#78889D] truncate">
                        {a.note}
                        {distPct !== null && !triggered && (
                          <span className="ml-1.5 font-mono">
                            ({distPct >= 0 ? '+' : ''}
                            {distPct.toFixed(2)}%)
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteAlert(a.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                      aria-label="Eliminar alerta"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
