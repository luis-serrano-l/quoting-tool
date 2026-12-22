import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeQuote, sanitizeCompany, sanitizeProjects, encodeShare, decodeShare, read, write, waNumber } from '../js/store.js';
import { DEFAULT_COMPANY, DEFAULT_QUOTE, SAMPLE_PROJECTS, COLORS, BILL } from '../js/data.js';
import { STRINGS } from '../js/i18n.js';

test('a shared link round-trips the quote and the brand, accents included', () => {
  const quote = sanitizeQuote({ ...DEFAULT_QUOTE, customer: 'Señora Núñez & Cía. 🌞', city: 'mty', bill: 9200, panels: 14, term: 36 });
  const company = sanitizeCompany({ ...DEFAULT_COMPANY, name: 'Energía Peña', color: 'granate', phone: '55 1234 5678', pricePerWatt: 19.5 });
  const back = decodeShare(encodeShare(quote, company, 'en'));
  assert.equal(back.lang, 'en');
  assert.deepEqual({ ...back.quote, id: null }, { ...quote, id: null, status: 'draft', updated: null });
  assert.deepEqual(back.company, { ...company, logo: '' });
});

test('the link never carries the logo', () => {
  const company = sanitizeCompany({ ...DEFAULT_COMPANY, logo: 'data:image/png;base64,AAAA' });
  assert.equal(company.logo, 'data:image/png;base64,AAAA');
  const hash = encodeShare(DEFAULT_QUOTE, company, 'es');
  assert.ok(hash.length < 400, String(hash.length));
  assert.equal(decodeShare(hash).company.logo, '');
});

test('broken or hostile links are rejected or cleaned', () => {
  for (const h of ['', '#', '#p=', '#p=!!!', '#p=AAAA', '#q=abc', '#p=' + Buffer.from('{"a":1}').toString('base64url'), '#p=' + Buffer.from('[2]').toString('base64url')]) {
    assert.equal(decodeShare(h), null, h);
  }
  const evil = [1, 'xx', '<img src=x onerror=alert(1)>'.repeat(9), '__proto__', 'constructor', 1e99, -5, 7, '', 'javascript:', '<b>', 'NaN', {}, null, 1e9];
  const got = decodeShare('#p=' + Buffer.from(JSON.stringify(evil)).toString('base64url'));
  assert.equal(got.lang, 'es');
  assert.equal(got.quote.city, 'cdmx');
  assert.equal(got.quote.tariff, 'auto');
  assert.equal(got.quote.bill, BILL.hardMax);
  assert.equal(got.quote.panels, 1);
  assert.equal(got.quote.term, 0);
  assert.ok(got.quote.customer.length <= 60);
  assert.equal(got.company.name, DEFAULT_COMPANY.name);
  assert.equal(got.company.color, DEFAULT_COMPANY.color);
  assert.equal(got.company.phone, '');
  assert.equal(got.company.pricePerWatt, DEFAULT_COMPANY.pricePerWatt);
  assert.equal(got.company.rate, 60);
});

test('a logo must be a small raster data URL', () => {
  for (const logo of ['https://x.test/a.png', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,' + 'A'.repeat(500000), 7]) {
    assert.equal(sanitizeCompany({ logo }).logo, '');
  }
});

test('projects lose invalid and duplicate entries', () => {
  assert.equal(sanitizeProjects('nope'), null);
  const list = sanitizeProjects([...SAMPLE_PROJECTS, SAMPLE_PROJECTS[0], { customer: 'no id' }, null, { id: 'bad id!' }]);
  assert.equal(list.length, SAMPLE_PROJECTS.length);
  assert.deepEqual(list, SAMPLE_PROJECTS);
});

test('storage failures do not throw', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.equal(read(broken, 'k'), null);
  assert.equal(write(broken, 'k', 1), false);
  assert.equal(read({ getItem: () => '{not json' }, 'k'), null);
  const mem = new Map();
  const ok = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(write(ok, 'k', { a: 1 }), true);
  assert.deepEqual(read(ok, 'k'), { a: 1 });
});

test('WhatsApp numbers get the Mexican country code only when needed', () => {
  assert.equal(waNumber('55 1234 5678'), '525512345678');
  assert.equal(waNumber('+52 (55) 1234-5678'), '525512345678');
  assert.equal(waNumber('123'), '');
  assert.equal(waNumber('044 55 1234 5678'), '525512345678');
  assert.equal(waNumber('01 55 1234 5678'), '525512345678');
  assert.equal(waNumber('0923456789012'), '');
  assert.equal(waNumber(''), '');
});

test('both languages have the same keys and markers', () => {
  const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.es).sort());
  for (const [k, v] of Object.entries(STRINGS.es)) {
    if (typeof v === 'string') assert.equal(marks(STRINGS.en[k]), marks(v), k);
  }
  assert.deepEqual(Object.keys(STRINGS.es.colors), Object.keys(COLORS));
  assert.deepEqual(Object.keys(STRINGS.en.colors), Object.keys(COLORS));
});

test('brand colours keep white text readable', () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [name, hex] of Object.entries(COLORS)) assert.ok(1.05 / (lum(hex) + 0.05) >= 4.5, name);
});

test('a share link carries the day it was sent', () => {
  const back = decodeShare(encodeShare(DEFAULT_QUOTE, sanitizeCompany({}), 'es', '2026-12-22'));
  assert.equal(back.date, '2026-12-22');
  assert.equal(decodeShare(encodeShare(DEFAULT_QUOTE, sanitizeCompany({}), 'es', '<b>')).date, null);
});
