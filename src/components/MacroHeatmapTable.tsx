import { useMemo } from 'react';
import type { EconomyRadarProfile, RadarEconomyCode } from '../types/terminal';
import {
  AXIS_MAP,
  HEATMAP_GROUPS,
  avgFinite,
  clamp,
  computeEconomyScores,
  formatMetricVal,
  getMetricValue,
  type DilemaOverride,
  type MacroMetricKey,
  type MacroWeights,
} from '../lib/macroDilemmas';

interface MacroHeatmapTableProps {
  economies: EconomyRadarProfile[];
  darkMode: boolean;
  zMode: boolean;
  onToggleZMode: () => void;
  sortKey: string;
  sortDir: 1 | -1;
  onSort: (key: string) => void;
  weights: MacroWeights;
  overrides: Partial<Record<RadarEconomyCode, DilemaOverride>>;
  onSelectEconomy?: (code: RadarEconomyCode) => void;
  sources?: string[];
}

function heatBg(t: number, dir: 1 | -1 | 0 | 9, darkMode: boolean): string {
  const clamped = Math.max(-1, Math.min(1, t));
  const alpha = (darkMode ? 0.14 : 0.14) + Math.abs(clamped) * (darkMode ? 0.44 : 0.36);
  const a = alpha.toFixed(2);
  if (dir === 9) {
    // Neutral policy/rate: amber high, blue low
    return clamped >= 0
      ? `rgba(245, 158, 11, ${a})`
      : `rgba(59, 130, 246, ${a})`;
  }
  return clamped >= 0
    ? `rgba(16, 185, 129, ${a})`
    : `rgba(244, 63, 94, ${a})`;
}

export function MacroHeatmapTable({
  economies,
  darkMode,
  zMode,
  onToggleZMode,
  sortKey,
  sortDir,
  onSort,
  weights,
  overrides,
  onSelectEconomy,
  sources,
}: MacroHeatmapTableProps) {
  const scores = useMemo(
    () => computeEconomyScores(economies, weights, overrides),
    [economies, weights, overrides]
  );

  const flatCols = useMemo(() => HEATMAP_GROUPS.flatMap((g) => g.cols), []);

  const stats = useMemo(() => {
    const out: Partial<Record<MacroMetricKey, { mean: number; sd: number }>> = {};
    for (const col of flatCols) {
      const vals = economies.map((eco) => {
        const v = getMetricValue(eco, col.key, overrides);
        if (v === null) return null;
        return col.dir === 0 ? -Math.abs(v - 2) : v;
      });
      const valid = vals.filter((x): x is number => x !== null);
      if (!valid.length) continue;
      const m = valid.reduce((s, x) => s + x, 0) / valid.length;
      const sd = Math.sqrt(valid.reduce((s, x) => s + (x - m) ** 2, 0) / valid.length) || 1;
      out[col.key] = { mean: m, sd };
    }
    return out;
  }, [economies, flatCols, overrides]);

  const sortedEconomies = useMemo(() => {
    const getSortVal = (eco: EconomyRadarProfile): number => {
      if (sortKey === 'm') return scores[eco.code]?.macro ?? -1e9;
      if (sortKey === 'p') return scores[eco.code]?.policy ?? -1e9;
      const v = getMetricValue(eco, sortKey as MacroMetricKey, overrides);
      return v === null ? -1e9 : v;
    };
    return [...economies].sort((a, b) => (getSortVal(b) - getSortVal(a)) * sortDir);
  }, [economies, scores, sortKey, sortDir, overrides]);

  const averages = useMemo(() => {
    const colAvg: Partial<Record<MacroMetricKey, number | null>> = {};
    for (const col of flatCols) {
      colAvg[col.key] = avgFinite(economies.map((e) => getMetricValue(e, col.key, overrides)));
    }
    return {
      colAvg,
      macro: avgFinite(economies.map((e) => scores[e.code]?.macro)),
      policy: avgFinite(economies.map((e) => scores[e.code]?.policy)),
    };
  }, [economies, flatCols, scores, overrides]);

  const getTone = (eco: EconomyRadarProfile, key: MacroMetricKey, dir: 1 | -1 | 0 | 9): number | null => {
    const v = getMetricValue(eco, key, overrides);
    if (v === null) return null;
    const def = AXIS_MAP[key];
    let t: number;
    if (zMode) {
      const st = stats[key];
      if (!st) return null;
      const g = dir === 0 ? -Math.abs(v - 2) : v;
      t = clamp((g - st.mean) / st.sd, -2, 2) / 2;
    } else {
      t =
        dir === 0
          ? 1 - 2 * Math.min(1, Math.abs(v - 2) / 4)
          : 2 * (def.max > def.min ? clamp((v - def.min) / (def.max - def.min), 0, 1) : 0.5) - 1;
    }
    return dir === -1 ? -t : t;
  };

  const sortArrow = (k: string) => (sortKey === k ? (sortDir === 1 ? ' ▼' : ' ▲') : '');

  return (
    <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Mapa de Calor Macroeconómico — 10 Economías
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
            Verde = favorable · Rojo = desfavorable · Tipos (sin juicio): azul bajo, ámbar alto. Pulsa una cabecera para ordenar.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
          <button
            type="button"
            onClick={() => {
              if (!zMode) onToggleZMode();
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              zMode
                ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#8B98AB]'
            }`}
          >
            Escala relativa (z)
          </button>
          <button
            type="button"
            onClick={() => {
              if (zMode) onToggleZMode();
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              !zMode
                ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#8B98AB]'
            }`}
          >
            Rango fijo
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-[#0E131B] border-b border-slate-200 dark:border-[#1E2633]">
              <th className="sticky left-0 z-10 bg-slate-50 dark:bg-[#0E131B] px-3 py-2 text-left text-[11px] font-medium text-slate-400" />
              {HEATMAP_GROUPS.map((g) => (
                <th
                  key={g.title}
                  colSpan={g.cols.length}
                  className="px-2 py-2 text-center text-[11px] font-semibold tracking-wide text-blue-600 dark:text-sky-400 border-l border-slate-200 dark:border-[#1E2633]"
                >
                  {g.title}
                </th>
              ))}
              <th
                colSpan={2}
                className="px-2 py-2 text-center text-[11px] font-semibold tracking-wide text-blue-600 dark:text-sky-400 border-l border-slate-200 dark:border-[#1E2633]"
              >
                Puntuación
              </th>
            </tr>
            <tr className="bg-slate-50/70 dark:bg-[#0F141D] border-b border-slate-200 dark:border-[#1E2633] text-slate-600 dark:text-[#9AA7B8]">
              <th className="sticky left-0 z-10 bg-slate-50 dark:bg-[#0F141D] px-3 py-2 text-left font-medium">
                Economía
              </th>
              {HEATMAP_GROUPS.map((g, gIdx) =>
                g.cols.map((col, cIdx) => {
                  const def = AXIS_MAP[col.key];
                  return (
                    <th
                      key={col.key}
                      className={`px-2 py-2 text-center font-medium whitespace-nowrap ${
                        cIdx === 0 && gIdx >= 0 ? 'border-l border-slate-200/80 dark:border-[#1E2633]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSort(col.key)}
                        className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium"
                      >
                        {def.shortLabel ?? def.label}
                        <span className="text-[10px] text-blue-500 dark:text-sky-400">
                          {sortArrow(col.key)}
                        </span>
                      </button>
                      <span className="block text-[10px] font-normal text-slate-400 dark:text-[#6C7A8D]">
                        {def.unit}
                      </span>
                    </th>
                  );
                })
              )}
              <th className="px-2 py-2 text-center font-medium whitespace-nowrap border-l border-slate-200/80 dark:border-[#1E2633]">
                <button
                  type="button"
                  onClick={() => onSort('m')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium"
                >
                  Macro<span className="text-[10px] text-blue-500 dark:text-sky-400">{sortArrow('m')}</span>
                </button>
                <span className="block text-[10px] font-normal text-slate-400">1–10</span>
              </th>
              <th className="px-2 py-2 text-center font-medium whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort('p')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium"
                >
                  Política<span className="text-[10px] text-blue-500 dark:text-sky-400">{sortArrow('p')}</span>
                </button>
                <span className="block text-[10px] font-normal text-slate-400">1–5</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-[#1A222F] font-mono tabular-nums">
            {sortedEconomies.map((eco) => {
              const sc = scores[eco.code];
              return (
                <tr
                  key={eco.code}
                  onClick={() => onSelectEconomy?.(eco.code)}
                  className={`${
                    onSelectEconomy ? 'cursor-pointer' : ''
                  } hover:brightness-105 transition-all`}
                >
                  <th
                    className="sticky left-0 z-10 bg-white dark:bg-[#11161F] px-3 py-2.5 text-left font-sans font-semibold whitespace-nowrap border-r border-slate-100 dark:border-[#1B2330]"
                    style={{ color: eco.color }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{eco.shortName}</span>
                      <span className="text-[10px] font-mono font-normal text-slate-400">
                        {eco.currency}
                      </span>
                    </div>
                  </th>
                  {HEATMAP_GROUPS.map((g) =>
                    g.cols.map((col, cIdx) => {
                      const val = getMetricValue(eco, col.key, overrides);
                      const tone = getTone(eco, col.key, col.dir);
                      return (
                        <td
                          key={col.key}
                          style={{
                            backgroundColor:
                              tone !== null ? heatBg(tone, col.dir, darkMode) : undefined,
                          }}
                          className={`px-2 py-2.5 text-center text-[11.5px] whitespace-nowrap text-slate-900 dark:text-slate-100 ${
                            cIdx === 0 ? 'border-l border-slate-200/70 dark:border-[#1E2633]' : ''
                          } ${val === null ? 'text-slate-400 dark:text-slate-500' : 'font-medium'}`}
                        >
                          {formatMetricVal(val, col.key)}
                        </td>
                      );
                    })
                  )}
                  <td
                    style={{
                      backgroundColor: sc
                        ? heatBg((sc.macro - 5.5) / 4.5, 1, darkMode)
                        : undefined,
                    }}
                    className="px-2.5 py-2.5 text-center font-semibold text-slate-900 dark:text-white border-l border-slate-200/70 dark:border-[#1E2633]"
                  >
                    {sc ? sc.macro.toFixed(1).replace('.', ',') : '–'}
                  </td>
                  <td
                    style={{
                      backgroundColor: sc
                        ? heatBg((sc.policy - 3) / 2, 9, darkMode)
                        : undefined,
                    }}
                    className="px-2.5 py-2.5 text-center font-semibold text-slate-900 dark:text-white"
                  >
                    {sc ? sc.policy.toFixed(1).replace('.', ',') : '–'}
                  </td>
                </tr>
              );
            })}

            {/* Media Footer Row */}
            <tr className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] italic border-t border-slate-200 dark:border-[#243041]">
              <th className="sticky left-0 z-10 bg-slate-50 dark:bg-[#0E131B] px-3 py-2 text-left font-sans font-semibold not-italic border-r border-slate-200/70 dark:border-[#1B2330]">
                Media
              </th>
              {HEATMAP_GROUPS.map((g) =>
                g.cols.map((col, cIdx) => (
                  <td
                    key={col.key}
                    className={`px-2 py-2 text-center text-[11px] whitespace-nowrap ${
                      cIdx === 0 ? 'border-l border-slate-200/70 dark:border-[#1E2633]' : ''
                    }`}
                  >
                    {formatMetricVal(averages.colAvg[col.key] ?? null, col.key)}
                  </td>
                ))
              )}
              <td className="px-2 py-2 text-center text-[11px] border-l border-slate-200/70 dark:border-[#1E2633]">
                {averages.macro !== null ? averages.macro.toFixed(1).replace('.', ',') : '–'}
              </td>
              <td className="px-2 py-2 text-center text-[11px]">
                {averages.policy !== null ? averages.policy.toFixed(1).replace('.', ',') : '–'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#7D899B]">
        <span>
          * <strong className="font-medium text-slate-600 dark:text-slate-300">Desc. 12m</strong> es tu supuesto editable desde la pestaña{' '}
          <span className="font-medium">Dilema y Sorpresa</span>. Clic en una fila para abrir su encrucijada A vs B.
        </span>
        {sources && sources.length > 0 && (
          <span className="font-mono">{sources.join(' · ')}</span>
        )}
      </div>
    </div>
  );
}
