// Saved state and shared links. Everything read back is treated as untrusted.
import { CITIES, TARIFFS, COLORS, TERMS, STATUSES, BILL, DEFAULT_COMPANY, DEFAULT_QUOTE } from './data.js';

export const KEYS = { company: 'qt.company', projects: 'qt.projects', draft: 'qt.draft', lang: 'qt.lang' };
const MAX_LOGO = 400000; // characters of data URL
const MAX_PROJECTS = 200;

const num = (v, min, max, fallback) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

export function sanitizeQuote(raw) {
  const q = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_QUOTE;
  return {
    id: typeof q.id === 'string' && /^[\w-]{1,24}$/.test(q.id) ? q.id : null,
    customer: text(q.customer, 60),
    city: pick(q.city, Object.keys(CITIES), d.city),
    tariff: pick(q.tariff, ['auto', 'DAC', ...Object.keys(TARIFFS)], d.tariff),
    bill: Math.round(num(q.bill, BILL.hardMin, BILL.hardMax, d.bill)),
    panels: q.panels == null ? null : Math.round(num(q.panels, 1, 200, 1)),
    term: pick(Number(q.term), TERMS, 0),
    status: pick(q.status, STATUSES, 'draft'),
    updated: typeof q.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.updated) ? q.updated : null,
  };
}

export function sanitizeCompany(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_COMPANY;
  const logo = typeof c.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(c.logo) && c.logo.length <= MAX_LOGO ? c.logo : '';
  return {
    name: text(c.name, 40) || d.name,
    logo,
    color: pick(c.color, Object.keys(COLORS), d.color),
    phone: text(c.phone, 20).replace(/[^\d+ ()-]/g, ''),
    pricePerWatt: num(c.pricePerWatt, 5, 80, d.pricePerWatt),
    panelW: Math.round(num(c.panelW, 300, 750, d.panelW)),
    inflation: num(c.inflation, 0, 15, d.inflation),
    rate: num(c.rate, 0, 60, d.rate),
  };
}

export function sanitizeProjects(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  return raw.slice(0, MAX_PROJECTS).map(sanitizeQuote).filter((p) => p.id && !seen.has(p.id) && seen.add(p.id));
}

export function read(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses (private mode, quota). */
export function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const toB64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)));

/** The quote and the company's brand and prices, packed into a URL fragment. The logo is left out. */
export function encodeShare(quote, company, lang, date = null) {
  const q = quote;
  const c = company;
  const payload = [1, lang, q.customer, q.city, q.tariff, q.bill, q.panels, q.term, c.name, c.color, c.phone, c.pricePerWatt, c.panelW, c.inflation, c.rate, date];
  return '#p=' + toB64(JSON.stringify(payload));
}

export function decodeShare(hash) {
  const m = /^#p=([\w-]+)$/.exec(hash || '');
  if (!m) return null;
  try {
    const a = JSON.parse(fromB64(m[1]));
    if (!Array.isArray(a) || a[0] !== 1) return null;
    return {
      date: typeof a[15] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a[15]) ? a[15] : null,
      lang: a[1] === 'en' ? 'en' : 'es',
      quote: sanitizeQuote({ customer: a[2], city: a[3], tariff: a[4], bill: a[5], panels: a[6], term: a[7] }),
      company: sanitizeCompany({ name: a[8], color: a[9], phone: a[10], pricePerWatt: a[11], panelW: a[12], inflation: a[13], rate: a[14] }),
    };
  } catch {
    return null;
  }
}

/** Digits for a wa.me link; ten-digit Mexican numbers get the country code. */
export function waNumber(phone) {
  // Old Mexican dialling prefixes (044, 045, 01) and the 00 exit code are not part of the number.
  const digits = (phone || '').replace(/\D/g, '').replace(/^(044|045|01|00)/, '');
  if (digits.length === 10) return '52' + digits;
  return digits.length >= 11 && digits.length <= 15 && digits[0] !== '0' ? digits : '';
}
