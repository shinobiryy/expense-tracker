// The PC overview: one period at a time, and everything below the filters follows it.
import { KINDS, breakdown, buckets, dateOf, daysSoFar, esc, labelOf, money as peso, period, periodName, privacy, previousTotal, sum, ticks, within } from './logic.js';
import { icon, iconFor } from './icons.js';

const short = n => n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : `${+(n / 1e3).toFixed(1)}K`;
const cap = s => s[0].toUpperCase() + s.slice(1);

function comparison(kind, date, list, total) {
  const { total: before, running } = previousTotal(kind, date, list);
  const then = running ? { day: 'by this time yesterday', week: 'by this point last week', month: 'by this point last month', year: 'by this point last year' }[kind] : `the ${kind} before`;
  if (!before) return `Nothing was spent ${running ? then : `in ${then}`}`;
  const diff = Math.round((total - before) * 100) / 100;
  if (!diff) return `The same as ${then}`;
  return `<b>${peso(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'}</b> than ${then}`;
}

function chart(kind, columns, untimed) {
  const scale = ticks(Math.max(...columns.map(c => c.total))), top = scale.at(-1) || 1, big = top >= 10000;
  const every = { day: 3, week: 1, month: 2, year: 1 }[kind];
  return `<div class="chart" role="group" aria-label="Spending by ${{ day: 'hour', week: 'day', month: 'day', year: 'month' }[kind]}. Use the arrow keys to move between columns.">
    <div class="grids" aria-hidden="true">${scale.map(v => `<div class="grid" data-bottom="${v / top * 100}"><span>${privacy.on ? '' : big ? (v ? short(v) : 0) : v.toLocaleString('en-PH')}</span></div>`).join('')}</div>
    <div class="cols">${columns.map((c, i) => `<button class="col" data-act="open-column" ${c.open ? `data-open="${c.open}"` : ''} data-name="${esc(c.name)}" data-value="${peso(c.total)}" data-count="${c.count}"
      tabindex="${i ? -1 : 0}" aria-label="${esc(c.name)}: ${peso(c.total)}"><i data-height="${c.total / top * 100}"></i><span aria-hidden="true">${i % every ? '' : c.label}</span></button>`).join('')}</div>
    <div class="tip" hidden><b></b><span></span><small></small></div></div>
    ${untimed ? `<p class="muted small">${peso(untimed)} has no time in the sheet, so it is in the total but not in the chart.</p>` : ''}`;
}

function ranked(title, items, field) {
  return `<section class="card"><h2>${title}</h2><ul class="ranked">${items.map(g => `<li>
    <span class="tile">${iconFor(g.name, field)}</span><div><p><b>${esc(field === 'category' ? labelOf(g.name) : g.name)}</b><span class="num">${peso(g.total)}</span></p>
    <div class="track"><i data-width="${g.total / items[0].total * 100}"></i></div>
    <p class="muted small"><span>${g.count} ${g.count === 1 ? 'expense' : 'expenses'}</span><span class="num">${g.share < .01 ? 'Under 1' : Math.round(g.share * 100)}%</span></p></div></li>`).join('')}</ul></section>`;
}

export function dashboard(all, { kind, date, table }, note, rows, eye, name = '') {
  const range = period(kind, date), list = within(all, range), total = sum(list), today = dateOf(new Date());
  const now = today >= range.start && today < range.end, later = all.some(t => t.date >= range.end);
  const columns = buckets(kind, date, all), largest = list.reduce((a, t) => !a || t.amount > a.amount ? t : a, null);
  const filters = `<div class="filters"><div class="segments" role="group" aria-label="Show by">${KINDS.map(k => `<button id="kind-${k}" data-act="kind" data-kind="${k}" aria-pressed="${k === kind}">${cap(k)}</button>`).join('')}</div>
    <div class="stepper"><button id="earlier" data-act="shift" data-n="-1" aria-label="Previous ${kind}">${icon('left')}</button><b aria-live="polite">${periodName(kind, date)}</b>
    <button id="later" data-act="shift" data-n="1" aria-label="Next ${kind}" ${range.end > today && !later ? 'disabled' : ''}>${icon('right')}</button></div>
    ${now ? '' : `<button class="soft" data-act="today">${kind === 'day' ? 'Today' : `This ${kind}`}</button>`}
    <label class="jump">Go to date<input type="date" id="jump" value="${now ? today : range.start}"></label></div>`;
  const head = `<header class="page-head"><h1>Overview</h1></header>${note}${filters}`;
  const spent = !now ? 'Total spent' : kind === 'day' ? 'Spent today' : `Spent this ${kind}`, title = name ? `${esc(labelOf(name))} ${spent.toLowerCase()}` : spent;
  const lead = `<div><div class="label"><h2 class="muted">${title}</h2>${eye}</div><p class="hero" data-roll="${kind}${date}">${peso(total)}</p><p class="muted">${comparison(kind, date, all, total)}</p></div>`;
  if (!list.length) return `${head}<section class="card"><div class="summary">${lead}</div></section>`;
  return `${head}
    <section class="card"><div class="summary">${lead}
      <dl class="facts"><div><dt>Expenses</dt><dd>${list.length}</dd></div>
      ${kind === 'day' ? '' : `<div><dt>Daily average</dt><dd>${peso(total / daysSoFar(kind, date))}</dd></div>`}
      <div><dt>Largest</dt><dd>${peso(largest.amount)}</dd><dd class="muted small">${esc(largest.name)}</dd></div></dl></div>
      ${chart(kind, columns, kind === 'day' ? sum(list.filter(t => !t.time)) : 0)}
      <button class="plain" id="table" data-act="table" aria-expanded="${table}">${table ? 'Hide table' : 'Show as table'}</button>
      ${table ? `<table><thead><tr><th>${{ day: 'Time', week: 'Day', month: 'Day', year: 'Month' }[kind]}</th><th>Expenses</th><th>Spent</th></tr></thead><tbody>${columns.filter(c => c.count).map(c => `<tr><td>${esc(c.name)}</td><td>${c.count}</td><td>${peso(c.total)}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>
    <div class="pair">${name ? '' : ranked('By category', breakdown(list, 'category'), 'category')}${ranked('By mode of payment', breakdown(list, 'payment'), 'payment')}</div>
    <section class="recent"><div class="between"><h2>${list.length > 6 ? 'Latest in this period' : 'In this period'}</h2><a href="#/transactions" data-cat="${esc(name)}">All transactions</a></div>${rows(list.slice().sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)).slice(0, 6), true)}</section>`;
}

/** Sizes are set from script, because the page's security policy refuses inline styles. */
export function place(root) {
  for (const [key, prop] of [['height', 'height'], ['width', 'width'], ['bottom', 'bottom']])
    root.querySelectorAll(`[data-${key}]`).forEach(el => { el.style[prop] = `${el.dataset[key]}%`; });
  root.querySelectorAll('[data-at]').forEach(el => { el.style.transform = `translateX(${-100 * el.dataset.at}%)`; });
  // The chosen one is in sight when there are more than fit.
  root.querySelectorAll('.chips [aria-pressed=true]').forEach(el => { el.parentNode.scrollLeft = el.offsetLeft - (el.parentNode.offsetWidth - el.offsetWidth) / 2; });
  // The amount fills the width of the screen, measured in the font this device really uses.
  root.querySelectorAll('[data-fit]').forEach(el => {
    const pen = document.createElement('canvas').getContext('2d'), { fontWeight, fontFamily } = getComputedStyle(el);
    pen.font = `${fontWeight} 100px ${fontFamily}`;
    const ems = pen.measureText(el.dataset.fit).width / 100 - .04 * el.dataset.fit.length; // Letters are set .04em closer together.
    el.style.fontSize = `min(100px, calc((100vw - 48px) / ${ems.toFixed(3)}))`;
  });
}

function showTip(col) {
  const chart = col.closest('.chart'), tip = chart.querySelector('.tip'), [value, name, count] = tip.children;
  value.textContent = col.dataset.value;
  name.textContent = col.dataset.name;
  count.textContent = `${col.dataset.count} ${col.dataset.count === '1' ? 'expense' : 'expenses'}`;
  tip.hidden = false;
  const box = chart.getBoundingClientRect(), at = col.getBoundingClientRect(), right = at.right - box.left + 8;
  // Beside the column, so it hides neither the column nor the total above the chart.
  tip.style.left = `${right + tip.offsetWidth <= box.width ? right : at.left - box.left - 8 - tip.offsetWidth}px`;
}
const hideTips = () => document.querySelectorAll('.tip').forEach(t => { t.hidden = true; });

export function listen(root) {
  root.addEventListener('pointerover', e => { const c = e.target.closest('.col'); c ? showTip(c) : hideTips(); });
  root.addEventListener('pointerleave', hideTips);
  root.addEventListener('focusin', e => { const c = e.target.closest('.col'); if (c) showTip(c); });
  root.addEventListener('focusout', hideTips);
  root.addEventListener('keydown', e => {
    const c = e.target.closest('.col'), next = c && { ArrowRight: c.nextElementSibling, ArrowLeft: c.previousElementSibling, Home: c.parentNode.firstElementChild, End: c.parentNode.lastElementChild }[e.key];
    if (!next) return;
    e.preventDefault(); c.tabIndex = -1; next.tabIndex = 0; next.focus();
  });
}
