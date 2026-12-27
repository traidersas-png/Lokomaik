import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, X } from 'lucide-react';
import type {
  MarketQuote,
  MoneyFlowSnapshot,
  SectorFlowSnapshot,
} from '../types/terminal';
import { formatCompactUsd, formatNumber, formatSigned } from '../lib/format';
import { AssetChartPanel } from './AssetChartPanel';

interface CapitalStreamsViewProps {
  quotes: MarketQuote[];
  moneyFlow: MoneyFlowSnapshot | null;
  sectorFlow: SectorFlowSnapshot | null;
  loading: boolean;
  darkMode: boolean;
  onJumpToOptions: (ticker: string) => void;
}

type StreamScope = 'sectors' | 'multi' | 'options';
type SectorMetric = '1d' | '5d' | '20d' | 'cmf';

interface FlowNode {
  id: string;
  symbol: string;
  label: string;
  subLabel: string;
  score: number; // positive = inflow, negative = outflow
  magnitude: number; // positive display strength for ribbon thickness
  metricText: string;
  secondaryText: string;
  detailLines: Array<{ k: string; v: string }>;
  chartSymbol: string;
  optionsSymbol?: string;
}

interface TugPair {
  id: string;
  title: string;
  leftLabel: string;
  leftSym: string;
  leftVal: number;
  rightLabel: string;
  rightSym: string;
  rightVal: number;
  reading: string;
}

const SUPPORTED_OPTIONS = new Set([
  'SPY',
  'QQQ',
  'IWM',
  'TLT',
  'HYG',
  'GLD',
  'XLK',
  'XLC',
  'XLY',
  'XLP',
  'XLF',
  'XLV',
  'XLE',
  'XLI',
  'XLB',
  'XLU',
  'XLRE',
]);

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function getQuote(quotes: MarketQuote[], symbol: string): MarketQuote | undefined {
  return quotes.find((q) => q.symbol === symbol && q.price > 0);
}

function buildSectorNodes(moneyFlow: MoneyFlowSnapshot, metric: SectorMetric): FlowNode[] {
  return moneyFlow.sectors.map((sec) => {
    const score =
      metric === '1d'
        ? sec.chg1dPct
        : metric === '5d'
          ? sec.chg5dPct
          : metric === '20d'
            ? sec.chg20dPct
            : sec.cmf20 * 100; // scale CMF (-1..1) nicely

    const volWeight = Math.max(0.6, Math.sqrt(Math.max(100, sec.totalStocksDollarVolM) / 5000));
    const mag = Math.max(0.15, Math.abs(score) * (metric === 'cmf' ? 1 : volWeight * 0.55));

    const metricText =
      metric === 'cmf'
        ? `CMF ${formatSigned(sec.cmf20, 2)}`
        : formatSigned(score, 2, '%');

    const secondaryText = `$${formatNumber(sec.totalStocksDollarVolM / 1000, 1)}B · ${formatNumber(sec.relVolume, 2)}x`;

    return {
      id: sec.etf,
      symbol: sec.etf,
      label: sec.name,
      subLabel: sec.group,
      score,
      magnitude: mag,
      metricText,
      secondaryText,
      detailLines: [
        { k: '1D / 5D / 20D', v: `${formatSigned(sec.chg1dPct, 2, '%')} / ${formatSigned(sec.chg5dPct, 2, '%')} / ${formatSigned(sec.chg20dPct, 2, '%')}` },
        { k: 'RS vs SPY (5D)', v: formatSigned(sec.rsVsSpy5d, 2, '%') },
        { k: 'CMF 20D (flujo)', v: formatSigned(sec.cmf20, 2) },
        { k: 'Volumen / Rel.', v: secondaryText },
        ...(sec.topGainer ? [{ k: 'Líder', v: `${sec.topGainer.symbol} ${formatSigned(sec.topGainer.chg1dPct, 2, '%')}` }] : []),
        ...(sec.topLaggard ? [{ k: 'Rezagado', v: `${sec.topLaggard.symbol} ${formatSigned(sec.topLaggard.chg1dPct, 2, '%')}` }] : []),
      ],
      chartSymbol: sec.etf,
      optionsSymbol: SUPPORTED_OPTIONS.has(sec.etf) ? sec.etf : undefined,
    };
  });
}

function buildMultiAssetNodes(quotes: MarketQuote[]): FlowNode[] {
  const specs: Array<{ sym: string; label: string; group: string; opt?: string }> = [
    { sym: '^GSPC', label: 'S&P 500', group: 'Renta variable', opt: 'SPY' },
    { sym: '^NDX', label: 'Nasdaq 100', group: 'Tech / Growth', opt: 'QQQ' },
    { sym: '^RUT', label: 'Russell 2000', group: 'Small Caps', opt: 'IWM' },
    { sym: '^STOXX50E', label: 'Euro Stoxx 50', group: 'Europa' },
    { sym: '^N225', label: 'Nikkei 225', group: 'Japón' },
    { sym: 'HYG', label: 'High Yield', group: 'Crédito', opt: 'HYG' },
    { sym: 'TLT', label: 'Tesoro +20A', group: 'Bonos largos', opt: 'TLT' },
    { sym: 'IEF', label: 'Tesoro 7-10A', group: 'Bonos medios' },
    { sym: 'DX-Y.NYB', label: 'Dólar DXY', group: 'Divisa refugio' },
    { sym: 'GC=F', label: 'Oro', group: 'Metal refugio', opt: 'GLD' },
    { sym: 'CL=F', label: 'Petróleo WTI', group: 'Energía' },
    { sym: 'HG=F', label: 'Cobre', group: 'Ciclo industrial' },
    { sym: 'BTC-USD', label: 'Bitcoin', group: 'Cripto riesgo' },
    { sym: 'ETH-USD', label: 'Ethereum', group: 'Cripto riesgo' },
  ];

  const out: FlowNode[] = [];
  for (const s of specs) {
    const q = getQuote(quotes, s.sym);
    if (!q) continue;
    out.push({
      id: s.sym,
      symbol: q.shortName,
      label: s.label,
      subLabel: s.group,
      score: q.changePercent,
      magnitude: Math.max(0.15, Math.abs(q.changePercent)),
      metricText: formatSigned(q.changePercent, 2, '%'),
      secondaryText: `${formatNumber(q.price, q.decimals)}${q.unit ?? ''}`,
      detailLines: [
        { k: 'Precio', v: `${formatNumber(q.price, q.decimals)}${q.unit ?? ''}` },
        { k: 'Sesión', v: formatSigned(q.changePercent, 2, '%') },
        { k: 'Cierre previo', v: `${formatNumber(q.previousClose, q.decimals)}${q.unit ?? ''}` },
        { k: 'Clase', v: s.group },
      ],
      chartSymbol: s.sym,
      optionsSymbol: s.opt,
    });
  }
  return out;
}

function buildOptionsNodes(sectorFlow: SectorFlowSnapshot): FlowNode[] {
  return sectorFlow.sectors.map((sec) => {
    const score = sec.netFlowM;
    return {
      id: sec.symbol,
      symbol: sec.symbol,
      label: sec.sector,
      subLabel: sec.group,
      score,
      magnitude: Math.max(0.5, Math.abs(score)),
      metricText: `${score >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(score) * 1_000_000)}`,
      secondaryText: `P/C ${formatNumber(sec.pcVolRatio, 2)} · IV ${sec.iv30 !== null ? `${formatNumber(sec.iv30, 1)}%` : 'N/D'}`,
      detailLines: [
        { k: 'Flujo neto primas', v: `${score >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(score) * 1_000_000)}` },
        { k: 'Primas Call', v: formatCompactUsd(sec.callPremiumM * 1_000_000) },
        { k: 'Primas Put', v: formatCompactUsd(sec.putPremiumM * 1_000_000) },
        { k: 'Sesgo Call/Put', v: `${formatSigned(sec.flowSkewPct, 0, '%')}` },
        { k: 'Ratio P/C Vol.', v: formatNumber(sec.pcVolRatio, 2) },
        { k: 'Spot / Δ%', v: `$${formatNumber(sec.spotPrice, 2)} (${formatSigned(sec.changePercent, 2, '%')})` },
      ],
      chartSymbol: sec.symbol,
      optionsSymbol: SUPPORTED_OPTIONS.has(sec.symbol) ? sec.symbol : undefined,
    };
  });
}

function RiverFlowSvg({
  outflows,
  inflows,
  hubTitle,
  hubPrimary,
  hubSub,
  darkMode,
  hoveredId,
  onHover,
  onSelect,
}: {
  outflows: FlowNode[];
  inflows: FlowNode[];
  hubTitle: string;
  hubPrimary: string;
  hubSub: string;
  darkMode: boolean;
  hoveredId: string | null;
  onHover: (node: FlowNode | null) => void;
  onSelect: (node: FlowNode) => void;
}) {
  const W = 1040;
  const maxSide = Math.max(outflows.length, inflows.length, 3);
  const H = clamp(maxSide * 68 + 64, 340, 560);
  const hubX = W / 2;
  const hubY = H / 2;
  const leftX = 216;
  const rightX = W - 216;

  const layoutSide = (items: FlowNode[], side: 'left' | 'right') => {
    if (!items.length) return [];
    const totalMag = items.reduce((s, n) => s + n.magnitude, 0) || 1;
    const availH = H - 56;
    const gap = 10;
    const usableH = availH - gap * (items.length - 1);
    const minH = 28;
    const rawHeights = items.map((n) => Math.max(minH, (n.magnitude / totalMag) * usableH));
    const sumH = rawHeights.reduce((s, h) => s + h, 0) || 1;
    const scale = Math.min(1, usableH / sumH);
    const heights = rawHeights.map((h) => h * scale);
    const totalBlock = heights.reduce((s, h) => s + h, 0) + gap * (items.length - 1);
    let curY = (H - totalBlock) / 2;

    return items.map((node, i) => {
      const h = heights[i];
      const y = curY;
      curY += h + gap;
      return {
        node,
        x: side === 'left' ? 16 : rightX,
        y,
        w: 200,
        h,
        anchorY: y + h / 2,
      };
    });
  };

  const leftBoxes = layoutSide(outflows, 'left');
  const rightBoxes = layoutSide(inflows, 'right');
  const maxMag = Math.max(
    ...outflows.map((n) => n.magnitude),
    ...inflows.map((n) => n.magnitude),
    1
  );

  const hubBg = darkMode ? '#121925' : '#FFFFFF';
  const hubBorder = darkMode ? '#334155' : '#CBD5E1';
  const nodeBgLeft = darkMode ? '#1D1418' : '#FFF1F2';
  const nodeStrokeLeft = darkMode ? '#7F1D1D' : '#FECDD3';
  const nodeBgRight = darkMode ? '#101F1A' : '#ECFDF5';
  const nodeStrokeRight = darkMode ? '#065F46' : '#A7F3D0';
  const textMain = darkMode ? '#F1F5F9' : '#0F172A';
  const textMut = darkMode ? '#8B98AB' : '#64748B';
  const emptyCol = darkMode ? '#64748B' : '#94A3B8';

  const makeRibbonPath = (x1: number, y1: number, x2: number, y2: number) => {
    const cx1 = x1 + (x2 - x1) * 0.48;
    const cx2 = x2 - (x2 - x1) * 0.48;
    return `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
  };

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Diagrama animado de flujo de capital desde salidas hacia entradas"
      onMouseLeave={() => onHover(null)}
    >
      {/* Subtle column labels */}
      <text x={116} y={20} textAnchor="middle" fontSize={11} fontWeight={600} fill="#F43F5E" fontFamily="Plus Jakarta Sans">
        ORIGEN · SALIDA DE DINERO
      </text>
      <text x={hubX} y={20} textAnchor="middle" fontSize={11} fontWeight={600} fill={textMut} fontFamily="Plus Jakarta Sans">
        ROTACIÓN EN VIVO
      </text>
      <text x={W - 116} y={20} textAnchor="middle" fontSize={11} fontWeight={600} fill="#10B981" fontFamily="Plus Jakarta Sans">
        DESTINO · ENTRADA DE DINERO
      </text>

      {/* Animated Outflow -> Hub Ribbons */}
      {leftBoxes.map((b, i) => {
        const ratio = clamp(b.node.magnitude / maxMag, 0.12, 1);
        const strokeW = 3 + ratio * 18;
        const targetY = hubY + (i - (leftBoxes.length - 1) / 2) * Math.min(18, 120 / Math.max(1, leftBoxes.length));
        const d = makeRibbonPath(leftX, b.anchorY, hubX - 88, targetY);
        const active = !hoveredId || hoveredId === b.node.id;
        const dur = (3.4 - ratio * 1.9).toFixed(2);
        return (
          <g key={`l-r-${b.node.id}`} style={{ opacity: active ? 1 : 0.16, transition: 'opacity 180ms ease' }}>
            <path
              d={d}
              fill="none"
              stroke="#F43F5E"
              strokeOpacity={darkMode ? 0.24 : 0.2}
              strokeWidth={strokeW}
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke="#FB7185"
              strokeOpacity={0.85}
              strokeWidth={Math.max(1.8, strokeW * 0.26)}
              strokeDasharray="10 18"
              strokeLinecap="round"
            >
              <animate
                attributeName="stroke-dashoffset"
                from="28"
                to="0"
                dur={`${dur}s`}
                repeatCount="indefinite"
              />
            </path>
          </g>
        );
      })}

      {/* Animated Hub -> Inflow Ribbons */}
      {rightBoxes.map((b, i) => {
        const ratio = clamp(b.node.magnitude / maxMag, 0.12, 1);
        const strokeW = 3 + ratio * 18;
        const startY = hubY + (i - (rightBoxes.length - 1) / 2) * Math.min(18, 120 / Math.max(1, rightBoxes.length));
        const d = makeRibbonPath(hubX + 88, startY, rightX, b.anchorY);
        const active = !hoveredId || hoveredId === b.node.id;
        const dur = (3.4 - ratio * 1.9).toFixed(2);
        return (
          <g key={`r-r-${b.node.id}`} style={{ opacity: active ? 1 : 0.16, transition: 'opacity 180ms ease' }}>
            <path
              d={d}
              fill="none"
              stroke="#10B981"
              strokeOpacity={darkMode ? 0.26 : 0.22}
              strokeWidth={strokeW}
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke="#34D399"
              strokeOpacity={0.9}
              strokeWidth={Math.max(1.8, strokeW * 0.26)}
              strokeDasharray="10 18"
              strokeLinecap="round"
            >
              <animate
                attributeName="stroke-dashoffset"
                from="28"
                to="0"
                dur={`${dur}s`}
                repeatCount="indefinite"
              />
            </path>
          </g>
        );
      })}

      {/* Empty side helpers */}
      {leftBoxes.length === 0 && (
        <text x={116} y={hubY} textAnchor="middle" fontSize={12} fill={emptyCol} fontFamily="Plus Jakarta Sans">
          Sin salidas netas destacadas
        </text>
      )}
      {rightBoxes.length === 0 && (
        <text x={W - 116} y={hubY} textAnchor="middle" fontSize={12} fill={emptyCol} fontFamily="Plus Jakarta Sans">
          Sin entradas netas destacadas
        </text>
      )}

      {/* Center Rotation Hub */}
      <g>
        <rect
          x={hubX - 88}
          y={hubY - 62}
          width={176}
          height={124}
          rx={18}
          fill={hubBg}
          stroke={hubBorder}
          strokeWidth={1.6}
        />
        <text
          x={hubX}
          y={hubY - 26}
          textAnchor="middle"
          fontSize={10.5}
          fontWeight={600}
          fill={textMut}
          fontFamily="Plus Jakarta Sans"
        >
          {hubTitle}
        </text>
        <text
          x={hubX}
          y={hubY + 4}
          textAnchor="middle"
          fontSize={15}
          fontWeight={700}
          fill={textMain}
          fontFamily="Plus Jakarta Sans"
        >
          {hubPrimary}
        </text>
        <text
          x={hubX}
          y={hubY + 28}
          textAnchor="middle"
          fontSize={11}
          fill={textMut}
          fontFamily="JetBrains Mono"
        >
          {hubSub}
        </text>
      </g>

      {/* Left Outflow Nodes */}
      {leftBoxes.map((b) => {
        const isHov = hoveredId === b.node.id;
        return (
          <g
            key={`l-n-${b.node.id}`}
            className="cursor-pointer"
            style={{ opacity: !hoveredId || isHov ? 1 : 0.45, transition: 'opacity 180ms ease' }}
            onMouseEnter={() => onHover(b.node)}
            onClick={() => onSelect(b.node)}
          >
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={9}
              fill={nodeBgLeft}
              stroke={isHov ? '#F43F5E' : nodeStrokeLeft}
              strokeWidth={isHov ? 1.8 : 1.1}
            />
            <text
              x={b.x + 12}
              y={b.anchorY - (b.h >= 40 ? 3 : -4)}
              fontSize={12}
              fontWeight={700}
              fill={textMain}
              fontFamily="JetBrains Mono"
            >
              {b.node.symbol}
            </text>
            {b.h >= 40 && (
              <text
                x={b.x + 12}
                y={b.anchorY + 12}
                fontSize={10}
                fill={textMut}
                fontFamily="Plus Jakarta Sans"
              >
                {b.node.label.slice(0, 18)}
              </text>
            )}
            <text
              x={b.x + b.w - 12}
              y={b.anchorY + 4}
              textAnchor="end"
              fontSize={11.5}
              fontWeight={700}
              fill={darkMode ? '#FB7185' : '#E11D48'}
              fontFamily="JetBrains Mono"
            >
              {b.node.metricText}
            </text>
          </g>
        );
      })}

      {/* Right Inflow Nodes */}
      {rightBoxes.map((b) => {
        const isHov = hoveredId === b.node.id;
        return (
          <g
            key={`r-n-${b.node.id}`}
            className="cursor-pointer"
            style={{ opacity: !hoveredId || isHov ? 1 : 0.45, transition: 'opacity 180ms ease' }}
            onMouseEnter={() => onHover(b.node)}
            onClick={() => onSelect(b.node)}
          >
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={9}
              fill={nodeBgRight}
              stroke={isHov ? '#10B981' : nodeStrokeRight}
              strokeWidth={isHov ? 1.8 : 1.1}
            />
            <text
              x={b.x + 12}
              y={b.anchorY - (b.h >= 40 ? 3 : -4)}
              fontSize={12}
              fontWeight={700}
              fill={textMain}
              fontFamily="JetBrains Mono"
            >
              {b.node.symbol}
            </text>
            {b.h >= 40 && (
              <text
                x={b.x + 12}
                y={b.anchorY + 12}
                fontSize={10}
                fill={textMut}
                fontFamily="Plus Jakarta Sans"
              >
                {b.node.label.slice(0, 18)}
              </text>
            )}
            <text
              x={b.x + b.w - 12}
              y={b.anchorY + 4}
              textAnchor="end"
              fontSize={11.5}
              fontWeight={700}
              fill={darkMode ? '#34D399' : '#059669'}
              fontFamily="JetBrains Mono"
            >
              {b.node.metricText}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CapitalStreamsView({
  quotes,
  moneyFlow,
  sectorFlow,
  loading,
  darkMode,
  onJumpToOptions,
}: CapitalStreamsViewProps) {
  const [scope, setScope] = useState<StreamScope>('sectors');
  const [sectorMetric, setSectorMetric] = useState<SectorMetric>('1d');
  const [hoveredNode, setHoveredNode] = useState<FlowNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<FlowNode | null>(null);

  const nodes = useMemo<FlowNode[]>(() => {
    if (scope === 'sectors' && moneyFlow) return buildSectorNodes(moneyFlow, sectorMetric);
    if (scope === 'options' && sectorFlow) return buildOptionsNodes(sectorFlow);
    return buildMultiAssetNodes(quotes);
  }, [scope, sectorMetric, moneyFlow, sectorFlow, quotes]);

  const { outflows, inflows, verdict, hubTitle, hubPrimary, hubSub } = useMemo(() => {
    const outs = [...nodes]
      .filter((n) => n.score < 0)
      .sort((a, b) => a.score - b.score)
      .slice(0, 6);
    const ins = [...nodes]
      .filter((n) => n.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const outNames = outs.slice(0, 2).map((n) => n.symbol).join(' y ');
    const inNames = ins.slice(0, 2).map((n) => n.symbol).join(' y ');

    let line = 'Flujo equilibrado entre sectores y clases de activo en este momento.';
    if (outs.length && ins.length) {
      line = `El dinero está saliendo de ${outNames} y fluyendo hacia ${inNames}.`;
    } else if (ins.length && !outs.length) {
      line = `Entrada generalizada de capital, liderada por ${inNames}.`;
    } else if (outs.length && !ins.length) {
      line = `Salida generalizada de capital, con mayor presión en ${outNames}.`;
    }

    if (scope === 'sectors' && moneyFlow) {
      const breadth =
        sectorMetric === '1d'
          ? moneyFlow.broadBreadth1dPct
          : sectorMetric === '5d'
            ? moneyFlow.broadBreadth5dPct
            : moneyFlow.broadBreadth20dPct;
      return {
        outflows: outs,
        inflows: ins,
        verdict: line,
        hubTitle: `Sectores · ${sectorMetric.toUpperCase()}`,
        hubPrimary:
          moneyFlow.cyclicalVsDefensive5dSpread >= 0.4
            ? 'Hacia Riesgo'
            : moneyFlow.cyclicalVsDefensive5dSpread <= -0.4
              ? 'Hacia Refugio'
              : 'Mixto / Rotación',
        hubSub: `${breadth}% verde · $${formatNumber(moneyFlow.totalDollarVolumeB, 1)}B`,
      };
    }

    if (scope === 'options' && sectorFlow) {
      return {
        outflows: outs,
        inflows: ins,
        verdict: line,
        hubTitle: 'Opciones · Primas Netas',
        hubPrimary:
          sectorFlow.rotationBias === 'Rotación a Cíclicos'
            ? 'Calls Cíclicos'
            : sectorFlow.rotationBias === 'Rotación a Defensivos'
              ? 'Puts / Defensivo'
              : 'Equilibrado',
        hubSub: `Cíc ${formatSigned(sectorFlow.cyclicalNetFlowM, 0)}M · Def ${formatSigned(sectorFlow.defensiveNetFlowM, 0)}M`,
      };
    }

    const greenCount = nodes.filter((n) => n.score > 0).length;
    const redCount = nodes.filter((n) => n.score < 0).length;
    return {
      outflows: outs,
      inflows: ins,
      verdict: line,
      hubTitle: 'Multi-Activo · Live',
      hubPrimary:
        greenCount > redCount + 2
          ? 'Risk-On Global'
          : redCount > greenCount + 2
            ? 'Risk-Off Global'
            : 'Rotación Mixta',
      hubSub: `${greenCount}↑ / ${redCount}↓ activos`,
    };
  }, [nodes, scope, sectorMetric, moneyFlow, sectorFlow]);

  // Head-to-head real-time capital migration pairs
  const tugPairs = useMemo<TugPair[]>(() => {
    const q = (sym: string) => getQuote(quotes, sym)?.changePercent;
    const sec = (etf: string) => moneyFlow?.sectors.find((s) => s.etf === etf);
    const list: TugPair[] = [];

    const tlt = q('TLT');
    const spx = q('^GSPC');
    if (tlt !== undefined && spx !== undefined) {
      list.push({
        id: 'tlt-spx',
        title: 'Renta fija larga vs Bolsa',
        leftLabel: 'Bonos (TLT)',
        leftSym: 'TLT',
        leftVal: tlt,
        rightLabel: 'S&P 500',
        rightSym: '^GSPC',
        rightVal: spx,
        reading: spx > tlt ? 'Capital priorizando renta variable' : 'Capital buscando refugio en duración',
      });
    }

    const xlk = sec('XLK');
    const xlp = sec('XLP');
    if (xlk && xlp) {
      list.push({
        id: 'xlp-xlk',
        title: 'Defensivos vs Crecimiento',
        leftLabel: 'Cons. Básico (XLP)',
        leftSym: 'XLP',
        leftVal: xlp.chg1dPct,
        rightLabel: 'Tecnología (XLK)',
        rightSym: 'XLK',
        rightVal: xlk.chg1dPct,
        reading: xlk.chg1dPct > xlp.chg1dPct ? 'Apetito por beta alta y crecimiento' : 'Rotación defensiva hacia estabilidad',
      });
    }

    const dxy = q('DX-Y.NYB');
    const xau = q('GC=F');
    if (dxy !== undefined && xau !== undefined) {
      list.push({
        id: 'dxy-xau',
        title: 'Dólar vs Oro',
        leftLabel: 'Dólar (DXY)',
        leftSym: 'DX-Y.NYB',
        leftVal: dxy,
        rightLabel: 'Oro (XAU)',
        rightSym: 'GC=F',
        rightVal: xau,
        reading: xau > dxy ? 'Cobertura monetaria y real hacia oro' : 'Demanda de liquidez en billete verde',
      });
    }

    const btc = q('BTC-USD');
    if (dxy !== undefined && btc !== undefined) {
      list.push({
        id: 'dxy-btc',
        title: 'Efectivo USD vs Cripto',
        leftLabel: 'Dólar (DXY)',
        leftSym: 'DX-Y.NYB',
        leftVal: dxy,
        rightLabel: 'Bitcoin (BTC)',
        rightSym: 'BTC-USD',
        rightVal: btc,
        reading: btc > dxy ? 'Fuerte apetito especulativo / liquidez' : 'Repliegue desde activos de alto riesgo',
      });
    }

    const ief = q('IEF');
    const hyg = q('HYG');
    if (ief !== undefined && hyg !== undefined) {
      list.push({
        id: 'ief-hyg',
        title: 'Tesoro vs High Yield',
        leftLabel: 'Tesoro 7-10A (IEF)',
        leftSym: 'IEF',
        leftVal: ief,
        rightLabel: 'Crédito HYG',
        rightSym: 'HYG',
        rightVal: hyg,
        reading: hyg > ief ? 'Compresión de spreads: crédito sano' : 'Búsqueda de calidad en deuda soberana',
      });
    }

    const ndx = q('^NDX');
    const rut = q('^RUT');
    if (ndx !== undefined && rut !== undefined) {
      list.push({
        id: 'ndx-rut',
        title: 'Mega Caps vs Small Caps',
        leftLabel: 'Nasdaq 100',
        leftSym: '^NDX',
        leftVal: ndx,
        rightLabel: 'Russell 2000',
        rightSym: '^RUT',
        rightVal: rut,
        reading: rut > ndx ? 'Amplitud mejorando: dinero a pequeñas' : 'Concentración en gigantes tecnológicos',
      });
    }

    return list;
  }, [quotes, moneyFlow]);

  const sortedButterfly = useMemo(
    () => [...nodes].sort((a, b) => b.score - a.score),
    [nodes]
  );
  const maxAbsScore = useMemo(
    () => Math.max(...nodes.map((n) => Math.abs(n.score)), 0.5),
    [nodes]
  );

  if (loading && !moneyFlow && quotes.length === 0) {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-16 rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
        <div className="h-[460px] rounded-xl bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Control Toolbar + 1-line live flow verdict */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(
              [
                { id: 'sectors', label: 'Sectores EE.UU. (11)' },
                { id: 'multi', label: 'Multi-Activo Global' },
                { id: 'options', label: 'Opciones Call / Put' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setScope(tab.id);
                  setHoveredNode(null);
                  setSelectedNode(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === tab.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {scope === 'sectors' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
              {(
                [
                  { id: '1d', label: 'Hoy (1D)' },
                  { id: '5d', label: '5 Días' },
                  { id: '20d', label: '20 Días' },
                  { id: 'cmf', label: 'Flujo CMF' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSectorMetric(m.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    sectorMetric === m.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1B2330]">
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <ArrowRight className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            {verdict}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-[#7D899B]">
            El grosor y velocidad de cada corriente reflejan la intensidad real · se actualiza automáticamente
          </span>
        </div>
      </div>

      {/* Main Animated River / Sankey Flow Diagram */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5 overflow-x-auto">
        <div className="min-w-[680px]">
          <RiverFlowSvg
            outflows={outflows}
            inflows={inflows}
            hubTitle={hubTitle}
            hubPrimary={hubPrimary}
            hubSub={hubSub}
            darkMode={darkMode}
            hoveredId={hoveredNode?.id ?? null}
            onHover={setHoveredNode}
            onSelect={setSelectedNode}
          />
        </div>

        {/* Live Inspector Footer for Hovered Node */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1B2330] min-h-[42px] flex flex-wrap items-center justify-between gap-3 text-xs">
          {hoveredNode ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {hoveredNode.symbol}
                </span>
                <span className="text-slate-500 dark:text-[#8B98AB]">
                  {hoveredNode.label} · {hoveredNode.subLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300">
                {hoveredNode.detailLines.slice(0, 4).map((d) => (
                  <span key={d.k}>
                    <span className="font-sans text-slate-400 mr-1">{d.k}:</span>
                    {d.v}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-[#7D899B]">
              Pasa el ratón por cualquier corriente para inspeccionarla o haz clic para abrir su gráfico en vivo.
            </span>
          )}
        </div>
      </div>

      {/* Selected Node Inline Chart Drawer */}
      {selectedNode && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="text-xs text-slate-600 dark:text-[#9AA7B8]">
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {selectedNode.symbol} · {selectedNode.label}
              </strong>
              <span className="ml-2 font-mono">{selectedNode.metricText}</span>
            </div>
            <div className="flex items-center gap-3">
              {selectedNode.optionsSymbol && (
                <button
                  type="button"
                  onClick={() => onJumpToOptions(selectedNode.optionsSymbol!)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Opciones {selectedNode.optionsSymbol}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
                Cerrar
              </button>
            </div>
          </div>
          <AssetChartPanel
            symbol={selectedNode.chartSymbol}
            label={`${selectedNode.symbol} · ${selectedNode.label}`}
            darkMode={darkMode}
            onJumpToOptions={onJumpToOptions}
            height={280}
          />
        </div>
      )}

      {/* Cross-Asset Real-Time Tug-of-War Pairs */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5">
        <div className="mb-3.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Pulsos de Rotación Entre Activos (Tiempo Real)
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
            Hacia qué lado se inclina el dinero en los cruces clásicos que vigilan las mesas institucionales.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {tugPairs.map((pair) => {
            const diff = pair.rightVal - pair.leftVal;
            const pctPos = clamp(50 + diff * 12, 8, 92);
            const rightWinning = diff >= 0;
            return (
              <div
                key={pair.id}
                className="rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50/50 dark:bg-[#0D131C] p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{pair.title}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] font-semibold ${
                      rightWinning
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatSigned(diff, 2, '%')}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                  <span className={!rightWinning ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 dark:text-[#8B98AB]'}>
                    {pair.leftLabel} {formatSigned(pair.leftVal, 2, '%')}
                  </span>
                  <span className={rightWinning ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 dark:text-[#8B98AB]'}>
                    {formatSigned(pair.rightVal, 2, '%')} {pair.rightLabel}
                  </span>
                </div>

                <div className="relative h-2 rounded-full bg-slate-200 dark:bg-[#1D2533] overflow-hidden">
                  <div className="absolute left-1/2 top-0 w-px h-full bg-slate-400/70 dark:bg-slate-500/70 z-10" />
                  <div
                    className="absolute top-0 h-full rounded-full transition-all duration-500"
                    style={{
                      left: rightWinning ? '50%' : `${pctPos}%`,
                      width: `${Math.abs(pctPos - 50)}%`,
                      backgroundColor: rightWinning ? '#10B981' : '#F43F5E',
                    }}
                  />
                </div>

                <div className="text-[11px] text-slate-500 dark:text-[#8B98AB] leading-snug">
                  {pair.reading}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Diverging Butterfly Ranking */}
      <div className="bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Caudal completo: salidas vs entradas
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8B98AB] mt-0.5">
              Comparativa directa de todos los nodos del filtro activo, ordenados de mayor entrada a mayor salida.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Clic en una fila para ver gráfico
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#1A222F]">
          {sortedButterfly.map((n) => {
            const pos = n.score >= 0;
            const widthPct = (Math.abs(n.score) / maxAbsScore) * 50;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => setSelectedNode(n)}
                className="w-full py-2 px-1 grid grid-cols-[minmax(120px,1.2fr)_minmax(120px,2fr)_minmax(96px,0.9fr)] gap-3 items-center text-xs hover:bg-slate-50 dark:hover:bg-[#151D2A] rounded transition-colors text-left"
              >
                <div className="min-w-0 flex items-baseline gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 shrink-0">
                    {n.symbol}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-[#8B98AB] truncate">
                    {n.label}
                  </span>
                </div>

                <div className="relative h-2.5 rounded bg-slate-100 dark:bg-[#1A222F]">
                  <div className="absolute left-1/2 -top-0.5 w-px h-3.5 bg-slate-400/70 dark:bg-slate-500/70" />
                  <div
                    className="absolute top-0 h-full rounded transition-all duration-500"
                    style={{
                      left: pos ? '50%' : `${50 - widthPct}%`,
                      width: `${Math.max(widthPct, 1)}%`,
                      backgroundColor: pos ? '#10B981' : '#F43F5E',
                    }}
                  />
                </div>

                <div className="text-right font-mono tabular-nums whitespace-nowrap">
                  <span
                    className={`font-semibold ${
                      pos
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {n.metricText}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
