import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Play, Trash2 } from 'lucide-react';
import type {
  MarketQuote,
  MoneyFlowSnapshot,
  OptionsFlowSnapshot,
  PaperOrder,
  PortfolioPosition,
} from '../types/terminal';

const LS_AUDIT = 'cauce:audit-v1';

interface DeskExecutionTabProps {
  quotes: MarketQuote[];
  moneyFlow: MoneyFlowSnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  positions: PortfolioPosition[];
  onChangePositions: (next: PortfolioPosition[]) => void;
}

export function DeskExecutionTab({
  quotes,
  moneyFlow,
  spyOptions,
  positions,
  onChangePositions,
}: DeskExecutionTabProps) {
  const [symbol, setSymbol] = useState('SPY');
  const [side, setSide] = useState<'COMPRA' | 'VENTA'>('COMPRA');
  const [orderType, setOrderType] = useState<'MERCADO' | 'LÍMITE' | 'STOP'>('MERCADO');
  const [algo, setAlgo] = useState<'DIRECTO' | 'TWAP' | 'VWAP' | 'POV'>('TWAP');
  const [quantity, setQuantity] = useState('10');
  const [limitPrice, setLimitPrice] = useState('');
  const [assetClass, setAssetClass] = useState<PortfolioPosition['assetClass']>('Renta Variable');
  const [slices, setSlices] = useState(5);
  const [note, setNote] = useState('');
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  const [audit, setAudit] = useState<PaperOrder[]>(() => {
    try {
      const raw = localStorage.getItem(LS_AUDIT);
      return raw ? (JSON.parse(raw) as PaperOrder[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LS_AUDIT, JSON.stringify(audit));
    } catch {
      // ignore
    }
  }, [audit]);

  // Resolve live price
  const livePrice = useMemo(() => {
    const clean = symbol.trim().toUpperCase();
    const q = quotes.find(
      (item) => item.symbol.toUpperCase() === clean || item.shortName.toUpperCase() === clean
    );
    if (q && q.price > 0) return q.price;
    for (const sec of moneyFlow?.sectors ?? []) {
      if (sec.etf.toUpperCase() === clean) return sec.price;
      const st = sec.stocks.find((x) => x.symbol.toUpperCase() === clean);
      if (st && st.price > 0) return st.price;
    }
    if (clean === 'SPY' && spyOptions?.spotPrice) return spyOptions.spotPrice;
    return 0;
  }, [symbol, quotes, moneyFlow, spyOptions]);

  const qtyNum = Math.max(0, Number(quantity) || 0);
  const effPrice =
    orderType !== 'MERCADO' && Number(limitPrice) > 0 ? Number(limitPrice) : livePrice;
  const notionalUsd = qtyNum * effPrice;

  // Portfolio gross exposure for pre-trade checks
  const currentGross = useMemo(() => {
    let g = 0;
    for (const p of positions) {
      g += Math.abs(p.shares * p.avgCost);
    }
    return g;
  }, [positions]);

  const riskChecks = useMemo(() => {
    const checks: Array<{ ok: boolean; label: string; detail: string }> = [];
    checks.push({
      ok: qtyNum > 0 && effPrice > 0,
      label: 'Precio y tamaño válidos',
      detail: effPrice > 0 ? `${qtyNum} uds @ $${effPrice.toFixed(2)}` : 'Sin precio spot disponible; introduce precio límite.',
    });

    const newGross = currentGross + notionalUsd;
    const concPct = newGross > 0 ? (notionalUsd / newGross) * 100 : 100;
    checks.push({
      ok: concPct <= 40 || currentGross === 0,
      label: 'Concentración por orden',
      detail:
        currentGross === 0
          ? 'Primera posición en cartera simulada.'
          : `${concPct.toFixed(1)}% de la exposición bruta resultante (${concPct > 40 ? 'elevada' : 'normal'}).`,
    });

    if (symbol.trim().toUpperCase() === 'SPY' && spyOptions?.summary.callWall && spyOptions?.summary.putWall && effPrice > 0) {
      const cw = spyOptions.summary.callWall;
      const pw = spyOptions.summary.putWall;
      const nearWall =
        side === 'COMPRA' && Math.abs(cw - effPrice) / effPrice < 0.008
          ? `Muy cerca del Call Wall ($${cw})`
          : side === 'VENTA' && Math.abs(effPrice - pw) / effPrice < 0.008
            ? `Muy cerca del Put Wall ($${pw})`
            : `Dentro de rango GEX ($${pw} – $${cw})`;
      checks.push({
        ok: !nearWall.startsWith('Muy cerca'),
        label: 'Contexto muros GEX SPY',
        detail: nearWall,
      });
    }

    if (orderType !== 'MERCADO' && livePrice > 0 && Number(limitPrice) > 0) {
      const dist = ((Number(limitPrice) - livePrice) / livePrice) * 100;
      checks.push({
        ok: Math.abs(dist) <= 10,
        label: 'Distancia precio límite vs spot',
        detail: `${dist >= 0 ? '+' : ''}${dist.toFixed(2)}% respecto a $${livePrice.toFixed(2)}`,
      });
    }

    return checks;
  }, [qtyNum, effPrice, currentGross, notionalUsd, symbol, spyOptions, side, orderType, livePrice, limitPrice]);

  // Execution schedule preview
  const schedule = useMemo(() => {
    if (algo === 'DIRECTO' || qtyNum <= 0) return [];
    const n = Math.max(2, Math.min(10, slices));
    const weights =
      algo === 'VWAP'
        ? Array.from({ length: n }, (_, i) => {
            // Classic U-shaped intraday volume profile
            const x = i / (n - 1) - 0.5;
            return 0.7 + 2.4 * x * x;
          })
        : Array.from({ length: n }, () => 1);
    const sumW = weights.reduce((a, b) => a + b, 0);
    return weights.map((w, i) => ({
      slice: i + 1,
      timeOffset: `+${(i + 1) * 15} min`,
      pct: (w / sumW) * 100,
      qty: Number(((qtyNum * w) / sumW).toFixed(2)),
    }));
  }, [algo, qtyNum, slices]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLastFeedback(null);
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym || qtyNum <= 0 || effPrice <= 0) {
      setLastFeedback('Completa un ticker, cantidad y precio válidos antes de ejecutar.');
      return;
    }

    const warnings = riskChecks.filter((c) => !c.ok).map((c) => c.label);
    const order: PaperOrder = {
      id: `ORD-${Date.now().toString(36).toUpperCase()}`,
      timestamp: Date.now(),
      symbol: cleanSym,
      side,
      orderType,
      algo,
      quantity: qtyNum,
      fillPrice: effPrice,
      limitPrice: orderType === 'MERCADO' ? null : effPrice,
      notionalUsd,
      assetClass,
      status: 'EJECUTADA (SIM)',
      riskWarnings: warnings,
      note: note.trim(),
    };

    // Update live simulated portfolio position
    const nextPos = [...positions];
    const desiredSide: 'largo' | 'corto' = side === 'COMPRA' ? 'largo' : 'corto';
    const existingIdx = nextPos.findIndex(
      (p) => p.symbol.toUpperCase() === cleanSym && p.side === desiredSide
    );
    if (existingIdx >= 0) {
      const ex = nextPos[existingIdx];
      const totalSh = ex.shares + qtyNum;
      const newAvg = (ex.shares * ex.avgCost + qtyNum * effPrice) / totalSh;
      nextPos[existingIdx] = { ...ex, shares: Number(totalSh.toFixed(4)), avgCost: Number(newAvg.toFixed(4)) };
    } else {
      nextPos.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: cleanSym,
        name: cleanSym,
        side: desiredSide,
        assetClass,
        shares: qtyNum,
        avgCost: effPrice,
        addedAt: Date.now(),
      });
    }
    onChangePositions(nextPos);
    setAudit((prev) => [order, ...prev].slice(0, 100));
    setNote('');
    setLastFeedback(`Orden simulada ${order.id} registrada en Cartera y Audit Trail.`);
  };

  const handleExportAudit = () => {
    const headers = ['ID', 'Fecha', 'Ticker', 'Lado', 'Tipo', 'Algo', 'Cantidad', 'Precio', 'NocionalUSD', 'Estado', 'Avisos', 'Nota'];
    const rows = audit.map((o) => [
      o.id,
      new Date(o.timestamp).toISOString(),
      o.symbol,
      o.side,
      o.orderType,
      o.algo,
      o.quantity,
      o.fillPrice.toFixed(2),
      o.notionalUsd.toFixed(2),
      `"${o.status}"`,
      `"${o.riskWarnings.join(' | ')}"`,
      `"${o.note.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cauce-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Order Ticket */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ticket de ejecución simulada (Paper OMS)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                Valida riesgo pre-trade, actualiza tu cartera local y deja registro en el Audit Trail. No envía órdenes a brókers reales.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141A24]">
            {(['COMPRA', 'VENTA'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSide(s)}
                className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                  side === s
                    ? s === 'COMPRA'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                    : 'text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                {s === 'COMPRA' ? 'Comprar (Largo)' : 'Vender (Corto)'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Ticker</span>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Tipo de orden</span>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'MERCADO' | 'LÍMITE' | 'STOP')}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26]"
              >
                <option value="MERCADO">Mercado</option>
                <option value="LÍMITE">Límite</option>
                <option value="STOP">Stop</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Cantidad</span>
              <input
                type="number"
                step="any"
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">
                Precio {orderType === 'MERCADO' ? '(Spot)' : 'límite / stop'}
              </span>
              {orderType === 'MERCADO' ? (
                <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-100 dark:bg-[#101620] font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {livePrice > 0 ? `$${livePrice.toFixed(2)}` : 'Sin spot'}
                </div>
              ) : (
                <input
                  type="number"
                  step="any"
                  value={limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  placeholder={livePrice > 0 ? livePrice.toFixed(2) : '0.00'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] font-mono tabular-nums"
                />
              )}
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Algoritmo ejecución</span>
              <select
                value={algo}
                onChange={(e) => setAlgo(e.target.value as 'DIRECTO' | 'TWAP' | 'VWAP' | 'POV')}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26]"
              >
                <option value="DIRECTO">Directo</option>
                <option value="TWAP">TWAP (tiempo)</option>
                <option value="VWAP">VWAP (curva U)</option>
                <option value="POV">POV (% volumen)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">Clase de activo</span>
              <select
                value={assetClass}
                onChange={(e) => setAssetClass(e.target.value as PortfolioPosition['assetClass'])}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26]"
              >
                <option value="Renta Variable">Renta Variable</option>
                <option value="Bonos / Crédito">Bonos / Crédito</option>
                <option value="Divisas">Divisas</option>
                <option value="Materias Primas">Materias Primas</option>
                <option value="Cripto">Cripto</option>
              </select>
            </label>
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Motivo / tesis breve (se guarda en el registro de auditoría)..."
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26]"
          />

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-[#1B2432]">
            <div className="text-xs text-slate-500 dark:text-[#8B98AB]">
              Nocional estimado:{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                ${Math.round(notionalUsd).toLocaleString('es-ES')}
              </span>
            </div>
            <button
              type="submit"
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors ${
                side === 'COMPRA' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              Ejecutar simulación
            </button>
          </div>

          {lastFeedback && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {lastFeedback}
            </div>
          )}
        </form>

        {/* Pre-Trade Risk Checks & Algo Schedule */}
        <div className="xl:col-span-6 flex flex-col gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Control de riesgo pre-trade
            </h3>
            <div className="flex flex-col gap-2">
              {riskChecks.map((c) => (
                <div
                  key={c.label}
                  className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#131A24] border border-slate-200/70 dark:border-[#1E2837]"
                >
                  {c.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {c.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8494A9]">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {algo !== 'DIRECTO' && schedule.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Plan de ejecución {algo} ({slices} tramos)
                </h3>
                <input
                  type="range"
                  min={2}
                  max={10}
                  value={slices}
                  onChange={(e) => setSlices(Number(e.target.value))}
                  className="w-24 accent-blue-600"
                  aria-label="Número de tramos"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {schedule.map((s) => (
                  <div
                    key={s.slice}
                    className="rounded-lg border border-slate-200 dark:border-[#1B2432] bg-slate-50 dark:bg-[#121822] px-2.5 py-2 text-[11px]"
                  >
                    <div className="text-slate-500 dark:text-[#7E8EA3] font-mono">
                      T{s.slice} · {s.timeOffset}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {s.qty} uds
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">{s.pct.toFixed(1)}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Audit Trail */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Audit Trail local ({audit.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">
              Histórico cronológico de órdenes simuladas y alertas pre-trade detectadas
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportAudit}
              disabled={audit.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17202E] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
            {audit.length > 0 && (
              <button
                type="button"
                onClick={() => setAudit([])}
                className="p-1.5 text-slate-400 hover:text-rose-500"
                title="Limpiar historial"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[11px] text-slate-500 dark:text-[#7E8EA3] border-b border-slate-200 dark:border-[#1B2432]">
                <th className="text-left font-medium px-3 py-2">ID / Hora</th>
                <th className="text-left font-medium px-2 py-2">Orden</th>
                <th className="text-right font-medium px-2 py-2">Cant.</th>
                <th className="text-right font-medium px-2 py-2">Precio</th>
                <th className="text-right font-medium px-2 py-2">Nocional</th>
                <th className="text-left font-medium px-2 py-2">Algo</th>
                <th className="text-left font-medium px-3 py-2">Nota / Avisos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
              {audit.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-[#7E8EA3]">
                    Todavía no hay órdenes simuladas registradas.
                  </td>
                </tr>
              ) : (
                audit.map((o) => (
                  <tr key={o.id}>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                      <div className="text-slate-900 dark:text-slate-100">{o.id}</div>
                      <div className="text-slate-400 text-[10px]">
                        {new Date(o.timestamp).toLocaleString('es-ES', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {o.symbol}
                      </span>{' '}
                      <span
                        className={`text-[11px] font-medium ${
                          o.side === 'COMPRA'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {o.side}
                      </span>
                      <div className="text-[10px] text-slate-500">{o.orderType}</div>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{o.quantity}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">${o.fillPrice.toFixed(2)}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      ${Math.round(o.notionalUsd).toLocaleString('es-ES')}
                    </td>
                    <td className="px-2 py-2 font-mono text-[11px] text-slate-600 dark:text-[#8B98AB]">
                      {o.algo}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-[#8B98AB]">
                      {o.note || '—'}
                      {o.riskWarnings.length > 0 && (
                        <div className="text-amber-600 dark:text-amber-400 text-[10px]">
                          Avisos: {o.riskWarnings.join(' · ')}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
