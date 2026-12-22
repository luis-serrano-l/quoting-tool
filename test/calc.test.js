import test from 'node:test';
import assert from 'node:assert/strict';
import { regularBill, dacBill, readBill, monthlyPayment, computeQuote, YEARS, MAX_PANELS } from '../js/calc.js';
import { DEFAULT_COMPANY, DEFAULT_QUOTE, TARIFFS, CITIES, BILL, SAMPLE_PROJECTS } from '../js/data.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not close to ${b}`);
const quote = (q = {}, c = {}) => computeQuote({ ...DEFAULT_QUOTE, ...q }, { ...DEFAULT_COMPANY, ...c });

test('tariff 1 tiers match a bill worked out by hand', () => {
  near(regularBill('1', 75), 2 * 75 * 1.148 * 1.16);
  near(regularBill('1', 140), 2 * (75 * 1.148 + 65 * 1.393) * 1.16);
  near(regularBill('1', 200), 2 * (75 * 1.148 + 65 * 1.393 + 60 * 4.08) * 1.16);
});

test('hot-climate tariffs add one summer and one winter month', () => {
  const summer = 150 * 1.013 + 150 * 1.175 + 100 * 1.51;
  const winter = 75 * 1.148 + 100 * 1.393 + 225 * 4.08;
  near(regularBill('1C', 400), (summer + winter) * 1.16);
});

test('DAC is a fixed charge plus energy', () => {
  near(dacBill('central', 400), 2 * (148.43 + 400 * 6.837) * 1.16);
});

test('the CFE minimum is billed with no consumption', () => {
  assert.equal(regularBill('1', 0), regularBill('1', 25));
  assert.equal(dacBill('sur', 0), dacBill('sur', 25));
});

test('bill to kWh and back, for every city and fixed tariff', () => {
  for (const city of Object.keys(CITIES)) {
    for (const tariff of ['DAC', ...Object.keys(TARIFFS)]) {
      for (const bill of [800, 4200, 25000]) {
        const { kwh, dac } = readBill({ bill, tariff, city });
        const back = dac ? dacBill(CITIES[city].region, kwh) : regularBill(tariff, kwh);
        near(back, bill, 0.05);
      }
    }
  }
});

test('consumption never drops as the bill rises', () => {
  for (const city of Object.keys(CITIES)) {
    let last = 0;
    for (let bill = BILL.min; bill <= BILL.max; bill += BILL.step) {
      const { kwh } = readBill({ bill, tariff: 'auto', city });
      assert.ok(kwh >= last - 1e-6, `${city} at ${bill}`);
      last = kwh;
    }
  }
});

test('auto detects DAC from the amount', () => {
  assert.equal(readBill({ bill: 1000, tariff: 'auto', city: 'cdmx' }).dac, false);
  assert.equal(readBill({ bill: 9000, tariff: 'auto', city: 'cdmx' }).dac, true);
  assert.equal(readBill({ bill: 3000, tariff: 'auto', city: 'mty' }).dac, false);
});

test('a bill between the subsidised limit and DAC is not called DAC', () => {
  for (const [city, bill] of [['cdmx', 1500], ['cdmx', 4000], ['mty', 9200]]) {
    const use = readBill({ bill, tariff: 'auto', city });
    assert.equal(use.dac, false, `${city} ${bill}`);
    assert.equal(use.kwh, use.limit);
    const r = quote({ bill, city });
    assert.equal(r.isDac, false);
    assert.ok(r.firstYearBill <= r.newBill, 'year one is not billed at DAC');
  }
});

test('a DAC home pays DAC in year one and the regular tariff after', () => {
  const r = quote({ bill: 9000 });
  assert.ok(r.isDac && r.leavesDac);
  assert.ok(r.firstYearBill > r.newBill);
  assert.ok(r.newBill < r.bill);
});

test('price is watts times price per watt plus IVA', () => {
  const r = quote({ panels: 10 });
  near(r.kwp, 5.5);
  near(r.subtotal, 5500 * 22);
  near(r.price, 5500 * 22 * 1.16);
});

test('the suggestion covers close to 95% and is used when panels is null', () => {
  const r = quote();
  assert.equal(r.panels, r.suggestedPanels);
  assert.ok(r.coverage > 0.85 && r.coverage < 1.05, String(r.coverage));
});

test('panels are clamped to 1..MAX', () => {
  assert.equal(quote({ panels: 0 }).panels, 1);
  assert.equal(quote({ panels: -4 }).panels, 1);
  assert.equal(quote({ panels: 9999 }).panels, MAX_PANELS);
});

test('the new bill never exceeds the current one', () => {
  for (const bill of [BILL.hardMin, 300, 500, 2500, 9000, BILL.max, BILL.hardMax]) {
    for (const panels of [1, 5, 40]) {
      const r = quote({ bill, panels });
      assert.ok(r.newBill <= r.bill + 1e-9 && r.firstYearBill <= r.bill + 1e-9, `${bill}/${panels}`);
      assert.ok(Number.isFinite(r.price) && Number.isFinite(r.totalSaving));
    }
  }
});

test('a bill under the CFE minimum gives no payback instead of a wrong one', () => {
  const r = quote({ bill: 60, panels: 1 });
  assert.equal(r.yearSaving, 0);
  assert.equal(r.payback, null);
});

test('loan payment matches the annuity formula and the zero-rate case', () => {
  near(monthlyPayment(120000, 0, 24), 5000);
  near(monthlyPayment(100000, 12, 12), 8884.88, 0.01);
  assert.equal(monthlyPayment(100000, 12, 0), 0);
});

test('financing adds interest, delays payback and leaves the price alone', () => {
  const cash = quote({ bill: 9000 });
  const loan = quote({ bill: 9000, term: 36 });
  near(loan.price, cash.price);
  near(loan.totalCost, loan.payment * 36);
  assert.ok(loan.interest > 0 && cash.interest === 0);
  assert.ok(loan.payback > cash.payback);
  near(loan.monthlyAfter, loan.newBill / 2 + loan.payment);
  near(cash.monthlyAfter, cash.newBill / 2);
});

test('the balance starts at minus the cost and has one point per year', () => {
  const r = quote({ bill: 9000, term: 24 });
  assert.equal(r.flow.length, YEARS + 1);
  near(r.flow[0], -r.totalCost);
  for (let i = 1; i < r.flow.length; i++) assert.ok(r.flow[i] >= r.flow[i - 1]);
  near(r.totalSaving, r.flow[YEARS]);
});

test('CO2 counts only energy the home actually uses', () => {
  const r = quote({ bill: 1000, panels: 100 });
  near(r.co2Tons, (r.kwhMonth * 12 * 0.44) / 1000, 1e-6);
});

test('every sample project computes', () => {
  for (const p of SAMPLE_PROJECTS) {
    const r = computeQuote(p, DEFAULT_COMPANY);
    assert.ok(r.payback > 0 && r.payback < 15, `${p.customer}: ${r.payback}`);
  }
});
