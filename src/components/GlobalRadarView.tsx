import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type {
  CalendarEvent,
  EconomyRadarProfile,
  GlobalRadarSnapshot,
  NewsItem,
  RadarEconomyCode,
} from '../types/terminal';
import { formatNumber, formatSigned } from '../lib/format';
import { GLOSSARY } from '../lib/glossary';
import {
  AXIS_MAP,
  DIRECTION_META,
  GROUP_META,
  HORIZONS,
  buildAutoSignals,
  clamp,
  computeEconomyScores,
  formatMetricVal,
  getDirection,
  getMetricValue,
  goodnessScore,
  loadMacroState,
  saveMacroState,
  zoneHexColor,
  type AxisDirection,
  type DilemaOverride,
  type MacroDilemaPersistedState,
  type MacroHorizon,
  type MacroMetricKey,
  type ZoneMode,
} from '../lib/macroDilemmas';
import { InfoDropdown } from './InfoDropdown';
import { MacroHeatmapTable } from './MacroHeatmapTable';
import { DilemaPanel } from './DilemaPanel';
import { MacroPolicyView } from './MacroPolicyView';

export type RadarSubTab = 'radar' | 'heatmap' | 'dilema' | 'calendar';

interface GlobalRadarViewProps {
  data: GlobalRadarSnapshot | null;
  loading: boolean;
  error: string | null;
  calendar?: CalendarEvent[];
  news?: NewsItem[];
  macroLoading?: boolean;
  darkMode: boolean;
  onRetry: () => void;
  initialSubTab?: RadarSubTab;
  initialDilemaCode?: RadarEconomyCode | null;
  onConsumeIntent?: () => void;
}

const METRIC_GUIDE_KEYS = [
  'gdpGrowth',
  'inflation',
  'unemployment',
  'currentAccount',
  'policyRate',
  'rate3m',
  'yield10y',
  'slope10y3m',
  'realRate',
  'fiscalBalance',
  'debtToGdp',
  'exportsPct',
  'consumptionPct',
  'savingsPct',
  'moneySupply',
  'equity6m',
  'fx6m',
] as const;

function ScoreRing({
  value,
  max,
  color,
  label,
  darkMode,
}: {
  value: number;
  max: number;
  color: string;
  label: string;
  darkMode: boolean;
}) {
  const C = 163.36;
  const offset = C * (1 - clamp(value / max, 0, 1));
  const track = darkMode ? '#1F2937' : '#E2E8F0';
  const tickSep = darkMode ? '#11161F' : '#FFFFFF';
  const textMain = darkMode ? '#F1F5F9' : '#0F172A';
  const textMut = darkMode ? '#8B98AB' : '#64748B';

  return (
    <svg viewBox="0 0 64 64" className="w-[62px] h-[62px] mx-auto block" role="img" aria-label={label}>
      <circle cx={32} cy={32} r={26} fill="none" stroke={track} strokeWidth={7} />
      <circle
        cx={32}
        cy={32}
        r={26}
        fill="none"
        stroke={color}
        strokeWidth={7}
        strokeDasharray={`${C} ${C}`}
        strokeDashoffset={offset}
        transform="rotate(-90 32 32)"
        strokeLinecap="butt"
      />
      {Array.from({ length: max }).map((_, i) => {
        const a = (i * 2 * Math.PI) / max;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        return (
          <line
            key={i}
            x1={32 + 22.5 * sa}
            y1={32 - 22.5 * ca}
            x2={32 + 29.5 * sa}
            y2={32 - 29.5 * ca}
            stroke={tickSep}
            strokeWidth={1.6}
          />
        );
      })}
      <text x={32} y={33} textAnchor="middle" fontSize={14} fontWeight={600} fill={textMain} fontFamily="JetBrains Mono">
        {value.toFixed(1).replace('.', ',')}
      </text>
      <text x={32} y={44} textAnchor="middle" fontSize={8} fill={textMut} fontFamily="JetBrains Mono">
        /{max}
      </text>
    </svg>
  );
}

interface RadarHoverTip {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  rows: Array<{ name: string; color: string; value: string; pct: number }>;
}

function InteractiveRadarSvg({
  economies,
  activeEconomies,
  axisKeys,
  zScale,
  showAvg,
  zoneMode,
  axisOverrides,
  dilemaOverrides,
  onCycleAxisDir,
  darkMode,
}: {
  economies: EconomyRadarProfile[];
  activeEconomies: EconomyRadarProfile[];
  axisKeys: MacroMetricKey[];
  zScale: boolean;
  showAvg: boolean;
  zoneMode: ZoneMode;
  axisOverrides: MacroDilemaPersistedState['axisDirOverrides'];
  dilemaOverrides: Partial<Record<RadarEconomyCode, DilemaOverride>>;
  onCycleAxisDir: (key: MacroMetricKey) => void;
  darkMode: boolean;
}) {
  const [hover, setHover] = useState<RadarHoverTip | null>(null);

  const cx = 300;
  const cy = 266;
  const R = 174;
  const N = axisKeys.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / N;
  const pt = (i: number, radius: number): [number, number] => [
    cx + radius * Math.cos(angle(i)),
    cy + radius * Math.sin(angle(i)),
  ];
  const ptStr = (i: number, frac: number) => {
    const [x, y] = pt(i, R * frac);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };
  const midStr = (i: number, j: number, frac: number) => {
    const a = pt(i, R * frac);
    const b = pt(j, R * frac);
    return `${((a[0] + b[0]) / 2).toFixed(1)},${((a[1] + b[1]) / 2).toFixed(1)}`;
  };

  const axisStats = useMemo(() => {
    const out: Partial<Record<MacroMetricKey, { mean: number; sd: number }>> = {};
    for (const k of axisKeys) {
      const vals = economies
        .map((e) => getMetricValue(e, k, dilemaOverrides))
        .filter((v): v is number => v !== null);
      if (!vals.length) continue;
      const m = vals.reduce((s, x) => s + x, 0) / vals.length;
      const sd = Math.sqrt(vals.reduce((s, x) => s + (x - m) ** 2, 0) / vals.length) || 1;
      out[k] = { mean: m, sd };
    }
    return out;
  }, [economies, axisKeys, dilemaOverrides]);

  const normFrac = (eco: EconomyRadarProfile, k: MacroMetricKey): number => {
    const v = getMetricValue(eco, k, dilemaOverrides);
    if (v === null) return 0.04;
    if (zScale) {
      const st = axisStats[k];
      if (!st) return 0.5;
      return clamp((v - st.mean) / st.sd / 4 + 0.5, 0.04, 1);
    }
    const def = AXIS_MAP[k];
    return def.max > def.min ? clamp((v - def.min) / (def.max - def.min), 0.04, 1) : 0.5;
  };

  const groupAvgFrac = (k: MacroMetricKey): number => {
    if (zScale) return 0.5;
    const st = axisStats[k];
    const def = AXIS_MAP[k];
    if (!st || def.max <= def.min) return 0.5;
    return clamp((st.mean - def.min) / (def.max - def.min), 0.04, 1);
  };

  // Outer group arcs
  const groupArcs = useMemo(() => {
    const arcs: Array<{ d: string; color: string; label: string }> = [];
    let st = 0;
    while (st < N) {
      const grp = AXIS_MAP[axisKeys[st]].group;
      let en = st;
      while (en + 1 < N && AXIS_MAP[axisKeys[en + 1]].group === grp) en++;
      const a0 = angle(st) - Math.PI / N + 0.035;
      const a1 = angle(en) + Math.PI / N - 0.035;
      const pts: string[] = [];
      for (let t = 0; t <= 14; t++) {
        const aa = a0 + ((a1 - a0) * t) / 14;
        pts.push(`${(cx + (R + 8) * Math.cos(aa)).toFixed(1)},${(cy + (R + 8) * Math.sin(aa)).toFixed(1)}`);
      }
      arcs.push({ d: pts.join(' '), color: GROUP_META[grp].color, label: GROUP_META[grp].label });
      st = en + 1;
    }
    return arcs;
  }, [axisKeys, N]);

  const gridStroke = darkMode ? '#273446' : '#CBD5E1';
  const avgStroke = darkMode ? '#E2E8F0' : '#0F172A';
  const emptyText = darkMode ? '#8B98AB' : '#64748B';

  return (
    <div className="relative w-full">
      <svg
        viewBox="0 0 600 532"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Radar macroeconómico comparativo"
        onMouseLeave={() => setHover(null)}
      >
        {/* Optional colored zones per axis */}
        {zoneMode !== 'none' &&
          axisKeys.map((k, i) => {
            const def = AXIS_MAP[k];
            const pi = (i + N - 1) % N;
            const ni = (i + 1) % N;
            return Array.from({ length: 10 }).map((_, j) => {
              const f0 = j / 10;
              const f1 = (j + 1) / 10;
              const sampleVal = def.min + ((j + 0.5) / 10) * (def.max - def.min);
              const g = goodnessScore(k, sampleVal, zoneMode, axisOverrides);
              const c = zoneHexColor(g);
              if (!c || g === null) return null;
              const opacity = g < 0.34 || g >= 0.67 ? (darkMode ? 0.32 : 0.22) : darkMode ? 0.24 : 0.16;
              return (
                <polygon
                  key={`${k}-${j}`}
                  points={`${midStr(pi, i, f1)} ${ptStr(i, f1)} ${midStr(i, ni, f1)} ${midStr(i, ni, f0)} ${ptStr(i, f0)} ${midStr(pi, i, f0)}`}
                  fill={c}
                  fillOpacity={opacity}
                />
              );
            });
          })}

        {/* Concentric grid polygons */}
        {[1, 2, 3, 4, 5].map((g) => (
          <polygon
            key={g}
            points={axisKeys.map((_, i) => ptStr(i, g / 5)).join(' ')}
            fill="none"
            stroke={gridStroke}
            strokeWidth={g === 5 ? 1.2 : 0.7}
          />
        ))}

        {/* Outer theme arcs */}
        {groupArcs.map((arc, idx) => (
          <polyline
            key={idx}
            points={arc.d}
            fill="none"
            stroke={arc.color}
            strokeWidth={4}
            strokeLinecap="round"
          />
        ))}

        {/* Spokes and interactive axis labels */}
        {axisKeys.map((k, i) => {
          const def = AXIS_MAP[k];
          const [x, y] = pt(i, R);
          const [lx, ly] = pt(i, R + 21);
          const c = Math.cos(angle(i));
          const s = Math.sin(angle(i));
          const dir = getDirection(k, zoneMode, axisOverrides);
          const gColor = GROUP_META[def.group].color;
          const anchor = c > 0.3 ? 'start' : c < -0.3 ? 'end' : 'middle';
          return (
            <g key={k}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke={gridStroke} strokeWidth={0.7} />
              <text
                x={lx}
                y={ly + 4 + s * 6}
                textAnchor={anchor}
                fill={gColor}
                fontSize={12}
                fontWeight={600}
                fontFamily="Plus Jakarta Sans"
                className={zoneMode !== 'none' ? 'cursor-pointer hover:opacity-80' : ''}
                onClick={() => {
                  if (zoneMode !== 'none') onCycleAxisDir(k);
                }}
              >
                <title>
                  {def.label} ({def.unit}) · {GROUP_META[def.group].label}
                  {zoneMode !== 'none' ? ` · ${DIRECTION_META[dir].label} (clic para cambiar)` : ''}
                </title>
                {zoneMode !== 'none' ? `${DIRECTION_META[dir].symbol} ` : ''}
                {def.shortLabel ?? def.label}
              </text>
            </g>
          );
        })}

        {/* Empty state */}
        {activeEconomies.length === 0 && (
          <text x={cx} y={cy} textAnchor="middle" fill={emptyText} fontSize={13} fontFamily="Plus Jakarta Sans">
            Activa al menos una economía arriba
          </text>
        )}

        {/* Group average dashed polygon */}
        {showAvg && activeEconomies.length > 0 && (
          <polygon
            points={axisKeys.map((k, i) => ptStr(i, groupAvgFrac(k))).join(' ')}
            fill="none"
            stroke={avgStroke}
            strokeOpacity={0.68}
            strokeWidth={1.3}
            strokeDasharray="3 4"
          />
        )}

        {/* Economy Polygons */}
        {activeEconomies.map((eco) => {
          const pts = axisKeys.map((k, i) => {
            const frac = normFrac(eco, k);
            const [x, y] = pt(i, R * frac);
            return { k, x, y, frac, v: getMetricValue(eco, k, dilemaOverrides) };
          });
          return (
            <g key={eco.code}>
              <polygon
                points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                fill={eco.color}
                fillOpacity={zoneMode === 'none' ? 0.14 : 0.06}
                stroke={eco.color}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {pts.map((p) => {
                const dotFill =
                  zoneMode === 'none'
                    ? eco.color
                    : zoneHexColor(goodnessScore(p.k, p.v, zoneMode, axisOverrides)) ?? eco.color;
                return (
                  <g key={p.k}>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={4.2}
                      fill={dotFill}
                      stroke={eco.color}
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={11}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => {
                        const def = AXIS_MAP[p.k];
                        const rows = activeEconomies.map((item) => {
                          const val = getMetricValue(item, p.k, dilemaOverrides);
                          return {
                            name: item.shortName,
                            color: item.color,
                            value: `${formatMetricVal(val, p.k)} ${def.unit}`,
                            pct: Math.round(normFrac(item, p.k) * 100),
                          };
                        });
                        setHover({
                          x: p.x,
                          y: p.y,
                          title: `${def.label} (${def.unit})`,
                          subtitle: GROUP_META[def.group].label,
                          rows,
                        });
                      }}
                    />
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>

      {hover && (
        <div
          style={{
            left: `${clamp((hover.x / 600) * 100, 8, 62)}%`,
            top: `${clamp((hover.y / 532) * 100, 4, 66)}%`,
          }}
          className="pointer-events-none absolute z-20 w-52 rounded-lg bg-slate-950/95 border border-slate-700/80 shadow-xl p-2.5 text-[11px] text-slate-100"
        >
          <div className="font-semibold text-white">{hover.title}</div>
          <div className="text-[10px] text-slate-400 mb-1.5">{hover.subtitle}</div>
          <div className="space-y-1 font-mono tabular-nums">
            {hover.rows.map((r) => (
              <div key={r.name} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-sans text-slate-200 truncate">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                  {r.name}
                </span>
                <span className="shrink-0">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function GlobalRadarView({
  data,
  loading,
  error,
  calendar,
  news,
  macroLoading,
  darkMode,
  onRetry,
  initialSubTab,
  initialDilemaCode,
  onConsumeIntent,
}: GlobalRadarViewProps) {
  const [subTab, setSubTab] = useState<RadarSubTab>(initialSubTab ?? 'radar');
  const [selectedCodes, setSelectedCodes] = useState<RadarEconomyCode[]>(['USA', 'EMU', 'JPN', 'GBR']);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [showMetricGuide, setShowMetricGuide] = useState(false);
  const [macroState, setMacroState] = useState<MacroDilemaPersistedState>(() => loadMacroState());

  useEffect(() => {
    saveMacroState(macroState);
  }, [macroState]);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
    if (initialDilemaCode) {
      setMacroState((prev) => ({ ...prev, selectedDilema: initialDilemaCode }));
    }
    if (initialSubTab || initialDilemaCode) {
      onConsumeIntent?.();
    }
  }, [initialSubTab, initialDilemaCode, onConsumeIntent]);

  const toggleCountry = (code: RadarEconomyCode) => {
    setSelectedCodes((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const updateOverride = (code: RadarEconomyCode, patch: Partial<DilemaOverride>) => {
    setMacroState((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [code]: {
          ...(prev.overrides[code] ?? {}),
          ...patch,
        },
      },
    }));
  };

  const resetOverride = (code: RadarEconomyCode) => {
    setMacroState((prev) => {
      const next = { ...prev.overrides };
      const existingNote = next[code]?.note;
      if (existingNote) next[code] = { note: existingNote };
      else delete next[code];
      return { ...prev, overrides: next };
    });
  };

  const cycleAxisDir = (key: MacroMetricKey) => {
    const mode = macroState.zoneMode;
    if (mode === 'none') return;
    const cur = getDirection(key, mode, macroState.axisDirOverrides);
    const nextMap: Record<AxisDirection, AxisDirection> = { u: 'd', d: 't', t: 'n', n: 'u' };
    setMacroState((prev) => ({
      ...prev,
      axisDirOverrides: {
        ...prev.axisDirOverrides,
        [mode]: {
          ...prev.axisDirOverrides[mode],
          [key]: nextMap[cur],
        },
      },
    }));
  };

  const activeEconomies = useMemo(() => {
    if (!data) return [];
    return data.economies.filter((e) => selectedCodes.includes(e.code));
  }, [data, selectedCodes]);

  const scores = useMemo(() => {
    if (!data) return null;
    return computeEconomyScores(data.economies, macroState.weights, macroState.overrides);
  }, [data, macroState.weights, macroState.overrides]);

  const signals = useMemo(() => {
    if (!data) return [];
    return buildAutoSignals(data.economies, macroState.overrides);
  }, [data, macroState.overrides]);

  const rankedEconomies = useMemo(() => {
    if (!data || !scores) return [];
    return [...data.economies].sort((a, b) =>
      macroState.rankSort === 'policy'
        ? scores[b.code].policy - scores[a.code].policy
        : scores[b.code].macro - scores[a.code].macro
    );
  }, [data, scores, macroState.rankSort]);

  const currentHorizon = HORIZONS[macroState.horizon];

  const tabBar = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#141A24] border border-slate-200 dark:border-[#1E2633]">
        {(
          [
            { id: 'radar', label: 'Radar y Puntuación' },
            { id: 'heatmap', label: 'Mapa de Calor Macro' },
            { id: 'dilema', label: 'Dilema y Sorpresa' },
            { id: 'calendar', label: 'Calendario y Noticias' },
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

      {data && subTab !== 'calendar' && (
        <span className="text-[11px] font-mono text-slate-500 dark:text-[#7D899B]">
          10 economías · {data.sources.join(' · ')}
        </span>
      )}
    </div>
  );

  if (subTab === 'calendar') {
    return (
      <div className="flex flex-col gap-5">
        {tabBar}
        <MacroPolicyView calendar={calendar ?? []} news={news ?? []} loading={!!macroLoading} />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="flex flex-col gap-5">
        {tabBar}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="h-[460px] rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
          <div className="h-[460px] rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex flex-col gap-5">
        {tabBar}
        <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-8 text-center">
          <p className="text-sm text-rose-600 dark:text-rose-400 mb-4">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Reintentar radar global
          </button>
        </div>
      </div>
    );
  }

  if (!data || !scores) return null;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Sub-View Switcher */}
      {tabBar}

      {/* Sub-Tab 2: Macro Heatmap Matrix */}
      {subTab === 'heatmap' && (
        <MacroHeatmapTable
          economies={data.economies}
          darkMode={darkMode}
          zMode={macroState.heatmapZ}
          onToggleZMode={() => setMacroState((p) => ({ ...p, heatmapZ: !p.heatmapZ }))}
          sortKey={macroState.heatmapSort}
          sortDir={macroState.heatmapDir}
          onSort={(key) =>
            setMacroState((p) => ({
              ...p,
              heatmapSort: key,
              heatmapDir: p.heatmapSort === key ? (p.heatmapDir === 1 ? -1 : 1) : 1,
            }))
          }
          weights={macroState.weights}
          overrides={macroState.overrides}
          onSelectEconomy={(code) => {
            setMacroState((p) => ({ ...p, selectedDilema: code }));
            setSubTab('dilema');
          }}
          sources={data.sources}
        />
      )}

      {/* Sub-Tab 3: Dilema y Sorpresa */}
      {subTab === 'dilema' && (
        <DilemaPanel
          economies={data.economies}
          selectedCode={macroState.selectedDilema}
          onSelectCode={(code) => setMacroState((p) => ({ ...p, selectedDilema: code }))}
          assetView={macroState.assetView}
          onChangeAssetView={(v) => setMacroState((p) => ({ ...p, assetView: v }))}
          overrides={macroState.overrides}
          onUpdateOverride={updateOverride}
          onResetOverride={resetOverride}
          darkMode={darkMode}
        />
      )}

      {/* Sub-Tab 1: Upgraded Radar y Puntuación */}
      {subTab === 'radar' && (
        <>
          {/* Horizon & Radar Controls */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
            {/* Horizon Tabs + Shortcuts */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                {(Object.entries(HORIZONS) as Array<[MacroHorizon, (typeof HORIZONS)[MacroHorizon]]>).map(
                  ([key, h]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMacroState((p) => ({ ...p, horizon: key }))}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        macroState.horizon === key
                          ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-[#8B98AB]'
                      }`}
                    >
                      {h.label}
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-[#8B98AB]">Atajos:</span>
                <button
                  type="button"
                  onClick={() => setSelectedCodes(['USA', 'EMU', 'JPN', 'GBR'])}
                  className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  G4
                </button>
                <span className="text-slate-300 dark:text-[#2D3849]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedCodes(['DEU', 'CHE', 'JPN', 'CHN'])}
                  className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Exportadoras
                </button>
                <span className="text-slate-300 dark:text-[#2D3849]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedCodes(['CAN', 'AUS', 'NZL', 'USA'])}
                  className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Commodities FX
                </button>
                <span className="text-slate-300 dark:text-[#2D3849]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedCodes(data.economies.map((e) => e.code))}
                  className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Todas
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-[#8B98AB] leading-relaxed">
              {currentHorizon.desc}
            </p>

            {/* Zone & Scale Options */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-[#1B2330]">
              <button
                type="button"
                onClick={() => setMacroState((p) => ({ ...p, zScale: !p.zScale }))}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                  macroState.zScale
                    ? 'border-sky-500 text-sky-600 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/25'
                    : 'border-slate-200 dark:border-[#243041] text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                Escala relativa (z)
              </button>
              <button
                type="button"
                onClick={() => setMacroState((p) => ({ ...p, showAvg: !p.showAvg }))}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                  macroState.showAvg
                    ? 'border-sky-500 text-sky-600 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/25'
                    : 'border-slate-200 dark:border-[#243041] text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                Media del grupo
              </button>

              <span className="h-4 w-px bg-slate-200 dark:bg-[#243041] mx-1 hidden sm:inline-block" />

              {(
                [
                  { id: 'none', label: 'Sin zonas' },
                  { id: 'economy', label: 'Zonas: economía' },
                  { id: 'currency', label: 'Zonas: divisa' },
                ] as Array<{ id: ZoneMode; label: string }>
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setMacroState((p) => ({ ...p, zoneMode: z.id }))}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                    macroState.zoneMode === z.id
                      ? 'border-sky-500 text-sky-600 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/25'
                      : 'border-slate-200 dark:border-[#243041] text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            {/* Economy Toggle Chips with Macro · Policy micro-scores */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#1B2330]">
              {data.economies.map((eco) => {
                const active = selectedCodes.includes(eco.code);
                const sc = scores[eco.code];
                return (
                  <button
                    key={eco.code}
                    type="button"
                    onClick={() => toggleCountry(eco.code)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-[#1C2738] dark:border-[#3A4C66] dark:text-slate-50'
                        : 'bg-transparent border-slate-200 dark:border-[#243041] text-slate-500 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: eco.color, opacity: active ? 1 : 0.45 }}
                    />
                    <span>{eco.shortName}</span>
                    <span className="text-[10px] font-mono tabular-nums opacity-70">
                      {sc.macro.toFixed(1).replace('.', ',')}·{sc.policy.toFixed(1).replace('.', ',')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Radar + Score Rings Side-by-Side */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)] gap-5">
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Radar {currentHorizon.label} — Zonas y Comparativa
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                    {macroState.zoneMode === 'none'
                      ? 'Cuanto más lejos del centro, mayor es el valor bruto.'
                      : `Zonas para ${macroState.zoneMode === 'economy' ? 'la economía' : 'la divisa'}: pulsa cualquier eje para cambiar su sentido (▲/▼/◎/○).`}
                  </p>
                </div>
                <InfoDropdown info={GLOSSARY.macroRadar} label="Guía del radar" />
              </div>

              <div className="max-w-[620px] w-full mx-auto">
                <InteractiveRadarSvg
                  economies={data.economies}
                  activeEconomies={activeEconomies}
                  axisKeys={currentHorizon.axes}
                  zScale={macroState.zScale}
                  showAvg={macroState.showAvg}
                  zoneMode={macroState.zoneMode}
                  axisOverrides={macroState.axisDirOverrides}
                  dilemaOverrides={macroState.overrides}
                  onCycleAxisDir={cycleAxisDir}
                  darkMode={darkMode}
                />
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-[#9AA7B8] pt-2 border-t border-slate-100 dark:border-[#1B2330]">
                {Object.values(GROUP_META).map((g) => (
                  <span key={g.label} className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: g.color }} />
                    {g.label}
                  </span>
                ))}
                {macroState.zoneMode !== 'none' && (
                  <>
                    <span className="text-slate-300 dark:text-[#2D3849]">|</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                      Favorable
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                      Intermedio
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                      Desfavorable
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Score Rings Card */}
            <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Puntuación Visual
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  Macro relativa (1–10) y dureza de política (1–5). Clic para abrir Dilema A vs B.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
                {activeEconomies.map((eco) => {
                  const sc = scores[eco.code];
                  return (
                    <button
                      key={eco.code}
                      type="button"
                      onClick={() => {
                        setMacroState((p) => ({ ...p, selectedDilema: eco.code }));
                        setSubTab('dilema');
                      }}
                      className="text-left rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/70 dark:bg-[#0D131C] hover:border-slate-300 dark:hover:border-[#34445B] p-3 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: eco.color }}>
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: eco.color }} />
                          {eco.name}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {eco.centralBank}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div>
                          <ScoreRing
                            value={sc.macro}
                            max={10}
                            color={eco.color}
                            label={`${eco.name}: macro ${sc.macro.toFixed(1)} de 10`}
                            darkMode={darkMode}
                          />
                          <div className="text-[10.5px] text-slate-500 dark:text-[#8B98AB] mt-1 font-mono">
                            Macro · #{sc.macroRank}
                          </div>
                        </div>
                        <div>
                          <ScoreRing
                            value={sc.policy}
                            max={5}
                            color={eco.color}
                            label={`${eco.name}: política ${sc.policy.toFixed(1)} de 5`}
                            darkMode={darkMode}
                          />
                          <div className="text-[10.5px] text-slate-500 dark:text-[#8B98AB] mt-1 capitalize">
                            {sc.posture}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Automatic Signals Strip */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Señales automáticas del grupo
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {signals.map((sig) => (
                <div
                  key={sig.title}
                  className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/60 dark:bg-[#0D131C] p-3 text-xs"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-[#8B98AB] mb-1">
                    {sig.title}
                  </div>
                  {sig.matches.length > 0 ? (
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-medium">
                      {sig.matches.map((m) => (
                        <button
                          key={m.code}
                          type="button"
                          onClick={() => {
                            setMacroState((p) => ({ ...p, selectedDilema: m.code }));
                            setSubTab('dilema');
                          }}
                          className="hover:underline"
                          style={{ color: m.color }}
                        >
                          {m.shortName}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-400 dark:text-[#64748B]">ninguna</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Editable Weighted Ranking Table */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
                <button
                  type="button"
                  onClick={() => setMacroState((p) => ({ ...p, rankSort: 'macro' }))}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    macroState.rankSort === 'macro'
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  Ordenar por macro
                </button>
                <button
                  type="button"
                  onClick={() => setMacroState((p) => ({ ...p, rankSort: 'policy' }))}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    macroState.rankSort === 'policy'
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  Ordenar por política
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-[#8B98AB]">
                <span>Pesos:</span>
                {(
                  [
                    { k: 'g', label: 'Crec.' },
                    { k: 'i', label: 'Infl.' },
                    { k: 'b', label: 'Balance' },
                  ] as const
                ).map((w) => (
                  <label key={w.k} className="inline-flex items-center gap-1">
                    {w.label}
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={macroState.weights[w.k]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 0) {
                          setMacroState((p) => ({
                            ...p,
                            weights: { ...p.weights, [w.k]: val },
                          }));
                        }
                      }}
                      className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#273244] bg-slate-50 dark:bg-[#171E2A] font-mono tabular-nums text-right text-slate-900 dark:text-slate-100"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Economía</th>
                    <th className="text-left font-medium px-3 py-2">Macro (1–10)</th>
                    <th className="text-right font-medium px-2.5 py-2">Crec.</th>
                    <th className="text-right font-medium px-2.5 py-2">Infl.</th>
                    <th className="text-right font-medium px-2.5 py-2">Balance</th>
                    <th className="text-left font-medium px-3 py-2">Política (1–5)</th>
                    <th className="text-left font-medium px-3 py-2">Postura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A222F] font-mono tabular-nums">
                  {rankedEconomies.map((eco, idx) => {
                    const sc = scores[eco.code];
                    return (
                      <tr
                        key={eco.code}
                        onClick={() => {
                          setMacroState((p) => ({ ...p, selectedDilema: eco.code }));
                          setSubTab('dilema');
                        }}
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#151D2A] transition-colors"
                      >
                        <td className="px-3 py-2.5 font-sans font-semibold whitespace-nowrap" style={{ color: eco.color }}>
                          {idx + 1}. {eco.name}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-block w-24 h-2 rounded bg-slate-200 dark:bg-[#1D2533] align-middle mr-2 overflow-hidden">
                            <span
                              className="block h-full rounded"
                              style={{
                                width: `${(sc.macro / 10) * 100}%`,
                                backgroundColor: eco.color,
                              }}
                            />
                          </span>
                          <strong className="text-slate-900 dark:text-slate-100">
                            {sc.macro.toFixed(1).replace('.', ',')}
                          </strong>
                          <span className="text-[10px] text-slate-400 ml-1">#{sc.macroRank}</span>
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          {sc.growthScore.toFixed(1).replace('.', ',')}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          {sc.inflationScore.toFixed(1).replace('.', ',')}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          {sc.balanceScore.toFixed(1).replace('.', ',')}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-block w-20 h-2 rounded bg-slate-200 dark:bg-[#1D2533] align-middle mr-2 overflow-hidden">
                            <span
                              className="block h-full rounded bg-sky-500"
                              style={{ width: `${(sc.policy / 5) * 100}%` }}
                            />
                          </span>
                          <strong className="text-slate-900 dark:text-slate-100">
                            {sc.policy.toFixed(1).replace('.', ',')}
                          </strong>
                        </td>
                        <td className="px-3 py-2.5 font-sans capitalize text-slate-600 dark:text-[#9AA7B8] whitespace-nowrap">
                          {sc.posture}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#7D899B]">
              Macro (1–10) compara cada economía con el resto del grupo (5,5 = media; en IPC premia cercanía al 2 %). Política (1–5) mide la dureza monetaria a partir del tipo real, lo descontado a 12m y el nivel oficial.
            </p>
          </div>

          {/* Collapsible Full Metric Dictionary */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMetricGuide((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#151D2A] transition-colors"
              aria-expanded={showMetricGuide}
            >
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Guía desplegable: ¿Qué significa cada indicador macro y qué activos mueve?
                </div>
                <div className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                  17 definiciones rápidas (PIB, IPC, paro, 10A−3M, tipo real, fiscal, deuda, exportaciones, M2, FX…)
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${showMetricGuide ? 'rotate-180' : ''}`}
              />
            </button>
            {showMetricGuide && (
              <div className="p-5 pt-2 border-t border-slate-100 dark:border-[#1B2330] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {METRIC_GUIDE_KEYS.map((k) => {
                  const g = GLOSSARY[k];
                  return (
                    <div
                      key={k}
                      className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/70 dark:bg-[#0D131C] p-3 text-[11px] leading-relaxed flex flex-col gap-1"
                    >
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{g.title}</div>
                      <p className="text-slate-600 dark:text-[#9AA7B8]">{g.what}</p>
                      <div>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">↑ </span>
                        <span className="text-slate-600 dark:text-[#9AA7B8]">{g.up}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-rose-600 dark:text-rose-400">↓ </span>
                        <span className="text-slate-600 dark:text-[#9AA7B8]">{g.down}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Expandable Raw Data Matrix */}
          <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden">
            <div className="p-5 pb-3 border-b border-slate-100 dark:border-[#1B2330]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Radiografía Macro y de Política — Datos Crudos (10 Economías)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
                Clic en cualquier país para desplegar su ficha completa ({data.sources.join(' · ')})
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#0E131B] text-slate-500 dark:text-[#8B98AB] border-b border-slate-200 dark:border-[#1E2633]">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5 sticky left-0 bg-slate-50 dark:bg-[#0E131B] whitespace-nowrap">
                      Economía
                    </th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">PIB</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">IPC</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Paro</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Cta.Cte.</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Tipo Of.</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">3M</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">10A</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">10A−3M</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Real</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Fiscal</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Deuda</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">M2</th>
                    <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">Bolsa 6M</th>
                    <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">FX 6M</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#19212E] font-mono tabular-nums">
                  {data.economies.map((eco) => {
                    const selected = selectedCodes.includes(eco.code);
                    const isExpanded = expandedCode === eco.code;
                    const r = eco.raw;
                    return (
                      <Fragment key={eco.code}>
                        <tr
                          onClick={() => setExpandedCode(isExpanded ? null : eco.code)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded
                              ? 'bg-blue-50/70 dark:bg-blue-950/25'
                              : selected
                                ? 'bg-slate-50/50 dark:bg-[#141B26] hover:bg-slate-100/70 dark:hover:bg-[#19212E]'
                                : 'opacity-65 hover:opacity-100 hover:bg-slate-50 dark:hover:bg-[#161D29]'
                          }`}
                        >
                          <td className="px-4 py-3 font-sans font-semibold text-slate-900 dark:text-slate-100 sticky left-0 bg-inherit whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                              <span
                                className="inline-block w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: eco.color }}
                              />
                              <span>{eco.name}</span>
                              <span className="text-[10px] font-mono font-normal text-slate-400">
                                {eco.centralBank}
                              </span>
                            </div>
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-900 dark:text-slate-100">
                            {r.gdpGrowth !== null ? `${formatNumber(r.gdpGrowth, 1)}%` : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-700 dark:text-slate-200">
                            {r.inflation !== null ? `${formatNumber(r.inflation, 1)}%` : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-700 dark:text-slate-200">
                            {r.unemployment !== null ? `${formatNumber(r.unemployment, 1)}%` : 'N/D'}
                          </td>
                          <td
                            className={`px-2.5 py-3 text-right whitespace-nowrap ${
                              r.currentAccountPctGdp === null
                                ? 'text-slate-400'
                                : r.currentAccountPctGdp >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.currentAccountPctGdp !== null ? formatSigned(r.currentAccountPctGdp, 1, '%') : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap font-semibold text-blue-600 dark:text-blue-400">
                            {r.policyRate !== null ? `${formatNumber(r.policyRate, 2)}%` : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                            {r.rate3m !== null ? `${formatNumber(r.rate3m, 2)}%` : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-700 dark:text-slate-200">
                            {r.yield10y !== null ? `${formatNumber(r.yield10y, 2)}%` : 'N/D'}
                          </td>
                          <td
                            className={`px-2.5 py-3 text-right whitespace-nowrap ${
                              r.slope10y3m === null
                                ? 'text-slate-400'
                                : r.slope10y3m >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {r.slope10y3m !== null ? formatSigned(r.slope10y3m, 2, '%') : 'N/D'}
                          </td>
                          <td
                            className={`px-2.5 py-3 text-right whitespace-nowrap ${
                              r.realRateExPost === null
                                ? 'text-slate-400'
                                : r.realRateExPost >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {r.realRateExPost !== null ? formatSigned(r.realRateExPost, 2, '%') : 'N/D'}
                          </td>
                          <td
                            className={`px-2.5 py-3 text-right whitespace-nowrap ${
                              r.fiscalBalancePctGdp === null
                                ? 'text-slate-400'
                                : r.fiscalBalancePctGdp >= -3
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.fiscalBalancePctGdp !== null ? formatSigned(r.fiscalBalancePctGdp, 1, '%') : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                            {r.debtPctGdp !== null ? `${formatNumber(r.debtPctGdp, 0)}%` : 'N/D'}
                          </td>
                          <td className="px-2.5 py-3 text-right whitespace-nowrap text-slate-600 dark:text-[#9AA7B8]">
                            {r.moneySupplyGrowth !== null ? formatSigned(r.moneySupplyGrowth, 1, '%') : 'N/D'}
                          </td>
                          <td
                            className={`px-2.5 py-3 text-right whitespace-nowrap font-medium ${
                              r.equityReturn6m === null
                                ? 'text-slate-400'
                                : r.equityReturn6m >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.equityReturn6m !== null ? formatSigned(r.equityReturn6m, 1, '%') : 'N/D'}
                          </td>
                          <td
                            className={`px-4 py-3 text-right whitespace-nowrap ${
                              r.fxReturn6m === null
                                ? 'text-slate-400'
                                : r.fxReturn6m >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.fxReturn6m !== null ? formatSigned(r.fxReturn6m, 1, '%') : 'N/D'}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/90 dark:bg-[#0D131C]">
                            <td colSpan={15} className="px-5 py-4 font-sans">
                              <div className="flex flex-col gap-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    Ficha completa · {eco.name} ({eco.currency} · {eco.centralBank} · Índice {eco.equityIndex})
                                  </span>
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setMacroState((p) => ({ ...p, selectedDilema: eco.code }));
                                        setSubTab('dilema');
                                      }}
                                      className="text-amber-600 dark:text-amber-400 hover:underline font-medium"
                                    >
                                      Abrir Dilema A vs B
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleCountry(eco.code);
                                      }}
                                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                                    >
                                      {selected ? 'Ocultar del radar' : 'Mostrar en el radar'}
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px]">
                                  {[
                                    { label: 'Exportaciones / PIB', val: r.exportsPctGdp !== null ? `${formatNumber(r.exportsPctGdp, 1)}%` : 'N/D', date: r.exportsDate, tip: 'Sensibilidad al comercio global y aranceles.' },
                                    { label: 'Consumo Privado / PIB', val: r.consumptionPctGdp !== null ? `${formatNumber(r.consumptionPctGdp, 1)}%` : 'N/D', date: r.consumptionDate, tip: 'Peso del gasto de hogares en la economía.' },
                                    { label: 'Ahorro Bruto / PIB', val: r.savingsPctGdp !== null ? `${formatNumber(r.savingsPctGdp, 1)}%` : 'N/D', date: r.savingsDate, tip: 'Capacidad de autofinanciación interna.' },
                                    { label: 'Deuda Pública / PIB', val: r.debtPctGdp !== null ? `${formatNumber(r.debtPctGdp, 1)}%` : 'N/D', date: r.debtDate, tip: 'Carga soberana del gobierno central.' },
                                    { label: 'Pendiente 10A − 3M', val: r.slope10y3m !== null ? formatSigned(r.slope10y3m, 2, '%') : 'N/D', date: r.yield10yDate || r.rate3mDate, tip: r.slope10y3m !== null && r.slope10y3m < 0 ? 'Curva invertida: política restrictiva.' : 'Curva positiva o plana.' },
                                    { label: 'Tipo Oficial (fecha)', val: r.policyRate !== null ? `${formatNumber(r.policyRate, 2)}%` : 'N/D', date: r.policyRateDate, tip: `Referencia ${eco.centralBank}.` },
                                  ].map((box) => (
                                    <div
                                      key={box.label}
                                      className="rounded-lg border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#11161F] p-2.5"
                                    >
                                      <div className="text-slate-500 dark:text-[#8B98AB]">{box.label}</div>
                                      <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                                        {box.val}
                                        {box.date && (
                                          <span className="text-[10px] font-normal text-slate-400 ml-1">
                                            {box.date.slice(0, 7)}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-500 dark:text-[#7D899B] mt-0.5">
                                        {box.tip}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
