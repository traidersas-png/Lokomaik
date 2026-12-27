export interface AssetMeta {
  symbol: string;
  name: string;
  category: string;
  role: 'Cíclico' | 'Defensivo' | 'Cobertura' | 'Mercado' | 'Renta Fija' | 'Mega-Cap';
  color: string;
  shortDesc: string;
  drivers: string;
}

export const ASSET_META: Record<string, AssetMeta> = {
  SPY: {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF',
    category: 'Índice EE.UU.',
    role: 'Mercado',
    color: '#3B82F6',
    shortDesc: 'Replica las 500 mayores empresas cotizadas de EE.UU. Es el termómetro principal del riesgo global.',
    drivers: 'Liquidez Fed, beneficios empresariales, tipos a 10 años y flujos de opciones 0DTE.',
  },
  SPX: {
    symbol: 'SPX',
    name: 'Índice S&P 500 (Contado)',
    category: 'Índice EE.UU.',
    role: 'Mercado',
    color: '#2563EB',
    shortDesc: 'Índice institucional de referencia en EE.UU.; concentra el mayor volumen de opciones y cobertura gamma.',
    drivers: 'Flujo de creadores de mercado (GEX), datos macro de EE.UU. y rendimientos del Tesoro.',
  },
  QQQ: {
    symbol: 'QQQ',
    name: 'Invesco Nasdaq 100 ETF',
    category: 'Índice Tecnología',
    role: 'Cíclico',
    color: '#6366F1',
    shortDesc: 'Agrupa las 100 mayores compañías tecnológicas y de crecimiento no financieras del Nasdaq.',
    drivers: 'Tipos reales a 10 años, expectativas de IA/semiconductores y dólar (DXY).',
  },
  NDX: {
    symbol: 'NDX',
    name: 'Índice Nasdaq 100 (Contado)',
    category: 'Índice Tecnología',
    role: 'Cíclico',
    color: '#4F46E5',
    shortDesc: 'Referencia institucional para la renta variable de crecimiento y alta duración.',
    drivers: 'Rentabilidad del bono a 10A, resultados big-tech y volatilidad VXN/VIX.',
  },
  IWM: {
    symbol: 'IWM',
    name: 'iShares Russell 2000 ETF',
    category: 'Small Caps EE.UU.',
    role: 'Cíclico',
    color: '#F59E0B',
    shortDesc: '2.000 empresas pequeñas y medianas de EE.UU., muy dependientes del crédito interno.',
    drivers: 'Spreads de crédito (HY), expectativas de recorte de tipos y crecimiento doméstico.',
  },
  DIA: {
    symbol: 'DIA',
    name: 'SPDR Dow Jones Industrial ETF',
    category: 'Índice Industrial',
    role: 'Mercado',
    color: '#0EA5E9',
    shortDesc: 'Replica las 30 grandes industriales y blue-chips tradicionales de Estados Unidos.',
    drivers: 'Ciclo industrial, banca tradicional y rotación hacia acciones de valor.',
  },
  TLT: {
    symbol: 'TLT',
    name: 'iShares Bonos Tesoro +20 Años',
    category: 'Renta Fija EE.UU.',
    role: 'Cobertura',
    color: '#0891B2',
    shortDesc: 'Deuda soberana estadounidense de largo plazo. Sube cuando bajan las rentabilidades o hay miedo.',
    drivers: 'Inflación esperada, subastas del Tesoro, déficit fiscal y política de la Fed.',
  },
  HYG: {
    symbol: 'HYG',
    name: 'iShares Bonos High Yield',
    category: 'Crédito Corporativo',
    role: 'Cíclico',
    color: '#EA580C',
    shortDesc: 'Deuda corporativa de alto rendimiento (bonos basura). Anticipa tensiones de liquidez.',
    drivers: 'Riesgo de impago, apetito por riesgo (Risk-On/Off) y condiciones financieras.',
  },
  GLD: {
    symbol: 'GLD',
    name: 'SPDR Oro Físico ETF',
    category: 'Materias Primas',
    role: 'Cobertura',
    color: '#D97706',
    shortDesc: 'Respaldado por lingotes de oro. Activo refugio frente a inflación, deuda y riesgo geopolítico.',
    drivers: 'Tipos reales (TIPS), debilidad del dólar y compras de bancos centrales.',
  },
  NVDA: {
    symbol: 'NVDA',
    name: 'Nvidia Corporation',
    category: 'Semiconductores · IA',
    role: 'Mega-Cap',
    color: '#10B981',
    shortDesc: 'Líder mundial en chips de inteligencia artificial y centros de datos. Gran peso en SPY y QQQ.',
    drivers: 'Gasto capex de hyperscalers, restricciones comerciales y flujo call semanal.',
  },
  AAPL: {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    category: 'Tecnología Consumo',
    role: 'Mega-Cap',
    color: '#64748B',
    shortDesc: 'Gigante de hardware y servicios; suele actuar como refugio relativo dentro de big-tech.',
    drivers: 'Ciclo iPhone, demanda en China, recompras de acciones y tipos de interés.',
  },
  MSFT: {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    category: 'Software y Nube',
    role: 'Mega-Cap',
    color: '#0284C7',
    shortDesc: 'Líder en software empresarial, nube Azure e integración corporativa de IA.',
    drivers: 'Crecimiento de Azure, gasto IT empresarial y múltiplos de valoración.',
  },
  TSLA: {
    symbol: 'TSLA',
    name: 'Tesla, Inc.',
    category: 'Auto y Energía',
    role: 'Mega-Cap',
    color: '#EF4444',
    shortDesc: 'Fabricante de vehículos eléctricos y almacenamiento energético con altísima beta y opciones.',
    drivers: 'Entregas trimestrales, márgenes brutos, conducción autónoma y flujos minoristas.',
  },
  META: {
    symbol: 'META',
    name: 'Meta Platforms, Inc.',
    category: 'Comunicación Digital',
    role: 'Mega-Cap',
    color: '#3B82F6',
    shortDesc: 'Propietaria de Instagram, Facebook y WhatsApp; barómetro clave de publicidad digital.',
    drivers: 'Inversión publicitaria global, monetización de IA y gasto en infraestructura.',
  },
  AMZN: {
    symbol: 'AMZN',
    name: 'Amazon.com, Inc.',
    category: 'Comercio y Nube',
    role: 'Mega-Cap',
    color: '#F97316',
    shortDesc: 'Dominante en comercio electrónico global y computación en la nube (AWS).',
    drivers: 'Consumo estadounidense, crecimiento de AWS y costes logísticos/energía.',
  },
  XLK: {
    symbol: 'XLK',
    name: 'Sector Tecnología (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#6366F1',
    shortDesc: 'Software, hardware y semiconductores del S&P 500. El sector de mayor ponderación del índice.',
    drivers: 'Tipos a 10 años, ciclo de inversión en IA y beneficios trimestrales.',
  },
  XLC: {
    symbol: 'XLC',
    name: 'Sector Comunicaciones (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#8B5CF6',
    shortDesc: 'Plataformas digitales, medios y telecomunicaciones (Meta, Alphabet, Netflix).',
    drivers: 'Publicidad digital, suscripciones y rotación hacia crecimiento.',
  },
  XLF: {
    symbol: 'XLF',
    name: 'Sector Financiero (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#0EA5E9',
    shortDesc: 'Grandes bancos, aseguradoras, brókeres y gestoras de activos estadounidenses.',
    drivers: 'Pendiente de la curva de tipos (10A−2A), crédito y actividad de fusiones.',
  },
  XLI: {
    symbol: 'XLI',
    name: 'Sector Industrial (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#14B8A6',
    shortDesc: 'Aeroespacial, defensa, maquinaria pesada, transporte y logística.',
    drivers: 'PMIs manufactureros, gasto fiscal/defensa e inversión en infraestructura.',
  },
  XLY: {
    symbol: 'XLY',
    name: 'Consumo Discrecional (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#F59E0B',
    shortDesc: 'Bienes y servicios no esenciales (Amazon, Tesla, retail, viajes y ocio).',
    drivers: 'Confianza del consumidor, empleo, salarios reales y precio de la gasolina.',
  },
  XLE: {
    symbol: 'XLE',
    name: 'Sector Energía (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#EA580C',
    shortDesc: 'Petroleras integradas, refinadoras y servicios energéticos (Exxon, Chevron).',
    drivers: 'Precio del crudo WTI/Brent, decisiones de la OPEP+ y geopolítica.',
  },
  XLV: {
    symbol: 'XLV',
    name: 'Sector Salud (SPDR)',
    category: 'ETF Sectorial',
    role: 'Defensivo',
    color: '#10B981',
    shortDesc: 'Farmacéuticas, biotecnología, aseguradoras médicas y equipos sanitarios.',
    drivers: 'Flujos defensivos en caídas, regulación sanitaria y lanzamientos de fármacos.',
  },
  XLP: {
    symbol: 'XLP',
    name: 'Consumo Básico (SPDR)',
    category: 'ETF Sectorial',
    role: 'Defensivo',
    color: '#22C55E',
    shortDesc: 'Alimentación, bebidas y productos del hogar de demanda estable todo el ciclo.',
    drivers: 'Aversión al riesgo (Risk-Off), inflación de costes y búsqueda de dividendos.',
  },
  XLB: {
    symbol: 'XLB',
    name: 'Sector Materiales (SPDR)',
    category: 'ETF Sectorial',
    role: 'Cíclico',
    color: '#A16207',
    shortDesc: 'Químicas, minería de metales, acero, cobre, oro y materiales industriales.',
    drivers: 'Estímulos en China, ciclo global de materias primas y dólar.',
  },
  XLU: {
    symbol: 'XLU',
    name: 'Sector Eléctricas / Utilities (SPDR)',
    category: 'ETF Sectorial',
    role: 'Defensivo',
    color: '#06B6D4',
    shortDesc: 'Compañías eléctricas y de suministro regulado con dividendos elevados.',
    drivers: 'Caída de rendimientos de bonos, demanda eléctrica de centros de datos y aversión al riesgo.',
  },
  XLRE: {
    symbol: 'XLRE',
    name: 'Sector Inmobiliario / REITs (SPDR)',
    category: 'ETF Sectorial',
    role: 'Defensivo',
    color: '#EC4899',
    shortDesc: 'Fideicomisos inmobiliarios de torres, centros logísticos, oficinas y residencial.',
    drivers: 'Muy sensible al nivel de tipos a 10 años y condiciones de refinanciación.',
  },
};

export function getAssetMeta(symbol: string, fallbackLabel?: string): AssetMeta {
  const key = symbol.toUpperCase();
  if (ASSET_META[key]) return ASSET_META[key];
  return {
    symbol: key,
    name: fallbackLabel ?? key,
    category: 'Activo cotizado',
    role: 'Mercado',
    color: '#64748B',
    shortDesc: fallbackLabel
      ? `Instrumento vinculado a ${fallbackLabel}.`
      : `Cotización en tiempo real de ${key}.`,
    drivers: 'Liquidez de mercado, flujos institucionales y contexto macro.',
  };
}

export function resolveChartSymbol(symbol: string): string {
  const up = symbol.toUpperCase();
  if (up === 'SPX') return '^GSPC';
  if (up === 'NDX') return '^NDX';
  return up;
}
