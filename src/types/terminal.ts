export type AssetCategory =
  | 'indices'
  | 'volatilidad'
  | 'tipos'
  | 'credito'
  | 'divisas'
  | 'materias'
  | 'cripto';

export interface MarketQuote {
  symbol: string;
  label: string;
  shortName: string;
  category: AssetCategory;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh?: number;
  dayLow?: number;
  currency?: string;
  unit?: string;
  sparkline: number[];
  updatedAt: number;
  decimals: number;
  source: string;
  error?: string;
}

export interface ChartCandle {
  time: number;
  label: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20?: number | null;
  sma50?: number | null;
  sma200?: number | null;
}

export interface ChartResponse {
  symbol: string;
  name: string;
  range: string;
  interval: string;
  currency?: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  candles: ChartCandle[];
  updatedAt: number;
}

export interface FredPoint {
  date: string;
  value: number;
}

export interface LiquiditySeriesPoint {
  date: string;
  netLiquidity: number; // Billions USD
  walcl: number; // Billions USD
  tga: number; // Billions USD
  rrp: number; // Billions USD
  spx?: number | null;
}

export interface YieldCurvePoint {
  tenor: string;
  months: number;
  current: number;
  prev1m: number | null;
  prev3m: number | null;
  prev1y: number | null;
}

export interface LiquidityFlowPoint {
  date: string;
  deltaNet: number; // Billions weekly change
  deltaWalcl: number; // Billions weekly change (+ adds liquidity)
  tgaImpact: number; // -delta TGA (+ adds liquidity when TGA falls)
  rrpImpact: number; // -delta RRP (+ adds liquidity when RRP falls)
}

export interface LiquidityAlertItem {
  id: string;
  metric: 'netLiquidity' | 'tga' | 'rrp' | 'walcl' | 'sofrSpread' | 'hyOas';
  label: string;
  severity: 'critical' | 'warning' | 'info';
  direction: 'inyeccion' | 'drenaje' | 'tension';
  valueFormatted: string;
  changeFormatted: string;
  zScore: number | null;
  message: string;
  date: string;
}

export interface LiquiditySnapshot {
  updatedAt: number;
  summary: {
    netLiquidity: number; // Billions
    netLiquidityChg1w: number;
    netLiquidityChg4w: number;
    walcl: number; // Billions
    walclChg1w: number;
    walclChg4w: number;
    tga: number; // Billions (from daily Treasury or FRED)
    tgaDate: string;
    tgaChg1w: number;
    tgaChg4w: number;
    rrp: number; // Billions
    rrpChg1w: number;
    rrpChg4w: number;
    sofr: number | null;
    effr: number | null;
    iorb: number | null;
    sofrIorbSpreadBps: number | null;
    hyOas: number | null;
    hyOasChg1m: number | null;
    t10y2y: number | null;
    t10y3m: number | null;
    t10yie: number | null;
    dfii10: number | null;
    nfci: number | null;
    m2: number | null;
    m2YoY: number | null;
  };
  zScores: {
    netLiquidity1w: number | null;
    walcl1w: number | null;
    tga1w: number | null;
    rrp1w: number | null;
  };
  netLiquidityHistory: LiquiditySeriesPoint[];
  weeklyFlows: LiquidityFlowPoint[];
  fundingHistory: Array<{
    date: string;
    sofr: number | null;
    effr: number | null;
    iorb: number | null;
  }>;
  creditHistory: Array<{
    date: string;
    hyOas: number | null;
    nfci: number | null;
    dfii10: number | null;
    t10yie: number | null;
  }>;
  yieldCurve: YieldCurvePoint[];
  alerts: LiquidityAlertItem[];
  errors: string[];
}

export interface StrikeExposure {
  strike: number;
  callGex: number; // $M per 1% move
  putGex: number; // $M per 1% move (negative)
  netGex: number; // $M per 1% move
  cumGex: number; // Cumulative Net GEX across strikes
  callOi: number;
  putOi: number;
  callVol: number;
  putVol: number;
  avgCallIv: number | null;
  avgPutIv: number | null;
}

export interface GexMatrixCell {
  netGex: number;
  callGex: number;
  putGex: number;
  callOi: number;
  putOi: number;
}

export interface GexMatrixRow {
  strike: number;
  distancePct: number;
  totalNetGex: number;
  cells: Record<string, GexMatrixCell>;
}

export interface GexMatrix {
  expirations: Array<{ expiration: string; dte: number; netGex: number }>;
  rows: GexMatrixRow[];
  maxAbsCellGex: number;
}

export interface DealerHedgingLevel {
  strike: number;
  role: 'Call Wall' | 'Put Wall' | 'Gamma Flip' | 'Imán Gamma +' | 'Acelerador Gamma −';
  netGex: number;
  callGex: number;
  putGex: number;
  distanceUsd: number;
  distancePct: number;
  hedgingBehavior: string;
  polarity: 'positive' | 'negative' | 'flip';
}

export interface ExpirationSummary {
  expiration: string;
  dte: number;
  callVol: number;
  putVol: number;
  callOi: number;
  putOi: number;
  pcVolRatio: number;
  atmIv: number | null;
  netGex: number;
}

export interface UnusualContract {
  contractSymbol: string;
  type: 'CALL' | 'PUT';
  strike: number;
  expiration: string;
  dte: number;
  volume: number;
  openInterest: number;
  volOiRatio: number;
  lastPrice: number;
  bid: number;
  ask: number;
  iv: number;
  delta: number;
  gamma: number;
  premiumUsd: number; // volume * lastPrice * 100
  moneynessPct: number;
}

export interface OptionsFlowSnapshot {
  symbol: string;
  resolvedSymbol: string;
  spotPrice: number;
  previousClose: number;
  changePercent: number;
  iv30: number | null;
  selectedExpiration: string; // 'ALL' or 'YYYY-MM-DD'
  availableExpirations: string[];
  updatedAt: number;
  source: string;
  summary: {
    netGexTotalM: number; // $ Millions per 1% move
    totalCallGexM: number;
    totalPutGexM: number;
    gammaFlip: number | null;
    callWall: number | null;
    putWall: number | null;
    maxPain: number | null;
    totalCallVol: number;
    totalPutVol: number;
    totalCallOi: number;
    totalPutOi: number;
    pcVolRatio: number;
    pcOiRatio: number;
    callPremiumM: number;
    putPremiumM: number;
    regime: 'Gamma Positiva' | 'Gamma Negativa' | 'Neutral';
  };
  strikes: StrikeExposure[];
  expirations: ExpirationSummary[];
  gexMatrix: GexMatrix;
  hedgingLevels: DealerHedgingLevel[];
  unusualContracts: UnusualContract[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  country: string;
  date: string; // ISO string
  impact: 'High' | 'Medium' | 'Low' | 'Holiday';
  forecast: string;
  previous: string;
  actual?: string;
}

export interface AssetReaction {
  asset: string;
  direction: 'up' | 'down' | 'mixed';
  ifOpposite: 'up' | 'down' | 'mixed';
  whatHappens: string;
}

export interface NewsImpact {
  affectedAssets: string[];
  bias: 'Alcista riesgo' | 'Bajista riesgo' | 'Alcista USD / Tipos' | 'Presión tasas' | 'Mixto';
  meaning: string;
  upImpact: string;
  downImpact: string;
  assetReactions?: AssetReaction[];
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  category: 'Bancos Centrales' | 'Macro' | 'Política' | 'Mercados';
  link: string;
  pubDate: string;
  timestamp: number;
  summary: string;
  impact: NewsImpact;
}

export interface WatchlistAlert {
  id: string;
  symbol: string;
  condition: 'above' | 'below';
  targetPrice: number;
  note: string;
  createdAt: number;
  triggeredAt?: number | null;
}

export interface ThesisNote {
  id: string;
  symbol: string;
  horizon: 'Intradía' | 'Semanal' | 'Swing';
  bias: 'Alcista' | 'Bajista' | 'Neutral';
  title: string;
  body: string;
  keyLevels: string;
  updatedAt: number;
}

export interface DarkPoolTickerRow {
  symbol: string;
  label: string;
  date: string;
  shortVolume: number;
  shortExemptVolume: number;
  totalVolume: number;
  shortRatioPct: number;
  prevShortRatioPct: number | null;
  shortRatioDeltaPct: number | null;
  avg5dShortRatioPct: number;
  history: Array<{ date: string; shortRatioPct: number; shortVolume: number; totalVolume: number }>;
  pocPrice: number | null; // Point of Control from 1M hourly volume profile
  keyVolumeNodes: Array<{ price: number; volumeSharePct: number; distancePct: number }>;
  spotPrice: number | null;
}

export interface DarkPoolSnapshot {
  updatedAt: number;
  latestDate: string;
  datesFetched: string[];
  source: string;
  tickers: DarkPoolTickerRow[];
}

export interface SectorOptionsFlowRow {
  symbol: string;
  sector: string;
  group: 'Cíclico' | 'Defensivo';
  spotPrice: number;
  changePercent: number;
  iv30: number | null;
  callPremiumM: number;
  putPremiumM: number;
  netFlowM: number;
  flowSkewPct: number; // -100 (100% put) to +100 (100% call)
  pcVolRatio: number;
  netGexM: number;
  callWall: number | null;
  putWall: number | null;
}

export interface SectorFlowSnapshot {
  updatedAt: number;
  source: string;
  cyclicalNetFlowM: number;
  defensiveNetFlowM: number;
  rotationBias: 'Rotación a Cíclicos' | 'Rotación a Defensivos' | 'Equilibrado';
  sectors: SectorOptionsFlowRow[];
}

export type RadarEconomyCode =
  | 'USA'
  | 'EMU'
  | 'DEU'
  | 'CAN'
  | 'CHN'
  | 'JPN'
  | 'CHE'
  | 'NZL'
  | 'AUS'
  | 'GBR';

export interface EconomyRadarProfile {
  code: RadarEconomyCode;
  name: string;
  shortName: string;
  color: string;
  currency: string;
  centralBank: string;
  equityIndex: string;
  raw: {
    gdpGrowth: number | null;
    gdpDate: string;
    inflation: number | null;
    inflationDate: string;
    unemployment: number | null;
    unemploymentDate: string;
    currentAccountPctGdp: number | null;
    currentAccountDate: string;
    fiscalBalancePctGdp: number | null;
    fiscalDate: string;
    debtPctGdp: number | null;
    debtDate: string;
    exportsPctGdp: number | null;
    exportsDate: string;
    consumptionPctGdp: number | null;
    consumptionDate: string;
    savingsPctGdp: number | null;
    savingsDate: string;
    moneySupplyGrowth: number | null;
    moneySupplyDate: string;
    policyRate: number | null;
    policyRateDate: string;
    rate3m: number | null;
    rate3mDate: string;
    yield10y: number | null;
    yield10yDate: string;
    slope10y3m: number | null;
    realRateExPost: number | null;
    equityReturn6m: number | null;
    fxReturn6m: number | null;
  };
  macroScores: {
    crecimiento: number;
    inflacion: number;
    empleo: number;
    exterior: number;
    bolsa6m: number;
    liquidezM2: number;
  };
  policyScores: {
    restriccion: number;
    tipoReal: number;
    coste10a: number;
    margenRecorte: number;
    disciplinaFiscal: number;
    divisa6m: number;
  };
}

export interface GlobalRadarSnapshot {
  updatedAt: number;
  sources: string[];
  economies: EconomyRadarProfile[];
}

export type RrgQuadrant = 'Liderando' | 'Mejorando' | 'Debilitando' | 'Rezagado';

export interface MoneyFlowStock {
  symbol: string;
  sectorEtf: string;
  sectorName: string;
  price: number;
  chg1dPct: number;
  chg5dPct: number;
  chg20dPct: number;
  rsVsSpy5d: number;
  rsVsSpy20d: number;
  dollarVolumeM: number;
  relVolume: number;
  cmf20: number; // -1 distribution to +1 accumulation
  quadrant: RrgQuadrant;
  sparkline: number[];
}

export interface MoneyFlowSector {
  etf: string;
  name: string;
  group: 'Cíclico' | 'Defensivo' | 'Mixto';
  price: number;
  chg1dPct: number;
  chg5dPct: number;
  chg20dPct: number;
  rsVsSpy1d: number;
  rsVsSpy5d: number;
  rsVsSpy20d: number;
  dollarVolumeM: number;
  totalStocksDollarVolM: number;
  relVolume: number;
  cmf20: number;
  quadrant: RrgQuadrant;
  breadth1dPct: number;
  breadth5dPct: number;
  breadth20dPct: number;
  stockCount: number;
  topGainer: { symbol: string; chg1dPct: number } | null;
  topLaggard: { symbol: string; chg1dPct: number } | null;
  sparkline: number[];
  stocks: MoneyFlowStock[];
}

export interface MoneyFlowSnapshot {
  updatedAt: number;
  spyChg1d: number;
  spyChg5d: number;
  spyChg20d: number;
  cyclicalVsDefensive5dSpread: number;
  regime: 'Risk-On (Cíclicos / Growth)' | 'Risk-Off (Defensivos / Valor)' | 'Rotación Mixta';
  broadBreadth1dPct: number;
  broadBreadth5dPct: number;
  broadBreadth20dPct: number;
  totalTrackedStocks: number;
  totalDollarVolumeB: number;
  sectors: MoneyFlowSector[];
  topAccumulation: MoneyFlowStock[];
  topDistribution: MoneyFlowStock[];
  unusualVolume: MoneyFlowStock[];
}

export interface AnalyticsAssetStat {
  symbol: string;
  shortName: string;
  label: string;
  assetClass: 'Renta Variable' | 'Bonos / Crédito' | 'Divisas' | 'Materias Primas' | 'Cripto' | 'Volatilidad';
  price: number;
  chg20dPct: number;
  chg60dPct: number;
  vol20dAnnPct: number;
  vol60dAnnPct: number;
  betaVsSpx: number | null;
  maxDrawdown60dPct: number;
  zScore20d: number | null;
  sharpe60d: number | null;
}

export type AnalyticsUniverse = 'macro' | 'sectores' | 'bonos';

export interface AnalyticsSnapshot {
  updatedAt: number;
  universe?: AnalyticsUniverse;
  lookbackDays: number;
  sampleSize: number;
  assets: AnalyticsAssetStat[];
  correlationSymbols: string[];
  correlationLabels: string[];
  correlationMatrix: Array<Array<number | null>>;
  regimeInsights: {
    equityBondCorr: number | null;
    equityDollarCorr: number | null;
    equityCryptoCorr: number | null;
    equityVixCorr: number | null;
  };
  errors: string[];
}

export interface PortfolioPosition {
  id: string;
  symbol: string;
  name: string;
  side: 'largo' | 'corto';
  assetClass: 'Renta Variable' | 'Bonos / Crédito' | 'Divisas' | 'Materias Primas' | 'Cripto';
  shares: number;
  avgCost: number;
  note?: string;
  addedAt: number;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  category: 'Macro' | 'Flujo' | 'Riesgo' | 'Ejecución';
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  error?: boolean;
  model?: string;
}

export interface CompareAssetSummary {
  symbol: string;
  name: string;
  startPrice: number;
  endPrice: number;
  returnPct: number;
  annVolPct: number;
  maxDrawdownPct: number;
}

export interface CompareSnapshot {
  updatedAt: number;
  range: string;
  symbols: string[];
  series: Array<Record<string, string | number | null>>; // { date, [symbol]: base100 }
  summaries: CompareAssetSummary[];
  errors: string[];
}

export interface CryptoOnchainSnapshot {
  updatedAt: number;
  global: {
    totalMarketCapUsd: number;
    totalVolume24hUsd: number;
    btcDominancePct: number;
    ethDominancePct: number;
    marketCapChg24hPct: number;
    activeCryptos: number;
  } | null;
  fearGreed: {
    value: number;
    classification: string;
    timestamp: number;
    history: Array<{ date: string; value: number; classification: string }>;
  } | null;
  bitcoinOnchain: {
    blockHeight: number | null;
    fastestFeeSat: number | null;
    halfHourFeeSat: number | null;
    hourFeeSat: number | null;
    economyFeeSat: number | null;
    mempoolTxCount: number | null;
    mempoolVsizeMb: number | null;
  } | null;
  errors: string[];
}

export interface PaperOrder {
  id: string;
  timestamp: number;
  symbol: string;
  side: 'COMPRA' | 'VENTA';
  orderType: 'MERCADO' | 'LÍMITE' | 'STOP';
  algo: 'DIRECTO' | 'TWAP' | 'VWAP' | 'POV';
  quantity: number;
  fillPrice: number;
  limitPrice?: number | null;
  notionalUsd: number;
  assetClass: PortfolioPosition['assetClass'];
  status: 'EJECUTADA (SIM)' | 'RECHAZADA';
  riskWarnings: string[];
  note: string;
}

export interface BondEtfRow {
  symbol: string;
  name: string;
  segment: 'Tesoro Corto' | 'Tesoro Medio' | 'Tesoro Largo' | 'Inflación' | 'Grado Inversión' | 'High Yield' | 'Emergentes' | 'Municipales' | 'Agregado';
  estDurationYears: number;
  creditQuality: string;
  price: number;
  chg1dPct: number;
  chg1mPct: number;
  chg3mPct: number;
  chgYtdPct: number;
  chg1yPct: number;
  annVol60dPct: number;
  maxDrawdown1yPct: number;
  dist52wHighPct: number;
  betaVsSpx: number | null;
  sharpe1y: number | null;
  sparkline: number[];
}

export interface BondsComparisonSnapshot {
  updatedAt: number;
  etfs: BondEtfRow[];
  errors: string[];
}

export interface SearchAssetResult {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
  typeLabel: string;
  price: number | null;
  changePercent: number | null;
  currency?: string;
  sparkline?: number[];
  hasOptionsLikely: boolean;
}

export interface OptionsUniverseGroup {
  category: string;
  items: Array<{ symbol: string; name: string }>;
}

export interface AiDiscoverAsset {
  symbol: string;
  name: string;
  assetClass: PortfolioPosition['assetClass'];
  reason: string;
  bias: 'Alcista' | 'Cobertura' | 'Vigilancia';
  conviction: 'Alta' | 'Media' | 'Táctica';
  price: number | null;
  changePercent: number | null;
  currency?: string;
  sparkline?: number[];
  hasOptionsLikely: boolean;
}

export interface AiDiscoverResponse {
  query: string;
  summary: string;
  themeTags: string[];
  assets: AiDiscoverAsset[];
  model: string;
  updatedAt: number;
}

export interface CustomWatchlist {
  id: string;
  name: string;
  symbols: string[];
  createdAt: number;
}

export interface NamedPortfolio {
  id: string;
  name: string;
  positions: PortfolioPosition[];
  createdAt: number;
}

export type ViewId =
  | 'resumen'
  | 'buscador'
  | 'escenarios'
  | 'capital'
  | 'opciones'
  | 'liquidez'
  | 'macro'
  | 'mesa';
