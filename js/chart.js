// The 25-year balance as an SVG drawn at the element's real width, so text keeps its size.
const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

function node(name, attrs = {}, text) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

/**
 * flow: balance at year 0..N. payback: fractional year or null.
 * labels: { start, payback, paybackYear, end } already translated and formatted.
 */
export function drawChart(el, { flow, payback, labels, alt, compact = false }) {
  // compact is for paper: a fixed size that fits the printable width of a letter page.
  const w = compact ? 670 : Math.max(240, Math.round(el.clientWidth || 600));
  const h = compact ? 150 : Math.round(Math.min(280, Math.max(190, w * 0.382)));
  const pad = { top: 30, bottom: 48, side: 6 };
  const n = flow.length - 1;
  const lo = Math.min(0, ...flow);
  const hi = Math.max(0, ...flow);
  const span = hi - lo || 1;
  const x = (i) => pad.side + (i / n) * (w - 2 * pad.side);
  const y = (v) => pad.top + ((hi - v) / span) * (h - pad.top - pad.bottom);
  const zero = y(0);
  const id = `ch${++uid}`;

  const line = flow.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(n).toFixed(1)} ${zero.toFixed(1)}L${x(0).toFixed(1)} ${zero.toFixed(1)}Z`;

  const svg = node('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true' });
  const defs = node('defs');
  const above = node('clipPath', { id: `${id}a` });
  above.append(node('rect', { x: 0, y: 0, width: w, height: Math.max(0, zero) }));
  const below = node('clipPath', { id: `${id}b` });
  below.append(node('rect', { x: 0, y: zero, width: w, height: Math.max(0, h - zero) }));
  defs.append(above, below);
  svg.append(
    defs,
    node('path', { d: area, fill: 'var(--brand)', 'fill-opacity': 0.14, 'clip-path': `url(#${id}a)` }),
    node('path', { d: area, fill: 'var(--ink)', 'fill-opacity': 0.08, 'clip-path': `url(#${id}b)` }),
    node('line', { x1: x(0), x2: x(n), y1: zero, y2: zero, stroke: 'var(--line-strong)', 'stroke-width': 1, 'stroke-dasharray': '3 4' }),
    node('path', { d: line, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'clip-path': `url(#${id}b)` }),
    node('path', { d: line, fill: 'none', stroke: 'var(--brand)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'clip-path': `url(#${id}a)` }),
    node('circle', { cx: x(0), cy: y(flow[0]), r: 4, fill: 'var(--ink)' }),
    node('circle', { cx: x(n), cy: y(flow[n]), r: 5, fill: flow[n] >= 0 ? 'var(--brand)' : 'var(--ink)' }),
  );

  const two = (tx, ty, anchor, a, b) => {
    const t = node('text', { x: tx, y: ty, 'text-anchor': anchor });
    t.append(node('tspan', { class: 'strong' }, a), node('tspan', { dx: 6 }, b));
    return t;
  };
  svg.append(two(x(n), Math.max(14, y(flow[n]) - 12), 'end', labels.endValue, labels.end));

  let startY = y(flow[0]) + 20;
  if (payback != null && payback <= n) {
    const px = x(payback);
    svg.append(node('circle', { cx: px, cy: zero, r: 5, fill: 'var(--surface)', stroke: 'var(--brand)', 'stroke-width': 2.5 }));
    const room = (labels.payback.length + labels.paybackYear.length + 2) * 7.4;
    // Left of the crossing the curve is under the zero line, so the space above it is free.
    if (px - 10 > room) svg.append(two(px - 10, zero - 10, 'end', labels.paybackYear, labels.payback));
    else {
      // Right of it the curve is above the line, so the space below is free.
      svg.append(two(px + 10, zero + 18, 'start', labels.paybackYear, w - px - 10 > room ? labels.payback : ''));
      startY = Math.max(startY, zero + 36);
    }
  }
  svg.append(two(x(0), Math.min(h - 5, startY), 'start', labels.startValue, labels.start));

  el.replaceChildren(svg);
  el.setAttribute('aria-label', alt);
}
