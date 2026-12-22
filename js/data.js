// Reference data. Prices are MXN per kWh before IVA; tier sizes are kWh per month.
// Source: CFE "Consulta tu tarifa" (app.cfe.mx), read on 2026-12-21.
// Winter tiers and DAC are December 2026; summer tiers are August 2026.

export const RATES_DATE = '2026-12';
export const IVA = 0.16;
export const MIN_KWH = 25; // CFE bills at least this much per month
export const CO2_KG_PER_KWH = 0.44; // approximate factor for the Mexican grid

const winter = (mid) => [[75, 1.148], [mid, 1.393], [Infinity, 4.08]];

/** dacLimit: average kWh per month above which CFE moves a home to DAC. */
export const TARIFFS = {
  '1': { dacLimit: 250, winter: winter(65), summer: winter(65) },
  '1A': { dacLimit: 300, winter: winter(75), summer: [[100, 1.013], [50, 1.175], [Infinity, 4.028]] },
  '1B': { dacLimit: 400, winter: winter(100), summer: [[125, 1.013], [100, 1.175], [Infinity, 4.028]] },
  '1C': { dacLimit: 850, winter: winter(100), summer: [[150, 1.013], [150, 1.175], [150, 1.51], [Infinity, 4.028]] },
  '1D': { dacLimit: 1000, winter: winter(125), summer: [[175, 1.013], [225, 1.175], [200, 1.51], [Infinity, 4.028]] },
  '1E': { dacLimit: 2000, winter: winter(125), summer: [[300, 0.848], [450, 1.048], [150, 1.36], [Infinity, 4.028]] },
  '1F': { dacLimit: 2500, winter: winter(125), summer: [[300, 0.848], [900, 1.048], [1300, 2.55], [Infinity, 4.028]] },
};

export const DAC_FIXED = 148.43; // MXN per month
export const DAC_ENERGY = {
  central: 6.837,
  noroeste: 6.405,
  norte: 6.24,
  sur: 6.341,
  bc: (6.648 + 5.71) / 2, // seasonal, averaged over the year
};

// yield: kWh per kWp per year. PVGIS 5.3 (20 degree tilt, facing south, 14% losses),
// reduced a further 8% for dust, heat and imperfect orientation.
const y = (pvgis) => Math.round(pvgis * 0.92);
export const CITIES = {
  cdmx: { name: 'Ciudad de México', tariff: '1', region: 'central', yield: y(1717) },
  gdl: { name: 'Guadalajara', tariff: '1', region: 'sur', yield: y(1733) },
  mty: { name: 'Monterrey', tariff: '1C', region: 'norte', yield: y(1634) },
  qro: { name: 'Querétaro', tariff: '1', region: 'sur', yield: y(1776) },
  leon: { name: 'León', tariff: '1', region: 'sur', yield: y(1816) },
  mid: { name: 'Mérida', tariff: '1C', region: 'sur', yield: y(1514) },
  hmo: { name: 'Hermosillo', tariff: '1F', region: 'noroeste', yield: y(1790) },
  tij: { name: 'Tijuana', tariff: '1', region: 'bc', yield: y(1795) },
};

// Brand presets. Each keeps white text above 4.5:1.
export const COLORS = {
  cobalto: '#1D4ED8',
  selva: '#0F6B4F',
  granate: '#A3203B',
  cobre: '#9A4A14',
  violeta: '#6D28D9',
  grafito: '#2B3445',
};

export const BILL = { min: 500, max: 30000, step: 100, hardMin: 100, hardMax: 200000 };
export const TERMS = [0, 12, 24, 36, 48]; // months; 0 is cash
export const STATUSES = ['draft', 'sent', 'accepted'];

export const DEFAULT_COMPANY = {
  name: 'Helio Solar',
  logo: '',
  color: 'cobalto',
  phone: '',
  pricePerWatt: 22, // MXN per watt before IVA, placeholder
  panelW: 550,
  inflation: 4, // yearly % rise in CFE prices
  rate: 16, // yearly % interest on financing, placeholder
};

export const DEFAULT_QUOTE = {
  id: null,
  customer: '',
  city: 'cdmx',
  tariff: 'auto', // 'auto' | 'DAC' | key of TARIFFS
  bill: 6500, // MXN per two months, IVA included
  panels: null, // null follows the suggestion
  term: 0,
  status: 'draft',
  updated: null,
};

// Shown the first time the tool opens so the projects list is not empty.
export const SAMPLE_PROJECTS = [
  { id: 's1', customer: 'Familia Ortega Ruiz', city: 'cdmx', bill: 6500, term: 36, status: 'sent', updated: '2026-12-18' },
  { id: 's2', customer: 'Taquería El Fogón', city: 'gdl', bill: 14800, term: 0, status: 'accepted', updated: '2026-12-15' },
  { id: 's3', customer: 'Dra. Mariana Salas', city: 'qro', bill: 3900, term: 24, status: 'draft', updated: '2026-12-20' },
  { id: 's4', customer: 'Familia Treviño', city: 'mty', bill: 9200, term: 48, status: 'sent', updated: '2026-12-11' },
  { id: 's5', customer: 'Papelería La Central', city: 'leon', bill: 5200, term: 0, status: 'accepted', updated: '2026-12-04' },
].map((p) => ({ ...DEFAULT_QUOTE, ...p }));
