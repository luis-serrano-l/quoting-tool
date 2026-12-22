import { CITIES, TARIFFS, COLORS, TERMS, STATUSES, BILL, DEFAULT_QUOTE, SAMPLE_PROJECTS } from './data.js';
import { computeQuote, MAX_PANELS } from './calc.js';
import { STRINGS, LOCALES, fill } from './i18n.js';
import { KEYS, sanitizeQuote, sanitizeCompany, sanitizeProjects, read, write, encodeShare, decodeShare, waNumber } from './store.js';
import { drawChart } from './chart.js';

const $ = (id) => document.getElementById(id);
const ls = (() => { try { return window.localStorage; } catch { return null; } })();
const clone = (o) => ({ ...o });
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

// ---- state ----
const shared = decodeShare(location.hash);
const viewer = Boolean(shared);
let lang = shared ? shared.lang : read(ls, KEYS.lang) === 'en' ? 'en' : 'es';
let company = shared ? shared.company : sanitizeCompany(read(ls, KEYS.company));
let projects = sanitizeProjects(read(ls, KEYS.projects)) ?? SAMPLE_PROJECTS.map(clone);
let quote = shared ? shared.quote : sanitizeQuote(read(ls, KEYS.draft) ?? projects[0] ?? DEFAULT_QUOTE);
let result = null;
let storageWarned = false;

// ---- text and numbers ----
const t = (key, vars) => fill(STRINGS[lang][key] ?? key, vars);
const fmt = (opts) => new Intl.NumberFormat(LOCALES[lang], opts);
const money = (n) => fmt({ style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(Math.round(n));
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n));
const int = (n) => fmt({ maximumFractionDigits: 0 }).format(n);
const dec = (n, d = 1) => fmt({ minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const cityName = (key) => CITIES[key].name;
const shortDate = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'short' }) : '');

function duration(yearsFloat) {
  let y = Math.floor(yearsFloat);
  let m = Math.round((yearsFloat - y) * 12);
  if (m === 12) { y += 1; m = 0; }
  const yp = y === 1 ? t('yearOne') : t('years', { n: y });
  const mp = m === 1 ? t('monthOne') : t('monthsOnly', { m });
  if (y === 0) return mp;
  return m === 0 ? yp : yp + t('and') + mp;
}

/** Fills an element from a template; values given as { tag, text } become elements. */
function rich(el, template, vars) {
  el.textContent = '';
  for (const part of template.split(/(\{\w+\})/)) {
    const m = /^\{(\w+)\}$/.exec(part);
    const v = m ? vars[m[1]] : undefined;
    if (v === undefined) { el.append(part); continue; }
    if (typeof v === 'object') {
      const n = document.createElement(v.tag);
      n.textContent = v.text;
      el.append(n);
    } else el.append(String(v));
  }
}

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...children);
  return n;
}

let toastTimer;
function toast(message) {
  const box = $('toast');
  // An open drawer makes the rest of the page inert, so the message has to live inside it.
  (document.querySelector('dialog[open]') || document.body).append(box);
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 2600);
}

// ---- saving ----
function persist(key, value) {
  if (viewer) return;
  if (!write(ls, key, value) && !storageWarned) {
    storageWarned = true;
    toast(t('toastStorage'));
  }
}

/** Call after any change to the quote. Saved projects follow along on their own. */
function changed() {
  if (quote.id) {
    const i = projects.findIndex((p) => p.id === quote.id);
    if (i >= 0) {
      quote.updated = today();
      projects[i] = clone(quote);
      persist(KEYS.projects, projects);
    } else quote.id = null;
  }
  persist(KEYS.draft, quote);
  render();
}

function shareUrl() {
  return location.origin + location.pathname + encodeShare(quote, company, lang, today());
}

// ---- drawing ----
function renderStatic() {
  document.documentElement.lang = lang;
  document.title = lang === 'es' ? 'Cotizador solar' : 'Solar quoting tool';
  for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = t(n.dataset.i18n);
  for (const n of document.querySelectorAll('[data-i18n-aria]')) n.setAttribute('aria-label', t(n.dataset.i18nAria));
  for (const n of document.querySelectorAll('[data-i18n-ph]')) n.placeholder = t(n.dataset.i18nPh);
  $('langToggle').textContent = t('langCode');
  $('langToggle').setAttribute('aria-label', t('switchLang'));

  $('city').replaceChildren(...Object.keys(CITIES).map((k) => el('option', { value: k, text: cityName(k) })));
  $('tariff').replaceChildren(
    el('option', { value: 'auto', text: t('tariffAuto') }),
    ...Object.keys(TARIFFS).map((k) => el('option', { value: k, text: t('tariffN', { n: k }) })),
    el('option', { value: 'DAC', text: 'DAC' }),
  );
  $('status').replaceChildren(...STATUSES.map((s) => el('option', { value: s, text: t(s) })));
  $('terms').replaceChildren(...TERMS.map((m) =>
    el('label', {}, el('input', { type: 'radio', name: 'term', value: String(m), 'aria-label': m ? t('months', { n: m }) : t('cash') }), el('span', { text: m ? String(m) : t('cash') })),
  ));
  $('swatches').replaceChildren(...Object.entries(COLORS).map(([key, hex]) => {
    const label = el('label', { class: 'swatch', title: STRINGS[lang].colors[key] },
      el('input', { type: 'radio', name: 'color', value: key, 'aria-label': STRINGS[lang].colors[key] }));
    label.style.background = hex;
    label.insertAdjacentHTML('beforeend', '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>');
    return label;
  }));

  const legend = (cls, key) => el('span', {}, el('i', { class: cls }), t(key));
  $('bars').replaceChildren(
    el('div', { class: 'bar' }, el('span', { class: 'bar-name', text: t('barNow') }),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', id: 'barNow' }, el('i', { class: 'now' })), el('span', { class: 'bar-val', id: 'barNowVal' }))),
    el('div', { class: 'bar' }, el('span', { class: 'bar-name', text: t('barAfter') }),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', id: 'barAfter' }, el('i', { class: 'cfe' }), el('i', { class: 'loan' })), el('span', { class: 'bar-val', id: 'barAfterVal' }))),
    el('div', { class: 'legend', id: 'barLegend' }, legend('cfe', 'legendCfe'), legend('loan', 'legendLoan')),
  );
  for (const i of document.querySelectorAll('.legend i')) i.style.background = i.className === 'cfe' ? 'var(--ink)' : 'var(--brand)';
}

function renderBrand() {
  const hex = COLORS[company.color];
  document.documentElement.style.setProperty('--brand', hex);
  $('brandName').textContent = company.name;
  $('paperCompany').textContent = company.name;
  const mark = $('brandMark');
  mark.classList.toggle('has-logo', Boolean(company.logo));
  mark.style.backgroundImage = company.logo ? `url("${company.logo}")` : '';
  mark.textContent = company.logo ? '' : company.name.trim().charAt(0).toUpperCase();
  $('paperLogo').hidden = !company.logo;
  if (company.logo) $('paperLogoImg').src = company.logo;
  else $('paperLogoImg').removeAttribute('src');
  $('logoThumb').style.backgroundImage = company.logo ? `url("${company.logo}")` : '';
  $('coLogoClear').hidden = !company.logo;
}

const setUnlessFocused = (input, value) => { if (document.activeElement !== input) input.value = value; };

function renderForm(r) {
  setUnlessFocused($('customer'), quote.customer);
  $('city').value = quote.city;
  $('tariff').value = quote.tariff;
  setUnlessFocused($('bill'), quote.bill);
  const range = $('billRange');
  const inRange = Math.min(BILL.max, Math.max(BILL.min, quote.bill));
  range.value = inRange;
  range.style.setProperty('--p', `${((inRange - BILL.min) / (BILL.max - BILL.min)) * 100}%`);
  range.setAttribute('aria-valuetext', money(quote.bill));
  $('billHint').textContent = t('billHint', { kwh: int(r.kwhMonth), tariff: r.isDac ? 'DAC' : r.base });

  $('panelsOut').textContent = r.panels;
  $('panelsLess').disabled = r.panels <= 1;
  $('panelsMore').disabled = r.panels >= MAX_PANELS;
  const reset = $('panelsReset');
  reset.hidden = quote.panels == null || r.panels === r.suggestedPanels;
  reset.textContent = t('panelsReset', { n: r.suggestedPanels });
  $('panelsHint').textContent = t('panelsHint', { pct: int(r.coverage * 100), m2: int(r.area) });

  for (const radio of document.querySelectorAll('input[name="term"]')) radio.checked = Number(radio.value) === r.term;
  $('termHint').textContent = r.term
    ? t('termLoan', { n: r.term, payment: money(r.payment), rate: dec(company.rate, company.rate % 1 ? 1 : 0) })
    : t('termCash', { price: money(r.price) });

  const saved = Boolean(quote.id);
  $('editorTitle').textContent = t(saved ? 'editorTitleEdit' : 'editorTitleNew');
  $('saveQuote').hidden = saved;
  $('savedNote').hidden = !saved;
  $('status').parentElement.hidden = !saved;
  $('status').value = quote.status;
  $('projectCount').textContent = projects.length;
}

/** A home leaving DAC keeps the DAC price for its first year, so that year's bill is higher. */
const dacFirstYear = (r) => r.isDac && r.leavesDac && r.firstYearBill - r.newBill > 1;

function renderPaper(r) {
  // A shared proposal keeps the day it was sent, so "valid for 15 days" means something.
  const issued = shared?.date || today();
  $('paperDate').textContent = new Date(issued + 'T12:00:00').toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric' });
  $('paperDate').dateTime = issued;
  $('paperFor').textContent = quote.customer ? t('forCustomer', { name: quote.customer }) : t('forNobody');

  rich($('paperTitle'), t(r.panels === 1 ? 'leadOne' : 'lead'), {
    before: { tag: 'strong', text: money(r.bill) },
    panels: r.panels,
    after: { tag: 'b', text: money(r.newBill) },
  });
  rich($('paperLead2'), t(r.payback == null ? 'lead2None' : 'lead2'), {
    saving: { tag: 'b', text: money(r.yearSaving) },
    payback: { tag: 'b', text: r.payback == null ? '' : duration(r.payback) },
  });
  const dac = $('paperDac');
  dac.hidden = !dacFirstYear(r);
  dac.textContent = t('dacNote', { first: money(r.firstYearBill), after: money(r.newBill) });

  const fact = (k, v) => el('div', {}, el('dt', { text: t(k) }), el('dd', { text: v }));
  $('facts').replaceChildren(
    fact('fSystem', t('fSystemV', { kwp: dec(r.kwp, 2) })),
    fact('fPanels', t('fPanelsV', { n: r.panels, w: company.panelW })),
    fact('fCoverage', t('fCoverageV', { pct: int(r.coverage * 100) })),
    fact('fCo2', t('fCo2V', { t: dec(r.co2Tons) })),
  );

  // Monthly bars share one scale; the label column is kept clear with a fixed reserve.
  const cfe = r.newBill / 2;
  const top = Math.max(r.monthlyBefore, r.monthlyAfter, 1);
  const width = (v) => `calc((100% - 104px) * ${(v / top).toFixed(4)})`;
  $('barNow').style.width = width(r.monthlyBefore);
  $('barAfter').style.width = width(r.monthlyAfter);
  const [segCfe, segLoan] = $('barAfter').children;
  segCfe.style.flex = `${cfe} 0 0`;
  segLoan.style.flex = `${r.payment} 0 0`;
  $('barNowVal').textContent = money(r.monthlyBefore);
  $('barAfterVal').textContent = money(r.monthlyAfter);
  $('barLegend').hidden = !r.term;
  const diff = Math.abs(r.monthlyBefore - r.monthlyAfter);
  const less = r.monthlyBefore - r.monthlyAfter >= 1;
  $('barsNote').textContent = r.term
    ? t(less ? 'barsLessLoan' : 'barsMoreLoan', { diff: money(diff), n: r.term, cfe: money(cfe) })
    : less ? t('barsLess', { diff: money(diff) }) : t('barsSame');
  if (dacFirstYear(r)) $('barsNote').textContent += ' ' + t('barsDac', { first: money(r.firstYearBill / 2) });

  $('chartNote').textContent = t('chartNote', { i: dec(company.inflation, company.inflation % 1 ? 1 : 0) });
  renderChart();

  const row = (label, value, cls = '') => el('tr', { class: cls }, el('th', { scope: 'row', text: label }), el('td', { text: value }));
  const rows = [
    row(t('subtotal', { kwp: dec(r.kwp, 2) }), money(r.subtotal)),
    row(t('iva'), money(r.iva)),
    row(t('total'), money(r.price), 'total'),
  ];
  if (r.term) rows.push(row(t('loanRow', { n: r.term }), money(r.payment), 'sub'), row(t('loanTotal'), money(r.totalCost), 'sub'));
  $('invest').tBodies[0].replaceChildren(...rows);

  $('paperFine').textContent = t('fine');
  $('paperContact').textContent = company.phone ? t('contact', { name: company.name, phone: company.phone }) : company.name;
  $('peekBill').textContent = money(r.newBill);
}

const printing = window.matchMedia('print');

function renderChart() {
  const r = result;
  const box = $('chart');
  if (!r || !box.clientWidth) return;
  drawChart(box, {
    compact: forcePrint || printing.matches,
    flow: r.flow,
    payback: r.payback,
    alt: t('chartAlt', { start: signed(r.flow[0]), end: signed(r.totalSaving) }),
    labels: {
      start: t('chartStart'),
      startValue: signed(r.flow[0]),
      end: t('chartEnd'),
      endValue: signed(r.totalSaving),
      payback: t('chartPayback'),
      paybackYear: r.payback == null ? '' : t('chartYear', { n: dec(r.payback) }),
    },
  });
}

function renderProjects() {
  const list = $('projectsList');
  const priced = projects.map((p) => ({ p, price: computeQuote(p, company).price }));
  const accepted = priced.filter(({ p }) => p.status === 'accepted');
  $('projectsSum').textContent = t(projects.length === 1 ? 'projectsSumOne' : 'projectsSum', {
    n: projects.length,
    accepted: accepted.length,
    total: money(accepted.reduce((sum, x) => sum + x.price, 0)),
  });
  $('projectsSum').hidden = !projects.length;
  $('projectsEmpty').hidden = projects.length > 0;
  list.replaceChildren(...priced.map(({ p, price }) => {
    const status = el('select', { 'aria-label': t('status'), 'data-act': 'status' }, ...STATUSES.map((s) => el('option', { value: s, text: t(s) })));
    status.value = p.status;
    return el('li', { class: 'project' + (p.id === quote.id ? ' current' : ''), 'data-id': p.id },
      el('button', { type: 'button', class: 'project-open', 'data-act': 'open' },
        el('strong', { text: p.customer || t('noName') }),
        el('span', { text: t('projectLine', { city: cityName(p.city), bill: money(p.bill), date: shortDate(p.updated) }) })),
      el('div', { class: 'project-price' }, money(price), el('span', { text: t('withIva') })),
      el('div', { class: 'project-tools' },
        el('span', { class: 'status-dot', 'data-status': p.status }, status),
        el('button', { type: 'button', class: 'btn ghost small', 'data-act': 'copy', text: t('duplicate') }),
        el('button', { type: 'button', class: 'btn ghost small', 'data-act': 'del', text: t('del') })));
  }));
  $('projectCount').textContent = projects.length;
}

function render() {
  result = computeQuote(quote, company);
  renderBrand();
  if (!viewer) renderForm(result);
  renderPaper(result);
  if ($('projectsDialog').open) renderProjects();
}

function fillCompanyForm() {
  $('coName').value = company.name;
  $('coPhone').value = company.phone;
  $('coPrice').value = company.pricePerWatt;
  $('coPanel').value = company.panelW;
  $('coRate').value = company.rate;
  $('coInflation').value = company.inflation;
  for (const radio of document.querySelectorAll('input[name="color"]')) radio.checked = radio.value === company.color;
}

/** Safari does not report print through matchMedia in time, so the print events redraw too. */
let forcePrint = false;
function drawPrint(on) {
  forcePrint = on;
  renderChart();
}

// ---- actions ----
function setTab(tab) {
  document.body.dataset.tab = tab;
  $('tabForm').setAttribute('aria-selected', String(tab === 'form'));
  $('tabPaper').setAttribute('aria-selected', String(tab === 'paper'));
  window.scrollTo({ top: 0 });
  renderChart();
}

function openQuote(next) {
  // A named quote that was never saved is kept as a draft project instead of being thrown away.
  if (!quote.id && quote.customer.trim()) { saveQuote(); toast(t('toastKept')); }
  quote = sanitizeQuote(next);
  persist(KEYS.draft, quote);
  render();
}

/** Back on the suggested size means automatic again, so the count follows the bill. */
function setPanels(n) {
  quote.panels = n === result.suggestedPanels ? null : n;
  changed();
}

function saveQuote() {
  quote.id = 'p' + Date.now().toString(36);
  quote.updated = today();
  projects.unshift(clone(quote));
  persist(KEYS.projects, projects);
  persist(KEYS.draft, quote);
  render();
  toast(t('toastSaved'));
}

/** First press arms the button, second press within three seconds runs the action. */
function confirmTwice(button, label, action) {
  if (button.dataset.armed) {
    action();
    return;
  }
  const original = button.textContent;
  button.dataset.armed = '1';
  button.textContent = label;
  setTimeout(() => {
    if (!button.isConnected) return;
    delete button.dataset.armed;
    button.textContent = original;
  }, 3000);
}

function setCompany(patch) {
  company = sanitizeCompany({ ...company, ...patch });
  persist(KEYS.company, company);
  render();
}

function readLogo(file) {
  const error = $('logoError');
  const fail = () => { error.textContent = t('logoBad'); error.hidden = false; };
  error.hidden = true;
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type) || file.size > 2 * 1024 * 1024) return fail();
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    // Redrawn small as PNG: keeps storage light and drops anything active inside an SVG.
    const scale = Math.min(1, 320 / (img.naturalWidth || 320), 128 / (img.naturalHeight || 128));
    const canvas = el('canvas', { width: Math.max(1, Math.round((img.naturalWidth || 320) * scale)), height: Math.max(1, Math.round((img.naturalHeight || 128) * scale)) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    let data = '';
    try { data = canvas.toDataURL('image/png'); } catch { /* tainted canvas */ }
    if (!sanitizeCompany({ logo: data }).logo) return fail();
    setCompany({ logo: data });
  };
  img.onerror = () => { URL.revokeObjectURL(url); fail(); };
  img.src = url;
}

function sendWhatsApp() {
  const r = result;
  const text = t('waText', {
    name: quote.customer ? ' ' + quote.customer : '',
    company: company.name,
    before: money(r.bill),
    panels: r.panels,
    after: money(r.newBill) + (dacFirstYear(r) ? t('waDac', { first: money(r.firstYearBill) }) : ''),
    saving: money(r.yearSaving),
    price: money(r.price),
    loan: r.term ? t('waLoan', { n: r.term, payment: money(r.payment) }) : '',
    url: shareUrl(),
  });
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  if (quote.id && quote.status === 'draft') { quote.status = 'sent'; changed(); }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl());
    toast(t('toastCopied'));
  } catch {
    history.replaceState(null, '', shareUrl());
    toast(t('toastCopyFail'));
  }
}

// ---- wiring ----
function wire() {
  $('customer').addEventListener('input', (e) => { quote.customer = e.target.value.slice(0, 60); changed(); });
  $('city').addEventListener('change', (e) => { quote.city = e.target.value; changed(); });
  $('tariff').addEventListener('change', (e) => { quote.tariff = e.target.value; changed(); });
  $('bill').addEventListener('input', (e) => {
    const n = parseFloat(e.target.value);
    if (!Number.isFinite(n) || n < BILL.hardMin) return; // still typing
    quote.bill = Math.min(BILL.hardMax, Math.round(n));
    changed();
  });
  $('bill').addEventListener('blur', (e) => { e.target.value = quote.bill; });
  $('billRange').addEventListener('input', (e) => { quote.bill = Number(e.target.value); changed(); });
  $('panelsLess').addEventListener('click', () => setPanels(Math.max(1, result.panels - 1)));
  $('panelsMore').addEventListener('click', () => setPanels(Math.min(MAX_PANELS, result.panels + 1)));
  $('panelsReset').addEventListener('click', () => { quote.panels = null; changed(); $('panelsMore').focus(); });
  $('terms').addEventListener('change', (e) => { quote.term = Number(e.target.value); changed(); });
  $('status').addEventListener('change', (e) => { quote.status = e.target.value; changed(); });
  $('quoteForm').addEventListener('submit', (e) => e.preventDefault());
  $('saveQuote').addEventListener('click', saveQuote);
  $('newQuote').addEventListener('click', () => {
    openQuote({ ...DEFAULT_QUOTE, city: quote.city });
    $('customer').focus();
  });

  $('tabForm').addEventListener('click', () => setTab('form'));
  $('tabPaper').addEventListener('click', () => setTab('paper'));
  $('peekGo').addEventListener('click', () => setTab('paper'));
  $('langToggle').addEventListener('click', () => {
    lang = lang === 'es' ? 'en' : 'es';
    persist(KEYS.lang, lang);
    renderStatic();
    fillCompanyForm();
    render();
  });

  $('shareWa').addEventListener('click', sendWhatsApp);
  $('copyLink').addEventListener('click', copyLink);
  $('printPdf').addEventListener('click', () => window.print());

  // Drawers
  const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return dialog.close();
      if (supportsClosedBy || e.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  }
  $('openProjects').addEventListener('click', () => { renderProjects(); $('projectsDialog').showModal(); });
  $('openCompany').addEventListener('click', () => { fillCompanyForm(); $('logoError').hidden = true; $('companyDialog').showModal(); });

  $('projectsList').addEventListener('click', (e) => {
    const button = e.target.closest('button[data-act]');
    if (!button) return;
    const id = button.closest('li').dataset.id;
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    if (button.dataset.act === 'open') {
      openQuote(project);
      $('projectsDialog').close();
      setTab('form');
    } else if (button.dataset.act === 'copy') {
      const copy = { ...project, id: 'p' + Date.now().toString(36), customer: t('copyOf', { name: project.customer || t('noName') }).slice(0, 60), status: 'draft', updated: today() };
      projects.splice(projects.indexOf(project) + 1, 0, copy);
      persist(KEYS.projects, projects);
      renderProjects();
    } else if (button.dataset.act === 'del') {
      confirmTwice(button, t('confirmAgain'), () => {
        projects = projects.filter((p) => p.id !== id);
        persist(KEYS.projects, projects);
        if (quote.id === id) { quote = sanitizeQuote({ ...DEFAULT_QUOTE, city: quote.city }); persist(KEYS.draft, quote); }
        render();
        renderProjects();
        toast(t('toastDeleted'));
      });
    }
  });
  $('projectsList').addEventListener('change', (e) => {
    if (e.target.dataset.act !== 'status') return;
    const id = e.target.closest('li').dataset.id;
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    project.status = e.target.value;
    if (quote.id === id) quote.status = project.status;
    persist(KEYS.projects, projects);
    persist(KEYS.draft, quote);
    render();
  });

  // Company settings apply as you type; numbers wait until they are valid.
  $('coName').addEventListener('input', (e) => setCompany({ name: e.target.value }));
  $('coName').addEventListener('blur', (e) => { e.target.value = company.name; });
  $('coPhone').addEventListener('input', (e) => setCompany({ phone: e.target.value }));
  for (const [id, key] of [['coPrice', 'pricePerWatt'], ['coPanel', 'panelW'], ['coRate', 'rate'], ['coInflation', 'inflation']]) {
    const input = $(id);
    input.addEventListener('input', () => {
      const n = parseFloat(input.value);
      if (Number.isFinite(n) && n >= Number(input.min) && n <= Number(input.max)) setCompany({ [key]: n });
    });
    input.addEventListener('blur', () => { input.value = company[key]; });
  }
  $('swatches').addEventListener('change', (e) => setCompany({ color: e.target.value }));
  $('coLogo').addEventListener('change', (e) => { readLogo(e.target.files[0]); e.target.value = ''; });
  $('coLogoClear').addEventListener('click', () => setCompany({ logo: '' }));
  $('companyForm').addEventListener('submit', (e) => e.preventDefault());
  $('resetDemo').addEventListener('click', (e) => confirmTwice(e.currentTarget, t('confirmAgain'), () => {
    try { for (const key of Object.values(KEYS)) ls.removeItem(key); } catch { /* nothing stored */ }
    location.reload();
  }));
}

// ---- start ----
renderStatic();
if (viewer) {
  document.body.classList.add('viewer');
  document.body.dataset.tab = 'paper';
  $('viewerBar').hidden = false;
  const number = waNumber(company.phone);
  if (number) {
    $('viewerWa').hidden = false;
    $('viewerWa').href = 'https://wa.me/' + number;
  }
} else {
  wire();
}
$('viewerPdf').addEventListener('click', () => window.print());
render();
new ResizeObserver(renderChart).observe($('chart'));
printing.addEventListener('change', renderChart);
// Another tab saved something: take its list so this tab does not write an old one over it.
window.addEventListener('storage', (e) => {
  if (viewer || e.key !== KEYS.projects) return;
  projects = sanitizeProjects(read(ls, KEYS.projects)) ?? [];
  if (quote.id && !projects.some((p) => p.id === quote.id)) quote.id = null;
  render();
  if ($('projectsDialog').open) renderProjects();
});
window.addEventListener('beforeprint', () => drawPrint(true));
window.addEventListener('afterprint', () => drawPrint(false));
window.addEventListener('hashchange', () => location.reload());
