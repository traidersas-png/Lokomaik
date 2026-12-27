import type { EconomyRadarProfile, RadarEconomyCode } from '../types/terminal';

export type MacroHorizon = 'corto' | 'medio' | 'largo' | 'politica' | 'global';
export type ZoneMode = 'none' | 'economy' | 'currency';
export type AxisGroup = 'a' | 'p' | 't' | 'b';
export type AxisDirection = 'u' | 'd' | 't' | 'n'; // up better, down better, target 2%/mid, neutral

export type MacroMetricKey =
  | 'gdpGrowth'
  | 'unemployment'
  | 'exportsPctGdp'
  | 'consumptionPctGdp'
  | 'equityReturn6m'
  | 'inflation'
  | 'policyRate'
  | 'rate3m'
  | 'yield10y'
  | 'slope10y3m'
  | 'realRateExPost'
  | 'real10y'
  | 'pricedIn12m'
  | 'debtPctGdp'
  | 'fiscalBalancePctGdp'
  | 'currentAccountPctGdp'
  | 'savingsPctGdp'
  | 'moneySupplyGrowth'
  | 'fxReturn6m';

export interface MacroAxisDef {
  key: MacroMetricKey;
  label: string;
  shortLabel?: string;
  unit: string;
  min: number;
  max: number;
  group: AxisGroup;
  decimals: number;
  target?: number;
  targetWidth?: number;
  editableAssumption?: boolean;
}

export interface MacroWeights {
  g: number;
  i: number;
  b: number;
}

export interface DilemaOverride {
  pricedIn?: number;
  bpA?: number;
  bpB?: number;
  note?: string;
}

export interface MacroDilemaPersistedState {
  horizon: MacroHorizon;
  zoneMode: ZoneMode;
  zScale: boolean;
  showAvg: boolean;
  heatmapZ: boolean;
  heatmapSort: string;
  heatmapDir: 1 | -1;
  weights: MacroWeights;
  rankSort: 'macro' | 'policy';
  axisDirOverrides: {
    economy: Partial<Record<MacroMetricKey, AxisDirection>>;
    currency: Partial<Record<MacroMetricKey, AxisDirection>>;
  };
  selectedDilema: RadarEconomyCode;
  assetView: 'ab' | 'A' | 'B';
  overrides: Partial<Record<RadarEconomyCode, DilemaOverride>>;
}

export const MACRO_STATE_KEY = 'cauce:macro-dilema-v1';

export const GROUP_META: Record<AxisGroup, { label: string; color: string }> = {
  a: { label: 'Actividad', color: '#3B82F6' },
  p: { label: 'Precios', color: '#EC4899' },
  t: { label: 'Tipos y política', color: '#A855F7' },
  b: { label: 'Balance y flujo', color: '#06B6D4' },
};

export const MACRO_AXES: MacroAxisDef[] = [
  { key: 'gdpGrowth', label: 'PIB', unit: '% a/a', min: -2, max: 6, group: 'a', decimals: 1, target: 2.5, targetWidth: 4 },
  { key: 'unemployment', label: 'Paro', unit: '%', min: 2, max: 10, group: 'a', decimals: 1 },
  { key: 'exportsPctGdp', label: 'Export./PIB', shortLabel: 'Export.', unit: '%', min: 10, max: 75, group: 'a', decimals: 0 },
  { key: 'consumptionPctGdp', label: 'Consumo/PIB', shortLabel: 'Consumo', unit: '%', min: 35, max: 72, group: 'a', decimals: 0 },
  { key: 'equityReturn6m', label: 'Bolsa 6M', unit: '%', min: -20, max: 30, group: 'a', decimals: 1 },
  { key: 'inflation', label: 'IPC', unit: '% a/a', min: -1, max: 6, group: 'p', decimals: 1, target: 2, targetWidth: 4 },
  { key: 'policyRate', label: 'Tipo oficial', shortLabel: 'Tipo', unit: '%', min: 0, max: 6, group: 't', decimals: 2 },
  { key: 'rate3m', label: '3 meses', shortLabel: '3M', unit: '%', min: 0, max: 6, group: 't', decimals: 2 },
  { key: 'yield10y', label: '10 años', shortLabel: '10A', unit: '%', min: 0, max: 6, group: 't', decimals: 2 },
  { key: 'slope10y3m', label: 'Curva 10a−3m', shortLabel: '10a−3m', unit: 'pp', min: -1.5, max: 2.0, group: 't', decimals: 2 },
  { key: 'realRateExPost', label: 'Tipo real', unit: 'pp', min: -3, max: 3, group: 't', decimals: 2 },
  { key: 'real10y', label: 'Real 10a', unit: 'pp', min: -2, max: 4, group: 't', decimals: 2 },
  { key: 'pricedIn12m', label: 'Desc. 12m*', unit: 'pb', min: -100, max: 100, group: 't', decimals: 0, editableAssumption: true },
  { key: 'debtPctGdp', label: 'Deuda/PIB', shortLabel: 'Deuda', unit: '%', min: 30, max: 250, group: 'b', decimals: 0 },
  { key: 'fiscalBalancePctGdp', label: 'Fiscal/PIB', shortLabel: 'Fiscal', unit: '%', min: -9, max: 4, group: 'b', decimals: 1 },
  { key: 'currentAccountPctGdp', label: 'Cta. corriente', shortLabel: 'C. Cte.', unit: '% PIB', min: -6, max: 8, group: 'b', decimals: 1 },
  { key: 'savingsPctGdp', label: 'Ahorro/PIB', shortLabel: 'Ahorro', unit: '%', min: 10, max: 46, group: 'b', decimals: 0 },
  { key: 'moneySupplyGrowth', label: 'M2 a/a', shortLabel: 'M2', unit: '%', min: -4, max: 12, group: 'b', decimals: 1 },
  { key: 'fxReturn6m', label: 'Divisa 6M', shortLabel: 'FX 6M', unit: '%', min: -12, max: 12, group: 'b', decimals: 1 },
];

export const AXIS_MAP: Record<MacroMetricKey, MacroAxisDef> = Object.fromEntries(
  MACRO_AXES.map((a) => [a.key, a])
) as Record<MacroMetricKey, MacroAxisDef>;

export const HORIZONS: Record<MacroHorizon, { label: string; desc: string; axes: MacroMetricKey[] }> = {
  corto: {
    label: 'Corto',
    desc: '0–3 meses · qué mueve el precio ahora: inflación, tipos oficiales, tramo corto, curva, tipo real y momentum.',
    axes: ['inflation', 'policyRate', 'rate3m', 'slope10y3m', 'realRateExPost', 'pricedIn12m', 'equityReturn6m', 'fxReturn6m'],
  },
  medio: {
    label: 'Medio',
    desc: '3–12 meses · el ciclo: crecimiento PIB, paro, inflación, postura monetaria real, liquidez M2 y estímulo fiscal.',
    axes: ['gdpGrowth', 'unemployment', 'inflation', 'policyRate', 'realRateExPost', 'moneySupplyGrowth', 'fiscalBalancePctGdp', 'equityReturn6m'],
  },
  largo: {
    label: 'Largo',
    desc: '1–5 años · estructura y balance: PIB, paro, bono 10A real, deuda pública, balance fiscal, ahorro y cuenta corriente.',
    axes: ['gdpGrowth', 'unemployment', 'yield10y', 'real10y', 'debtPctGdp', 'fiscalBalancePctGdp', 'currentAccountPctGdp', 'savingsPctGdp', 'exportsPctGdp'],
  },
  politica: {
    label: 'Política',
    desc: 'Bancos centrales · tipo actual, escenario descontado a 12m, tramo 3M/10A, curva, tipo real, M2 y presión sobre la divisa.',
    axes: ['policyRate', 'pricedIn12m', 'rate3m', 'yield10y', 'slope10y3m', 'realRateExPost', 'real10y', 'moneySupplyGrowth', 'fxReturn6m'],
  },
  global: {
    label: 'Global',
    desc: 'Panorama completo de las 12 variables clave en macroeconomía, tipos, balance y mercados.',
    axes: ['gdpGrowth', 'unemployment', 'inflation', 'policyRate', 'rate3m', 'yield10y', 'realRateExPost', 'debtPctGdp', 'currentAccountPctGdp', 'fiscalBalancePctGdp', 'equityReturn6m', 'fxReturn6m'],
  },
};

export const DEFAULT_DIRECTION_ECONOMY: Record<MacroMetricKey, AxisDirection> = {
  gdpGrowth: 't',
  unemployment: 'd',
  exportsPctGdp: 'u',
  consumptionPctGdp: 't',
  equityReturn6m: 'u',
  inflation: 't',
  policyRate: 'd',
  rate3m: 'd',
  yield10y: 'd',
  slope10y3m: 'u',
  realRateExPost: 'd',
  real10y: 'd',
  pricedIn12m: 'd',
  debtPctGdp: 'd',
  fiscalBalancePctGdp: 'u',
  currentAccountPctGdp: 'u',
  savingsPctGdp: 'u',
  moneySupplyGrowth: 'u',
  fxReturn6m: 'n',
};

export const DEFAULT_DIRECTION_CURRENCY: Record<MacroMetricKey, AxisDirection> = {
  ...DEFAULT_DIRECTION_ECONOMY,
  policyRate: 'u',
  rate3m: 'u',
  yield10y: 'u',
  realRateExPost: 'u',
  real10y: 'u',
  pricedIn12m: 'u',
  fxReturn6m: 'u',
};

export const DIRECTION_META: Record<AxisDirection, { symbol: string; label: string }> = {
  u: { symbol: '▲', label: 'más es mejor' },
  d: { symbol: '▼', label: 'menos es mejor' },
  t: { symbol: '◎', label: 'mejor cerca del objetivo' },
  n: { symbol: '○', label: 'sin juicio' },
};

export const HEATMAP_GROUPS: Array<{
  title: string;
  cols: Array<{ key: MacroMetricKey; dir: 1 | -1 | 0 | 9 }>; // 1 up good, -1 down good, 0 target 2%, 9 neutral (blue/amber)
}> = [
  {
    title: 'Actividad',
    cols: [
      { key: 'gdpGrowth', dir: 1 },
      { key: 'unemployment', dir: -1 },
      { key: 'equityReturn6m', dir: 1 },
    ],
  },
  {
    title: 'Precios',
    cols: [{ key: 'inflation', dir: 0 }],
  },
  {
    title: 'Tipos y política',
    cols: [
      { key: 'policyRate', dir: 9 },
      { key: 'rate3m', dir: 9 },
      { key: 'yield10y', dir: 9 },
      { key: 'slope10y3m', dir: 9 },
      { key: 'realRateExPost', dir: 9 },
      { key: 'real10y', dir: 9 },
      { key: 'pricedIn12m', dir: 9 },
    ],
  },
  {
    title: 'Balance y liquidez',
    cols: [
      { key: 'debtPctGdp', dir: -1 },
      { key: 'fiscalBalancePctGdp', dir: 1 },
      { key: 'currentAccountPctGdp', dir: 1 },
      { key: 'moneySupplyGrowth', dir: 9 },
      { key: 'fxReturn6m', dir: 9 },
    ],
  },
];

export interface DilemaBranch {
  name: string;
  ifCond: string;
  thenImpact: string;
}

export interface DilemaWatchDef {
  key: MacroMetricKey;
  op: '>' | '<';
  threshold: number;
  branch: 'A' | 'B' | 'R';
  msg: string;
}

export interface EconomyDilemaConfig {
  code: RadarEconomyCode;
  title: string;
  why: string;
  centralBankNote: string;
  nextMeeting: string;
  branchA: DilemaBranch;
  branchB: DilemaBranch;
  pricedInDefaultBp: number;
  bpA: number;
  bpB: number;
  pricedInBullets: string[];
  notPricedInBullets: string[];
  assets: Array<{ name: string; sign: 1 | -1; weight: number; why: string }>;
  watches: DilemaWatchDef[];
}

export const MACRO_DILEMMAS: Record<RadarEconomyCode, EconomyDilemaConfig> = {
  USA: {
    code: 'USA',
    title: 'Inflación persistente frente a un empleo que se enfría',
    why: 'El equilibrio de la Fed depende de si la inflación se mantiene por encima del objetivo o si el deterioro laboral y la curva fuerzan un giro más acomodaticio.',
    centralBankNote: 'Fed (FOMC) · equilibrio entre inflación subyacente y mercado laboral',
    nextMeeting: 'Próximo FOMC',
    branchA: {
      name: 'Presión persistente',
      ifCond: 'el IPC se resiste por encima del 3 % o el 10 años supera el 4,7 %',
      thenImpact: 'la Fed mantiene tipos altos o endurece, el dólar se fortalece y las valoraciones sufren',
    },
    branchB: {
      name: 'Enfriamiento',
      ifCond: 'el paro supera el 4,4 % o la curva se aplana/invierte con fuerza',
      thenImpact: 'la Fed acelera recortes, cae el tramo corto y los bonos largos ganan tracción',
    },
    pricedInDefaultBp: -50,
    bpA: 25,
    bpB: -100,
    pricedInBullets: [
      'Normalización gradual de tipos en los próximos 12 meses',
      'Crecimiento resistente impulsado por consumo privado y liquidez',
    ],
    notPricedInBullets: [
      'Rebote del IPC sobre el 3,2 % que elimine los recortes descontados',
      'Repunte del paro sobre el 4,5 % que obligue a recortes de emergencia',
    ],
    assets: [
      { name: 'Bono 2 años EE.UU.', sign: 1, weight: 1.0, why: 'El activo más sensible al camino esperado de la Fed' },
      { name: 'Bono 10 años EE.UU.', sign: 1, weight: 0.72, why: 'Sigue al tramo corto ajustado por prima fiscal' },
      { name: 'Dólar (DXY)', sign: 1, weight: 0.65, why: 'Sube si la Fed sorprende más restrictiva que el resto' },
      { name: 'S&P 500 / QQQ', sign: -1, weight: 0.55, why: 'Tipos más altos comprimen múltiplos de crecimiento' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 3.0, branch: 'A', msg: 'IPC sobre el 3 %: la desinflación se estanca y limita recortes.' },
      { key: 'yield10y', op: '>', threshold: 4.8, branch: 'A', msg: 'Bono 10A sobre el 4,8 %: condiciones financieras más duras.' },
      { key: 'unemployment', op: '>', threshold: 4.4, branch: 'B', msg: 'Paro sobre el 4,4 %: enfriamiento real del mercado laboral.' },
      { key: 'slope10y3m', op: '<', threshold: 0.0, branch: 'B', msg: 'Curva 10a−3m invertida: el mercado descuenta freno cíclico.' },
    ],
  },
  EMU: {
    code: 'EMU',
    title: 'Terminar la restricción o apoyar a una actividad débil',
    why: 'El BCE gestiona economías muy distintas bajo un mismo tipo: la inflación de servicios dicta la cautela mientras la industria exige alivio monetario.',
    centralBankNote: 'BCE · política común entre desinflación y estancamiento industrial',
    nextMeeting: 'Próximo BCE',
    branchA: {
      name: 'Cautela hawkish',
      ifCond: 'la inflación supera el 2,7 % o el desempleo sigue bajo presión',
      thenImpact: 'el BCE frena la relajación, el euro se apoya y el Bund repunta',
    },
    branchB: {
      name: 'Acelerar recortes',
      ifCond: 'el crecimiento cae bajo el 0,8 % o el paro repunta sobre el 6,8 %',
      thenImpact: 'el BCE baja tipos más rápido, el 2 años alemán cae y la curva se empina',
    },
    pricedInDefaultBp: -50,
    bpA: 0,
    bpB: -100,
    pricedInBullets: [
      'BCE prudente llevando el depósito hacia la zona neutral',
      'Diferencial de crecimiento moderado frente a EE.UU.',
    ],
    notPricedInBullets: [
      'Rebote energético o salarial que lleve el IPC sobre el 3 %',
      'Recesión industrial que obligue a recortar por debajo del 2 %',
    ],
    assets: [
      { name: 'Schatz 2A alemán', sign: 1, weight: 1.0, why: 'Refleja directamente las próximas reuniones del BCE' },
      { name: 'Bund 10A alemán', sign: 1, weight: 0.7, why: 'Sigue al 2A moderado por oferta de deuda' },
      { name: 'Euro (EUR/USD)', sign: 1, weight: 0.65, why: 'Se fortalece si el BCE sorprende más duro' },
      { name: 'Euro Stoxx 50', sign: -1, weight: 0.5, why: 'Un euro fuerte y tipos altos pesan sobre exportadores' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 2.7, branch: 'A', msg: 'IPC sobre el 2,7 %: riesgo de inflación pegajosa.' },
      { key: 'gdpGrowth', op: '<', threshold: 0.8, branch: 'B', msg: 'PIB bajo el 0,8 %: ciclo débil que pide más apoyo.' },
      { key: 'unemployment', op: '>', threshold: 6.8, branch: 'B', msg: 'Paro sobre el 6,8 %: el empleo empieza a ceder.' },
      { key: 'fiscalBalancePctGdp', op: '<', threshold: -3.5, branch: 'R', msg: 'Déficit bajo −3,5 % PIB: fricción fiscal en el bloque.' },
    ],
  },
  DEU: {
    code: 'DEU',
    title: 'Reestructuración industrial con margen fiscal limitado',
    why: 'Alemania combina alta exposición exportadora, estancamiento del PIB y menor deuda relativa que sus pares; el debate es cuánto estímulo fiscal y relajación necesita.',
    centralBankNote: 'Bundesbank / BCE · ciclo manufacturero alemán y Bund de referencia',
    nextMeeting: 'Próximo BCE',
    branchA: {
      name: 'Estímulo y rebote',
      ifCond: 'la inversión pública o exportaciones reactivan el PIB sobre el 1,0 %',
      thenImpact: 'sube el Bund a 10 años, mejora el DAX y el euro gana tracción',
    },
    branchB: {
      name: 'Estancamiento largo',
      ifCond: 'el PIB sigue negativo o el paro escala por encima del 6,2 %',
      thenImpact: 'mayor presión para recortes del BCE y demanda refugio en Bunds',
    },
    pricedInDefaultBp: -50,
    bpA: 0,
    bpB: -100,
    pricedInBullets: [
      'Debilidad estructural del sector manufacturero y exportación',
      'Política común del BCE en senda de normalización',
    ],
    notPricedInBullets: [
      'Expansión fiscal sostenida que impulse crecimiento e inflación',
      'Caída adicional del comercio global que hunda el PIB alemán',
    ],
    assets: [
      { name: 'Bund 10A alemán', sign: 1, weight: 0.9, why: 'Ancla sin riesgo de la zona euro y sensible al gasto fiscal' },
      { name: 'Schatz 2A', sign: 1, weight: 0.95, why: 'Descuenta la velocidad de recortes del BCE' },
      { name: 'Euro (EUR/USD)', sign: 1, weight: 0.6, why: 'Reacciona al diferencial EE.UU.–Alemania' },
      { name: 'DAX 40', sign: -1, weight: 0.5, why: 'Exportadores sensibles a tipos reales y euro fuerte' },
    ],
    watches: [
      { key: 'gdpGrowth', op: '>', threshold: 1.0, branch: 'A', msg: 'PIB sobre el 1 %: señal clara de recuperación industrial.' },
      { key: 'inflation', op: '>', threshold: 2.6, branch: 'A', msg: 'IPC sobre el 2,6 %: limita la relajación monetaria.' },
      { key: 'gdpGrowth', op: '<', threshold: 0.0, branch: 'B', msg: 'PIB en contracción: presión directa sobre empleo y márgenes.' },
      { key: 'unemployment', op: '>', threshold: 6.2, branch: 'B', msg: 'Paro sobre el 6,2 %: deterioro en el núcleo industrial.' },
    ],
  },
  GBR: {
    code: 'GBR',
    title: 'Inflación pegajosa con un Banco de Inglaterra dividido',
    why: 'Reino Unido afronta la tensión entre una inflación de servicios todavía elevada, un déficit fiscal exigente y la desaceleración gradual del empleo.',
    centralBankNote: 'BoE · equilibrio entre IPC, gilt a 10 años y enfriamiento laboral',
    nextMeeting: 'Próximo BoE',
    branchA: {
      name: 'Tipos altos más tiempo',
      ifCond: 'el IPC sigue sobre el 3,0 % y el gilt 10A se tensiona',
      thenImpact: 'el BoE frena recortes, la libra se sostiene y sube la prima del gilt',
    },
    branchB: {
      name: 'Recortes por empleo',
      ifCond: 'el paro supera el 4,8 % o el PIB baja del 0,8 %',
      thenImpact: 'ganan peso los votos dovish, cae el 2A y la libra pierde soporte',
    },
    pricedInDefaultBp: -50,
    bpA: 0,
    bpB: -100,
    pricedInBullets: [
      'Recortes muy medidos ante inflación salarial aún firme',
      'Prima de riesgo fiscal presente en los gilts largos',
    ],
    notPricedInBullets: [
      'Repunte de la inflación sobre el 3,5 % que congele los recortes',
      'Deterioro laboral brusco que fuerce bajadas consecutivas',
    ],
    assets: [
      { name: 'Gilt 2 años', sign: 1, weight: 1.0, why: 'Descuenta la división interna del comité del BoE' },
      { name: 'Gilt 10 años', sign: 1, weight: 0.72, why: 'Añade sensibilidad a déficit y emisión del Tesoro' },
      { name: 'Libra (GBP/USD)', sign: 1, weight: 0.65, why: 'Reacciona rápido al carry esperado frente al dólar' },
      { name: 'FTSE 100', sign: -1, weight: 0.35, why: 'Una libra fuerte resta competitividad a multinacionales' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 3.0, branch: 'A', msg: 'IPC sobre el 3 %: inflación pegajosa complica bajar tipos.' },
      { key: 'yield10y', op: '>', threshold: 4.9, branch: 'R', msg: 'Gilt 10A sobre el 4,9 %: tensión fiscal y coste de deuda.' },
      { key: 'unemployment', op: '>', threshold: 4.8, branch: 'B', msg: 'Paro sobre el 4,8 %: el mercado laboral pide alivio.' },
      { key: 'gdpGrowth', op: '<', threshold: 0.8, branch: 'B', msg: 'PIB bajo el 0,8 %: riesgo de estancamiento.' },
    ],
  },
  JPN: {
    code: 'JPN',
    title: 'Normalizar tipos sin frenar el ciclo ni disparar el yen',
    why: 'Con una deuda pública muy elevada y tipos reales todavía bajos, el Banco de Japón mide cada subida al milímetro según la inflación y la debilidad del yen.',
    centralBankNote: 'BoJ · ritmo de normalización frente a inflación y USD/JPY',
    nextMeeting: 'Próximo BoJ',
    branchA: {
      name: 'Más subidas del BoJ',
      ifCond: 'el IPC se sostiene sobre el 2,3 % y los salarios consolidan alzas',
      thenImpact: 'el JGB repunta, el yen se aprecia y se deshacen posiciones de carry',
    },
    branchB: {
      name: 'Pausa prolongada',
      ifCond: 'el PIB cae bajo el 0,5 % o el IPC retrocede bajo el 1,8 %',
      thenImpact: 'el BoJ espera, el yen sigue presionado y la bolsa local respira',
    },
    pricedInDefaultBp: 25,
    bpA: 50,
    bpB: 0,
    pricedInBullets: [
      'Subidas muy graduales manteniendo tipos nominales bajos',
      'Carry trade aún relevante mientras el diferencial con EE.UU. siga amplio',
    ],
    notPricedInBullets: [
      'Aceleración del BoJ que provoque un cierre violento de carry en FX',
      'Vuelta a la desinflación que congele la normalización',
    ],
    assets: [
      { name: 'JGB 10 años', sign: 1, weight: 0.95, why: 'Sube con fuerza si el BoJ acelera el fin del estímulo' },
      { name: 'Yen (JPY vs USD)', sign: 1, weight: 0.85, why: 'Se aprecia rápido si suben los tipos reales nipones' },
      { name: 'Nikkei 225', sign: -1, weight: 0.7, why: 'Un yen fuerte pesa sobre beneficios exportadores' },
      { name: 'Bancos japoneses', sign: 1, weight: 0.6, why: 'Mejoran margen de intereses con curva más alta' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 2.3, branch: 'A', msg: 'IPC sobre el 2,3 %: presión para seguir normalizando.' },
      { key: 'yield10y', op: '>', threshold: 1.5, branch: 'A', msg: 'JGB 10A sobre el 1,5 %: repricing estructural de tipos.' },
      { key: 'gdpGrowth', op: '<', threshold: 0.5, branch: 'B', msg: 'PIB bajo el 0,5 %: poco margen para endurecer más.' },
      { key: 'inflation', op: '<', threshold: 1.8, branch: 'B', msg: 'IPC bajo el 1,8 %: se enfría la necesidad de subir.' },
    ],
  },
  CHN: {
    code: 'CHN',
    title: 'Estímulo dirigido frente al riesgo de baja inflación',
    why: 'China mantiene un IPC contenido mientras sostiene el crecimiento con crédito, gasto fiscal y exportación; el dilema es cuánto apoyo monetario adicional llegará.',
    centralBankNote: 'PBoC · equilibrio entre apoyo al ciclo y estabilidad del yuan',
    nextMeeting: 'Próximo LPR',
    branchA: {
      name: 'Más estímulo',
      ifCond: 'el IPC sigue bajo el 0,6 % o el PIB pierde el ritmo del 4,5 %',
      thenImpact: 'recorte del LPR o reservas, yuan más débil y rebote táctico en bolsa china',
    },
    branchB: {
      name: 'Sin recortes agresivos',
      ifCond: 'el IPC supera el 1,2 % y el crecimiento se estabiliza sobre el 4,8 %',
      thenImpact: 'el PBoC mantiene tipos y deja el peso en la política fiscal',
    },
    pricedInDefaultBp: -25,
    bpA: -50,
    bpB: 0,
    pricedInBullets: [
      'Política monetaria laxa con ajustes incrementales y dirigidos',
      'Foco fiscal para sostener demanda interna e industria',
    ],
    notPricedInBullets: [
      'Recorte contundente de tipos y crédito que reactive commodities globales',
      'Repunte de precios internos que cierre la puerta a más relajación',
    ],
    assets: [
      { name: 'Bono chino 10A', sign: 1, weight: 0.85, why: 'El rendimiento cae cuando el mercado espera estímulos' },
      { name: 'Yuan (CNY vs USD)', sign: 1, weight: 0.55, why: 'Se debilita si se amplía el diferencial de tipos' },
      { name: 'CSI 300 / BABA', sign: -1, weight: 0.65, why: 'Rebota con expectativas de estímulo y liquidez' },
      { name: 'Cobre / Metales', sign: -1, weight: 0.55, why: 'Sensibles a la expansión del crédito en China' },
    ],
    watches: [
      { key: 'inflation', op: '<', threshold: 0.6, branch: 'A', msg: 'IPC bajo el 0,6 %: riesgo deflacionista pide estímulo.' },
      { key: 'gdpGrowth', op: '<', threshold: 4.5, branch: 'A', msg: 'PIB bajo el 4,5 %: aumenta presión sobre el PBoC.' },
      { key: 'inflation', op: '>', threshold: 1.2, branch: 'B', msg: 'IPC sobre el 1,2 %: estabilización de precios.' },
      { key: 'moneySupplyGrowth', op: '>', threshold: 8.0, branch: 'B', msg: 'M2 sobre el 8 %: la liquidez ya está fluyendo.' },
    ],
  },
  CAN: {
    code: 'CAN',
    title: 'Enfriamiento laboral y deuda doméstica frente al IPC',
    why: 'Canadá es muy sensible al tipo de interés por el peso hipotecario; la evolución del paro decide si el BoC profundiza los recortes o hace una pausa.',
    centralBankNote: 'BoC · sensibilidad hipotecaria, energía y empleo',
    nextMeeting: 'Próximo BoC',
    branchA: {
      name: 'Pausa o giro duro',
      ifCond: 'el IPC vuelve sobre el 2,8 % impulsado por energía o servicios',
      thenImpact: 'el BoC frena los recortes y el dólar canadiense gana apoyo',
    },
    branchB: {
      name: 'Más recortes',
      ifCond: 'el paro supera el 6,7 % o el PIB cae bajo el 1,2 %',
      thenImpact: 'el BoC lleva el tipo hacia la parte baja neutral y cae el CAD',
    },
    pricedInDefaultBp: -50,
    bpA: 0,
    bpB: -100,
    pricedInBullets: [
      'Inflación convergiendo cerca del 2 %',
      'Diferencial frente a EE.UU. pesando sobre el CAD',
    ],
    notPricedInBullets: [
      'Rebote inflacionario que detenga el ciclo de relajación',
      'Alza rápida del paro que obligue a recortes más profundos',
    ],
    assets: [
      { name: 'Bono Canadá 2A', sign: 1, weight: 1.0, why: 'Muy correlacionado con la senda del BoC' },
      { name: 'Bono Canadá 10A', sign: 1, weight: 0.7, why: 'Sigue al Treasury con beta moderada' },
      { name: 'CAD (vs USD)', sign: 1, weight: 0.65, why: 'Pierde tracción si el BoC recorta más que la Fed' },
      { name: 'S&P/TSX', sign: -1, weight: 0.4, why: 'Apoyado por recortes y precio del petróleo' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 2.8, branch: 'A', msg: 'IPC sobre el 2,8 %: frena el margen de recortes.' },
      { key: 'unemployment', op: '>', threshold: 6.7, branch: 'B', msg: 'Paro sobre el 6,7 %: holgura laboral creciente.' },
      { key: 'gdpGrowth', op: '<', threshold: 1.2, branch: 'B', msg: 'PIB bajo el 1,2 %: actividad frenada por tipos.' },
    ],
  },
  AUS: {
    code: 'AUS',
    title: 'Inflación resistente con una economía ligada a materias primas',
    why: 'El RBA vigila con recelo la persistencia de los precios domésticos y la demanda externa de China antes de comprometer recortes prolongados.',
    centralBankNote: 'RBA · inflación de servicios, empleo y ciclo de commodities',
    nextMeeting: 'Próximo RBA',
    branchA: {
      name: 'RBA restrictivo',
      ifCond: 'el IPC se mantiene por encima del 3,0 %',
      thenImpact: 'sin recortes a corto plazo; el dólar australiano encuentra suelo',
    },
    branchB: {
      name: 'Giro dovish',
      ifCond: 'el paro supera el 4,6 % o el crecimiento baja del 1,5 %',
      thenImpact: 'el mercado adelanta recortes, cae el bono 3A y sufre el AUD',
    },
    pricedInDefaultBp: -25,
    bpA: 25,
    bpB: -75,
    pricedInBullets: [
      'Uno de los bancos centrales más pacientes del bloque G10',
      'Deuda pública baja comparada con EE.UU. o Japón',
    ],
    notPricedInBullets: [
      'Sorpresa alcista en IPC que reabra la puerta a una subida',
      'Frenazo de empleo o China que acelere el ciclo de bajadas',
    ],
    assets: [
      { name: 'Bono Australia 3A', sign: 1, weight: 1.0, why: 'Tramo clave para la valoración del RBA' },
      { name: 'Bono Australia 10A', sign: 1, weight: 0.7, why: 'Alta correlación con rendimientos globales' },
      { name: 'AUD/USD', sign: 1, weight: 0.75, why: 'Refleja carry local + apetito por riesgo en Asia' },
      { name: 'ASX 200', sign: -1, weight: 0.4, why: 'Sensible a tipos internos y sector minero' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 3.0, branch: 'A', msg: 'IPC sobre el 3 %: mantiene alerta restrictiva en el RBA.' },
      { key: 'unemployment', op: '>', threshold: 4.6, branch: 'B', msg: 'Paro sobre el 4,6 %: adelanta recortes.' },
      { key: 'gdpGrowth', op: '<', threshold: 1.5, branch: 'B', msg: 'PIB bajo el 1,5 %: pérdida de impulso interno.' },
    ],
  },
  CHE: {
    code: 'CHE',
    title: 'Franco fuerte e inflación baja cerca del suelo de tipos',
    why: 'Con un superávit exterior masivo y el tipo oficial muy bajo, el SNB combate tanto el riesgo de desinflación como una apreciación excesiva del franco.',
    centralBankNote: 'SNB · estabilidad de precios y gestión cambiaria del CHF',
    nextMeeting: 'Próximo SNB',
    branchA: {
      name: 'Normalización al alza',
      ifCond: 'el IPC repunta sobre el 1,3 % y la economía gana tracción',
      thenImpact: 'el mercado adelanta subidas desde niveles bajos y el CHF sube',
    },
    branchB: {
      name: 'Tipos bajos e intervención',
      ifCond: 'el IPC cae bajo el 0,7 % con franco apreciándose',
      thenImpact: 'el SNB mantiene tipos cerca de cero e interviene para frenar el CHF',
    },
    pricedInDefaultBp: 0,
    bpA: 25,
    bpB: -25,
    pricedInBullets: [
      'Perfil refugio con la deuda/PIB más baja del grupo G10',
      'Inflación cómodamente por debajo del 2 %',
    ],
    notPricedInBullets: [
      'Repunte de precios que fuerce salidas tempranas de tipos bajos',
      'Vuelta a tipos negativos ante un shock de aversión al riesgo',
    ],
    assets: [
      { name: 'Bono suizo 10A', sign: 1, weight: 0.7, why: 'Refugio estructural de bajísimo rendimiento' },
      { name: 'Franco suizo (CHF)', sign: 1, weight: 0.75, why: 'Reacciona a diferenciales y a episodios risk-off' },
      { name: 'SMI 20', sign: -1, weight: 0.35, why: 'Un franco fuerte resta ingresos en divisa extranjera' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 1.3, branch: 'A', msg: 'IPC sobre el 1,3 %: quita presión deflacionista.' },
      { key: 'inflation', op: '<', threshold: 0.7, branch: 'B', msg: 'IPC bajo el 0,7 %: vuelve el riesgo de tipos ultrabajos.' },
      { key: 'fxReturn6m', op: '>', threshold: 4.0, branch: 'B', msg: 'CHF muy fuerte (+4 % 6M): aumenta riesgo de intervención.' },
    ],
  },
  NZL: {
    code: 'NZL',
    title: 'Equilibrar el ritmo de tipos con un ciclo sensible al crédito',
    why: 'Nueva Zelanda suele adelantarse en el ciclo de política monetaria; con una cuenta corriente deficitaria y empleo frío, el RBNZ calibra cuánto apoyo mantener.',
    centralBankNote: 'RBNZ · ciclo rápido de OCR y sensibilidad hipotecaria',
    nextMeeting: 'Próximo RBNZ',
    branchA: {
      name: 'Freno a recortes',
      ifCond: 'el IPC vuelve sobre el 3,0 %',
      thenImpact: 'el RBNZ endurece el tono y el NZD gana soporte por diferencial',
    },
    branchB: {
      name: 'Mayor relajación',
      ifCond: 'el paro supera el 5,2 % o el PIB cae bajo el 1,0 %',
      thenImpact: 'bajada más rápida del OCR, cae el tramo corto y cede el NZD',
    },
    pricedInDefaultBp: -50,
    bpA: 0,
    bpB: -100,
    pricedInBullets: [
      'Volatilidad elevada en el tipo oficial (OCR) frente a otros G10',
      'Déficit por cuenta corriente que hace al NZD sensible a flujos',
    ],
    notPricedInBullets: [
      'Sorpresa inflacionaria que pause el giro acomodaticio',
      'Contración prolongada que obligue a llevar el OCR más bajo',
    ],
    assets: [
      { name: 'Swap / Bono 2A NZ', sign: 1, weight: 1.0, why: 'El instrumento más reactivo a los comunicados del RBNZ' },
      { name: 'Bono 10A NZ', sign: 1, weight: 0.7, why: 'Combina política local con tipos de EE.UU.' },
      { name: 'NZD/USD', sign: 1, weight: 0.75, why: 'Sensible al carry y a precios agrícolas/riesgo global' },
      { name: 'NZX 50', sign: -1, weight: 0.4, why: 'Beneficiado si caen las tasas de descuento locales' },
    ],
    watches: [
      { key: 'inflation', op: '>', threshold: 3.0, branch: 'A', msg: 'IPC sobre el 3 %: obliga a mantener cautela.' },
      { key: 'unemployment', op: '>', threshold: 5.2, branch: 'B', msg: 'Paro sobre el 5,2 %: debilidad clara en el ciclo.' },
      { key: 'gdpGrowth', op: '<', threshold: 1.0, branch: 'B', msg: 'PIB bajo el 1 %: pide condiciones más laxas.' },
    ],
  },
};

export interface EconomyScoreResult {
  code: RadarEconomyCode;
  macro: number; // 1–10
  macroRank: number;
  growthScore: number; // 1–10
  inflationScore: number; // 1–10
  balanceScore: number; // 1–10
  policy: number; // 1–5
  posture: string;
}

export interface EvaluatedWatch {
  key: MacroMetricKey;
  label: string;
  unit: string;
  op: '>' | '<';
  threshold: number;
  branch: 'A' | 'B' | 'R';
  msg: string;
  value: number | null;
  min: number;
  max: number;
  on: boolean;
  near: boolean;
  pressure: number; // 0..1
}

export interface EvaluatedAssetMove {
  name: string;
  why: string;
  value: number; // -1..+1
  abs: number;
  label: string;
}

export interface EvaluatedDilema {
  code: RadarEconomyCode;
  watches: EvaluatedWatch[];
  alertCountA: number;
  alertCountB: number;
  totalAlerts: number;
  hasNear: boolean;
  leanA: number;
  leanB: number;
  lean: number; // -1 (B) .. +1 (A)
  leanText: string;
  pricedIn: number;
  bpA: number;
  bpB: number;
  surpriseA: number;
  surpriseB: number;
  movesA: EvaluatedAssetMove[];
  movesB: EvaluatedAssetMove[];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function avgFinite(vals: Array<number | null | undefined>): number | null {
  const clean = vals.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!clean.length) return null;
  return clean.reduce((s, x) => s + x, 0) / clean.length;
}

export function getDefaultPricedIn(code: RadarEconomyCode): number {
  return MACRO_DILEMMAS[code]?.pricedInDefaultBp ?? 0;
}

export function getMetricValue(
  eco: EconomyRadarProfile,
  key: MacroMetricKey,
  overrides?: Partial<Record<RadarEconomyCode, DilemaOverride>>
): number | null {
  if (key === 'pricedIn12m') {
    const o = overrides?.[eco.code]?.pricedIn;
    return typeof o === 'number' && Number.isFinite(o) ? o : getDefaultPricedIn(eco.code);
  }
  if (key === 'real10y') {
    const y10 = eco.raw.yield10y;
    const ipc = eco.raw.inflation;
    if (typeof y10 === 'number' && Number.isFinite(y10) && typeof ipc === 'number' && Number.isFinite(ipc)) {
      return Number((y10 - ipc).toFixed(2));
    }
    return null;
  }
  const val = eco.raw[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function formatMetricVal(val: number | null, key: MacroMetricKey): string {
  if (val === null || !Number.isFinite(val)) return 'N/D';
  const def = AXIS_MAP[key];
  if (key === 'pricedIn12m') {
    const rounded = Math.round(val);
    return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${Math.abs(rounded)}` : '0';
  }
  const abs = Math.abs(val).toFixed(def.decimals).replace('.', ',');
  if (key === 'slope10y3m' || key === 'realRateExPost' || key === 'real10y' || key === 'fiscalBalancePctGdp' || key === 'currentAccountPctGdp' || key === 'equityReturn6m' || key === 'fxReturn6m' || key === 'moneySupplyGrowth') {
    return val > 0 ? `+${abs}` : val < 0 ? `−${abs}` : abs;
  }
  return val < 0 ? `−${abs}` : abs;
}

export function formatBp(v: number): string {
  const r = Math.round(v);
  return r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : '0';
}

export function getDirection(
  key: MacroMetricKey,
  zoneMode: ZoneMode,
  axisOverrides?: MacroDilemaPersistedState['axisDirOverrides']
): AxisDirection {
  if (zoneMode === 'none') return 'n';
  const ov = axisOverrides?.[zoneMode]?.[key];
  if (ov) return ov;
  return zoneMode === 'currency' ? DEFAULT_DIRECTION_CURRENCY[key] : DEFAULT_DIRECTION_ECONOMY[key];
}

export function goodnessScore(
  key: MacroMetricKey,
  value: number | null,
  zoneMode: ZoneMode,
  axisOverrides?: MacroDilemaPersistedState['axisDirOverrides']
): number | null {
  if (value === null || !Number.isFinite(value) || zoneMode === 'none') return null;
  const dir = getDirection(key, zoneMode, axisOverrides);
  if (dir === 'n') return null;
  const def = AXIS_MAP[key];
  if (dir === 't') {
    const target = def.target ?? (def.min + def.max) / 2;
    const width = def.targetWidth ?? (def.max - def.min) / 2;
    return 1 - Math.min(1, Math.abs(value - target) / (width || 1));
  }
  const g = def.max > def.min ? clamp((value - def.min) / (def.max - def.min), 0, 1) : 0;
  return dir === 'd' ? 1 - g : g;
}

export function zoneHexColor(goodness: number | null): string | null {
  if (goodness === null) return null;
  if (goodness < 0.34) return '#EF4444'; // rose/red
  if (goodness < 0.67) return '#F59E0B'; // amber
  return '#10B981'; // emerald
}

const POSTURE_LABELS = ['', 'muy laxa', 'laxa', 'neutral', 'restrictiva', 'muy restrictiva'];

export function computeEconomyScores(
  economies: EconomyRadarProfile[],
  weights: MacroWeights,
  overrides?: Partial<Record<RadarEconomyCode, DilemaOverride>>
): Record<RadarEconomyCode, EconomyScoreResult> {
  const groups: Record<'g' | 'i' | 'b', Array<{ key: MacroMetricKey; dir: 1 | -1 | 0 }>> = {
    g: [
      { key: 'gdpGrowth', dir: 1 },
      { key: 'unemployment', dir: -1 },
      { key: 'equityReturn6m', dir: 1 },
    ],
    i: [{ key: 'inflation', dir: 0 }],
    b: [
      { key: 'debtPctGdp', dir: -1 },
      { key: 'fiscalBalancePctGdp', dir: 1 },
      { key: 'currentAccountPctGdp', dir: 1 },
      { key: 'savingsPctGdp', dir: 1 },
    ],
  };

  const zTransform = (key: MacroMetricKey, dir: 1 | -1 | 0) => {
    const rawVals = economies.map((eco) => {
      const v = getMetricValue(eco, key, overrides);
      if (v === null) return null;
      return dir === 0 ? -Math.abs(v - 2) : dir * v;
    });
    const m = avgFinite(rawVals);
    if (m === null) return () => null;
    const valid = rawVals.filter((x): x is number => x !== null);
    const variance = valid.reduce((acc, x) => acc + (x - m) ** 2, 0) / (valid.length || 1);
    const sd = Math.sqrt(variance) || 1;
    return (eco: EconomyRadarProfile) => {
      const v = getMetricValue(eco, key, overrides);
      if (v === null) return null;
      const g = dir === 0 ? -Math.abs(v - 2) : dir * v;
      return clamp((g - m) / sd, -2, 2);
    };
  };

  const fns = {
    g: groups.g.map((x) => zTransform(x.key, x.dir)),
    i: groups.i.map((x) => zTransform(x.key, x.dir)),
    b: groups.b.map((x) => zTransform(x.key, x.dir)),
  };

  const c10 = (z: number | null) => (z === null ? 5.5 : clamp(5.5 + 2.25 * z, 1, 10));
  const c5 = (a: number) => clamp(3 + 8 * (a - 0.5), 1, 5);
  const tw = weights.g + weights.i + weights.b || 1;

  const temp: Record<string, EconomyScoreResult> = {};

  for (const eco of economies) {
    const zg = avgFinite(fns.g.map((fn) => fn(eco)));
    const zi = avgFinite(fns.i.map((fn) => fn(eco)));
    const zb = avgFinite(fns.b.map((fn) => fn(eco)));

    const wg = zg !== null ? weights.g : 0;
    const wi = zi !== null ? weights.i : 0;
    const wb = zb !== null ? weights.b : 0;
    const activeW = wg + wi + wb || tw;
    const Z = ((zg ?? 0) * wg + (zi ?? 0) * wi + (zb ?? 0) * wb) / activeW;

    const real = getMetricValue(eco, 'realRateExPost', overrides) ?? 0;
    const desc = getMetricValue(eco, 'pricedIn12m', overrides) ?? 0;
    const rate = getMetricValue(eco, 'policyRate', overrides) ?? 2.5;
    // Policy tightness: real rate (50%), priced-in 12m (30%), nominal level (20%)
    const a = 0.5 * clamp((real + 2.5) / 5.5, 0, 1) + 0.3 * clamp((desc + 100) / 200, 0, 1) + 0.2 * clamp(rate / 6, 0, 1);
    const p = c5(a);

    temp[eco.code] = {
      code: eco.code,
      macro: c10(Z),
      macroRank: 1,
      growthScore: c10(zg),
      inflationScore: c10(zi),
      balanceScore: c10(zb),
      policy: p,
      posture: POSTURE_LABELS[Math.round(p)] ?? 'neutral',
    };
  }

  economies
    .map((e) => e.code)
    .sort((x, y) => temp[y].macro - temp[x].macro)
    .forEach((code, idx) => {
      temp[code].macroRank = idx + 1;
    });

  return temp as Record<RadarEconomyCode, EconomyScoreResult>;
}

export function buildAutoSignals(
  economies: EconomyRadarProfile[],
  overrides?: Partial<Record<RadarEconomyCode, DilemaOverride>>
): Array<{ title: string; matches: EconomyRadarProfile[] }> {
  const defs: Array<{ title: string; test: (eco: EconomyRadarProfile) => boolean }> = [
    {
      title: 'Curva 10a−3m invertida (< 0 pp)',
      test: (e) => {
        const v = getMetricValue(e, 'slope10y3m', overrides);
        return v !== null && v < 0;
      },
    },
    {
      title: 'Tipo real ex-post negativo',
      test: (e) => {
        const v = getMetricValue(e, 'realRateExPost', overrides);
        return v !== null && v < 0;
      },
    },
    {
      title: 'IPC igual o superior al 3 %',
      test: (e) => {
        const v = getMetricValue(e, 'inflation', overrides);
        return v !== null && v >= 3;
      },
    },
    {
      title: 'Rendimiento real 10a negativo',
      test: (e) => {
        const v = getMetricValue(e, 'real10y', overrides);
        return v !== null && v < 0;
      },
    },
    {
      title: 'Descuentan recortes (−50 pb o más)',
      test: (e) => {
        const v = getMetricValue(e, 'pricedIn12m', overrides);
        return v !== null && v <= -50;
      },
    },
    {
      title: 'Deuda pública ≥ 100 % del PIB',
      test: (e) => {
        const v = getMetricValue(e, 'debtPctGdp', overrides);
        return v !== null && v >= 100;
      },
    },
    {
      title: 'Déficit fiscal ≤ −4 % del PIB',
      test: (e) => {
        const v = getMetricValue(e, 'fiscalBalancePctGdp', overrides);
        return v !== null && v <= -4;
      },
    },
  ];
  return defs.map((d) => ({
    title: d.title,
    matches: economies.filter(d.test),
  }));
}

function buildAssetMoves(
  assets: EconomyDilemaConfig['assets'],
  surpriseBp: number
): EvaluatedAssetMove[] {
  const mag = Math.min(1, Math.abs(surpriseBp) / 60);
  return assets.map((a) => {
    const val = Math.sign(surpriseBp) * a.sign * a.weight * mag;
    const ab = Math.abs(val);
    const label =
      Math.abs(surpriseBp) < 10
        ? '≈ sin sorpresa'
        : `${val > 0 ? '▲ sube' : '▼ baja'} ${ab >= 0.5 ? 'fuerte' : ab >= 0.25 ? 'moderada' : 'leve'}`;
    return {
      name: a.name,
      why: a.why,
      value: val,
      abs: ab,
      label,
    };
  });
}

export function evaluateDilema(
  eco: EconomyRadarProfile,
  override?: DilemaOverride
): EvaluatedDilema {
  const cfg = MACRO_DILEMMAS[eco.code];
  const pricedIn =
    typeof override?.pricedIn === 'number' && Number.isFinite(override.pricedIn)
      ? override.pricedIn
      : cfg.pricedInDefaultBp;
  const bpA =
    typeof override?.bpA === 'number' && Number.isFinite(override.bpA) ? override.bpA : cfg.bpA;
  const bpB =
    typeof override?.bpB === 'number' && Number.isFinite(override.bpB) ? override.bpB : cfg.bpB;

  const watches: EvaluatedWatch[] = cfg.watches.map((w) => {
    const def = AXIS_MAP[w.key];
    const value = getMetricValue(eco, w.key, { [eco.code]: { pricedIn } });
    const range = def.max - def.min || 1;
    if (value === null) {
      return {
        key: w.key,
        label: def.label,
        unit: def.unit,
        op: w.op,
        threshold: w.threshold,
        branch: w.branch,
        msg: w.msg,
        value: null,
        min: def.min,
        max: def.max,
        on: false,
        near: false,
        pressure: 0.5,
      };
    }
    const on = w.op === '>' ? value > w.threshold : value < w.threshold;
    const d = (w.op === '>' ? value - w.threshold : w.threshold - value) / (range * 0.1);
    const pressure = clamp((d + 1) / 2, 0, 1);
    const near = !on && Math.abs(value - w.threshold) <= range * 0.04;
    return {
      key: w.key,
      label: def.label,
      unit: def.unit,
      op: w.op,
      threshold: w.threshold,
      branch: w.branch,
      msg: w.msg,
      value,
      min: def.min,
      max: def.max,
      on,
      near,
      pressure,
    };
  });

  const leanA = watches.filter((w) => w.branch === 'A').reduce((s, w) => s + w.pressure, 0);
  const leanB = watches.filter((w) => w.branch === 'B').reduce((s, w) => s + w.pressure, 0);
  const lean = (leanA - leanB) / (leanA + leanB + 1);
  const alertCountA = watches.filter((w) => w.on && w.branch === 'A').length;
  const alertCountB = watches.filter((w) => w.on && w.branch === 'B').length;
  const totalAlerts = watches.filter((w) => w.on).length;
  const hasNear = watches.some((w) => w.near);

  const leanText =
    Math.abs(lean) < 0.12
      ? leanA + leanB > 0.9
        ? 'Señales mixtas: el panorama está en equilibrio'
        : 'Sin presión clara: hoy no se inclina'
      : lean > 0
        ? `Hoy pesa más «${cfg.branchA.name}»`
        : `Hoy pesa más «${cfg.branchB.name}»`;

  const surpriseA = bpA - pricedIn;
  const surpriseB = bpB - pricedIn;

  return {
    code: eco.code,
    watches,
    alertCountA,
    alertCountB,
    totalAlerts,
    hasNear,
    leanA,
    leanB,
    lean,
    leanText,
    pricedIn,
    bpA,
    bpB,
    surpriseA,
    surpriseB,
    movesA: buildAssetMoves(cfg.assets, surpriseA),
    movesB: buildAssetMoves(cfg.assets, surpriseB),
  };
}

export function defaultMacroState(): MacroDilemaPersistedState {
  return {
    horizon: 'medio',
    zoneMode: 'economy',
    zScale: false,
    showAvg: true,
    heatmapZ: true,
    heatmapSort: 'm',
    heatmapDir: 1,
    weights: { g: 40, i: 30, b: 30 },
    rankSort: 'macro',
    axisDirOverrides: { economy: {}, currency: {} },
    selectedDilema: 'USA',
    assetView: 'ab',
    overrides: {},
  };
}

export function loadMacroState(): MacroDilemaPersistedState {
  const base = defaultMacroState();
  try {
    const raw = localStorage.getItem(MACRO_STATE_KEY);
    if (!raw) return base;
    const j = JSON.parse(raw) as Partial<MacroDilemaPersistedState>;
    return {
      horizon: j.horizon && HORIZONS[j.horizon] ? j.horizon : base.horizon,
      zoneMode:
        j.zoneMode === 'none' || j.zoneMode === 'economy' || j.zoneMode === 'currency'
          ? j.zoneMode
          : base.zoneMode,
      zScale: typeof j.zScale === 'boolean' ? j.zScale : base.zScale,
      showAvg: typeof j.showAvg === 'boolean' ? j.showAvg : base.showAvg,
      heatmapZ: typeof j.heatmapZ === 'boolean' ? j.heatmapZ : base.heatmapZ,
      heatmapSort: typeof j.heatmapSort === 'string' ? j.heatmapSort : base.heatmapSort,
      heatmapDir: j.heatmapDir === -1 ? -1 : 1,
      weights:
        j.weights &&
        Number.isFinite(j.weights.g) &&
        Number.isFinite(j.weights.i) &&
        Number.isFinite(j.weights.b)
          ? j.weights
          : base.weights,
      rankSort: j.rankSort === 'policy' ? 'policy' : 'macro',
      axisDirOverrides: {
        economy: j.axisDirOverrides?.economy ?? {},
        currency: j.axisDirOverrides?.currency ?? {},
      },
      selectedDilema:
        j.selectedDilema && MACRO_DILEMMAS[j.selectedDilema]
          ? j.selectedDilema
          : base.selectedDilema,
      assetView: j.assetView === 'A' || j.assetView === 'B' ? j.assetView : 'ab',
      overrides: j.overrides && typeof j.overrides === 'object' ? j.overrides : {},
    };
  } catch {
    return base;
  }
}

export function saveMacroState(state: MacroDilemaPersistedState): void {
  try {
    localStorage.setItem(MACRO_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}
