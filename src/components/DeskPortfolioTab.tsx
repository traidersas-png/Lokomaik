import { useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  AnalyticsSnapshot,
  MarketQuote,
  MoneyFlowSnapshot,
  PortfolioPosition,
} from '../types/terminal';

const LS_PORTFOLIO = 'cauce:portfolio-v1';

interface DeskPortfolioTabProps {
  quotes: MarketQuote[];
  moneyFlow: MoneyFlowSnapshot | null;
  analytics: AnalyticsSnapshot | null;
  positions: PortfolioPosition[];
  onChangePositions: (next: PortfolioPosition[]) => void;
  onJumpToOptions: (ticker: string) => void;
}

const ASSET_CLASSES: PortfolioPosition['assetClass'][] = [
  'Renta Variable',
  'Bonos / Crédito',
  'Divisas',
  'Materias Primas',
  'Cripto',
];

const DEFAULT_VOL_BY_CLASS: Record<PortfolioPosition['assetClass'], number> = {
  'Renta Variable': 19,
  'Bonos / Crédito': 12,
  Divisas: 8,
  'Materias Primas': 22,
  Cripto: 58,
};

function fmtUsd(val: number, signed = false): string {
  const abs = Math.abs(val);
  const str = abs.toLocaleString('es-ES', {
    minimumFractionDigits: abs >= 1000 ? 0 : 2,
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  });
  const sign = val < 0 ? '−' : signed && val > 0 ? '+' : '';
  return `${sign}$${str}`;
}

export function DeskPortfolioTab({
  quotes,
  moneyFlow,
  analytics,
  positions,
  onChangePositions,
  onJumpToOptions,
}: DeskPortfolioTabProps) {
  const [symbol, setSymbol] = useState('');
  const [side, setSide] = useState<'largo' | 'corto'>('largo');
  const [assetClass, setAssetClass] = useState<PortfolioPosition['assetClass']>('Renta Variable');
  const [shares, setShares] = useState('');
  const [avgCost, setAvgCost] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [extraPrices, setExtraPrices] = useState<Record<string, number>>({});

  // Stress test sliders
  const [equityShock, setEquityShock] = useState(0);
  const [bondShock, setBondShock] = useState(0);
  const [fxShock, setFxShock] = useState(0);
  const [cmdtyShock, setCmdtyShock] = useState(0);
  const [cryptoShock, setCryptoShock] = useState(0);

  // Persist changes
  useEffect(() => {
    try {
      localStorage.setItem(LS_PORTFOLIO, JSON.stringify(positions));
    } catch {
      // ignore
    }
  }, [positions]);

  // Price map combining live quotes + moneyFlow stocks + cached extra quotes
  const priceMap = useMemo(() => {
    const map = new Map<string, { price: number; name: string }>();
    for (const q of quotes) {
      if (q.price > 0) {
        map.set(q.symbol.toUpperCase(), { price: q.price, name: q.label });
        map.set(q.shortName.toUpperCase(), { price: q.price, name: q.label });
      }
    }
    for (const sec of moneyFlow?.sectors ?? []) {
      map.set(sec.etf.toUpperCase(), { price: sec.price, name: sec.name });
      for (const st of sec.stocks) {
        if (st.price > 0) {
          map.set(st.symbol.toUpperCase(), { price: st.price, name: `${st.symbol} · ${st.sectorName}` });
        }
      }
    }
    for (const [k, v] of Object.entries(extraPrices)) {
      if (v > 0 && !map.has(k.toUpperCase())) {
        map.set(k.toUpperCase(), { price: v, name: k.toUpperCase() });
      }
    }
    return map;
  }, [quotes, moneyFlow, extraPrices]);

  // Fetch missing live quotes for custom tickers inside the portfolio
  useEffect(() => {
    const missing = positions
      .map((p) => p.symbol.toUpperCase())
      .filter((s, i, arr) => arr.indexOf(s) === i && !priceMap.has(s));
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      const updates: Record<string, number> = {};
      await Promise.all(
        missing.slice(0, 8).map(async (sym) => {
          try {
            const r = await fetch(`/api/quote?symbol=${encodeURIComponent(sym)}`);
            if (!r.ok) return;
            const json = (await r.json()) as { price?: number };
            if (typeof json.price === 'number' && json.price > 0) {
              updates[sym] = json.price;
            }
          } catch {
            // ignore transient failure
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setExtraPrices((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [positions, priceMap]);

  // Realized annualized volatility lookup from analytics
  const volLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of analytics?.assets ?? []) {
      map.set(a.symbol.toUpperCase(), a.vol60dAnnPct || a.vol20dAnnPct);
      map.set(a.shortName.toUpperCase(), a.vol60dAnnPct || a.vol20dAnnPct);
    }
    return map;
  }, [analytics]);

  const enriched = useMemo(() => {
    return positions.map((pos) => {
      const sym = pos.symbol.toUpperCase();
      const found = priceMap.get(sym);
      const livePrice = found?.price ?? pos.avgCost;
      const isLive = Boolean(found?.price);
      const signedShares = pos.side === 'largo' ? pos.shares : -pos.shares;
      const marketValue = signedShares * livePrice;
      const absValue = Math.abs(marketValue);
      const costBasis = pos.shares * pos.avgCost;
      const pnlUsd = (livePrice - pos.avgCost) * signedShares;
      const pnlPct = costBasis > 0 ? (pnlUsd / costBasis) * 100 : 0;
      const annVolPct = volLookup.get(sym) ?? DEFAULT_VOL_BY_CLASS[pos.assetClass];
      const dailyVolUsd = absValue * (annVolPct / 100 / Math.sqrt(252));
      return {
        ...pos,
        livePrice,
        isLive,
        marketValue,
        absValue,
        pnlUsd,
        pnlPct,
        annVolPct,
        dailyVolUsd,
      };
    });
  }, [positions, priceMap, volLookup]);

  const totals = useMemo(() => {
    let gross = 0;
    let net = 0;
    let totalPnl = 0;
    let totalCost = 0;
    const byClass: Record<PortfolioPosition['assetClass'], number> = {
      'Renta Variable': 0,
      'Bonos / Crédito': 0,
      Divisas: 0,
      'Materias Primas': 0,
      Cripto: 0,
    };
    let dailyVarSumSq = 0;
    let undiversifiedDailyVol = 0;

    for (const p of enriched) {
      gross += p.absValue;
      net += p.marketValue;
      totalPnl += p.pnlUsd;
      totalCost += p.shares * p.avgCost;
      byClass[p.assetClass] += p.marketValue;
      dailyVarSumSq += p.dailyVolUsd * p.dailyVolUsd;
      undiversifiedDailyVol += p.dailyVolUsd;
    }

    // Blend diversified and conservative undiversified VaR (no fabricated correlation — midpoint proxy)
    const conservativeDailyVol = Math.sqrt(dailyVarSumSq) * 0.6 + undiversifiedDailyVol * 0.4;
    const var95 = conservativeDailyVol * 1.645;
    const var99 = conservativeDailyVol * 2.326;

    const stressImpact =
      byClass['Renta Variable'] * (equityShock / 100) +
      byClass['Bonos / Crédito'] * (bondShock / 100) +
      byClass['Divisas'] * (fxShock / 100) +
      byClass['Materias Primas'] * (cmdtyShock / 100) +
      byClass['Cripto'] * (cryptoShock / 100);

    return {
      gross,
      net,
      totalPnl,
      pnlPct: totalCost > 0 ? (totalPnl / totalCost) * 100 : 0,
      byClass,
      var95,
      var99,
      stressImpact,
      stressPct: gross > 0 ? (stressImpact / gross) * 100 : 0,
    };
  }, [enriched, equityShock, bondShock, fxShock, cmdtyShock, cryptoShock]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    const cleanSym = symbol.trim().toUpperCase();
    const sh = Number(shares);
    const cost = Number(avgCost);
    if (!cleanSym || !/^[A-Z0-9._=\-^]{1,14}$/.test(cleanSym)) {
      setLookupError('Ticker no válido.');
      return;
    }
    if (!Number.isFinite(sh) || sh <= 0) {
      setLookupError('Introduce una cantidad mayor que 0.');
      return;
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      setLookupError('Introduce un precio medio válido.');
      return;
    }
    const next: PortfolioPosition = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: cleanSym,
      name: priceMap.get(cleanSym)?.name ?? cleanSym,
      side,
      assetClass,
      shares: sh,
      avgCost: cost,
      addedAt: Date.now(),
    };
    onChangePositions([next, ...positions]);
    setSymbol('');
    setShares('');
    setAvgCost('');
  };

  const applyPresetScenario = (eq: number, bd: number, fx: number, cm: number, cr: number) => {
    setEquityShock(eq);
    setBondShock(bd);
    setFxShock(fx);
    setCmdtyShock(cm);
    setCryptoShock(cr);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-4 py-3.5">
          <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">Exposición bruta</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {fmtUsd(totals.gross)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#748398] mt-1 font-mono tabular-nums">
            Neta: {fmtUsd(totals.net, true)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-4 py-3.5">
          <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">P&L no realizado</div>
          <div
            className={`text-xl font-mono font-semibold tabular-nums mt-1 ${
              totals.totalPnl >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {fmtUsd(totals.totalPnl, true)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#748398] mt-1">
            {totals.pnlPct >= 0 ? '+' : ''}
            {totals.pnlPct.toFixed(2)}% sobre coste
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-4 py-3.5">
          <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">VaR diario 95% (estimado)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            −{fmtUsd(totals.var95)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#748398] mt-1 font-mono tabular-nums">
            {totals.gross > 0 ? `${((totals.var95 / totals.gross) * 100).toFixed(2)}% de exposición` : 'Sin posiciones'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] px-4 py-3.5">
          <div className="text-[11px] text-slate-500 dark:text-[#8694A8]">VaR diario 99% (cola)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            −{fmtUsd(totals.var99)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#748398] mt-1">
            Volatilidad realizada 60D
          </div>
        </div>
      </div>

      {/* Add Position + Stress Test */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 flex flex-col gap-4">
          {/* Form */}
          <form
            onSubmit={handleAdd}
            className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Añadir posición (guardada localmente en tu navegador)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="Ticker (ej. SPY)"
                className="col-span-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <select
                aria-label="Dirección"
                value={side}
                onChange={(e) => setSide(e.target.value as 'largo' | 'corto')}
                className="col-span-1 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none"
              >
                <option value="largo">Largo</option>
                <option value="corto">Corto</option>
              </select>
              <select
                aria-label="Clase de activo"
                value={assetClass}
                onChange={(e) => setAssetClass(e.target.value as PortfolioPosition['assetClass'])}
                className="col-span-2 sm:col-span-1 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none"
              >
                {ASSET_CLASSES.map((ac) => (
                  <option key={ac} value={ac}>
                    {ac}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder="Cantidad"
                className="col-span-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <input
                type="number"
                step="any"
                value={avgCost}
                onChange={(e) => setAvgCost(e.target.value)}
                placeholder="Coste medio"
                className="col-span-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#141B26] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir
              </button>
            </div>
            {lookupError && (
              <div className="text-[11px] text-rose-600 dark:text-rose-400">{lookupError}</div>
            )}
          </form>

          {/* Positions table */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1B2432] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Posiciones activas ({enriched.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[11px] text-slate-500 dark:text-[#7E8EA3] border-b border-slate-200 dark:border-[#1B2432]">
                    <th className="text-left font-medium px-3 py-2">Ticker</th>
                    <th className="text-left font-medium px-2 py-2">Lado</th>
                    <th className="text-right font-medium px-2 py-2">Cant.</th>
                    <th className="text-right font-medium px-2 py-2">Coste</th>
                    <th className="text-right font-medium px-2 py-2">Actual</th>
                    <th className="text-right font-medium px-2 py-2">Valor</th>
                    <th className="text-right font-medium px-2 py-2">P&L</th>
                    <th className="w-9 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#17202E]">
                  {enriched.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-10 text-center text-xs text-slate-500 dark:text-[#7E8EA3]"
                      >
                        Aún no has cargado posiciones. Añade tus tickers (ej. SPY, QQQ, TLT, BTC-USD) para calcular VaR real y pruebas de estrés.
                      </td>
                    </tr>
                  ) : (
                    enriched.map((p) => (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50 dark:hover:bg-[#141C28] transition-colors"
                      >
                        <td className="px-3 py-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onJumpToOptions(p.symbol)}
                            className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {p.symbol}
                          </button>
                          <div className="text-[10px] text-slate-500 dark:text-[#74849A]">
                            {p.assetClass}
                          </div>
                        </td>
                        <td
                          className={`px-2 py-2 text-[11px] font-medium ${
                            p.side === 'largo'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {p.side === 'largo' ? 'Largo' : 'Corto'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.shares}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#8E9DB2]">
                          ${p.avgCost.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          ${p.livePrice.toFixed(2)}
                          {!p.isLive && (
                            <span className="ml-1 text-[10px] text-amber-500" title="Sin cotización en vivo; usando coste">
                              *
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtUsd(p.marketValue, true)}
                        </td>
                        <td
                          className={`px-2 py-2 text-right font-mono tabular-nums ${
                            p.pnlUsd >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <div>{fmtUsd(p.pnlUsd, true)}</div>
                          <div className="text-[10px]">
                            {p.pnlPct >= 0 ? '+' : ''}
                            {p.pnlPct.toFixed(1)}%
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onChangePositions(positions.filter((x) => x.id !== p.id))}
                            className="p-1 text-slate-400 hover:text-rose-500 transition-colors"
                            aria-label={`Eliminar ${p.symbol}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Stress Test What-If Panel */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2736] bg-white dark:bg-[#0F141C] p-4 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Simulador de estrés (“What-If”)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#7E8EA3] mt-0.5">
                Ajusta shocks por clase de activo para estimar el impacto inmediato sobre tu cartera.
              </p>
            </div>
            <button
              type="button"
              onClick={() => applyPresetScenario(0, 0, 0, 0, 0)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#192231]"
              title="Reiniciar shocks"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPresetScenario(-10, 4, 3, -5, -18)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#182130]"
            >
              Choque Risk-Off
            </button>
            <button
              type="button"
              onClick={() => applyPresetScenario(-6, -8, 2, 10, -12)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#182130]"
            >
              Estanflación
            </button>
            <button
              type="button"
              onClick={() => applyPresetScenario(8, -3, -2, 4, 15)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#182130]"
            >
              Rally Liquidez
            </button>
          </div>

          <div className="flex flex-col gap-3">
            {[
              { label: 'Renta Variable', val: equityShock, set: setEquityShock, exp: totals.byClass['Renta Variable'] },
              { label: 'Bonos / Crédito', val: bondShock, set: setBondShock, exp: totals.byClass['Bonos / Crédito'] },
              { label: 'Divisas', val: fxShock, set: setFxShock, exp: totals.byClass['Divisas'] },
              { label: 'Materias Primas', val: cmdtyShock, set: setCmdtyShock, exp: totals.byClass['Materias Primas'] },
              { label: 'Cripto', val: cryptoShock, set: setCryptoShock, exp: totals.byClass['Cripto'] },
            ].map((s) => (
              <div key={s.label} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {s.label}{' '}
                    <span className="text-slate-400 dark:text-[#6C7C92] font-mono">
                      ({fmtUsd(s.exp)})
                    </span>
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      s.val > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : s.val < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {s.val > 0 ? '+' : ''}
                    {s.val}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={s.val}
                  onChange={(e) => s.set(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-[#1B2432] flex items-center justify-between">
            <span className="text-xs text-slate-600 dark:text-[#8B98AB]">Impacto estimado</span>
            <div className="text-right font-mono tabular-nums">
              <div
                className={`text-lg font-semibold ${
                  totals.stressImpact > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : totals.stressImpact < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {fmtUsd(totals.stressImpact, true)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#7E8EA3]">
                {totals.stressPct > 0 ? '+' : ''}
                {totals.stressPct.toFixed(2)}% sobre bruta
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
