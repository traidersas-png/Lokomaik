export interface MetricExplanation {
  title: string;
  what: string;
  up: string;
  down: string;
  assets: string;
}

export const GLOSSARY: Record<string, MetricExplanation> = {
  // ===== LIQUIDEZ DEL SISTEMA =====
  netLiquidity: {
    title: 'Liquidez Neta del Sistema (WALCL − TGA − ON RRP)',
    what: 'Mide el dinero real disponible en reservas bancarias para absorber deuda y financiar activos de riesgo. Es el mejor indicador de fondo de la “fontanería” de EE. UU.',
    up: 'Más colchón de liquidez: SPX/QQQ ↑ · BTC/Crypto ↑ · HYG ↑ · Oro ↑ · DXY ↓',
    down: 'Drenaje de liquidez y mayor riesgo de estrés: SPX/QQQ ↓ · BTC ↓ · VIX ↑ · DXY ↑',
    assets: 'SPX, QQQ, IWM, BTC-USD, HYG, Oro, DXY',
  },
  walcl: {
    title: 'Balance de la Reserva Federal (WALCL)',
    what: 'Total de activos en manos de la Fed (bonos del Tesoro y MBS). Sube con compras de activos (QE/facilidades) y baja con vencimientos sin reinversión (QT).',
    up: 'Inyección estructural de reservas: Bonos (TLT) ↑ · Bolsas (QQQ/SPX) ↑ · Oro ↑ · USD ↓',
    down: 'Retirada progresiva de respaldo (QT): Tipos reales ↑ · TLT ↓ · Small caps (IWM) ↓',
    assets: 'TLT, US10Y, SPX, QQQ, Oro, DXY',
  },
  tga: {
    title: 'Cuenta General del Tesoro (TGA)',
    what: 'La cuenta corriente del Gobierno de EE. UU. en la Fed. Cuando el Tesoro emite deuda o cobra impuestos y acumula saldo, retira dinero de los bancos; cuando gasta, lo inyecta.',
    up: 'Absorbe liquidez del mercado (efecto restrictivo): Liquidez Neta ↓ · SPX/NDX presión bajista · SOFR ↑',
    down: 'Inyecta liquidez al sistema (efecto expansivo): Reservas ↑ · SPX/QQQ/BTC ↑ · DXY ↓',
    assets: 'SOFR, T-Bills, SPY, QQQ, BTC-USD, DXY',
  },
  rrp: {
    title: 'Reverse Repo Overnight (ON RRP)',
    what: 'Dinero excedente que los fondos monetarios aparcan a diario en la Fed. Si baja porque compran Letras del Tesoro, ese efectivo vuelve a financiar al mercado.',
    up: 'El dinero se refugia en la Fed (sale de riesgo/mercado): Liquidez Neta ↓ · T-Bills demandados',
    down: 'Efectivo saliendo hacia T-Bills/crédito (colchón consumiéndose): apoyo táctico a SPX/QQQ, pero si llega a 0 desaparece el amortiguador',
    assets: 'T-Bills (3M), SOFR, SPY, QQQ, HYG',
  },
  reserves: {
    title: 'Reservas Bancarias Totales (WRESBAL)',
    what: 'Saldos que los bancos comerciales mantienen directamente en la Fed. Si caen demasiado rápido aumenta la tensión en financiación interbancaria (repo).',
    up: 'Sistema bancario holgado: SOFR estable · Crédito (HYG/LQD) ↑ · XLF ↑',
    down: 'Escasez de reservas: riesgo de picos en SOFR, venta forzada de bonos y caídas en XLF/SPX',
    assets: 'XLF, SOFR, KRE, HYG, SPY',
  },
  weeklyFlows: {
    title: 'Atribución de Flujos Semanales',
    what: 'Descompone qué pieza explicó exactamente el cambio semanal de la Liquidez Neta: variación del balance Fed (WALCL), cambio inverso del TGA (−Δ TGA) y del ON RRP (−Δ ON RRP).',
    up: 'Barras verdes grandes (−Δ TGA o −Δ RRP) = impulso neto de liquidez para riesgo (SPX/QQQ/BTC ↑)',
    down: 'Barras rojas grandes (subida del TGA o QT fuerte) = drenaje que suele frenar rallies y elevar VIX',
    assets: 'SPY, QQQ, BTC-USD, TLT, VIX',
  },
  yieldCurve: {
    title: 'Curva de Tipos del Tesoro (3M–30A)',
    what: 'Diferencia entre rendimientos a corto y largo plazo. Una curva invertida (10A < 3M o 2A) refleja política muy restrictiva; un empinamiento brusco (“bull steepening”) suele anticipar recortes o desaceleración.',
    up: 'Pendiente subiendo (10A > 2A): banca (XLF/KRE) ↑ si es por crecimiento; si es por caída rápida del 2A, oro ↑ y cíclicos ↓',
    down: 'Inversión más profunda: margen bancario presionado (KRE ↓) · tecnología larga duración sensible al 10A',
    assets: 'TLT, IEF, SHY, XLF, KRE, USD/JPY, QQQ',
  },
  fundingCorridor: {
    title: 'Corredor Monetario (SOFR · EFFR · IORB)',
    what: 'Compara el coste real de financiación overnight garantizada (SOFR) frente al interés que paga la Fed a los bancos (IORB). Es el termómetro más fiel de estrés en el mercado de repos.',
    up: 'SOFR por encima del IORB (+pb): tensión de efectivo/colateral · VIX ↑ · riesgo de ventas técnicas en SPX y bonos',
    down: 'SOFR bajo IORB: financiación fluida y abundante liquidez · apoya crédito (HYG) y renta variable',
    assets: 'SOFR, T-Bills, XLF, HYG, VIX, SPY',
  },
  hyOas: {
    title: 'Spread High Yield (HY OAS)',
    what: 'Prima de riesgo extra que exigen los inversores para prestar a empresas de baja calidad crediticia frente al Tesoro de EE. UU. Mide miedo real de impago.',
    up: 'Estrés crediticio (risk-off): HYG/JNK ↓ · SPX/IWM ↓ · VIX ↑ · DXY y Oro ↑',
    down: 'Apetito por riesgo y solvencia cómoda: HYG ↑ · IWM/SPX ↑ · VIX ↓',
    assets: 'HYG, JNK, IWM, SPY, VIX, Oro, DXY',
  },
  nfci: {
    title: 'Condiciones Financieras de Chicago (NFCI)',
    what: 'Índice semanal de la Fed que resume el estrés global en crédito, deuda, apalancamiento y mercados. Por debajo de 0 las condiciones son holgadas; por encima de 0 son restrictivas.',
    up: 'Condiciones endureciéndose (hacia >0): múltiplos bursátiles ↓ · IWM/XLY ↓ · USD ↑',
    down: 'Condiciones relajándose (<0): viento de cola para renta variable (SPX/QQQ), cripto y crédito',
    assets: 'SPX, QQQ, IWM, HYG, BTC-USD, DXY',
  },

  // ===== OPCIONES Y GEX =====
  gammaFlip: {
    title: 'Gamma Flip (Cero Gamma)',
    what: 'Nivel de precio exacto donde la exposición gamma agregada de los creadores de mercado cruza de negativa a positiva. Separa dos regímenes de volatilidad distintos.',
    up: 'Precio por encima del Flip (+GEX): los dealers venden subidas y compran caídas → comprime volatilidad y frena movimientos bruscos',
    down: 'Precio por debajo del Flip (−GEX): los dealers venden caídas y compran subidas → amplifica tendencia y dispara el VIX',
    assets: 'SPY, SPX, QQQ, VIX, Futuros ES/NQ',
  },
  callPutWall: {
    title: 'Call Wall / Put Wall y Max Pain',
    what: 'Strikes con mayor concentración de gamma positiva (Call Wall, típica resistencia/imán superior) y negativa (Put Wall, típico soporte/imán inferior). Max Pain es el strike donde expiran sin valor la mayoría de opciones.',
    up: 'Si el precio rompe con fuerza por encima del Call Wall: posible “gamma squeeze” alcista con cobertura acelerada de dealers',
    down: 'Si el precio pierde el Put Wall: riesgo de aceleración bajista al cubrir deltas vendiendo futuros ES/SPY',
    assets: 'SPY, SPX, QQQ, NVDA, VIX',
  },
  netGex: {
    title: 'Exposición Gamma Neta (Net GEX)',
    what: 'Estima cuántos millones de dólares en acciones/futuros tienen que comprar o vender los creadores de mercado por cada movimiento del 1% del subyacente.',
    up: 'Net GEX muy positivo: mercado lateral/amortiguado, reversiones a la media, VIX contenido',
    down: 'Net GEX negativo: rango amplio, velas direccionales rápidas, VIX sensible al alza',
    assets: 'SPY, QQQ, IWM, SPX, VIX',
  },
  pcRatio: {
    title: 'Ratio Put / Call (Volumen y OI)',
    what: 'Mide cuántas opciones Put (protección/bajada) se negocian o mantienen abiertas por cada Call (alcista). Se usa tanto como cobertura institucional como señal contraria en extremos.',
    up: 'P/C elevado (>1.2–1.5): fuerte demanda de cobertura o miedo; si se da en soporte extremo puede preceder rebote por deshacer coberturas',
    down: 'P/C muy bajo (<0.65): complacencia alcista; deja al mercado vulnerable ante noticias negativas',
    assets: 'SPY, QQQ, VIX, SPX',
  },
  gexProfile: {
    title: 'Perfil de Exposición por Strike',
    what: 'Muestra dónde se concentra la cobertura de los creadores de mercado (Gamma), la curva acumulada (cruce cero), el Open Interest, el volumen del día o la volatilidad implícita (Smile IV).',
    up: 'Barras verdes altas actúan como freno/imán (estabilizan el precio en esa zona)',
    down: 'Barras rojas altas señalan zonas frágiles donde una ruptura puede acelerar el precio',
    assets: 'Subyacente seleccionado, VIX, Futuros ES/NQ',
  },
  hedgingLevels: {
    title: 'Niveles de Cobertura de Creadores',
    what: 'Lista priorizada de los strikes críticos donde el cambio de delta obliga a los dealers a ejecutar compras o ventas mecánicas en el subyacente.',
    up: 'En niveles de Gamma + los dealers actúan en contra del movimiento (compran caída, venden subida)',
    down: 'En aceleradores Gamma − actúan a favor del movimiento (amplifican rupturas)',
    assets: 'Activo seleccionado, ES/NQ, opciones 0DTE',
  },
  gexMatrix: {
    title: 'Matriz Gamma (Strike × Expiración)',
    what: 'Mapa de calor 2D que revela no solo qué strike concentra gamma, sino qué vencimiento manda. Los vencimientos más cercanos (0–7 DTE) tienen mayor peso intradía.',
    up: 'Zonas verde intenso en vencimientos cercanos = fuerte anclaje de precio hasta esa fecha',
    down: 'Zonas rojo intenso cerca del spot = riesgo de barrida rápida de liquidez si se pierde ese nivel',
    assets: 'SPY, QQQ, SPX, ETFs sectoriales',
  },
  termStructure: {
    title: 'Estructura Temporal (IV ATM y GEX)',
    what: 'Compara la volatilidad implícita “at-the-money” y la gamma neta a lo largo de los próximos vencimientos. Permite detectar eventos descontados (IPC, Fed, resultados).',
    up: 'IV más alta en vencimientos cercanos (backwardation): miedo inmediato o catalizador inminente · VIX ↑',
    down: 'IV más baja en el corto plazo (contango): entorno normal de calma · favorece estrategias de venta de prima',
    assets: 'VIX, UVXY/SVXY, SPY, QQQ',
  },
  unusualFlow: {
    title: 'Flujo de Mayor Prima en la Sesión',
    what: 'Contratos ordenados por dinero estimado negociado hoy (Volumen × Último precio × 100). Cuando Vol/OI ≥ 1.5x indica apertura probable de posiciones nuevas relevantes.',
    up: 'Concentración de prima en Calls OTM con Vol/OI alto: apuestas direccionales alcistas o cierre urgente de cortos',
    down: 'Concentración en Puts con Vol/OI alto: cobertura institucional agresiva o apuesta bajista en el subyacente',
    assets: 'Subyacente seleccionado y su sector',
  },

  // ===== DARK POOL Y ROTACIÓN =====
  briefing: {
    title: 'Briefing Institucional de la Sesión',
    what: 'Resumen cruzado de las 4 capas institucionales del mercado: liquidez Fed (4 semanas), rotación sectorial en opciones, régimen gamma de SPY y volumen corto off-exchange de FINRA.',
    up: 'Alineación alcista: Liquidez + · Rotación Cíclicos · +GEX · Short Ratio bajando → favorece compras en retrocesos',
    down: 'Alineación defensiva: Liquidez − · Rotación Defensivos · −GEX · Short Ratio >50% → favorece cautela o coberturas',
    assets: 'SPY, QQQ, IWM, XLU/XLP vs XLK/XLY',
  },
  sectorSkew: {
    title: 'Rotación Sectorial por Prima de Opciones',
    what: 'Compara el balance neto de primas Call vs Put entre sectores cíclicos (XLK, XLF, XLI, XLY) y defensivos (XLV, XLP, XLU) usando cadenas reales de CBOE.',
    up: 'Skew positivo fuerte en XLK/XLY/XLI/XLF: posicionamiento risk-on y apetito por crecimiento económico',
    down: 'Mayor flujo relativo en XLU/XLP/XLV o skew negativo general: rotación defensiva (cautela institucional)',
    assets: 'XLK, XLF, XLI, XLY, XLE, XLV, XLP, XLU, SPY',
  },
  finraShortRatio: {
    title: 'FINRA RegSHO Short Volume Ratio',
    what: 'Porcentaje del volumen off-exchange (dark pools/mayoristas) marcado como venta en corto cada día. Incluye ventas cortas reales y coberturas de creadores de mercado.',
    up: 'Subida sostenida sobre 50%: mayor presión vendedora o cobertura institucional intensa · aumenta probabilidad de compresión si el precio aguanta soporte',
    down: 'Descenso hacia 35–42% junto a precio subiendo: compras orgánicas más limpias y menor resistencia oculta',
    assets: 'SPY, QQQ, IWM, NVDA, AAPL, TSLA, TLT, GLD, HYG',
  },
  volumeNodes: {
    title: 'Zonas Imán de Volumen Institucional (POC 1M)',
    what: 'Niveles de precio donde se intercambió mayor cantidad de acciones en el último mes (Point of Control y nodos secundarios). Suelen actuar como soporte, resistencia o imán de precio.',
    up: 'Precio consolidando sobre el POC: el volumen institucional actúa como soporte de referencia',
    down: 'Precio rechazado bajo el POC: ese nivel pasa a actuar como techo/resistencia relevante',
    assets: 'Ticker seleccionado (exportable a TradingView)',
  },

  // ===== FLUJO DE DINERO Y ROTACIÓN =====
  moneyFlow: {
    title: 'Mapa de Flujo de Dinero y Rotación Sectorial',
    what: 'Rastrea hacia dónde entra y de dónde sale el capital institucional usando los 11 ETFs sectoriales SPDR y más de 100 acciones líderes (tecnología, finanzas, salud, energía, defensa, materiales, eléctricas e inmobiliario).',
    up: 'Dinero entrando en cíclicos/growth (XLK, XLY, XLF, XLI) frente a defensivos → entorno risk-on que respalda subidas de SPX y QQQ',
    down: 'Dinero rotando a defensivos (XLP, XLU, XLV, XLRE) o saliendo con volumen → señal temprana de cautela o toma de beneficios',
    assets: '11 ETFs SPDR (XLK–XLRE), SPY, QQQ, líderes sectoriales',
  },
  rrgQuadrant: {
    title: 'Gráfico de Rotación Relativa (RRG vs SPY)',
    what: 'Compara simultáneamente la fuerza relativa de 20 días (tendencia media vs SPY) y el momento de 5 días (aceleración semanal vs SPY). Los sectores suelen rotar en sentido horario.',
    up: 'Liderando (arriba-der.): dinero entrando y superando al mercado · Mejorando (arriba-izq.): rotación temprana entrando',
    down: 'Debilitando (abajo-der.): pérdida de impulso / toma de beneficios · Rezagado (abajo-izq.): dinero saliendo frente al SPY',
    assets: 'ETFs sectoriales SPDR vs SPY',
  },
  cmf20: {
    title: 'Chaikin Money Flow 20D (CMF)',
    what: 'Mide si el volumen real de las últimas 20 sesiones se concentra en la parte alta de cada vela (acumulación institucional) o en la parte baja (distribución/venta). Va de −1.00 a +1.00.',
    up: 'CMF > +0.10: presión compradora real respaldada por volumen (acumulación)',
    down: 'CMF < −0.10: presión vendedora institucional con cierres débiles (distribución)',
    assets: 'Sectores y acciones líderes monitoreadas',
  },
  relativeStrength: {
    title: 'Fuerza Relativa (RS vs SPY)',
    what: 'Diferencia exacta en puntos porcentuales entre el rendimiento de un sector o acción y el S&P 500 (SPY). Permite detectar liderazgo real incluso cuando el mercado cae.',
    up: 'RS positiva: el capital prefiere este sector/acción por encima del índice general',
    down: 'RS negativa: flujo saliendo hacia otras áreas con mejor rentabilidad ajustada',
    assets: 'SPY frente a cada sector y acción líder',
  },
  sectorBreadth: {
    title: 'Amplitud Interna del Sector (%)',
    what: 'Porcentaje de acciones líderes dentro de un sector que cotizan en positivo en 1D, 5D o 20D. Diferencia un rally sano y generalizado de uno sostenido solo por 1 o 2 megacaps.',
    up: 'Amplitud > 65%: entrada de dinero amplia y sana dentro del sector',
    down: 'Amplitud < 35% aunque el ETF aguante: rally estrecho y frágil ante correcciones',
    assets: 'Cesta de líderes de cada sector',
  },
  unusualVolume: {
    title: 'Volumen Relativo Anómalo (Vol / Media 20D)',
    what: 'Compara el volumen negociado en la última sesión frente a la media de los últimos 20 días. Valores ≥ 1.3x–1.5x suelen revelar posicionamiento institucional relevante.',
    up: 'Volumen alto con cierre fuerte y CMF positivo: ruptura o acumulación institucional',
    down: 'Volumen alto con cierre débil y CMF negativo: capitulación o distribución fuerte',
    assets: 'Acciones líderes y ETFs sectoriales',
  },

  // ===== RADAR GLOBAL (10 ECONOMÍAS) =====
  macroRadar: {
    title: 'Radar Macroeconómico Global (0–100)',
    what: 'Compara simultáneamente las 10 principales economías en crecimiento, control de inflación, empleo, sector exterior, masa monetaria y momento bursátil. Cada eje está normalizado para lectura visual inmediata.',
    up: 'Área más amplia = mejor equilibrio entre crecimiento, inflación cerca del 2%, empleo y bolsa fuerte → suele atraer flujos de capital y apoyar su índice y divisa',
    down: 'Área contraída = desaceleración, inflación desviada o paro alto → riesgo de recortes de tipos, presión en divisa y debilidad relativa bursátil',
    assets: 'Índices nacionales (SPX, DAX, N225, FTSE...) y divisas G10/CNY',
  },
  policyRadar: {
    title: 'Radar de Política Monetaria y Fiscal (0–100)',
    what: 'Mide el grado de restricción de cada banco central, su tipo real ex-post, coste soberano a 10A, pendiente de curva (10A−3M), margen de recorte, disciplina fiscal y fuerza de su divisa.',
    up: 'Mayor restricción y tipo real alto: favorece su divisa vía “carry trade” (ej. USD, AUD, GBP), pero encarece financiación e impacta bonos largos',
    down: 'Tipos bajos/negativos y margen escaso: divisa usada como financiación (ej. CHF, JPY) · suele impulsar exportadores si la economía aguanta',
    assets: 'EUR/USD, USD/JPY, GBP/USD, USD/CHF, USD/CAD, AUD/USD, NZD/USD, USD/CNY, Bonos soberanos 10A',
  },
  gdpGrowth: {
    title: 'Crecimiento del PIB Real (YoY %)',
    what: 'Ritmo anual al que crece la producción económica ajustada por inflación.',
    up: 'Más crecimiento: bolsa local ↑ · divisas cíclicas ↑ · rendimiento bono 10A ↑ · materias primas ↑ (si es EE. UU./China)',
    down: 'Desaceleración/recesión: bonos soberanos ↑ (yields ↓) · oro ↑ · expectativas de recortes de tipos ↑',
    assets: 'Índice bursátil local, Bono 10A, Divisa local, Cobre/Petróleo',
  },
  inflation: {
    title: 'Inflación IPC Anual (%)',
    what: 'Variación anual de los precios al consumidor. Los bancos centrales G10 suelen tener un objetivo en torno al 2%.',
    up: 'Más inflación: banco central más duro (hawkish) → tipos y bono 10A ↑ · divisa ↑ · bonos y growth (QQQ) ↓',
    down: 'Desinflación hacia el 2%: más margen para recortes → TLT/bonos ↑ · bolsa ↑ · divisa tiende a moderar',
    assets: 'Bonos 2A/10A, Divisa local, Oro, QQQ/Tech',
  },
  unemployment: {
    title: 'Tasa de Desempleo (%)',
    what: 'Porcentaje de la población activa sin empleo. Es un termómetro clave de presión salarial y del ciclo económico.',
    up: 'Paro subiendo: presión salarial baja → banco central más dovish → yields ↓ · divisa ↓ · riesgo recesión en cíclicos',
    down: 'Mercado laboral muy tenso: consumo sólido y riesgo de inflación de servicios → tipos altos por más tiempo · divisa ↑',
    assets: 'Bonos 2A, Divisa local, XLY/Consumo, SPX',
  },
  currentAccount: {
    title: 'Cuenta Corriente (% PIB)',
    what: 'Saldo comercial y de rentas frente al exterior. Un superávit implica que el país exporta más capital/bienes de los que importa.',
    up: 'Superávit sólido (ej. Suiza, Japón, Alemania, China): respaldo estructural para la divisa en momentos de estrés',
    down: 'Déficit amplio (ej. EE. UU., Reino Unido, Nueva Zelanda): mayor dependencia de flujos de capital extranjero',
    assets: 'Divisa local (CHF, JPY, NZD, GBP, USD)',
  },
  fiscalBalance: {
    title: 'Balance Fiscal (% PIB)',
    what: 'Diferencia entre ingresos y gastos del gobierno central. Un déficit elevado exige emitir más deuda pública.',
    up: 'Superávit o déficit contenido: menos presión de oferta de bonos → curva soberana más estable',
    down: 'Déficit profundo (>5%): fuerte emisión de deuda → riesgo de primas de plazo más altas (yield 10A ↑, TLT ↓) y apoyo nominal al oro',
    assets: 'Bonos 10A/30A, Oro, Divisa local',
  },
  debtToGdp: {
    title: 'Deuda Pública (% PIB)',
    what: 'Total de deuda del gobierno central en relación al tamaño anual de su economía.',
    up: 'Deuda elevada + tipos altos: mayor carga de intereses, menor margen fiscal y sensibilidad en bonos largos',
    down: 'Deuda contenida (ej. Suiza): perfil refugio soberano, yields bajos y fortaleza en crisis globales',
    assets: 'Bonos soberanos 10A, Oro, CHF/JPY/USD',
  },
  exportsPct: {
    title: 'Apertura Exportadora (% PIB)',
    what: 'Peso de las exportaciones de bienes y servicios en la economía. Muestra cuánta sensibilidad tiene el país a aranceles y comercio global.',
    up: 'Economía muy exportadora (Suiza, Alemania, Zona Euro): muy sensible al PMI global, aranceles y fortaleza de su moneda',
    down: 'Economía más cerrada/interna (EE. UU.): depende más del consumo doméstico y del crédito local',
    assets: 'DAX, SMI, Euro Stoxx 50, AUD/NZD/CAD',
  },
  consumptionPct: {
    title: 'Consumo Privado (% PIB)',
    what: 'Porcentaje del PIB impulsado por el gasto de los hogares.',
    up: 'Peso alto (EE. UU., Reino Unido): el empleo, la hipoteca y los salarios dictan el ciclo económico',
    down: 'Peso menor (China): mayor dependencia de inversión, crédito estatal y exportaciones',
    assets: 'XLY, XLP, SPX, FTSE 100, China A50/FXI',
  },
  savingsPct: {
    title: 'Tasa de Ahorro Bruto (% PIB)',
    what: 'Parte del ingreso nacional que se ahorra en lugar de consumirse.',
    up: 'Ahorro alto (China, Suiza, Japón): mayor capacidad interna de financiar deuda y menor dependencia externa',
    down: 'Ahorro bajo (EE. UU., Reino Unido): mayor necesidad de atraer capital global ofreciendo tipos competitivos',
    assets: 'Bonos soberanos, Divisas refugio, Oro',
  },
  moneySupply: {
    title: 'Crecimiento Masa Monetaria (M2 %)',
    what: 'Velocidad anual de expansión del dinero amplio en la economía.',
    up: 'Expansión monetaria fuerte: suele apoyar precios de activos reales (oro, bolsa, inmuebles) e inflación con retardo de 6–18 meses',
    down: 'Contracción monetaria: frena crédito, consumo e inflación; riesgo de desinflación o debilidad bursátil',
    assets: 'Oro, BTC-USD, SPX, Índices locales',
  },
  policyRate: {
    title: 'Tipo Oficial / Interbancario Corto (%)',
    what: 'Precio de referencia del dinero marcado por el banco central (Fed, BCE, BoJ, BoE, SNB, BoC, RBA, RBNZ, PBoC).',
    up: 'Subidas de tipos: fortalece la divisa local · presiona valoración bursátil y bonos · eleva costes financieros',
    down: 'Recortes de tipos: suele impulsar renta variable, bonos y oro · puede debilitar la divisa frente a otras de mayor tipo',
    assets: 'Pares FX G10, Bonos 2A, Índices locales, Oro',
  },
  rate3m: {
    title: 'Tipo Interbancario / Letra 3M (%)',
    what: 'Coste del dinero a 3 meses. Refleja las expectativas inmediatas del mercado respecto al próximo movimiento del banco central.',
    up: 'Mercado descuenta política más dura o sin recortes próximos → divisa ↑ · bonos cortos ↓',
    down: 'Mercado descuenta recortes cercanos → divisa ↓ · oro/bonos largos ↑',
    assets: 'Pares FX, Futuros de tipos, Bonos 2A',
  },
  yield10y: {
    title: 'Bono Soberano a 10 Años (%)',
    what: 'Tipo libre de riesgo a largo plazo. Sirve de ancla para valorar acciones de crecimiento, hipotecas y deuda corporativa.',
    up: 'Subida rápida del 10A: presión en tecnología (QQQ/XLK) y REITs · USD ↑ · precios de bonos (TLT) ↓',
    down: 'Caída del 10A: alivio para valoración tech y oro · TLT ↑ · si cae por pánico, cíclicos ↓',
    assets: 'TLT, IEF, QQQ, XLK, Oro, USD/JPY',
  },
  slope10y3m: {
    title: 'Pendiente de Curva (10A − 3M)',
    what: 'Diferencia entre el rendimiento a 10 años y el tipo a 3 meses. Una pendiente negativa indica inversión de la curva.',
    up: 'Positiva y ampliándose: normalización o expectativas de crecimiento/inflación futura · favorece banca (XLF)',
    down: 'Invertida (< 0%): política restrictiva frente al largo plazo · señal histórica de enfriamiento económico',
    assets: 'Bancos locales, TLT, SHY, Índices cíclicos',
  },
  realRate: {
    title: 'Tipo Real Ex-Post (Oficial − Inflación)',
    what: 'Rentabilidad real (descontada la inflación) que ofrece el dinero en efectivo de cada economía.',
    up: 'Tipo real positivo alto: imán fuerte para la divisa local (carry) y viento en contra para activos sin cupón (oro si es global)',
    down: 'Tipo real negativo: incentivo a cubrirse en oro, bolsa o activos reales; debilita la moneda',
    assets: 'Oro (XAU), Divisa local, TIP, QQQ',
  },
  equity6m: {
    title: 'Momento Bursátil (6 Meses)',
    what: 'Rendimiento acumulado de los últimos 6 meses del índice bursátil de referencia de cada economía.',
    up: 'Momento positivo líder: atrae flujos internacionales (momentum institucional) y refleja beneficios resistentes',
    down: 'Momento rezagado: suele reflejar presión de tipos, divisa fuerte, debilidad industrial o salida de capitales',
    assets: 'SPX, Euro Stoxx 50, DAX, TSX, Nikkei, SMI, ASX, NZ50, FTSE, Shanghái',
  },
  fx6m: {
    title: 'Fuerza de Divisa (6 Meses vs USD/Cesta)',
    what: 'Variación de la moneda local en 6 meses (positivo = apreciación frente al USD; para EE. UU. se usa el índice DXY).',
    up: 'Divisa fuerte: ayuda a frenar la inflación importada, pero resta margen a grandes empresas exportadoras',
    down: 'Divisa débil: impulsa competitividad exportadora e índices como Nikkei/DAX, pero añade presión inflacionaria',
    assets: 'DXY, EUR/USD, USD/JPY, GBP/USD, USD/CHF, USD/CAD, AUD/USD, NZD/USD, USD/CNY',
  },
};

export function explainCalendarEvent(title: string, currency: string): MetricExplanation {
  const t = title.toLowerCase();
  const ccy = currency.toUpperCase();
  const pairHint =
    ccy === 'USD'
      ? 'DXY, US10Y, SPY/QQQ, Oro'
      : ccy === 'EUR'
        ? 'EUR/USD, DAX, Euro Stoxx 50, Bund 10A'
        : ccy === 'GBP'
          ? 'GBP/USD, FTSE 100, Gilt 10A'
          : ccy === 'JPY'
            ? 'USD/JPY, Nikkei 225, JGB 10A, Oro'
            : ccy === 'CHF'
              ? 'USD/CHF, EUR/CHF, SMI'
              : ccy === 'CAD'
                ? 'USD/CAD, TSX, Petróleo WTI'
                : ccy === 'AUD'
                  ? 'AUD/USD, ASX 200, Cobre/Hierro'
                  : ccy === 'NZD'
                    ? 'NZD/USD, NZ50, Lácteos/Risk FX'
                    : ccy === 'CNY'
                      ? 'USD/CNY, Shanghái/HSI, AUD, Cobre'
                      : `${ccy}, bonos y bolsa local`;

  if (/\bcpi\b|inflation|ipc|core pce|\bpce\b/.test(t)) {
    return {
      title: `Dato de Inflación (${ccy})`,
      what: 'Mide si los precios suben más o menos rápido de lo que espera el consenso. Es uno de los datos con mayor impacto inmediato sobre tipos y valoraciones.',
      up: `Inflación por encima de lo esperado (caliente): ${ccy} ↑ · Tipos/Bonos yield ↑ · Bolsa (tech) y Oro ↓`,
      down: `Inflación más fría de lo esperado: ${ccy} ↓ · Yields ↓ · Bolsa (QQQ/SPX), Bonos largos y Oro ↑`,
      assets: pairHint,
    };
  }

  if (/non-farm|payrolls|nfp|employment|unemployment|claim|adp|jolts|empleo|paro/.test(t)) {
    return {
      title: `Empleo y Mercado Laboral (${ccy})`,
      what: 'Evalúa la fortaleza del empleo y la presión salarial. Determina cuánto espacio tiene el banco central para mantener o bajar tipos.',
      up: `Dato más fuerte de lo previsto (salarios/creación altos): ${ccy} ↑ · Yields ↑ · Bonos ↓ (bolsa mixta según si se teme inflación o se celebra crecimiento)`,
      down: `Dato débil / más paro: ${ccy} ↓ · Yields ↓ · Expectativas de recortes ↑ · Oro y Bonos ↑ · Riesgo de caída en cíclicos`,
      assets: pairHint,
    };
  }

  if (/fomc|fed|ecb|boe|boj|boc|rba|rbnz|snb|rate|interest|monetary|powell|lagarde|bailey|ueda/.test(t)) {
    return {
      title: `Decisión o Comunicación de Banco Central (${ccy})`,
      what: 'Los tipos oficiales y, sobre todo, el tono del comunicado o rueda de prensa (“hawkish” vs “dovish”) redefinen la curva de tipos para los próximos meses.',
      up: `Tono hawkish (tipos más altos o sin recortes): ${ccy} ↑ · Yields 2A/10A ↑ · Bolsa growth y Oro ↓`,
      down: `Tono dovish (recortes o sesgo acomodaticio): ${ccy} ↓ · Yields ↓ · Bolsa, Oro y BTC ↑`,
      assets: pairHint,
    };
  }

  if (/\bgdp\b|\bpib\b|retail sales|ventas minoristas|pmi|ism|industrial|ifo|zew/.test(t)) {
    return {
      title: `Actividad Económica y Sentimiento (${ccy})`,
      what: 'Mide si la economía se acelera o contrae (por encima de 50 en PMI/ISM suele significar expansión).',
      up: `Mejor de lo esperado: ${ccy} ↑ · Bolsa local/cíclicos ↑ · Yields ↑ · Materias primas ↑`,
      down: `Peor de lo esperado: ${ccy} ↓ · Bonos refugio ↑ (yields ↓) · Riesgo de presión en cíclicos y materias primas`,
      assets: pairHint,
    };
  }

  if (/ppi|producer price|ipp/.test(t)) {
    return {
      title: `Precios de Producción (${ccy})`,
      what: 'Inflación en fábrica/mayorista. Adelanta presiones futuras que podrían trasladarse al IPC y al PCE.',
      up: `Más alto de lo esperado: riesgo de IPC caliente → ${ccy} ↑ · Yields ↑ · Bolsa ↓`,
      down: `Más bajo de lo esperado: alivio de márgenes → Yields ↓ · Bolsa y Bonos ↑`,
      assets: pairHint,
    };
  }

  if (/oil|crude|inventories|opec|eia/.test(t)) {
    return {
      title: `Energía e Inventarios de Crudo`,
      what: 'Las variaciones de inventarios de petróleo impactan el precio de la energía y, indirectamente, las expectativas de inflación.',
      up: 'Acumulación de inventarios mayor de lo esperado: Petróleo (CL=F) ↓ · XLE ↓ · alivio inflacionario',
      down: 'Caída de inventarios mayor de lo esperado: Petróleo ↑ · XLE y CAD ↑ · presión alcista en yields',
      assets: 'WTI (CL=F), Brent, XLE, USD/CAD, Yields',
    };
  }

  if (/bond|auction|treasury|subasta/.test(t)) {
    return {
      title: `Subasta de Deuda Soberana (${ccy})`,
      what: 'Mide la demanda real de inversores por financiar al Estado. Una mala subasta (“cola” alta) empuja los rendimientos al alza.',
      up: `Mala demanda (yield adjudicado alto): Yields ↑ · TLT/Bonos ↓ · presión en tecnología (QQQ) · ${ccy} mixto`,
      down: `Fuerte demanda: Yields ↓ · TLT ↑ · alivio en bolsa y activos sensibles a tipos`,
      assets: `Bonos (${ccy}), TLT, ${pairHint}`,
    };
  }

  return {
    title: `Catalizador Macro (${ccy})`,
    what: `Publicación oficial que puede generar volatilidad intradía en ${ccy} y sus bonos soberanos si sorprende frente al consenso.`,
    up: `Por encima del consenso: tiende a fortalecer ${ccy} y elevar rendimientos de deuda local si es dato de crecimiento o precios.`,
    down: `Por debajo del consenso: tiende a debilitar ${ccy} y favorecer bonos refugio si apunta a menor actividad.`,
    assets: pairHint,
  };
}

export function explainMarketSymbol(symbol: string, category: string): MetricExplanation {
  const s = symbol.toUpperCase();
  if (s === '^GSPC' || s === 'SPY' || s === 'ES=F') {
    return {
      title: 'S&P 500 (Referencia Global de Renta Variable)',
      what: 'Las 500 mayores empresas cotizadas de EE. UU. Termómetro principal del apetito por riesgo mundial.',
      up: 'Entorno risk-on: VIX ↓ · HYG/IWM ↑ · AUD/JPY ↑ · Bonos refugio (TLT) ↓ o lateral',
      down: 'Entorno risk-off: VIX ↑ · DXY ↑ · Oro y TLT suelen recibir flujos refugio',
      assets: 'VIX, QQQ, IWM, HYG, DXY, Oro, TLT',
    };
  }
  if (s === '^IXIC' || s === '^NDX' || s === 'QQQ' || s === 'NQ=F') {
    return {
      title: 'Nasdaq 100 (Tecnología y Larga Duración)',
      what: 'Índice muy sensible al tipo real del bono a 10 años, la liquidez neta y el flujo de opciones en megacaps.',
      up: 'Apetito por crecimiento / liquidez amplia: XLK, NVDA, BTC y risk FX ↑ · Yields suelen estar contenidos',
      down: 'Presión en valoración o subida brusca de tipos: QQQ/XLK ↓ · rotación posible a XLU/XLP/XLV',
      assets: 'US10Y, XLK, NVDA, BTC-USD, VIX',
    };
  }
  if (s === '^VIX') {
    return {
      title: 'VIX (Índice de Volatilidad Implícita 30D)',
      what: 'Mide cuánto pagan los inversores por protección en opciones del S&P 500. Sube rápido en pánicos y cae en mercados calmados.',
      up: 'Aumento de miedo/coberturas: SPY/QQQ/IWM ↓ · HYG ↓ · DXY/JPY/CHF/Oro ↑',
      down: 'Compresión de volatilidad: facilita subidas graduales de SPY/QQQ y estrategias de venta de prima',
      assets: 'SPY, QQQ, HYG, DXY, USD/JPY, Oro',
    };
  }
  if (s === 'DX-Y.NYB' || s === 'UUP') {
    return {
      title: 'Índice Dólar (DXY)',
      what: 'Valor del USD frente a una cesta de 6 divisas (principalmente EUR, JPY, GBP, CAD, SEK, CHF). Barómetro de liquidez global.',
      up: 'Endurecimiento financiero global: EUR/USD, GBP/USD, AUD/USD ↓ · Oro y materias primas presionadas · Emergentes ↓',
      down: 'Alivio de liquidez en dólares: Oro, BTC, materias primas, EUR/USD y mercados emergentes ↑',
      assets: 'EUR/USD, USD/JPY, Oro, Cobre, Petróleo, EEM, BTC-USD',
    };
  }
  if (s === '^TNX' || s === '^TYX' || s === '^FVX' || s === '^IRX') {
    return {
      title: 'Rendimiento del Bono del Tesoro EE. UU.',
      what: 'Coste de financiación soberana estadounidense (los precios de los bonos TLT/IEF se mueven de forma inversa al rendimiento).',
      up: 'Tipos subiendo: TLT/IEF ↓ · DXY ↑ · presión en Nasdaq/Tech (QQQ) y REITs · si es por crecimiento, banca ↑',
      down: 'Tipos cayendo: TLT/IEF ↑ · alivio para Oro y Growth · USD ↓',
      assets: 'TLT, IEF, QQQ, Oro, DXY, USD/JPY',
    };
  }
  if (s === 'GC=F' || s === 'GLD') {
    return {
      title: 'Oro (Reserva Monetaria y Cobertura)',
      what: 'Activo sin rendimiento ni riesgo de contraparte. Responde inversamente a los tipos reales y al USD, y sube ante tensiones fiscales o geopolíticas.',
      up: 'Expectativas de tipos reales bajos, déficits altos o cobertura geopolítica: GDX/SLV ↑ · DXY suele estar débil',
      down: 'Subida fuerte de tipos reales o DXY muy alcista: presión vendedora táctica en metales',
      assets: 'SLV, GDX, TIP, DXY, US10Y real',
    };
  }
  if (s === 'CL=F' || s === 'BZ=F') {
    return {
      title: 'Petróleo Crudo (WTI / Brent)',
      what: 'Motor energético global. Afecta directamente expectativas de inflación general y balanzas comerciales de exportadores (CAD, NOK).',
      up: 'Presión inflacionaria: XLE y CAD ↑ · riesgo de yields ↑ · presión en aerolíneas/consumo discrecional',
      down: 'Desinflación / temor de demanda global: alivio para bonos (TLT) y consumo · XLE y CAD ↓',
      assets: 'XLE, USD/CAD, US10Y, IPC/CPI',
    };
  }
  if (s === 'BTC-USD' || s === 'ETH-USD') {
    return {
      title: 'Criptoactivos (Termómetro de Liquidez Global)',
      what: 'Activos de beta alta altamente correlacionados con la expansión de liquidez neta global, apetito por riesgo y debilidad del USD.',
      up: 'Entorno de liquidez en expansión y risk-on: QQQ/ARKK/small caps suelen acompañar al alza',
      down: 'Drenaje de liquidez o endurecimiento financiero: suele anticipar caídas en activos de mayor beta',
      assets: 'Liquidez Neta, QQQ, DXY, MSTR/COIN',
    };
  }
  if (category === 'Divisas') {
    return {
      title: `Par de Divisas (${symbol})`,
      what: 'Refleja el diferencial relativo de tipos de interés, crecimiento y flujos de capital entre las dos economías del par.',
      up: 'Apreciación de la divisa base: refleja banco central más duro, mejor macro o demanda refugio en esa moneda',
      down: 'Depreciación de la divisa base: suele favorecer a sus empresas exportadoras y reflejar menores diferenciales de tipos',
      assets: 'Bonos 2A/10A de ambos países, índices locales, carry trade',
    };
  }
  if (category === 'Bonos / Tipos') {
    return {
      title: `Renta Fija / Crédito (${symbol})`,
      what: 'Los ETFs de bonos y crédito suben de precio cuando caen los tipos o se estrechan los spreads de riesgo.',
      up: 'Menores tipos o mayor apetito por riesgo (en HYG): apoya valoraciones bursátiles y liquidez',
      down: 'Tipos al alza o estrés de crédito: presiona múltiplos de bolsa y eleva volatilidad (VIX)',
      assets: 'US10Y, SPY, QQQ, VIX, DXY',
    };
  }
  return {
    title: `Activo de Mercado (${symbol})`,
    what: `Cotización en tiempo real dentro de la categoría ${category}. Analízalo en conjunto con el DXY, el rendimiento del bono a 10A y el régimen gamma del SPY.`,
    up: 'Fortaleza relativa: suele señalar flujo institucional hacia esta clase de activo o cobertura frente a inflación/riesgo.',
    down: 'Debilidad relativa: vigila si responde a tipos más altos, dólar fuerte o rotación hacia activos defensivos.',
    assets: 'DXY, US10Y, SPY, VIX',
  };
}
