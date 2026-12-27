import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DarkPoolSnapshot,
  LiquiditySnapshot,
  OptionsFlowSnapshot,
  SectorFlowSnapshot,
} from '../types/terminal';
import { formatBillions, formatNumber, formatShortDate, formatSigned } from '../lib/format';
import { GLOSSARY } from '../lib/glossary';
import { InfoDropdown } from './InfoDropdown';
import { AssetHoverTip } from './AssetHoverTip';
import { VolumeZonesChart } from './VolumeZonesChart';

interface DarkPoolViewProps {
  darkPool: DarkPoolSnapshot | null;
  sectorFlow: SectorFlowSnapshot | null;
  liquidity: LiquiditySnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
  onCreateAlert?: (symbol: string, targetPrice: number, condition: 'above' | 'below', note: string) => void;
  onRetry: () => void;
}

export function DarkPoolView({
  darkPool,
  sectorFlow,
  liquidity,
  spyOptions,
  loading,
  error,
  darkMode,
  onJumpToOptions,
  onCreateAlert,
  onRetry,
}: DarkPoolViewProps) {
  const [selectedSym, setSelectedSym] = useState<string>('SPY');
  const [copiedPine, setCopiedPine] = useState(false);

  const selectedTicker = useMemo(() => {
    if (!darkPool?.tickers?.length) return null;
    return darkPool.tickers.find((t) => t.symbol === selectedSym) ?? darkPool.tickers[0];
  }, [darkPool, selectedSym]);

  const gridColor = darkMode ? '#1C2432' : '#E2E8F0';
  const axisColor = darkMode ? '#7D899B' : '#64748B';
  const tooltipBg = darkMode ? '#11161F' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#273244' : '#CBD5E1';

  const handleCopyPineScript = async () => {
    if (!selectedTicker) return;
    const nodes = selectedTicker.keyVolumeNodes;
    const lines = [
      `//@version=5`,
      `indicator("Cauce Niveles ${selectedTicker.symbol}", overlay=true)`,
    ];
    if (selectedTicker.pocPrice !== null) {
      lines.push(
        `plot(${selectedTicker.pocPrice}, title="POC Volumen 1M", color=color.new(color.blue, 10), linewidth=2, style=plot.style_linebr)`
      );
    }
    nodes.slice(1).forEach((n, idx) => {
      lines.push(
        `plot(${n.price}, title="Nodo Inst. ${idx + 2} (${n.volumeSharePct}%)", color=color.new(color.gray, 35), linewidth=1)`
      );
    });
    if (selectedTicker.symbol === 'SPY' && spyOptions) {
      if (spyOptions.summary.callWall !== null) {
        lines.push(
          `plot(${spyOptions.summary.callWall}, title="Call Wall GEX", color=color.new(color.green, 0), linewidth=2)`
        );
      }
      if (spyOptions.summary.putWall !== null) {
        lines.push(
          `plot(${spyOptions.summary.putWall}, title="Put Wall GEX", color=color.new(color.red, 0), linewidth=2)`
        );
      }
      if (spyOptions.summary.gammaFlip !== null) {
        lines.push(
          `plot(${spyOptions.summary.gammaFlip}, title="Gamma Flip", color=color.new(color.orange, 0), linewidth=2)`
        );
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPine(true);
      window.setTimeout(() => setCopiedPine(false), 2400);
    } catch {
      // clipboard blocked
    }
  };

  if (loading && !darkPool && !sectorFlow) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="h-44 xl:col-span-2 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
        <div className="h-96 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
        <div className="h-96 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
      </div>
    );
  }

  if (error && !darkPool && !sectorFlow) {
    return (
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-4">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Reintentar fuentes Dark Pool
        </button>
      </div>
    );
  }

  const spyDp = darkPool?.tickers.find((t) => t.symbol === 'SPY');

  return (
    <div className="flex flex-col gap-6">
      {/* Daily Institutional Briefing (inspired by offlit.io automated daily desk brief) */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Briefing Institucional de la Sesión
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Síntesis automática de liquidez Fed, flujo de opciones sectorial, cobertura gamma y volumen off-exchange FINRA
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyPineScript}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors whitespace-nowrap shrink-0"
          >
            {copiedPine ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedPine
              ? `Pine Script ${selectedTicker?.symbol ?? 'SPY'} copiado`
              : `Copiar TradingView (${selectedTicker?.symbol ?? 'SPY'})`}
          </button>
        </div>
        <InfoDropdown info={GLOSSARY.briefing} label="¿Qué significa el briefing y qué activos mueve?" />

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-[#1B2330]">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Liquidez Neta (4s)</div>
            <div
              className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                (liquidity?.summary.netLiquidityChg4w ?? 0) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {liquidity ? formatBillions(liquidity.summary.netLiquidityChg4w, true) : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] mt-0.5">
              {liquidity
                ? liquidity.summary.netLiquidityChg4w >= 0
                  ? 'Sesgo expansivo en reservas'
                  : 'Sesgo restrictivo en reservas'
                : 'Sincronizando FRED'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Rotación en Opciones</div>
            <div
              className={`text-lg font-semibold mt-0.5 ${
                sectorFlow?.rotationBias === 'Rotación a Cíclicos'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : sectorFlow?.rotationBias === 'Rotación a Defensivos'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {sectorFlow?.rotationBias ?? '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-0.5">
              {sectorFlow
                ? `Cíc ${formatSigned(sectorFlow.cyclicalNetFlowM, 1)}M · Def ${formatSigned(sectorFlow.defensiveNetFlowM, 1)}M`
                : 'Cargando CBOE'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">Gamma Dealer SPY</div>
            <div
              className={`text-lg font-semibold mt-0.5 ${
                (spyOptions?.summary.netGexTotalM ?? 0) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {spyOptions?.summary.regime ?? '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-0.5">
              {spyOptions
                ? `PW ${spyOptions.summary.putWall ?? '—'} · Flip ${spyOptions.summary.gammaFlip ?? '—'} · CW ${spyOptions.summary.callWall ?? '—'}`
                : 'Cargando CBOE'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#8B98AB]">FINRA Short Vol. SPY</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
              {spyDp ? `${formatNumber(spyDp.shortRatioPct, 1)}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-0.5">
              {spyDp
                ? `Media 5D: ${formatNumber(spyDp.avg5dShortRatioPct, 1)}% · ${formatShortDate(spyDp.date)}`
                : 'Cargando FINRA'}
            </div>
          </div>
        </div>
      </div>

      {/* Signature Visual Candlestick + Hidden Volume Profile Chart */}
      {selectedTicker && (
        <div className="flex flex-col gap-3">
          {darkPool && darkPool.tickers.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {darkPool.tickers.map((t) => {
                const active = t.symbol === selectedTicker.symbol;
                return (
                  <AssetHoverTip
                    key={t.symbol}
                    symbol={t.symbol}
                    fallbackLabel={t.label}
                    as="span"
                    className="shrink-0"
                    extraLines={[
                      {
                        label: 'Short Ratio FINRA',
                        value: `${formatNumber(t.shortRatioPct, 1)}%`,
                        tone: t.shortRatioPct >= 50 ? 'neg' : t.shortRatioPct >= 42 ? 'neutral' : 'pos',
                      },
                      {
                        label: 'POC 1M',
                        value: t.pocPrice !== null ? `$${formatNumber(t.pocPrice, 2)}` : '—',
                      },
                    ]}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSym(t.symbol)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-[#11161F] border-slate-200 dark:border-[#1E2633] text-slate-700 dark:text-[#9AA7B8] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {t.symbol}
                    </button>
                  </AssetHoverTip>
                );
              })}
            </div>
          )}

          <VolumeZonesChart
            symbol={selectedTicker.symbol}
            darkMode={darkMode}
            callWall={selectedTicker.symbol === 'SPY' ? spyOptions?.summary.callWall ?? null : null}
            putWall={selectedTicker.symbol === 'SPY' ? spyOptions?.summary.putWall ?? null : null}
            gammaFlip={selectedTicker.symbol === 'SPY' ? spyOptions?.summary.gammaFlip ?? null : null}
            strikes={selectedTicker.symbol === 'SPY' ? spyOptions?.strikes : undefined}
            modeLabel={
              selectedTicker.symbol === 'SPY' && spyOptions
                ? 'volumen real + muros SPY'
                : 'volumen real · FINRA'
            }
            title={`Mapa Visual de Zonas — ${selectedTicker.symbol} (${selectedTicker.label})`}
            onCreateAlert={onCreateAlert}
          />
        </div>
      )}

      {/* Sector Options Rotation (offlit.io signature feature!) */}
      {sectorFlow && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sesgo Sectorial por Prima de Opciones
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Diferencial Call vs Put (−100% defensivo / +100% alcista) en los 8 ETFs SPDR
              </p>
              <InfoDropdown info={GLOSSARY.sectorSkew} className="mt-1.5" />
            </div>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sectorFlow.sectors}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
                >
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[-100, 100]}
                    stroke={axisColor}
                    tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <YAxis
                    type="category"
                    dataKey="symbol"
                    stroke={axisColor}
                    tick={{ fontSize: 11, fontFamily: 'JetBrains Mono', fontWeight: 600 }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      border: `1px solid ${tooltipBorder}`,
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontFamily: 'JetBrains Mono',
                    }}
                    formatter={(v) => [`${formatSigned(Number(v), 1, '%')}`, 'Skew Flujo']}
                  />
                  <ReferenceLine x={0} stroke={axisColor} strokeWidth={1} />
                  <Bar dataKey="flowSkewPct" isAnimationActive={false} radius={[0, 3, 3, 0]}>
                    {sectorFlow.sectors.map((s) => (
                      <Cell
                        key={s.symbol}
                        fill={s.flowSkewPct >= 0 ? '#10B981' : '#EF4444'}
                        fillOpacity={0.85}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Detalle de Flujo y Muros Gamma por Sector
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Clic en cualquier sector para abrir su matriz Gamma completa (0–60 DTE)
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">Sector</th>
                    <th className="text-right font-medium px-3 py-2.5">Spot</th>
                    <th className="text-right font-medium px-3 py-2.5">Flujo Neto</th>
                    <th className="text-right font-medium px-3 py-2.5">P/C Vol</th>
                    <th className="text-right font-medium px-3 py-2.5">Net GEX</th>
                    <th className="text-right font-medium px-3 py-2.5">PW / CW</th>
                    <th className="text-right font-medium px-4 py-2.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
                  {sectorFlow.sectors.map((s) => (
                    <tr
                      key={s.symbol}
                      onClick={() => onJumpToOptions(s.symbol)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#161D29] transition-colors"
                    >
                      <td className="px-4 py-2.5 font-sans whitespace-nowrap">
                        <AssetHoverTip
                          symbol={s.symbol}
                          fallbackLabel={s.sector}
                          extraLines={[
                            {
                              label: 'Flujo neto primas',
                              value: formatSigned(s.netFlowM, 2, 'M'),
                              tone: s.netFlowM >= 0 ? 'pos' : 'neg',
                            },
                            {
                              label: 'Muros Put / Call',
                              value: `${s.putWall ?? '—'} / ${s.callWall ?? '—'}`,
                            },
                          ]}
                        >
                          <span className="inline-flex items-baseline underline decoration-dotted decoration-slate-300 dark:decoration-[#334155] underline-offset-2">
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 mr-2">
                              {s.symbol}
                            </span>
                            <span className="text-slate-600 dark:text-[#9AA7B8]">{s.sector}</span>
                            <span className="text-[11px] text-slate-400 dark:text-[#667385] ml-1.5">
                              · {s.group}
                            </span>
                          </span>
                        </AssetHoverTip>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-900 dark:text-slate-100">
                        {formatNumber(s.spotPrice, 2)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right whitespace-nowrap font-semibold ${
                          s.netFlowM >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatSigned(s.netFlowM, 2, 'M')}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                        {formatNumber(s.pcVolRatio, 2)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right whitespace-nowrap ${
                          s.netGexM >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatSigned(s.netGexM, 0, 'M')}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                        {s.putWall ?? '—'} / {s.callWall ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 inline" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* FINRA Off-Exchange Short Volume + Volume Profile Magnets */}
      {darkPool && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Volumen Off-Exchange y Cortos Diarios (FINRA RegSHO)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Último reporte consolidado CNMS: {darkPool.latestDate} · Valores ≥ 50% suelen reflejar cobertura intensa de creadores o presión bajista
              </p>
              <InfoDropdown info={GLOSSARY.finraShortRatio} className="mt-1.5" />
            </div>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">Activo</th>
                    <th className="text-right font-medium px-3 py-2.5">Short Ratio</th>
                    <th className="text-right font-medium px-3 py-2.5">Var. 1D</th>
                    <th className="text-right font-medium px-3 py-2.5">Media 5D</th>
                    <th className="text-right font-medium px-3 py-2.5">Vol. Corto</th>
                    <th className="text-right font-medium px-4 py-2.5">POC 1M</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
                  {darkPool.tickers.map((t) => {
                    const active = selectedTicker?.symbol === t.symbol;
                    return (
                      <tr
                        key={t.symbol}
                        onClick={() => setSelectedSym(t.symbol)}
                        className={`cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-50/70 dark:bg-blue-950/25'
                            : 'hover:bg-slate-50 dark:hover:bg-[#161D29]'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-sans whitespace-nowrap">
                          <AssetHoverTip
                            symbol={t.symbol}
                            fallbackLabel={t.label}
                            extraLines={[
                              {
                                label: 'Short Ratio FINRA',
                                value: `${formatNumber(t.shortRatioPct, 1)}%`,
                                tone: t.shortRatioPct >= 50 ? 'neg' : t.shortRatioPct >= 42 ? 'neutral' : 'pos',
                              },
                              {
                                label: 'Media 5D',
                                value: `${formatNumber(t.avg5dShortRatioPct, 1)}%`,
                              },
                              {
                                label: 'POC 1M',
                                value: t.pocPrice !== null ? `$${formatNumber(t.pocPrice, 2)}` : '—',
                              },
                            ]}
                          >
                            <span className="inline-flex items-baseline underline decoration-dotted decoration-slate-300 dark:decoration-[#334155] underline-offset-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 mr-2">
                                {t.symbol}
                              </span>
                              <span className="text-slate-500 dark:text-[#8B98AB]">{t.label}</span>
                            </span>
                          </AssetHoverTip>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap ${
                            t.shortRatioPct >= 50
                              ? 'text-rose-600 dark:text-rose-400'
                              : t.shortRatioPct >= 42
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatNumber(t.shortRatioPct, 1)}%
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right whitespace-nowrap ${
                            (t.shortRatioDeltaPct ?? 0) > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {t.shortRatioDeltaPct !== null ? formatSigned(t.shortRatioDeltaPct, 1, ' pp') : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                          {formatNumber(t.avg5dShortRatioPct, 1)}%
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                          {formatNumber(t.shortVolume / 1_000_000, 2)}M
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {t.pocPrice !== null ? formatNumber(t.pocPrice, 2) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Ticker Detail: 5-Day FINRA History + Hidden Volume Magnets */}
          {selectedTicker && (
            <div className="xl:col-span-5 bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {selectedTicker.symbol} · Evolución 5D y Nodos de Volumen
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Proporción diaria de cortos FINRA y niveles con mayor concentración de volumen (último mes)
                </p>
              </div>

              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selectedTicker.history} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d) => formatShortDate(String(d))}
                      stroke={axisColor}
                      tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      domain={[0, 75]}
                      stroke={axisColor}
                      tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={38}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                      formatter={(v) => [`${Number(v).toFixed(2)}%`, 'Short Ratio FINRA']}
                    />
                    <ReferenceLine y={50} stroke="#EF4444" strokeDasharray="3 3" />
                    <Bar dataKey="shortRatioPct" isAnimationActive={false} radius={[3, 3, 0, 0]}>
                      {selectedTicker.history.map((h) => (
                        <Cell
                          key={h.date}
                          fill={h.shortRatioPct >= 50 ? '#EF4444' : h.shortRatioPct >= 42 ? '#F59E0B' : '#10B981'}
                          fillOpacity={0.85}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="border-t border-slate-100 dark:border-[#1B2330] pt-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Zonas Imán de Volumen Institucional (1M)
                  </span>
                  {selectedTicker.spotPrice !== null && (
                    <span className="font-mono text-slate-500 dark:text-[#8B98AB]">
                      Spot: {formatNumber(selectedTicker.spotPrice, 2)}
                    </span>
                  )}
                </div>
                <InfoDropdown info={GLOSSARY.volumeNodes} />
                <div className="flex flex-col gap-2">
                  {selectedTicker.keyVolumeNodes.length === 0 && (
                    <span className="text-xs text-slate-500">Sin datos de perfil disponibles.</span>
                  )}
                  {selectedTicker.keyVolumeNodes.map((n, idx) => (
                    <div key={`${n.price}-${idx}`} className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="w-16 font-semibold text-slate-900 dark:text-slate-100">
                        ${formatNumber(n.price, 2)}
                      </span>
                      <div className="flex-1 h-2 bg-slate-100 dark:bg-[#1A2230] rounded overflow-hidden">
                        <div
                          className={`h-full rounded ${idx === 0 ? 'bg-blue-500' : 'bg-slate-400 dark:bg-slate-500'}`}
                          style={{ width: `${Math.min(100, n.volumeSharePct * 4.5)}%` }}
                        />
                      </div>
                      <span className="w-12 text-right text-slate-600 dark:text-[#9AA7B8]">
                        {formatNumber(n.volumeSharePct, 1)}%
                      </span>
                      <span
                        className={`w-16 text-right ${
                          n.distancePct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatSigned(n.distancePct, 1, '%')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
