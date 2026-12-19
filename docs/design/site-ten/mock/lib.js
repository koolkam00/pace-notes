/* Shared helpers for the FINAL mockups (from mock B, extended). Numbers come from data.js (window.PN), extracted from the repo's public/data. */
(function () {
  const P = window.PN, L = (window.L = {});
  L.KM = 42.195; L.MI = 26.21876;
  L.pad = n => String(n).padStart(2, '0');
  L.hms = (s, full) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h || full ? `${h}:${L.pad(m)}:${L.pad(x)}` : `${m}:${L.pad(x)}`; };
  L.hm = s => { s = Math.floor(s / 60 + 1e-6); return `${Math.floor(s / 60)}:${L.pad(s % 60)}`; };
  L.pace = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${L.pad(s % 60)}`; };
  L.int = n => Math.round(n).toLocaleString('en-US');
  L.pct = (v, d = 0) => (v * 100).toFixed(d) + '%';
  L.el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  L.$ = (s, r = document) => r.querySelector(s);
  /* forgiving goal typing: 4 -> 4:00, 400 -> 4:00, 345 -> 3:45, 35930 -> 3:59:30, 3.45 / 3 45 -> 3:45 */
  L.parseGoal = v => {
    const d = String(v).trim().split(/[^0-9]+/).filter(Boolean);
    let h, m = 0, s = 0;
    if (d.length >= 2) { [h, m, s = 0] = d.map(Number); }
    else if (d.length === 1) { const x = d[0]; if (x.length <= 1) h = +x; else if (x.length === 2) { h = +x[0]; m = +x[1] * 10; } else if (x.length <= 3) { h = +x[0]; m = +x.slice(1); } else { h = +x[0]; m = +x.slice(1, 3); s = +x.slice(3, 5); } }
    else return null;
    const t = h * 3600 + m * 60 + s; return t >= 5400 && t <= 28800 && m < 60 && s < 60 ? t : null;
  };

  /* brand mark: the orange disc with three ink bars (the live mark) */
  L.mark = `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="var(--accent)"/><g stroke="#15171C" stroke-width="2.6" stroke-linecap="round"><path d="M8.5 9.5h11M8.5 14h11M8.5 18.5h7"/></g></svg>`;
  const NAV = [['Plan a race', 'plan'], ['Find a runner', 'find'], ['Courses', 'courses'], ['Research', 'research'], ['Tools', 'tools']];
  L.header = (active, units = 'mi') => `
  <header class="hdr"><div class="wrap">
    <a class="brand" href="#" aria-label="Pace Notes, home">${L.mark}<b>Pace Notes</b><small>by Andrew Kam</small></a>
    <nav class="nav" aria-label="Main">${NAV.map(([t, k]) => `<a href="#"${k === active ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div class="seg" role="group" aria-label="Units"><button aria-pressed="${units === 'mi'}">MI</button><button aria-pressed="${units === 'km'}">KM</button></div>
    <button class="menu-btn" aria-haspopup="dialog">Menu<i></i></button>
  </div></header>`;
  L.NAV = NAV;

  /* icons used only on real actions (share, copy, save, table, print): 1.6 px strokes */
  L.ico = {
    share: '<svg viewBox="0 0 20 20"><path d="M10 13V3M6.5 6.5 10 3l3.5 3.5M4 10.5V16h12v-5.5"/></svg>',
    link: '<svg viewBox="0 0 20 20"><path d="M8.5 11.5a3.2 3.2 0 0 0 4.5 0l3-3a3.2 3.2 0 0 0-4.5-4.5l-1 1M11.5 8.5a3.2 3.2 0 0 0-4.5 0l-3 3A3.2 3.2 0 0 0 8.5 16l1-1"/></svg>',
    save: '<svg viewBox="0 0 20 20"><path d="M10 3v10M6.5 9.5 10 13l3.5-3.5M4 16.5h12"/></svg>',
    table: '<svg viewBox="0 0 20 20"><path d="M3.5 4.5h13v11h-13zM3.5 8.5h13M3.5 12h13M8 4.5v11"/></svg>',
    print: '<svg viewBox="0 0 20 20"><path d="M6 7V3.5h8V7M6 14H3.5V7h13v7H14M6 11.5h8v5H6z"/></svg>',
  };

  /* ---- small SVG helpers ---- */
  L.path = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  L.scale = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  /* route outline fitted to a w×h box keeping aspect */
  L.route = (city, w, h, pad = 4) => {
    const g = P.geo[city], xs = g.route.map(p => p[0]), ys = g.route.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
    const ox = (w - k * (x1 - x0)) / 2, oy = (h - k * (y1 - y0)) / 2;
    const pts = g.route.map(p => [ox + (p[0] - x0) * k, oy + (p[1] - y0) * k]);
    const at = km => { const rk = g.route_km; let i = 1; while (i < rk.length - 1 && rk[i] < km) i++; const f = Math.max(0, Math.min(1, (km - rk[i - 1]) / (rk[i] - rk[i - 1] || 1))); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; };
    return { pts, d: L.path(pts), at, g };
  };
  /* share of finishes slower than t seconds, from the per-minute histogram of all 4,124,026 finishes */
  L.slowerShare = (t, key = 'all') => {
    const h = P.hist[key], m = t / 60 - P.hist.m0, tot = key === 'all' ? P.n : h.reduce((a, b) => a + b, 0);
    let faster = 0; for (let i = 0; i < h.length && i < Math.floor(m); i++) faster += h[i];
    const i = Math.floor(m); if (i >= 0 && i < h.length) faster += h[i] * (m - i);
    return { slower: 1 - faster / tot, n: tot };
  };
  L.quantile = (q, key = 'all') => { const h = P.hist[key], tot = key === 'all' ? P.n : h.reduce((a, b) => a + b, 0); let c = 0; for (let i = 0; i < h.length; i++) { if (c + h[i] >= q * tot) return (P.hist.m0 + i + (q * tot - c) / h[i]) * 60; c += h[i]; } };

  /* replay frame: where each sampled Chicago 2026 finish was T seconds after the gun */
  const MATS = [0, 5, 10, 15, 20, 25, 30, 35, 40, L.KM];
  L.replay = (T) => {
    const rows = P.replay.rows, n = rows.length;
    return rows.map((r, i) => {
      const t = [0, ...r.slice(0, 9)]; let km = L.KM, seg = 9;
      for (let k = 1; k < 10; k++) if (T < t[k]) { km = MATS[k - 1] + (MATS[k] - MATS[k - 1]) * (T - t[k - 1]) / (t[k] - t[k - 1]); seg = k; break; }
      const base = (t[4] - t[1]) / 15, cur = seg <= 9 && seg >= 5 ? (t[seg] - t[seg - 1]) / (MATS[seg] - MATS[seg - 1]) : 0;
      return { km, y: i / (n - 1), done: T >= t[9], slow: km < L.KM && cur >= base * 1.25 };
    });
  };
  L.replaySVG = (T, w, h, o = {}) => {
    const d = L.replay(T), pl = o.pl ?? 8, pr = o.pr ?? 8, pt = 6, pb = 26, X = L.scale(0, L.KM, pl, w - pr), Y = L.scale(0, 1, pt, h - pb);
    const goal = o.goal, rows = P.replay.rows, ringKm = goal ? Math.min(L.KM, T / goal * L.KM) : 0, ringY = goal ? rows.filter(r => r[8] < goal).length / rows.length : 0;
    const marks = o.marks || [[0, 'Start'], [10, '10K'], [20, '20K'], [30, '30K'], [L.KM, 'Finish']];
    let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${o.label || ''}">`;
    marks.forEach(([km, t], i) => { const x = X(km); s += `<line x1="${x}" x2="${x}" y1="${pt}" y2="${h - pb + 4}" stroke="var(--rule)" stroke-width="1" ${km === L.KM ? 'stroke-dasharray="2 4" stroke="var(--mark-quiet)"' : ''}/><text x="${x}" y="${h - 6}" font-size="12" fill="var(--ink-3)" text-anchor="${i === 0 ? 'start' : i === marks.length - 1 ? 'end' : 'middle'}">${t}</text>`; });
    const r = o.r || 1.25;
    d.forEach(p => { s += `<circle cx="${X(p.km).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${r}" fill="${p.slow ? 'var(--signal)' : 'var(--ink)'}" opacity="${p.done ? .45 : .92}"/>`; });
    if (goal) { const x = X(ringKm), y = Y(ringY); s += `<line x1="${x}" x2="${x}" y1="${y + 9}" y2="${h - pb + 4}" stroke="var(--ink)" stroke-width="1" opacity=".5"/><circle cx="${x}" cy="${y}" r="7" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/>`; if (o.ringLabel) s += `<text x="${x + 13}" y="${y + 4}" font-size="12.5" font-weight="650" fill="var(--ink)" paint-order="stroke" stroke="var(--paper)" stroke-width="5" stroke-linejoin="round">${o.ringLabel}</text>`; }
    return s + '</svg>';
  };
  /* ---------- FINAL additions ---------- */
  /* the goal field [G3]: markup + behaviour. Forgiving typing, steppers of one minute, Enter or blur commits. */
  L.goalField = (id, label, v = '4:00') => `<div class="goalfield" id="${id}-f"><div class="gf-top"><label for="${id}">${label}</label><span>hours : minutes</span></div>
    <div class="gf-row"><button type="button" aria-label="One minute faster">−</button><input id="${id}" value="${v}" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-describedby="${id}-h"><button type="button" aria-label="One minute slower">+</button></div>
    <p class="hint" id="${id}-h">Type 4, 345 or 3:59:30</p></div>`;
  L.shortGoal = t => t % 60 ? L.hms(t, true) : L.hm(t);
  L.wireGoal = (id, on) => {
    const f = L.$('#' + id + '-f'), i = L.$('#' + id), h = L.$('#' + id + '-h'), b = f.querySelectorAll('button'); let t = L.parseGoal(i.value);
    const commit = () => { const n = L.parseGoal(i.value); if (n == null) { f.classList.add('invalid'); h.textContent = 'Enter a time between 1:30 and 8:00'; return; } f.classList.remove('invalid'); h.textContent = 'Type 4, 345 or 3:59:30'; t = n; i.value = L.shortGoal(t); on(t); };
    i.addEventListener('change', commit); i.addEventListener('keydown', e => { if (e.key === 'Enter') { commit(); i.blur(); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 60 : -60); } });
    i.addEventListener('focus', () => i.select());
    const step = d => { t = Math.max(5400, Math.min(28800, Math.round((t + d) / 60) * 60)); i.value = L.shortGoal(t); f.classList.remove('invalid'); on(t); };
    b[0].onclick = () => step(-60); b[1].onclick = () => step(60);
  };
  /* the menu sheet [S9] */
  L.sheet = (active = '', units = 'mi') => `<div class="sheet" role="dialog" aria-modal="true" aria-label="Menu"><div class="grab"></div>
    <div class="s-top"><span class="t-kicker">Menu</span><button>Close</button></div>
    <nav aria-label="Main">${[['Plan a race', 'plan', 'Splits and a pace card'], ['Find a runner', 'find', L.int(P.n) + ' finishes'], ['Courses', 'courses', P.courses.length + ' races'], ['Research', 'research', '12 chapters, 100 charts'], ['Tools', 'tools', '11 calculators']].map(([t, k, h]) => `<a href="#"${k === active ? ' aria-current="page"' : ''}><b>${t}</b><span>${h}</span></a>`).join('')}</nav>
    <div class="s-units"><span id="du">Distances in</span><div class="seg" role="group" aria-labelledby="du"><button aria-pressed="${units === 'mi'}">Miles</button><button aria-pressed="${units === 'km'}">Kilometers</button></div></div>
    <div class="s-small"><a href="#">Compare your finish</a><a href="#">Half marathon</a><a href="#">About</a><a href="#">Methods &amp; sources</a><a href="#">Open data</a><a href="#">Privacy</a></div>
    <p class="s-by">Pace Notes, by Andrew Kam. Free, nothing to sign up for.</p></div>`;
  L.verbs = (state) => `<div class="verbs" role="group" aria-label="Share this"><button>Share</button><button class="${state === 'copied' ? 'done' : ''}" aria-live="polite">${state === 'copied' ? 'Link copied' : 'Copy link'}</button><button>Save image</button></div>`;
  L.acts = rows => `<div class="acts"><button aria-expanded="false">Table<small>${rows} rows</small></button><button>Save image</button><button>Share</button></div>`;
})();
