import { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import type { EconomyRadarProfile, RadarEconomyCode } from '../types/terminal';
import {
  MACRO_DILEMMAS,
  evaluateDilema,
  formatBp,
  formatMetricVal,
  type DilemaOverride,
  type EvaluatedAssetMove,
  type EvaluatedWatch,
} from '../lib/macroDilemmas';

interface DilemaPanelProps {
  economies: EconomyRadarProfile[];
  selectedCode: RadarEconomyCode;
  onSelectCode: (code: RadarEconomyCode) => void;
  assetView: 'ab' | 'A' | 'B';
  onChangeAssetView: (v: 'ab' | 'A' | 'B') => void;
  overrides: Partial<Record<RadarEconomyCode, DilemaOverride>>;
  onUpdateOverride: (code: RadarEconomyCode, patch: Partial<DilemaOverride>) => void;
  onResetOverride: (code: RadarEconomyCode) => void;
  darkMode: boolean;
}

function WatchGaugeSvg({ w, darkMode }: { w: EvaluatedWatch; darkMode: boolean }) {
  const W = 160;
  const H = 22;
  const range = w.max - w.min || 1;
  const val = w.value ?? w.threshold;
  const lo = Math.min(w.threshold - range * 0.22, val - range * 0.04);
  const hi = Math.max(w.threshold + range * 0.22, val + range * 0.04);
  const px = (q: number) => ((q - lo) / (hi - lo || 1)) * (W - 12) + 6;
  const color = w.branch === 'A' ? '#F59E0B' : w.branch === 'B' ? '#06B6D4' : '#EF4444';
  const zoneStart = w.op === '>' ? px(w.threshold) : 6;
  const zoneEnd = w.op === '>' ? W - 6 : px(w.threshold);
  const trackColor = darkMode ? '#1E2633' : '#CBD5E1';
  const lineColor = darkMode ? '#E2E8F0' : '#0F172A';
  const dotBg = darkMode ? '#11161F' : '#FFFFFF';

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      className="block shrink-0"
      role="img"
      aria-label={`${w.label}: ${formatMetricVal(w.value, w.key)}, umbral ${w.op} ${w.threshold}`}
    >
      <rect x={6} y={9} width={W - 12} height={4} rx={2} fill={trackColor} />
      <rect
        x={zoneStart}
        y={7}
        width={Math.max(2, zoneEnd - zoneStart)}
        height={8}
        rx={2}
        fill={color}
        fillOpacity={0.32}
      />
      <line x1={px(w.threshold)} x2={px(w.threshold)} y1={3} y2={19} stroke={lineColor} strokeWidth={1.6} />
      {w.value !== null && (
        <circle
          cx={px(w.value)}
          cy={11}
          r={4.8}
          fill={w.on ? color : dotBg}
          stroke={color}
          strokeWidth={2}
        />
      )}
    </svg>
  );
}

function AssetMoveRow({ m }: { m: EvaluatedAssetMove }) {
  const isUp = m.value >= 0;
  const left = isUp ? 50 : 50 - m.abs * 50;
  const width = m.abs * 50;

  return (
    <div className="grid grid-cols-[minmax(0,1.2fr)_96px_100px] sm:grid-cols-[minmax(0,1.4fr)_116px_108px] gap-2.5 items-center py-2 border-t border-slate-100 dark:border-[#1E2633]">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
          {m.name}
        </div>
        <div className="text-[10.5px] text-slate-500 dark:text-[#8B98AB] leading-snug">
          {m.why}
        </div>
      </div>

      <div className="relative h-2 rounded bg-slate-200 dark:bg-[#1D2533]">
        <div className="absolute left-1/2 -top-1 w-px h-4 bg-slate-500/60 dark:bg-slate-300/60" />
        <div
          className="absolute top-0 h-full rounded transition-all"
          style={{
            left: `${left}%`,
            width: `${Math.max(width, m.abs > 0 ? 2 : 0)}%`,
            backgroundColor: isUp ? '#10B981' : '#F43F5E',
          }}
        />
      </div>

      <div
        className={`text-[11px] font-mono text-right whitespace-nowrap ${
          m.label.startsWith('≈')
            ? 'text-slate-500 dark:text-[#8B98AB]'
            : isUp
              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
              : 'text-rose-600 dark:text-rose-400 font-medium'
        }`}
      >
        {m.label}
      </div>
    </div>
  );
}

export function DilemaPanel({
  economies,
  selectedCode,
  onSelectCode,
  assetView,
  onChangeAssetView,
  overrides,
  onUpdateOverride,
  onResetOverride,
  darkMode,
}: DilemaPanelProps) {
  const evaluatedMap = useMemo(() => {
    const out: Record<string, ReturnType<typeof evaluateDilema>> = {};
    for (const eco of economies) {
      out[eco.code] = evaluateDilema(eco, overrides[eco.code]);
    }
    return out;
  }, [economies, overrides]);

  const selectedEco = economies.find((e) => e.code === selectedCode) ?? economies[0];
  if (!selectedEco) return null;

  const cfg = MACRO_DILEMMAS[selectedEco.code];
  const ev = evaluatedMap[selectedEco.code];
  const curOverride = overrides[selectedEco.code] ?? {};

  // Fork SVG calculations
  const pA = Math.max(0, ev.lean);
  const pB = Math.max(0, -ev.lean);
  const dotX = 300 + ev.lean * 38;
  const strokeW = (q: number) => 5 + q * 11;

  // Ruler SVG calculations (basis points)
  const rLo = Math.min(-75, ev.pricedIn, ev.bpA, ev.bpB) - 25;
  const rHi = Math.max(75, ev.pricedIn, ev.bpA, ev.bpB) + 25;
  const rPx = (t: number) => 36 + ((t - rLo) / (rHi - rLo || 1)) * 528;
  const rClamp = (t: number) => Math.max(74, Math.min(526, rPx(t)));
  const ticks: number[] = [];
  for (let t = Math.ceil(rLo / 25) * 25; t <= rHi; t += 25) {
    ticks.push(t);
  }

  const textMain = darkMode ? '#E2E8F0' : '#0F172A';
  const textMut = darkMode ? '#8B98AB' : '#64748B';
  const gridCol = darkMode ? '#2B3647' : '#CBD5E1';
  const panelBg = darkMode ? '#11161F' : '#FFFFFF';

  const hasCustomOverride =
    typeof curOverride.pricedIn === 'number' ||
    typeof curOverride.bpA === 'number' ||
    typeof curOverride.bpB === 'number';

  return (
    <div className="flex flex-col gap-5">
      {/* 10 Economy Crossroads Selector Cards */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dilema y Sorpresa de Tipos
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              La encrucijada A vs B de cada economía y cuánto se desvía cada escenario de lo que ya descuenta el mercado.
            </p>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-[#7D899B]">
            Datos de indicadores en vivo · supuestos editables
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {economies.map((eco) => {
            const c = MACRO_DILEMMAS[eco.code];
            const e = evaluatedMap[eco.code];
            const active = eco.code === selectedEco.code;
            const balLeft = Math.max(4, Math.min(96, ((e.lean + 1) / 2) * 100));

            return (
              <button
                key={eco.code}
                type="button"
                onClick={() => onSelectCode(eco.code)}
                className={`text-left rounded-lg border p-3 transition-colors flex flex-col gap-1.5 ${
                  active
                    ? 'border-sky-500 dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/20'
                    : 'border-slate-200 dark:border-[#243041] bg-slate-50/50 dark:bg-[#0D131C] hover:border-slate-300 dark:hover:border-[#334155]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold flex items-center gap-1.5 truncate" style={{ color: eco.color }}>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: eco.color }} />
                    {eco.shortName}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">{eco.currency}</span>
                </div>

                <div className="text-[11px] text-slate-600 dark:text-[#9AA7B8] leading-snug line-clamp-2 min-h-[2.4em]">
                  {c.title}
                </div>

                {/* Mini A <-> B pressure bar */}
                <div className="flex items-center gap-1.5 my-0.5">
                  <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold grid place-items-center shrink-0">
                    A
                  </span>
                  <div className="relative flex-1 h-1.5 rounded-full bg-gradient-to-r from-amber-500/80 via-slate-300 dark:via-slate-700 to-cyan-500/80">
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-slate-900 dark:bg-white border-2 border-white dark:border-[#0D131C]"
                      style={{ left: `${balLeft}%` }}
                    />
                  </div>
                  <span className="w-4 h-4 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-bold grid place-items-center shrink-0">
                    B
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
                  <span className={e.totalAlerts > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
                    {e.totalAlerts > 0 ? `${e.totalAlerts} alerta${e.totalAlerts > 1 ? 's' : ''}` : 'Sin alertas'}
                  </span>
                  <span>
                    {formatBp(e.pricedIn)} pb
                  </span>
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-[#718096]">
                  Sorp. A {formatBp(e.surpriseA)} / B {formatBp(e.surpriseB)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Economy Detailed Crossroads */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-5 flex flex-col gap-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              <span style={{ color: selectedEco.color }}>{selectedEco.name}</span> · {cfg.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#9AA7B8] mt-1 leading-relaxed">
              {cfg.why}
            </p>
          </div>
          <div className="text-right text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB]">
            <div className="font-sans font-medium text-slate-700 dark:text-slate-300">
              {selectedEco.centralBank} · {cfg.nextMeeting}
            </div>
            <div>
              Tipo oficial: {selectedEco.raw.policyRate !== null ? `${selectedEco.raw.policyRate.toFixed(2).replace('.', ',')}%` : 'N/D'} · IPC:{' '}
              {selectedEco.raw.inflation !== null ? `${selectedEco.raw.inflation.toFixed(1).replace('.', ',')}%` : 'N/D'}
            </div>
          </div>
        </div>

        {/* SVG Fork Diagram */}
        <div className="max-w-[640px] w-full mx-auto">
          <svg
            viewBox="0 0 600 248"
            className="w-full h-auto block"
            role="img"
            aria-label={`Bifurcación entre ${cfg.branchA.name} y ${cfg.branchB.name}`}
          >
            <path d="M300 236V168" stroke={selectedEco.color} strokeWidth={9} fill="none" strokeLinecap="round" />
            <path
              d="M300 168C300 118 112 128 112 72"
              stroke="#F59E0B"
              strokeOpacity={0.3 + pA * 0.65}
              strokeWidth={strokeW(pA)}
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M300 168C300 118 488 128 488 72"
              stroke="#06B6D4"
              strokeOpacity={0.3 + pB * 0.65}
              strokeWidth={strokeW(pB)}
              fill="none"
              strokeLinecap="round"
            />
            <circle cx={dotX} cy={164} r={10} fill={panelBg} stroke={selectedEco.color} strokeWidth={3.5} />
            <text x={dotX + 18} y={168} fontSize={11} fill={textMut} fontFamily="Plus Jakarta Sans">
              hoy
            </text>

            <circle cx={112} cy={60} r={13} fill="#F59E0B" />
            <text x={112} y={65} textAnchor="middle" fontSize={13} fontWeight={700} fill="#0F172A">
              A
            </text>
            <text x={112} y={26} textAnchor="middle" fontSize={13} fontWeight={600} fill={textMain} fontFamily="Plus Jakarta Sans">
              {cfg.branchA.name}
            </text>
            <text x={112} y={40} textAnchor="middle" fontSize={10.5} fill={textMut} fontFamily="JetBrains Mono">
              {ev.alertCountA > 0 ? `${ev.alertCountA} señal${ev.alertCountA === 1 ? '' : 'es'} en alerta` : 'sin alertas'}
            </text>

            <circle cx={488} cy={60} r={13} fill="#06B6D4" />
            <text x={488} y={65} textAnchor="middle" fontSize={13} fontWeight={700} fill="#0F172A">
              B
            </text>
            <text x={488} y={26} textAnchor="middle" fontSize={13} fontWeight={600} fill={textMain} fontFamily="Plus Jakarta Sans">
              {cfg.branchB.name}
            </text>
            <text x={488} y={40} textAnchor="middle" fontSize={10.5} fill={textMut} fontFamily="JetBrains Mono">
              {ev.alertCountB > 0 ? `${ev.alertCountB} señal${ev.alertCountB === 1 ? '' : 'es'} en alerta` : 'sin alertas'}
            </text>
          </svg>
          <div className="text-center">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{ev.leanText}</div>
            <div className="text-[11px] text-slate-500 dark:text-[#7D899B] mt-0.5">
              El grosor de cada rama refleja la presión de los datos actuales hacia ella; no es una probabilidad.
            </div>
          </div>
        </div>

        {/* Branch A / B explanation cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-amber-300/70 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
              <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold grid place-items-center shrink-0">
                A
              </span>
              {cfg.branchA.name}
            </div>
            <p className="text-slate-600 dark:text-[#A4B0C0] leading-relaxed">
              Si {cfg.branchA.ifCond}…
            </p>
            <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed mt-1">
              …{cfg.branchA.thenImpact}.
            </p>
          </div>

          <div className="rounded-lg border border-cyan-300/70 dark:border-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/15 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
              <span className="w-5 h-5 rounded-full bg-cyan-400 text-slate-950 text-[11px] font-bold grid place-items-center shrink-0">
                B
              </span>
              {cfg.branchB.name}
            </div>
            <p className="text-slate-600 dark:text-[#A4B0C0] leading-relaxed">
              Si {cfg.branchB.ifCond}…
            </p>
            <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed mt-1">
              …{cfg.branchB.thenImpact}.
            </p>
          </div>
        </div>

        {/* Priced-in Ruler Section */}
        <div className="pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              ¿Qué está descontado y qué no?
            </h4>
            {hasCustomOverride && (
              <button
                type="button"
                onClick={() => onResetOverride(selectedEco.code)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                Restablecer supuestos
              </button>
            )}
          </div>

          <div className="max-w-[640px] w-full mx-auto">
            <svg
              viewBox="0 0 600 132"
              className="w-full h-auto block"
              role="img"
              aria-label="Regla de puntos básicos descontados frente a los escenarios A y B"
            >
              {ticks.map((t) => {
                const x = rPx(t);
                const major = t % 50 === 0;
                return (
                  <g key={t}>
                    <line x1={x} x2={x} y1={62} y2={major ? 73 : 68} stroke={gridCol} />
                    {major && (
                      <text x={x} y={86} textAnchor="middle" fontSize={10} fill={textMut} fontFamily="JetBrains Mono">
                        {formatBp(t)}
                      </text>
                    )}
                  </g>
                );
              })}
              <line x1={36} x2={564} y1={62} y2={62} stroke={gridCol} strokeWidth={2} />

              {/* Scenario A Arrow */}
              <line x1={rPx(ev.pricedIn)} x2={rPx(ev.bpA)} y1={62} y2={62} stroke="#F59E0B" strokeWidth={6} strokeOpacity={0.78} strokeLinecap="round" />
              <circle cx={rPx(ev.bpA)} cy={62} r={9} fill="#F59E0B" />
              <text x={rPx(ev.bpA)} y={66} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#0F172A">
                A
              </text>
              <text x={rClamp(ev.bpA)} y={28} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={textMain} fontFamily="JetBrains Mono">
                A: {formatBp(ev.bpA)} pb
              </text>
              <text x={rClamp(ev.bpA)} y={43} textAnchor="middle" fontSize={10} fill="#F59E0B" fontFamily="JetBrains Mono">
                {Math.abs(ev.surpriseA) < 10 ? 'ya descontado' : `sorpresa ${formatBp(ev.surpriseA)} pb`}
              </text>

              {/* Scenario B Arrow */}
              <line x1={rPx(ev.pricedIn)} x2={rPx(ev.bpB)} y1={62} y2={62} stroke="#06B6D4" strokeWidth={6} strokeOpacity={0.78} strokeLinecap="round" />
              <circle cx={rPx(ev.bpB)} cy={62} r={9} fill="#06B6D4" />
              <text x={rPx(ev.bpB)} y={66} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#0F172A">
                B
              </text>
              <text x={rClamp(ev.bpB)} y={108} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={textMain} fontFamily="JetBrains Mono">
                B: {formatBp(ev.bpB)} pb
              </text>
              <text x={rClamp(ev.bpB)} y={122} textAnchor="middle" fontSize={10} fill="#06B6D4" fontFamily="JetBrains Mono">
                {Math.abs(ev.surpriseB) < 10 ? 'ya descontado' : `sorpresa ${formatBp(ev.surpriseB)} pb`}
              </text>

              {/* Market Diamond */}
              <path
                d={`M${rPx(ev.pricedIn)} 50l8 12-8 12-8-12z`}
                fill={textMain}
              />
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-[#7D899B] text-center -mt-1">
              ◆ = lo que asumes que el mercado ya descuenta a 12 meses (<strong className="font-mono text-slate-700 dark:text-slate-300">{formatBp(ev.pricedIn)} pb</strong>). Las barras miden la sorpresa.
            </p>
          </div>

          {/* Editable Controls */}
          <div className="flex flex-wrap items-end justify-center gap-4 my-4">
            <label className="flex flex-col gap-1 text-[11px] text-slate-500 dark:text-[#8B98AB]">
              Descontado 12m (pb)
              <input
                type="number"
                step={5}
                value={ev.pricedIn}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) onUpdateOverride(selectedEco.code, { pricedIn: v });
                }}
                className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#273244] bg-slate-50 dark:bg-[#171E2A] font-mono tabular-nums text-xs text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-amber-600 dark:text-amber-400">
              Escenario A (pb)
              <input
                type="number"
                step={5}
                value={ev.bpA}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) onUpdateOverride(selectedEco.code, { bpA: v });
                }}
                className="w-28 px-2.5 py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 font-mono tabular-nums text-xs text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-cyan-600 dark:text-cyan-400">
              Escenario B (pb)
              <input
                type="number"
                step={5}
                value={ev.bpB}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) onUpdateOverride(selectedEco.code, { bpB: v });
                }}
                className="w-28 px-2.5 py-1.5 rounded-lg border border-cyan-300/80 dark:border-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/15 font-mono tabular-nums text-xs text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/60 dark:bg-[#0D131C] p-3.5">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                ✓ Ya está en el precio
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#9AA7B8]">
                {cfg.pricedInBullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/60 dark:bg-[#0D131C] p-3.5">
              <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1.5">
                ✗ Todavía no está en el precio
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#9AA7B8]">
                {cfg.notPricedInBullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Asset Reactions driven by surprise */}
        <div className="pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ¿Cómo se moverían los activos principales?
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-[#7D899B] mt-0.5">
                La magnitud depende de la sorpresa frente a lo descontado (<span className="font-mono">escenario − mercado</span>), no del nombre de la rama.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
              {(
                [
                  { id: 'ab', label: 'Comparar A y B' },
                  { id: 'A', label: 'Solo A' },
                  { id: 'B', label: 'Solo B' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeAssetView(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    assetView === tab.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-3 ${assetView === 'ab' ? 'lg:grid-cols-2' : ''}`}>
            {assetView !== 'B' && (
              <div className="rounded-lg border border-amber-300/60 dark:border-amber-500/35 bg-slate-50/40 dark:bg-[#0D131C] p-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold grid place-items-center shrink-0">
                    A
                  </span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {cfg.branchA.name}
                  </span>
                  <span className="ml-auto text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {formatBp(ev.bpA)} pb · {Math.abs(ev.surpriseA) < 10 ? 'descontado' : `sorpresa ${formatBp(ev.surpriseA)}`}
                  </span>
                </div>
                {ev.movesA.map((m) => (
                  <AssetMoveRow key={m.name} m={m} />
                ))}
              </div>
            )}

            {assetView !== 'A' && (
              <div className="rounded-lg border border-cyan-300/60 dark:border-cyan-500/35 bg-slate-50/40 dark:bg-[#0D131C] p-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-5 h-5 rounded-full bg-cyan-400 text-slate-950 text-[11px] font-bold grid place-items-center shrink-0">
                    B
                  </span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {cfg.branchB.name}
                  </span>
                  <span className="ml-auto text-[11px] font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                    {formatBp(ev.bpB)} pb · {Math.abs(ev.surpriseB) < 10 ? 'descontado' : `sorpresa ${formatBp(ev.surpriseB)}`}
                  </span>
                </div>
                {ev.movesB.map((m) => (
                  <AssetMoveRow key={m.name} m={m} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Watch Thresholds Table */}
        <div className="pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
            Qué mirar: señales que cambiarían el panorama
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                <tr>
                  <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Indicador</th>
                  <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Medidor</th>
                  <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Actual</th>
                  <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Umbral</th>
                  <th className="text-center font-medium px-3 py-2 whitespace-nowrap">Estado</th>
                  <th className="text-center font-medium px-3 py-2 whitespace-nowrap">Rama</th>
                  <th className="text-left font-medium px-3 py-2">Qué significaría</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A222F]">
                {ev.watches.map((w) => (
                  <tr key={`${w.key}-${w.op}-${w.threshold}`}>
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {w.label}
                    </td>
                    <td className="px-3 py-2.5">
                      <WatchGaugeSvg w={w} darkMode={darkMode} />
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                      {formatMetricVal(w.value, w.key)} {w.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-500 dark:text-[#9AA7B8]">
                      {w.op} {w.threshold.toFixed(1).replace('.', ',')}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                          w.on
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : w.near
                              ? 'bg-cyan-100 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-300'
                              : 'text-slate-400 dark:text-[#6B7A8F]'
                        }`}
                      >
                        {w.on ? 'En alerta' : w.near ? 'Cerca' : 'Lejos'}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-2.5 text-center font-mono font-semibold whitespace-nowrap ${
                        w.branch === 'A'
                          ? 'text-amber-600 dark:text-amber-400'
                          : w.branch === 'B'
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {w.branch === 'R' ? 'Riesgo' : w.branch}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-[#9AA7B8] leading-snug">
                      {w.msg}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#7D899B] mt-2">
            En cada medidor, la línea vertical marca el umbral y la zona coloreada indica dónde se activa la señal.
          </p>
        </div>

        {/* Personal Thesis Notes */}
        <div className="pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <label
            htmlFor="cauce-dilema-note"
            className="block text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2"
          >
            Mi lectura ({selectedEco.shortName})
          </label>
          <textarea
            id="cauce-dilema-note"
            rows={3}
            value={curOverride.note ?? ''}
            onChange={(e) => onUpdateOverride(selectedEco.code, { note: e.target.value })}
            placeholder={`Escribe tu tesis propia para ${selectedEco.name} (se guarda en este navegador)...`}
            className="w-full rounded-lg border border-slate-200 dark:border-[#273244] bg-slate-50 dark:bg-[#0D131C] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
    </div>
  );
}
