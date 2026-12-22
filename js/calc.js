// Pure calculation. No DOM, no storage.
import { TARIFFS, DAC_FIXED, DAC_ENERGY, IVA, MIN_KWH, CITIES, CO2_KG_PER_KWH } from './data.js';

export const YEARS = 25;
export const MAX_PANELS = 200;
const DEGRADATION = 0.005; // share of output lost each year
const COVERAGE_GOAL = 0.95;
const M2_PER_PANEL = 2.6;

function tierCost(tiers, kwh) {
  let left = kwh;
  let cost = 0;
  for (const [size, price] of tiers) {
    const used = Math.min(left, size);
    cost += used * price;
    left -= used;
    if (left <= 0) break;
  }
  return cost;
}

/** Two-month bill with IVA on a subsidised tariff: one summer month plus one winter month. */
export function regularBill(tariff, kwhMonth) {
  const kwh = Math.max(kwhMonth, MIN_KWH);
  const t = TARIFFS[tariff];
  return (tierCost(t.summer, kwh) + tierCost(t.winter, kwh)) * (1 + IVA);
}

/** Two-month bill with IVA on DAC. */
export function dacBill(region, kwhMonth) {
  const kwh = Math.max(kwhMonth, MIN_KWH);
  return 2 * (DAC_FIXED + kwh * DAC_ENERGY[region]) * (1 + IVA);
}

/** Consumption that produces a given bill, for an increasing bill function. */
function invert(billFn, bill) {
  let lo = MIN_KWH;
  let hi = 1e6;
  if (bill <= billFn(lo)) return lo;
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2;
    if (billFn(mid) < bill) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Monthly consumption behind a two-month bill.
 * On 'auto' some bills are too high for the subsidised tariff at its limit and too low
 * for DAC at that limit. No DAC home pays that little, so the home is read as still
 * subsidised and sized at the limit, which does not oversell and keeps the result continuous.
 */
export function readBill({ bill, tariff, city }) {
  const c = CITIES[city];
  const base = TARIFFS[tariff] ? tariff : c.tariff;
  const limit = TARIFFS[base].dacLimit;
  const regular = (k) => regularBill(base, k);
  const dac = (k) => dacBill(c.region, k);

  if (tariff === 'DAC') return { base, limit, dac: true, kwh: invert(dac, bill) };
  if (tariff !== 'auto' || bill <= regular(limit)) return { base, limit, dac: false, kwh: invert(regular, bill) };
  if (bill >= dac(limit)) return { base, limit, dac: true, kwh: invert(dac, bill) };
  return { base, limit, dac: false, kwh: limit };
}

/** Fixed monthly payment on a loan. months = 0 means cash. */
export function monthlyPayment(principal, yearlyRatePct, months) {
  if (!months) return 0;
  const r = yearlyRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - (1 + r) ** -months);
}

export function computeQuote(quote, company) {
  const { bill, city, tariff } = quote;
  const term = quote.term || 0;
  const c = CITIES[city];
  const use = readBill({ bill, tariff, city });

  const panelYear = (company.panelW / 1000) * c.yield; // kWh per panel per year
  const useYear = use.kwh * 12;
  const clamp = (n) => Math.min(MAX_PANELS, Math.max(1, Math.round(n)));
  const suggestedPanels = clamp((useYear * COVERAGE_GOAL) / panelYear);
  const panels = quote.panels == null ? suggestedPanels : clamp(quote.panels);

  const kwp = (panels * company.panelW) / 1000;
  const produced = panels * panelYear;

  const gridKwh = (year) => Math.max(0, use.kwh - (produced * (1 - DEGRADATION) ** (year - 1)) / 12);
  // CFE classifies on a 12-month average, so a DAC home stays on DAC during year one.
  const billAfter = (year) => {
    const kwh = gridKwh(year);
    const onDac = use.dac && (year === 1 || kwh > use.limit);
    return Math.min(bill, onDac ? dacBill(c.region, kwh) : regularBill(use.base, kwh));
  };

  const subtotal = kwp * 1000 * company.pricePerWatt;
  const iva = subtotal * IVA;
  const price = subtotal + iva;
  const payment = monthlyPayment(price, company.rate, term);
  const totalCost = term ? payment * term : price;

  // Running balance: everything paid for the system against what CFE no longer charges.
  const flow = [-totalCost];
  let payback = null;
  for (let year = 1; year <= YEARS; year++) {
    const saving = (bill - billAfter(year)) * 6 * (1 + company.inflation / 100) ** (year - 1);
    const prev = flow[year - 1];
    flow.push(prev + saving);
    if (payback === null && saving > 0 && flow[year] >= 0) payback = year - 1 + -prev / saving;
  }

  const newBill = billAfter(2);
  return {
    kwhMonth: use.kwh,
    base: use.base,
    limit: use.limit,
    isDac: use.dac,
    leavesDac: use.dac && gridKwh(2) <= use.limit,
    panels,
    suggestedPanels,
    kwp,
    area: panels * M2_PER_PANEL,
    produced,
    coverage: produced / useYear,
    co2Tons: (Math.min(produced, useYear) * CO2_KG_PER_KWH) / 1000,
    subtotal,
    iva,
    price,
    term,
    payment,
    totalCost,
    interest: totalCost - price,
    bill,
    firstYearBill: billAfter(1),
    newBill,
    monthlyBefore: bill / 2,
    monthlyAfter: newBill / 2 + payment,
    yearSaving: (bill - newBill) * 6,
    payback,
    flow,
    totalSaving: flow[YEARS],
  };
}
