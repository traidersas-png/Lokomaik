import type {
  CalendarEvent,
  DarkPoolSnapshot,
  EconomyRadarProfile,
  GlobalRadarSnapshot,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSector,
  MoneyFlowSnapshot,
  MoneyFlowStock,
  OptionsFlowSnapshot,
} from '../types/terminal';
import { formatBillions, formatNumber, formatSigned } from './format';

export type ScenarioHorizon = 'intradia' | 'semanal' | 'swing';
export type ScenarioDirection = 'LARGO' | 'CORTO' | 'RANGO' | 'PAR';

export interface ScenarioCheck {
  label: string;
  met: boolean;
  value: string;
}

export interface TradingScenario {
  id: string;
  horizon: ScenarioHorizon;
  rank: 1 | 2 | 3;
  title: string;
  symbol: string;
  chartSymbol: string;
  optionsTicker?: string;
  secondarySymbol?: string;
  direction: ScenarioDirection;
  setupType: string;
  confluencePct: number; // Deterministic % of real confluence checks met (0–100)
  checksMet: number;
  checksTotal: number;
  currentPrice: number | null;
  priceDecimals: number;
  priceUnit: string;
  entryZone: string;
  invalidation: number | null;
  target1: number | null;
  target2: number | null;
  rrRatio: string;
  thesis: string;
  catalystRisk: string;
  ifWorks: string;
  ifFails: string;
  checks: ScenarioCheck[];
  drivers: string[];
}

export interface ScenariosInput {
  quotes: MarketQuote[];
  liquidity: LiquiditySnapshot | null;
  spyOptions: OptionsFlowSnapshot | null;
  darkPool: DarkPoolSnapshot | null;
  moneyFlow: MoneyFlowSnapshot | null;
  radar: GlobalRadarSnapshot | null;
  calendar: CalendarEvent[];
}

const SUPPORTED_OPTIONS = new Set([
  'SPY',
  'QQQ',
  'IWM',
  'DIA',
  'TLT',
  'HYG',
  'GLD',
  'SLV',
  'USO',
  'NVDA',
  'AAPL',
  'MSFT',
  'TSLA',
  'AMD',
  'META',
  'AMZN',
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

function roundPrice(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function calcConfluence(checks: ScenarioCheck[]): { pct: number; met: number; total: number } {
  const total = checks.length || 1;
  const met = checks.filter((c) => c.met).length;
  // Base strictly on objective proportion of checks met (rounded cleanly)
  const pct = Math.round((met / total) * 100);
  return { pct, met, total };
}

function calcRR(
  entry: number | null,
  stop: number | null,
  target: number | null
): string {
  if (entry === null || stop === null || target === null) return '—';
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  if (risk <= 0.0001) return '—';
  return `1:${(reward / risk).toFixed(1)}`;
}

function getNextHighEvent(calendar: CalendarEvent[], hoursAhead = 24): CalendarEvent | null {
  const now = Date.now();
  const limit = now + hoursAhead * 3600_000;
  return (
    calendar.find((e) => {
      const ts = Date.parse(e.date);
      return e.impact === 'High' && ts >= now && ts <= limit;
    }) ?? null
  );
}

function pickEconomyFxPair(
  best: EconomyRadarProfile,
  worst: EconomyRadarProfile,
  bySymbol: Map<string, MarketQuote>
): {
  pair: string;
  yahooSymbol: string;
  direction: ScenarioDirection;
  decimals: number;
  note: string;
} {
  // Prefer direct liquid G10 pairs with live quotes in /api/markets
  const candidates: Array<{
    codeA: string;
    codeB: string;
    pair: string;
    yahooSymbol: string;
    decimals: number;
  }> = [
    { codeA: 'EUR', codeB: 'USD', pair: 'EUR/USD', yahooSymbol: 'EURUSD=X', decimals: 4 },
    { codeA: 'GBP', codeB: 'USD', pair: 'GBP/USD', yahooSymbol: 'GBPUSD=X', decimals: 4 },
    { codeA: 'USD', codeB: 'JPY', pair: 'USD/JPY', yahooSymbol: 'USDJPY=X', decimals: 2 },
    { codeA: 'USD', codeB: 'CHF', pair: 'USD/CHF', yahooSymbol: 'USDCHF=X', decimals: 4 },
    { codeA: 'USD', codeB: 'CNH', pair: 'USD/CNH', yahooSymbol: 'USDCNH=X', decimals: 4 },
  ].filter((c) => {
    const q = bySymbol.get(c.yahooSymbol);
    return q && q.price > 0;
  });

  const fallback = [
    { codeA: 'EUR', codeB: 'USD', pair: 'EUR/USD', yahooSymbol: 'EURUSD=X', decimals: 4 },
    { codeA: 'USD', codeB: 'JPY', pair: 'USD/JPY', yahooSymbol: 'USDJPY=X', decimals: 2 },
  ];
  const pool = candidates.length > 0 ? candidates : fallback;

  const b = best.currency;
  const w = worst.currency;
  const direct = pool.find(
    (c) => (c.codeA === b && c.codeB === w) || (c.codeA === w && c.codeB === b)
  );
  if (direct) {
    const dir: ScenarioDirection = direct.codeA === b ? 'LARGO' : 'CORTO';
    return {
      pair: direct.pair,
      yahooSymbol: direct.yahooSymbol,
      direction: dir,
      decimals: direct.decimals,
      note: `${best.name} supera a ${worst.name} en solidez macro y postura de tipos`,
    };
  }

  // Fallback to strongest live-quoted pair containing best/worst, else EUR/USD or USD/JPY
  const target = b === 'USD' ? w : b;
  const match = pool.find((c) => c.codeA === target || c.codeB === target) ?? pool[0];
  const favorTarget = target === b;
  const dir: ScenarioDirection =
    match.codeA === target ? (favorTarget ? 'LARGO' : 'CORTO') : favorTarget ? 'CORTO' : 'LARGO';
  return {
    pair: match.pair,
    yahooSymbol: match.yahooSymbol,
    direction: dir,
    decimals: match.decimals,
    note: `${best.name} lidera el radar frente a ${worst.name} (proxy líquido: ${match.pair})`,
  };
}

function buildIntradayScenarios(input: ScenariosInput): TradingScenario[] {
  const { quotes, spyOptions, darkPool, moneyFlow, calendar } = input;
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const vix = bySymbol.get('^VIX');
  const dxy = bySymbol.get('DX-Y.NYB');
  const spyDp = darkPool?.tickers.find((t) => t.symbol === 'SPY') ?? null;
  const next24h = getNextHighEvent(calendar, 24);

  const scenarios: TradingScenario[] = [];

  // 1. SPY Options GEX + FINRA POC anchor setup
  if (spyOptions && spyOptions.spotPrice > 0) {
    const spot = spyOptions.spotPrice;
    const gammaPos = spyOptions.summary.netGexTotalM >= 0;
    const putWall = spyOptions.summary.putWall ?? roundPrice(spot * 0.99, 2);
    const callWall = spyOptions.summary.callWall ?? roundPrice(spot * 1.01, 2);
    const flip = spyOptions.summary.gammaFlip ?? spot;
    const poc = spyDp?.pocPrice ?? null;
    const vixPrice = vix?.price ?? null;
    const dxyDown = (dxy?.changePercent ?? 0) <= 0.1;

    const checks: ScenarioCheck[] = gammaPos
      ? [
          {
            label: 'Régimen Gamma Positiva (amortigua caídas)',
            met: spyOptions.summary.netGexTotalM > 0,
            value: `${formatSigned(spyOptions.summary.netGexTotalM, 0, 'M')}`,
          },
          {
            label: 'Precio dentro de paredes Put–Call',
            met: spot >= putWall && spot <= callWall,
            value: `${putWall} – ${callWall}`,
          },
          {
            label: 'VIX controlado (< 20)',
            met: vixPrice !== null && vixPrice < 20,
            value: vixPrice !== null ? formatNumber(vixPrice, 1) : 'N/D',
          },
          {
            label: 'Dólar sin presión alcista fuerte',
            met: dxyDown,
            value: dxy ? formatSigned(dxy.changePercent, 2, '%') : 'N/D',
          },
          {
            label: 'Sin dato High impact en próximas 24h',
            met: !next24h,
            value: next24h ? `${next24h.country}: ${next24h.title.slice(0, 18)}` : 'Despejado',
          },
        ]
      : [
          {
            label: 'Régimen Gamma Negativa (amplifica rupturas)',
            met: spyOptions.summary.netGexTotalM < 0,
            value: `${formatSigned(spyOptions.summary.netGexTotalM, 0, 'M')}`,
          },
          {
            label: 'Spot bajo Gamma Flip',
            met: spot < flip,
            value: `${formatNumber(spot, 2)} vs ${formatNumber(flip, 1)}`,
          },
          {
            label: 'VIX elevado (>= 18)',
            met: vixPrice !== null && vixPrice >= 18,
            value: vixPrice !== null ? formatNumber(vixPrice, 1) : 'N/D',
          },
          {
            label: 'Short Volume FINRA SPY > 48%',
            met: (spyDp?.shortRatioPct ?? 0) > 48,
            value: spyDp ? `${formatNumber(spyDp.shortRatioPct, 1)}%` : 'N/D',
          },
          {
            label: 'Presión dólar o estrés de sesión',
            met: (dxy?.changePercent ?? 0) > 0,
            value: dxy ? formatSigned(dxy.changePercent, 2, '%') : 'N/D',
          },
        ];

    const c = calcConfluence(checks);
    const direction: ScenarioDirection = gammaPos ? 'RANGO' : 'CORTO';
    const nearCallWall = gammaPos && Math.abs(spot - callWall) < Math.abs(spot - putWall);
    const mid = (putWall + callWall) / 2;

    const inv = gammaPos
      ? nearCallWall
        ? roundPrice(Math.max(callWall, spot) + spot * 0.0045, 2)
        : roundPrice(Math.min(putWall, spot) - spot * 0.0045, 2)
      : roundPrice(flip + spot * 0.0035, 2);

    const t1 = gammaPos
      ? nearCallWall
        ? roundPrice(poc && poc < spot ? poc : Math.min(mid, spot * 0.994), 2)
        : roundPrice(poc && poc > spot ? poc : Math.max(mid, spot * 1.006), 2)
      : roundPrice(Math.min(putWall, spot * 0.992), 2);

    const t2 = gammaPos
      ? nearCallWall
        ? roundPrice(Math.min(putWall, spot * 0.985), 2)
        : roundPrice(Math.max(callWall, spot * 1.012), 2)
      : roundPrice(Math.min(putWall, spot) - spot * 0.008, 2);

    scenarios.push({
      id: 'intradia-spy-gex',
      horizon: 'intradia',
      rank: 1,
      title: gammaPos
        ? nearCallWall
          ? `SPY: Rechazo en Call Wall (${callWall}) de vuelta al rango`
          : `SPY: Reversión alcista entre Put Wall (${putWall}) y Call Wall (${callWall})`
        : 'SPY: Continuación direccional en Gamma Negativa',
      symbol: 'SPY',
      chartSymbol: 'SPY',
      optionsTicker: 'SPY',
      direction,
      setupType: gammaPos ? 'Dealer Mean-Reversion' : 'Breakout Momentum',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(spot, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: gammaPos
        ? nearCallWall
          ? `Cerca de $${formatNumber(callWall, 0)}–$${formatNumber(spot, 1)} (giro bajista hacia POC / media)`
          : `Cerca de $${formatNumber(putWall, 0)}–$${formatNumber(poc ?? spot, 1)} (rechazo al alza desde soporte)`
        : `Pérdida de ${formatNumber(flip, 1)} o rechazo bajo VWAP`,
      invalidation: inv,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(spot, inv, t2),
      thesis: gammaPos
        ? nearCallWall
          ? `Con gamma positiva (${formatSigned(spyOptions.summary.netGexTotalM, 0, 'M')}), los dealers suelen vender subidas al acercarse al Call Wall ($${callWall}), frenando el impulso y favoreciendo retroceso controlado hacia el imán medio.`
          : `Los creadores de mercado tienen gamma positiva (${formatSigned(spyOptions.summary.netGexTotalM, 0, 'M')}), por lo que compran caídas y venden subidas favoreciendo movimientos controlados dentro de ${putWall}–${callWall}.`
        : `La gamma negativa (${formatSigned(spyOptions.summary.netGexTotalM, 0, 'M')}) obliga a los dealers a cubrir a favor del movimiento, acelerando barridos si se pierde el Flip (${formatNumber(flip, 1)}).`,
      catalystRisk: next24h
        ? `Dato alto impacto próximo: ${next24h.country} ${next24h.title}`
        : 'Sin evento macro de alto impacto en las próximas 24h.',
      ifWorks: gammaPos
        ? nearCallWall
          ? `Toma de beneficios controlada desde $${callWall} hacia $${formatNumber(t1, 2)} y $${formatNumber(t2, 2)} sin disparo de pánico.`
          : `VIX suele comprimirse y QQQ/SPY tienden hacia el imán Call Wall (${callWall}).`
        : `VIX repunta y los índices buscan el soporte Put Wall (${putWall}).`,
      ifFails: gammaPos
        ? nearCallWall
          ? `Ruptura con cierre sobre $${formatNumber(inv, 2)} desactiva el freno del Call Wall y fuerza re-cobertura alcista (call squeeze).`
          : `Pérdida firme de $${formatNumber(inv, 2)} cambia el régimen y abre volatilidad bajista rápida.`
        : `Recuperar y sostener $${formatNumber(inv, 2)} desactiva la aceleración y fuerza cierre de cortos.`,
      checks,
      drivers: [
        `P/C Vol: ${formatNumber(spyOptions.summary.pcVolRatio, 2)}`,
        poc ? `POC 1M: $${formatNumber(poc, 2)}` : `Max Pain: $${spyOptions.summary.maxPain ?? '—'}`,
        spyDp ? `FINRA Short: ${formatNumber(spyDp.shortRatioPct, 1)}%` : 'CBOE Live',
      ],
    });
  }

  // 2. Top Intraday Momentum Long (leader stock from Money Flow with high relVolume + CMF > 0)
  const longCandidate: MoneyFlowStock | null = moneyFlow
    ? [...moneyFlow.topAccumulation]
        .filter((s) => s.price > 0 && s.chg1dPct >= 0.1)
        .sort((a, b) => b.relVolume * 2 + b.cmf20 * 10 + b.chg1dPct - (a.relVolume * 2 + a.cmf20 * 10 + a.chg1dPct))[0] ??
      moneyFlow.topAccumulation[0] ??
      null
    : null;

  if (longCandidate) {
    const p = longCandidate.price;
    const stop = roundPrice(p * 0.985, 2);
    const t1 = roundPrice(p * 1.018, 2);
    const t2 = roundPrice(p * 1.032, 2);
    const sector = moneyFlow?.sectors.find((sec) => sec.etf === longCandidate.sectorEtf) ?? null;

    const checks: ScenarioCheck[] = [
      {
        label: 'Acumulación institucional (CMF 20D > 0.08)',
        met: longCandidate.cmf20 >= 0.08,
        value: formatSigned(longCandidate.cmf20, 2),
      },
      {
        label: 'Volumen relativo superior a media (>= 1.15x)',
        met: longCandidate.relVolume >= 1.15,
        value: `${formatNumber(longCandidate.relVolume, 2)}x`,
      },
      {
        label: 'Fuerza relativa positiva frente a SPY (5D)',
        met: longCandidate.rsVsSpy5d > 0,
        value: formatSigned(longCandidate.rsVsSpy5d, 2, '%'),
      },
      {
        label: 'Sector acompañando en positivo (1D)',
        met: (sector?.chg1dPct ?? 0) >= 0,
        value: sector ? `${sector.etf} ${formatSigned(sector.chg1dPct, 2, '%')}` : 'N/D',
      },
      {
        label: 'Amplitud sectorial sana (>= 50% en verde)',
        met: (sector?.breadth1dPct ?? 0) >= 50,
        value: sector ? `${sector.breadth1dPct}%` : 'N/D',
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'intradia-long-leader',
      horizon: 'intradia',
      rank: 2,
      title: `${longCandidate.symbol}: Continuación alcista con volumen y flujo comprador`,
      symbol: longCandidate.symbol,
      chartSymbol: longCandidate.symbol,
      optionsTicker: SUPPORTED_OPTIONS.has(longCandidate.symbol)
        ? longCandidate.symbol
        : SUPPORTED_OPTIONS.has(longCandidate.sectorEtf)
          ? longCandidate.sectorEtf
          : undefined,
      direction: 'LARGO',
      setupType: 'Momentum + CMF',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(p, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: `Retroceso controlado a $${formatNumber(p * 0.994, 2)}–$${formatNumber(p, 2)}`,
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `Entra dinero real en ${longCandidate.symbol} (${longCandidate.sectorEtf} · ${longCandidate.sectorName}) con CMF ${formatSigned(longCandidate.cmf20, 2)} y volumen relativo de ${formatNumber(longCandidate.relVolume, 2)}x sobre su media.`,
      catalystRisk: 'Vigilar si el S&P 500 pierde el VWAP o si cae la amplitud intradía.',
      ifWorks: `Extensión hacia $${formatNumber(t1, 2)} y $${formatNumber(t2, 2)} impulsada por cobertura y momentum.`,
      ifFails: `Pérdida de $${formatNumber(stop, 2)} anula la entrada compradora y sugiere toma de beneficios en ${longCandidate.sectorEtf}.`,
      checks,
      drivers: [
        `1D: ${formatSigned(longCandidate.chg1dPct, 2, '%')}`,
        `CMF 20D: ${formatSigned(longCandidate.cmf20, 2)}`,
        `Vol: ${formatNumber(longCandidate.relVolume, 2)}x`,
      ],
    });
  }

  // 3. Top Intraday Tactical Short (heavy distribution stock from Money Flow)
  const shortCandidate: MoneyFlowStock | null = moneyFlow
    ? [...moneyFlow.topDistribution]
        .filter((s) => s.price > 0 && s.chg1dPct <= 0.1)
        .sort((a, b) => a.cmf20 * 10 - b.relVolume + a.chg1dPct - (b.cmf20 * 10 - a.relVolume + b.chg1dPct))[0] ??
      moneyFlow.topDistribution[0] ??
      null
    : null;

  if (shortCandidate) {
    const p = shortCandidate.price;
    const stop = roundPrice(p * 1.016, 2);
    const t1 = roundPrice(p * 0.982, 2);
    const t2 = roundPrice(p * 0.968, 2);
    const sector = moneyFlow?.sectors.find((sec) => sec.etf === shortCandidate.sectorEtf) ?? null;

    const checks: ScenarioCheck[] = [
      {
        label: 'Distribución clara (CMF 20D <= -0.08)',
        met: shortCandidate.cmf20 <= -0.08,
        value: formatSigned(shortCandidate.cmf20, 2),
      },
      {
        label: 'Debilidad frente a SPY (RS 5D < 0)',
        met: shortCandidate.rsVsSpy5d < 0,
        value: formatSigned(shortCandidate.rsVsSpy5d, 2, '%'),
      },
      {
        label: 'Volumen activo confirmando presión (>= 1.0x)',
        met: shortCandidate.relVolume >= 1.0,
        value: `${formatNumber(shortCandidate.relVolume, 2)}x`,
      },
      {
        label: 'Sector débil o en salida (1D <= 0%)',
        met: (sector?.chg1dPct ?? 0) <= 0,
        value: sector ? `${sector.etf} ${formatSigned(sector.chg1dPct, 2, '%')}` : 'N/D',
      },
      {
        label: 'Vendedor activo en sesión (1D < 0)',
        met: shortCandidate.chg1dPct < 0,
        value: formatSigned(shortCandidate.chg1dPct, 2, '%'),
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'intradia-short-dist',
      horizon: 'intradia',
      rank: 3,
      title: `${shortCandidate.symbol}: Rechazo bajista por salida institucional`,
      symbol: shortCandidate.symbol,
      chartSymbol: shortCandidate.symbol,
      optionsTicker: SUPPORTED_OPTIONS.has(shortCandidate.symbol)
        ? shortCandidate.symbol
        : SUPPORTED_OPTIONS.has(shortCandidate.sectorEtf)
          ? shortCandidate.sectorEtf
          : undefined,
      direction: 'CORTO',
      setupType: 'Distribución + Debilidad',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(p, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: `Rebote fallido en $${formatNumber(p, 2)}–$${formatNumber(p * 1.007, 2)}`,
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `${shortCandidate.symbol} (${shortCandidate.sectorEtf} · ${shortCandidate.sectorName}) lidera la distribución institucional con CMF ${formatSigned(shortCandidate.cmf20, 2)} y debilidad relativa frente al índice.`,
      catalystRisk: 'Un rebote brusco del SPY o cierre de cortos puede provocar squeezes rápidos.',
      ifWorks: `Presión vendedora hacia $${formatNumber(t1, 2)} y $${formatNumber(t2, 2)}.`,
      ifFails: `Superar $${formatNumber(stop, 2)} con volumen invalida el corto táctico.`,
      checks,
      drivers: [
        `1D: ${formatSigned(shortCandidate.chg1dPct, 2, '%')}`,
        `CMF 20D: ${formatSigned(shortCandidate.cmf20, 2)}`,
        `RS 5D: ${formatSigned(shortCandidate.rsVsSpy5d, 2, '%')}`,
      ],
    });
  }

  return scenarios
    .sort((a, b) => b.confluencePct - a.confluencePct || b.checksMet - a.checksMet)
    .slice(0, 3)
    .map((s, idx) => ({ ...s, rank: (idx + 1) as 1 | 2 | 3 }));
}

function buildWeeklyScenarios(input: ScenariosInput): TradingScenario[] {
  const { quotes, liquidity, moneyFlow, darkPool, calendar } = input;
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const scenarios: TradingScenario[] = [];
  const nextWeekHigh = getNextHighEvent(calendar, 24 * 6);

  const sorted5d = moneyFlow?.sectors
    ? [...moneyFlow.sectors].sort((a, b) => b.rsVsSpy5d - a.rsVsSpy5d)
    : [];
  const topSector: MoneyFlowSector | null = sorted5d[0] ?? null;
  const botSector: MoneyFlowSector | null = sorted5d.length > 1 ? sorted5d[sorted5d.length - 1] : null;

  // 1. Weekly Sector Leader Breakout / Continuation
  if (topSector) {
    const p = topSector.price;
    const stop = roundPrice(p * 0.968, 2);
    const t1 = roundPrice(p * 1.035, 2);
    const t2 = roundPrice(p * 1.06, 2);
    const dpRow = darkPool?.tickers.find((t) => t.symbol === topSector.etf) ?? null;

    const checks: ScenarioCheck[] = [
      {
        label: 'Fuerza relativa 5D positiva vs SPY',
        met: topSector.rsVsSpy5d > 0.3,
        value: formatSigned(topSector.rsVsSpy5d, 2, '%'),
      },
      {
        label: 'Cuadrante RRG Liderando o Mejorando',
        met: topSector.quadrant === 'Liderando' || topSector.quadrant === 'Mejorando',
        value: topSector.quadrant,
      },
      {
        label: 'Acumulación real CMF 20D > 0',
        met: topSector.cmf20 > 0,
        value: formatSigned(topSector.cmf20, 2),
      },
      {
        label: 'Amplitud interna 5D >= 55%',
        met: topSector.breadth5dPct >= 55,
        value: `${topSector.breadth5dPct}%`,
      },
      {
        label: 'Amplitud general de mercado sana (>= 50%)',
        met: (moneyFlow?.broadBreadth5dPct ?? 0) >= 50,
        value: moneyFlow ? `${moneyFlow.broadBreadth5dPct}%` : 'N/D',
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'semanal-sector-lider',
      horizon: 'semanal',
      rank: 1,
      title: `${topSector.etf} (${topSector.name}): Continuación semanal del sector líder`,
      symbol: topSector.etf,
      chartSymbol: topSector.etf,
      optionsTicker: SUPPORTED_OPTIONS.has(topSector.etf) ? topSector.etf : undefined,
      direction: 'LARGO',
      setupType: 'Rotación Sectorial 5D',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(p, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: `Soporte semanal $${formatNumber(p * 0.985, 2)}–$${formatNumber(p, 2)}`,
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `El capital rotó esta semana hacia ${topSector.name} (${formatSigned(topSector.rsVsSpy5d, 2, '%')} vs SPY) con amplitud interna del ${topSector.breadth5dPct}%. Mejor vehículo directo o vía su líder ${topSector.topGainer?.symbol ?? topSector.stocks[0]?.symbol ?? topSector.etf}.`,
      catalystRisk: nextWeekHigh
        ? `Vigilar ${nextWeekHigh.country}: ${nextWeekHigh.title}.`
        : 'Confirmar que la liquidez semanal no gire a drenaje.',
      ifWorks: `Avance hacia $${formatNumber(t1, 2)} y $${formatNumber(t2, 2)} mientras retenga su liderazgo relativo.`,
      ifFails: `Perder $${formatNumber(stop, 2)} señalaría rotación hacia sectores rezagados o toma de riesgo defensiva.`,
      checks,
      drivers: [
        `RS 5D: ${formatSigned(topSector.rsVsSpy5d, 2, '%')}`,
        `Amplitud 5D: ${topSector.breadth5dPct}%`,
        dpRow ? `Short FINRA: ${formatNumber(dpRow.shortRatioPct, 1)}%` : `CMF: ${formatSigned(topSector.cmf20, 2)}`,
      ],
    });
  }

  // 2. Weekly Market-Neutral Pair Trade (Strongest 5D vs Weakest 5D)
  if (topSector && botSector && topSector.etf !== botSector.etf) {
    const spread5d = topSector.rsVsSpy5d - botSector.rsVsSpy5d;
    const cmfSpread = topSector.cmf20 - botSector.cmf20;
    const checks: ScenarioCheck[] = [
      {
        label: 'Spread relativo semanal amplio (>= 1.5%)',
        met: spread5d >= 1.5,
        value: formatSigned(spread5d, 2, '%'),
      },
      {
        label: 'Diferencial de CMF favorable al largo',
        met: cmfSpread > 0.05,
        value: formatSigned(cmfSpread, 2),
      },
      {
        label: 'Líder con mejor amplitud 5D que rezagado',
        met: topSector.breadth5dPct > botSector.breadth5dPct,
        value: `${topSector.breadth5dPct}% vs ${botSector.breadth5dPct}%`,
      },
      {
        label: 'Líder en mejor cuadrante RRG',
        met: topSector.quadrant === 'Liderando' || botSector.quadrant === 'Rezagado',
        value: `${topSector.quadrant} vs ${botSector.quadrant}`,
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'semanal-par-rotacion',
      horizon: 'semanal',
      rank: 2,
      title: `Par Largo ${topSector.etf} / Corto ${botSector.etf}`,
      symbol: `${topSector.etf}/${botSector.etf}`,
      chartSymbol: topSector.etf,
      secondarySymbol: botSector.etf,
      optionsTicker: SUPPORTED_OPTIONS.has(topSector.etf) ? topSector.etf : undefined,
      direction: 'PAR',
      setupType: 'Market-Neutral Spread',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(topSector.price, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: `Spread actual ${formatSigned(spread5d, 2, '%')} (neutral a beta del S&P 500)`,
      invalidation: null,
      target1: null,
      target2: null,
      rrRatio: '1:2.0 est.',
      thesis: `Reduce la exposición a noticias generales del índice apostando a que el flujo institucional siga premiando a ${topSector.name} (${topSector.etf}) frente a la salida en ${botSector.name} (${botSector.etf}).`,
      catalystRisk: 'Un rebote técnico violento del sector más castigado (short-covering) cerraría el spread.',
      ifWorks: `Gana dinero tanto si la bolsa sube como si cae, siempre que ${topSector.etf} lo haga mejor que ${botSector.etf}.`,
      ifFails: `Cerrar el par si ${botSector.etf} recupera fuerza relativa sobre ${topSector.etf} durante 2 sesiones seguidas.`,
      checks,
      drivers: [
        `Spread 5D: ${formatSigned(spread5d, 2, '%')}`,
        `Dif. CMF: ${formatSigned(cmfSpread, 2)}`,
        `Amplitud: ${topSector.breadth5dPct}% / ${botSector.breadth5dPct}%`,
      ],
    });
  }

  // 3. Weekly Macro / Liquidity Play (Gold, TLT or BTC depending on real 1w net liquidity + DXY + US10Y)
  const net1w = liquidity?.summary.netLiquidityChg1w ?? 0;
  const dxy = bySymbol.get('DX-Y.NYB');
  const gold = bySymbol.get('GC=F');
  const tlt = bySymbol.get('TLT');
  const btc = bySymbol.get('BTC-USD');
  const us10y = bySymbol.get('^TNX');

  const liquidityExpanding = net1w >= 0;
  const yieldsFalling = (us10y?.change ?? 0) <= 0;
  const dxyWeak = (dxy?.changePercent ?? 0) <= 0.1;

  // Choose cleanest real macro instrument
  const macroPick = liquidityExpanding && dxyWeak && btc && btc.price > 0
    ? { quote: btc, label: 'BTC-USD', chart: 'BTC-USD', opt: undefined, dir: 'LARGO' as ScenarioDirection, name: 'Liquidez global expansiva' }
    : yieldsFalling && tlt && tlt.price > 0
      ? { quote: tlt, label: 'TLT', chart: 'TLT', opt: 'TLT', dir: 'LARGO' as ScenarioDirection, name: 'Alivio en tipos largos' }
      : gold && gold.price > 0
        ? { quote: gold, label: 'GC=F (Oro)', chart: 'GC=F', opt: 'GLD', dir: (dxyWeak ? 'LARGO' : 'RANGO') as ScenarioDirection, name: 'Cobertura macro en oro' }
        : null;

  if (macroPick && macroPick.quote.price > 0) {
    const q = macroPick.quote;
    const p = q.price;
    const pctBand = q.symbol === 'BTC-USD' ? 0.05 : q.symbol === 'TLT' ? 0.025 : 0.028;
    const stop = roundPrice(p * (1 - pctBand), q.decimals);
    const t1 = roundPrice(p * (1 + pctBand * 1.4), q.decimals);
    const t2 = roundPrice(p * (1 + pctBand * 2.2), q.decimals);

    const checks: ScenarioCheck[] = [
      {
        label: 'Liquidez neta semanal Fed favorable (>= 0)',
        met: liquidityExpanding,
        value: liquidity ? formatBillions(net1w, true) : 'N/D',
      },
      {
        label: 'Dólar DXY sin repunte agresivo',
        met: dxyWeak,
        value: dxy ? formatSigned(dxy.changePercent, 2, '%') : 'N/D',
      },
      {
        label: 'Rendimiento US10Y acompañando a la baja',
        met: yieldsFalling,
        value: us10y ? `${formatNumber(us10y.price, 2)}% (${formatSigned(us10y.change * 100, 1)} pb)` : 'N/D',
      },
      {
        label: 'Crédito HY OAS sin estrés (< 3.8%)',
        met: (liquidity?.summary.hyOas ?? 9) < 3.8,
        value: liquidity?.summary.hyOas != null ? `${formatNumber(liquidity.summary.hyOas, 2)}%` : 'N/D',
      },
      {
        label: 'Tendencia de sesión confirmando',
        met: q.changePercent >= 0,
        value: formatSigned(q.changePercent, 2, '%'),
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'semanal-macro-liquidez',
      horizon: 'semanal',
      rank: 3,
      title: `${macroPick.label}: ${macroPick.name}`,
      symbol: macroPick.label,
      chartSymbol: macroPick.chart,
      optionsTicker: macroPick.opt,
      direction: macroPick.dir,
      setupType: 'Macro / Liquidez Fed',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(p, q.decimals),
      priceDecimals: q.decimals,
      priceUnit: '$',
      entryZone: `Acumular en retrocesos sobre $${formatNumber(p * (1 - pctBand * 0.4), q.decimals)}`,
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `Basado en fontanería semanal (Liquidez Neta 1s ${liquidity ? formatBillions(net1w, true) : 'N/D'}), evolución del DXY y curva de tipos USA.`,
      catalystRisk: nextWeekHigh
        ? `Riesgo directo en ${nextWeekHigh.country}: ${nextWeekHigh.title}.`
        : 'Vigilar subastas del Tesoro y variaciones bruscas del TGA.',
      ifWorks: `Empuje hacia $${formatNumber(t1, q.decimals)} y $${formatNumber(t2, q.decimals)} si se mantiene el alivio en dólar/tipos.`,
      ifFails: `Un repunte fuerte del US10Y o drenaje en TGA presiona el precio hacia $${formatNumber(stop, q.decimals)}.`,
      checks,
      drivers: [
        liquidity ? `Liq 1s: ${formatBillions(net1w, true)}` : 'Liq N/D',
        us10y ? `US10Y: ${formatNumber(us10y.price, 2)}%` : 'US10Y N/D',
        dxy ? `DXY: ${formatSigned(dxy.changePercent, 2, '%')}` : 'DXY N/D',
      ],
    });
  }

  return scenarios
    .sort((a, b) => b.confluencePct - a.confluencePct || b.checksMet - a.checksMet)
    .slice(0, 3)
    .map((s, idx) => ({ ...s, rank: (idx + 1) as 1 | 2 | 3 }));
}

function buildSwingScenarios(input: ScenariosInput): TradingScenario[] {
  const { quotes, liquidity, moneyFlow, radar } = input;
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const scenarios: TradingScenario[] = [];

  // 1. Structural 20D Leader Swing (Sector ETF or Leading Stock)
  const sorted20d = moneyFlow?.sectors
    ? [...moneyFlow.sectors].sort((a, b) => b.rsVsSpy20d * 1.2 + b.cmf20 * 18 - (a.rsVsSpy20d * 1.2 + a.cmf20 * 18))
    : [];
  const lead20 = sorted20d[0] ?? null;

  if (lead20) {
    const p = lead20.price;
    const stop = roundPrice(p * 0.94, 2);
    const t1 = roundPrice(p * 1.07, 2);
    const t2 = roundPrice(p * 1.12, 2);

    const checks: ScenarioCheck[] = [
      {
        label: 'Fuerza relativa 20D positiva vs SPY',
        met: lead20.rsVsSpy20d > 0.5,
        value: formatSigned(lead20.rsVsSpy20d, 2, '%'),
      },
      {
        label: 'CMF 20D sólido (flujo comprador sostenido)',
        met: lead20.cmf20 >= 0.05,
        value: formatSigned(lead20.cmf20, 2),
      },
      {
        label: 'Amplitud 20D >= 55% de sus líderes',
        met: lead20.breadth20dPct >= 55,
        value: `${lead20.breadth20dPct}%`,
      },
      {
        label: 'Cuadrante Liderando en el RRG',
        met: lead20.quadrant === 'Liderando',
        value: lead20.quadrant,
      },
      {
        label: 'Amplitud global 20D apoyando (>= 50%)',
        met: (moneyFlow?.broadBreadth20dPct ?? 0) >= 50,
        value: moneyFlow ? `${moneyFlow.broadBreadth20dPct}%` : 'N/D',
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'swing-lider-20d',
      horizon: 'swing',
      rank: 1,
      title: `${lead20.etf} (${lead20.name}): Tendencia swing de acumulación`,
      symbol: lead20.etf,
      chartSymbol: lead20.etf,
      optionsTicker: SUPPORTED_OPTIONS.has(lead20.etf) ? lead20.etf : undefined,
      direction: 'LARGO',
      setupType: 'Tendencia Institucional 20D',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: roundPrice(p, 2),
      priceDecimals: 2,
      priceUnit: '$',
      entryZone: `Escalado en apoyos $${formatNumber(p * 0.975, 2)}–$${formatNumber(p, 2)}`,
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `Mejor combinación de fuerza relativa 20D (${formatSigned(lead20.rsVsSpy20d, 2, '%')}), CMF (${formatSigned(lead20.cmf20, 2)}) y amplitud interna (${lead20.breadth20dPct}%) entre los 11 sectores SPDR.`,
      catalystRisk: 'Pérdida prolongada de amplitud por debajo del 40% o choque de tipos reales.',
      ifWorks: `Extensión swing de 2–6 semanas hacia $${formatNumber(t1, 2)}–$${formatNumber(t2, 2)}.`,
      ifFails: `Cierre semanal bajo $${formatNumber(stop, 2)} confirma pérdida de liderazgo estructural.`,
      checks,
      drivers: [
        `RS 20D: ${formatSigned(lead20.rsVsSpy20d, 2, '%')}`,
        `CMF: ${formatSigned(lead20.cmf20, 2)}`,
        `Amplitud 20D: ${lead20.breadth20dPct}%`,
      ],
    });
  }

  // 2. Swing Global Macro / Policy Divergence from 10-Economy Radar
  if (radar?.economies && radar.economies.length >= 4) {
    const avgObj = (o: Record<string, number>) => {
      const vals = Object.values(o);
      return vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0;
    };
    const withTotals = radar.economies.map((ec) => {
      const macroAvg = avgObj(ec.macroScores);
      const policyAvg = avgObj(ec.policyScores);
      return { ec, macroAvg, policyAvg, total: macroAvg + policyAvg };
    });
    withTotals.sort((a, b) => b.total - a.total);
    const bestW = withTotals[0];
    const worstW = withTotals[withTotals.length - 1];
    const best = bestW.ec;
    const worst = worstW.ec;
    const fx = pickEconomyFxPair(best, worst, bySymbol);
    const fxQuote = bySymbol.get(fx.yahooSymbol);
    const p = fxQuote?.price && fxQuote.price > 0 ? fxQuote.price : null;
    const isLong = fx.direction === 'LARGO';
    const stop = p ? roundPrice(isLong ? p * 0.978 : p * 1.022, fx.decimals) : null;
    const t1 = p ? roundPrice(isLong ? p * 1.025 : p * 0.975, fx.decimals) : null;
    const t2 = p ? roundPrice(isLong ? p * 1.048 : p * 0.952, fx.decimals) : null;

    const scoreGap = bestW.total - worstW.total;
    const rateDiff =
      best.raw.policyRate !== null && worst.raw.policyRate !== null
        ? best.raw.policyRate - worst.raw.policyRate
        : null;

    const checks: ScenarioCheck[] = [
      {
        label: 'Divergencia clara en Radar (macro + política)',
        met: scoreGap >= 16,
        value: `${scoreGap} pts`,
      },
      {
        label: 'Diferencial de tipos oficiales a favor',
        met: rateDiff !== null && rateDiff >= 0.25,
        value: rateDiff !== null ? formatSigned(rateDiff, 2, '%') : 'N/D',
      },
      {
        label: 'Economía fuerte con crecimiento positivo',
        met: (best.raw.gdpGrowth ?? 0) > 0,
        value: best.raw.gdpGrowth !== null ? `${formatNumber(best.raw.gdpGrowth, 1)}% PIB` : 'N/D',
      },
      {
        label: 'Tendencia de bolsa 6M apoyando divergencia',
        met:
          best.raw.equityReturn6m !== null &&
          worst.raw.equityReturn6m !== null &&
          best.raw.equityReturn6m >= worst.raw.equityReturn6m,
        value: `${best.code} ${formatSigned(best.raw.equityReturn6m ?? 0, 1, '%')} vs ${worst.code} ${formatSigned(worst.raw.equityReturn6m ?? 0, 1, '%')}`,
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'swing-radar-fx',
      horizon: 'swing',
      rank: 2,
      title: `${fx.pair}: Divergencia macro ${best.name} vs ${worst.name}`,
      symbol: fx.pair,
      chartSymbol: fx.yahooSymbol,
      direction: fx.direction,
      setupType: 'Macro Carry / Radar G10',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: p ? roundPrice(p, fx.decimals) : null,
      priceDecimals: fx.decimals,
      priceUnit: '',
      entryZone: p ? `Zona actual ${formatNumber(p, fx.decimals)} (horizonte 3–8 semanas)` : 'Seguir nivel diario',
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: `${best.name} suma ${bestW.total} pts combinados (macro ${bestW.macroAvg} + política ${bestW.policyAvg}) frente a ${worst.name} (${worstW.total} pts). ${fx.note}.`,
      catalystRisk: `Decisiones sorpresa de tipos entre ${best.currency} y ${worst.currency} o intervención cambiaria.`,
      ifWorks: `Flujo de capital y carry trade tienden a mover ${fx.pair} hacia ${t1 ? formatNumber(t1, fx.decimals) : 'el objetivo'}.`,
      ifFails: `Un giro dovish inesperado en ${best.name} o mejora macro en ${worst.name} cierra la ventaja del par.`,
      checks,
      drivers: [
        `Dif. Radar: +${scoreGap} pts`,
        rateDiff !== null ? `Dif. tipos: ${formatSigned(rateDiff, 2, '%')}` : `${best.code}/${worst.code}`,
        `${best.code}: Macro ${bestW.macroAvg}`,
      ],
    });
  }

  // 3. Swing Liquidity Cycle Trade (4w Net Liq + HY OAS + NFCI + Yield Curve)
  if (liquidity) {
    const net4w = liquidity.summary.netLiquidityChg4w;
    const hyOas = liquidity.summary.hyOas;
    const nfci = liquidity.summary.nfci;
    const curve = liquidity.summary.t10y2y;
    const riskFriendly = net4w >= 0 && (hyOas === null || hyOas < 3.8) && (nfci === null || nfci <= 0);

    const pickSym = riskFriendly ? '^NDX' : 'GC=F';
    const pickLabel = riskFriendly ? 'QQQ / NDX' : 'Oro (GC=F)';
    const q = bySymbol.get(pickSym);
    const p = q?.price && q.price > 0 ? q.price : null;
    const band = riskFriendly ? 0.055 : 0.045;
    const stop = p ? roundPrice(p * (1 - band), q?.decimals ?? 2) : null;
    const t1 = p ? roundPrice(p * (1 + band * 1.4), q?.decimals ?? 2) : null;
    const t2 = p ? roundPrice(p * (1 + band * 2.3), q?.decimals ?? 2) : null;

    const checks: ScenarioCheck[] = [
      {
        label: riskFriendly ? 'Liquidez Neta Fed 4s expansiva' : 'Liquidez Neta Fed 4s contractiva / defensiva',
        met: riskFriendly ? net4w >= 0 : net4w < 0,
        value: formatBillions(net4w, true),
      },
      {
        label: riskFriendly ? 'Spread crédito HY OAS sano (< 3.8%)' : 'Estrés o cautela en crédito HY',
        met: hyOas !== null && (riskFriendly ? hyOas < 3.8 : hyOas >= 3.8),
        value: hyOas !== null ? `${formatNumber(hyOas, 2)}%` : 'N/D',
      },
      {
        label: riskFriendly ? 'Condiciones financieras holgadas (NFCI <= 0)' : 'Condiciones tensándose (NFCI > 0)',
        met: nfci !== null && (riskFriendly ? nfci <= 0 : nfci > 0),
        value: nfci !== null ? formatSigned(nfci, 2) : 'N/D',
      },
      {
        label: 'Curva 10A−2A sin inversión profunda',
        met: curve !== null && curve >= 0,
        value: curve !== null ? formatSigned(curve, 2, '%') : 'N/D',
      },
    ];
    const c = calcConfluence(checks);

    scenarios.push({
      id: 'swing-ciclo-liquidez',
      horizon: 'swing',
      rank: 3,
      title: riskFriendly
        ? 'NDX / QQQ: Ciclo de liquidez 4s favorable a crecimiento'
        : 'Oro (GC=F): Cobertura swing ante contracción de liquidez',
      symbol: pickLabel,
      chartSymbol: pickSym,
      optionsTicker: riskFriendly ? 'QQQ' : 'GLD',
      direction: 'LARGO',
      setupType: 'Ciclo de Liquidez 4S',
      confluencePct: c.pct,
      checksMet: c.met,
      checksTotal: c.total,
      currentPrice: p ? roundPrice(p, q?.decimals ?? 2) : null,
      priceDecimals: q?.decimals ?? 2,
      priceUnit: riskFriendly ? '' : '$',
      entryZone: p ? `Compras escalonadas cerca de ${formatNumber(p * 0.98, q?.decimals ?? 2)}–${formatNumber(p, q?.decimals ?? 2)}` : 'Zona de soporte 20D',
      invalidation: stop,
      target1: t1,
      target2: t2,
      rrRatio: calcRR(p, stop, t2),
      thesis: riskFriendly
        ? `La liquidez neta de 4 semanas (${formatBillions(net4w, true)}), crédito HY controlado (${hyOas !== null ? formatNumber(hyOas, 2) : 'N/D'}%) y NFCI holgado sostienen el viento de cola para crecimiento y tecnología.`
        : `La combinación de drenaje en liquidez neta (${formatBillions(net4w, true)}) o cautela financiera favorece proteger cartera en oro y activos reales frente a beta alta.`,
      catalystRisk: 'Un cambio brusco en subastas del Tesoro (TGA) o repunte rápido de los spreads HY OAS.',
      ifWorks: `Tendencia sostenida hacia ${t1 ? formatNumber(t1, q?.decimals ?? 2) : 'máximos recientes'} en las próximas semanas.`,
      ifFails: `Pérdida de ${stop ? formatNumber(stop, q?.decimals ?? 2) : 'soporte clave'} junto con ampliación de HY OAS obliga a reducir tamaño.`,
      checks,
      drivers: [
        `Liq 4s: ${formatBillions(net4w, true)}`,
        hyOas !== null ? `HY: ${formatNumber(hyOas, 2)}%` : 'HY N/D',
        nfci !== null ? `NFCI: ${formatSigned(nfci, 2)}` : 'NFCI N/D',
      ],
    });
  }

  return scenarios
    .sort((a, b) => b.confluencePct - a.confluencePct || b.checksMet - a.checksMet)
    .slice(0, 3)
    .map((s, idx) => ({ ...s, rank: (idx + 1) as 1 | 2 | 3 }));
}

export function buildAllScenarios(input: ScenariosInput): {
  intradia: TradingScenario[];
  semanal: TradingScenario[];
  swing: TradingScenario[];
} {
  return {
    intradia: buildIntradayScenarios(input),
    semanal: buildWeeklyScenarios(input),
    swing: buildSwingScenarios(input),
  };
}
