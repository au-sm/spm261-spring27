// player headshot <img> (assets/heads/<player_id>.svg); the site root is found from the shared stylesheet link
var AUL_HBASE = ((document.querySelector('link[href*="assets/app.css"]') || {}).href || '').replace(/assets\/app\.css.*$/, '');
function aulHead(id, cls) { return id == null || id === '' ? '' : '<img class="ph' + (cls ? ' ' + cls : '') + '" loading="lazy" alt="" src="' + AUL_HBASE + 'assets/heads/' + id + '.svg" onerror="this.style.visibility=\'hidden\'">'; }
/* AU Soccer League: Data Analysis page (Dashboard / Predictions / Analysis Lab).
   Data comes from the JSON block engine/render_analytics.py embeds in the page.
   Charts are plain SVG; statistics (OLS, logistic regression, correlations)
   are computed here in the browser, so nothing is sent anywhere. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('an-data').textContent);
  var app = document.getElementById('an-app');
  var NS = 'http://www.w3.org/2000/svg';

  // ---------- small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function h(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function mean(a) { a = a.filter(num); return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function f(v, d) { if (!num(v)) return '–'; d = d == null ? 1 : d; return v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pct(v, d) { return num(v) ? f(v * 100, d == null ? 0 : d) + '%' : '–'; }
  function money(m) { return num(m) ? '$' + f(m, m >= 10 ? 1 : 2) + 'M' : '–'; }
  function css(name) { return getComputedStyle(document.body).getPropertyValue(name).trim(); }
  function svg(tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function teamName(id) { var t = D.teams.filter(function (x) { return x.team_id === id; })[0]; return t ? t.team : String(id); }
  function niceTicks(lo, hi, n) {
    if (lo === hi) { lo -= 1; hi += 1; }
    var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var t0 = Math.floor(lo / step) * step, t1 = Math.ceil(hi / step) * step, out = [];
    for (var v = t0; v <= t1 + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function cw(box) { var w = box.clientWidth || (box.parentNode && box.parentNode.clientWidth) || 640; return Math.max(300, Math.min(1100, Math.round(w))); }
  function tickFmt(v) { return Math.abs(v) >= 1000 ? (v / 1000).toLocaleString() + 'k' : (+v.toFixed(2)).toString(); }

  // ---------- tooltip ----------
  var tip = document.body.appendChild(h('<div class="an-tip" role="status"></div>'));
  function showTip(e, html) {
    tip.innerHTML = html; tip.style.display = 'block';
    var x = e.clientX + 14, y = e.clientY + 14, r = tip.getBoundingClientRect();
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
    if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { tip.style.display = 'none'; }
  function hover(el, html) {
    el.addEventListener('mousemove', function (e) { showTip(e, typeof html === 'function' ? html() : html); });
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; showTip({ clientX: t.clientX, clientY: t.clientY }, typeof html === 'function' ? html() : html); }, { passive: true });
  }
  document.addEventListener('scroll', hideTip, { passive: true });

  function legend(items) {
    return '<div class="an-legend">' + items.map(function (it) {
      return '<span><i class="' + (it.line ? 'line' : '') + '" style="background:' + it.color + '"></i>' + esc(it.label) + '</span>';
    }).join('') + '</div>';
  }

  // ---------- charts ----------
  // Horizontal bars. rows: [{label, value, color, tip}]
  function barH(box, rows, o) {
    o = o || {};
    box.innerHTML = '';
    if (!rows.length) { box.innerHTML = '<p class="an-empty">' + (o.empty || 'No data yet.') + '</p>'; return; }
    var W = cw(box), narrow = W < 480, rowH = o.rowH || 26, padL = narrow ? Math.min(o.padL || 150, 112) : (o.padL || 150), padR = 56, padT = 22, H = padT + rows.length * rowH + 8;
    var vals = rows.map(function (r) { return r.value; }).concat(o.ref != null ? [o.ref] : []);
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals));
    var ticks = niceTicks(lo, hi, 4); lo = ticks[0]; hi = ticks[ticks.length - 1];
    var x = function (v) { return padL + (v - lo) / (hi - lo) * (W - padL - padR); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title || 'bar chart' });
    var g = svg('g', { class: 'grid' }, s);
    ticks.forEach(function (t) {
      svg('line', { x1: x(t), x2: x(t), y1: padT - 6, y2: H - 6 }, g);
      svg('text', { x: x(t), y: 12, 'text-anchor': 'middle' }, s).textContent = (o.tickFmt || tickFmt)(t);
    });
    rows.forEach(function (r, i) {
      var y = padT + i * rowH, x0 = x(Math.min(0, r.value)), x1 = x(Math.max(0, r.value)), bh = rowH - 8;
      var lab = svg('text', { x: padL - 8, y: y + bh / 2 + 4, 'text-anchor': 'end', class: r.bold ? 'lbl' : '' }, s);
      var mx = narrow ? 14 : 20; lab.textContent = r.label.length > mx ? r.label.slice(0, mx - 1) + '…' : r.label;
      if (r.bold) lab.setAttribute('font-weight', '700');
      var w = Math.max(1, x1 - x0), rad = Math.min(4, w / 2);
      // 4px rounded data end, square at the baseline
      var neg = r.value < 0, p;
      if (neg) p = 'M' + x1 + ',' + y + 'H' + (x0 + rad) + 'Q' + x0 + ',' + y + ' ' + x0 + ',' + (y + rad) + 'V' + (y + bh - rad) + 'Q' + x0 + ',' + (y + bh) + ' ' + (x0 + rad) + ',' + (y + bh) + 'H' + x1 + 'Z';
      else p = 'M' + x0 + ',' + y + 'H' + (x1 - rad) + 'Q' + x1 + ',' + y + ' ' + x1 + ',' + (y + rad) + 'V' + (y + bh - rad) + 'Q' + x1 + ',' + (y + bh) + ' ' + (x1 - rad) + ',' + (y + bh) + 'H' + x0 + 'Z';
      svg('path', { d: p, fill: r.color || css('--s1') }, s);
      var vt = svg('text', { x: x1 + 5, y: y + bh / 2 + 4, 'text-anchor': 'start', class: 'lbl' }, s);
      vt.textContent = (o.fmt || function (v) { return f(v, 1); })(r.value);
      var hit = svg('rect', { x: 0, y: y - 3, width: W, height: rowH, fill: 'transparent' }, s);
      hover(hit, '<b>' + esc(r.label) + '</b>' + (r.tip || (o.fmt || function (v) { return f(v, 1); })(r.value)));
    });
    svg('line', { x1: x(0), x2: x(0), y1: padT - 6, y2: H - 6, class: 'axis' }, s);
    if (o.ref != null) {
      svg('line', { x1: x(o.ref), x2: x(o.ref), y1: padT - 6, y2: H - 4, stroke: css('--ink'), 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, s);
      svg('text', { x: x(o.ref) + 4, y: H + 8, class: 'lbl' }, s).textContent = o.refLabel || 'league avg';
      s.setAttribute('viewBox', '0 0 ' + W + ' ' + (H + 12));
    }
    box.appendChild(s);
  }

  // Lines. series: [{name, color, dash, points:[[x,y]]}]; crosshair tooltip
  function lines(box, series, o) {
    o = o || {}; box.innerHTML = '';
    var all = []; series.forEach(function (s) { s.points.forEach(function (p) { all.push(p); }); });
    if (!all.length) { box.innerHTML = '<p class="an-empty">' + (o.empty || 'No data yet.') + '</p>'; return; }
    var W = cw(box), H = W < 480 ? 240 : 280, pl = 40, pr = W < 480 ? 78 : 90, pt = 14, pb = 34;
    var xs = all.map(function (p) { return p[0]; }), ys = all.map(function (p) { return p[1]; });
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    var yt = niceTicks(Math.min(0, Math.min.apply(null, ys)), Math.max.apply(null, ys), 5), ymin = yt[0], ymax = yt[yt.length - 1];
    if (xmin === xmax) { xmin -= 1; xmax += 1; }
    var X = function (v) { return pl + (v - xmin) / (xmax - xmin) * (W - pl - pr); }, Y = function (v) { return pt + (1 - (v - ymin) / (ymax - ymin)) * (H - pt - pb); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title || 'line chart' });
    var g = svg('g', { class: 'grid' }, s);
    yt.forEach(function (t) { svg('line', { x1: pl, x2: W - pr, y1: Y(t), y2: Y(t) }, g); svg('text', { x: pl - 6, y: Y(t) + 4, 'text-anchor': 'end' }, s).textContent = tickFmt(t); });
    var xt = []; for (var r = Math.ceil(xmin); r <= xmax; r++) xt.push(r);
    var every = Math.ceil(xt.length / 10);
    xt.forEach(function (t, i) { if (i % every === 0) svg('text', { x: X(t), y: H - pb + 16, 'text-anchor': 'middle' }, s).textContent = t; });
    if (o.xLabel) svg('text', { x: (pl + W - pr) / 2, y: H - 3, 'text-anchor': 'middle' }, s).textContent = o.xLabel;
    svg('line', { x1: pl, x2: W - pr, y1: Y(ymin), y2: Y(ymin), class: 'axis' }, s);
    var ends = [];
    series.forEach(function (se) {
      if (!se.points.length) return;
      svg('path', { d: se.points.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]) + ',' + Y(p[1]); }).join(''), fill: 'none', stroke: se.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-dasharray': se.dash || '' }, s);
      var lp = se.points[se.points.length - 1];
      svg('circle', { cx: X(lp[0]), cy: Y(lp[1]), r: 4, fill: se.color, stroke: css('--surface'), 'stroke-width': 2 }, s);
      ends.push({ y: Y(lp[1]), x: X(lp[0]), name: se.name, v: lp[1] });
    });
    // direct end labels, nudged apart
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach(function (e) { var t = svg('text', { x: e.x + 8, y: e.y + 4, class: 'lbl' }, s); t.textContent = (e.name.length > 12 ? e.name.slice(0, 11) + '…' : e.name); });
    var cross = svg('line', { y1: pt, y2: H - pb, stroke: css('--axis'), 'stroke-width': 1, visibility: 'hidden' }, s);
    var hit = svg('rect', { x: pl, y: pt, width: W - pl - pr, height: H - pt - pb, fill: 'transparent' }, s);
    hit.addEventListener('mousemove', function (e) {
      var b = s.getBoundingClientRect(), vx = (e.clientX - b.left) / b.width * W;
      var rx = Math.round(xmin + (vx - pl) / (W - pl - pr) * (xmax - xmin));
      rx = Math.max(Math.ceil(xmin), Math.min(Math.floor(xmax), rx));
      cross.setAttribute('x1', X(rx)); cross.setAttribute('x2', X(rx)); cross.setAttribute('visibility', 'visible');
      var html = '<b>' + (o.xName || 'Round') + ' ' + rx + '</b>' + series.map(function (se) {
        var p = se.points.filter(function (q) { return q[0] === rx; })[0];
        return p ? '<div><span style="color:' + se.color + '">■</span> ' + esc(se.name) + ': ' + f(p[1], o.dec == null ? 1 : o.dec) + '</div>' : '';
      }).join('');
      showTip(e, html);
    });
    hit.addEventListener('mouseleave', function () { cross.setAttribute('visibility', 'hidden'); hideTip(); });
    box.appendChild(s);
  }

  // Scatter. pts: [{x,y,label,color,r,hi}]; o.fit:{a,b} draws y=a+bx; o.refX/refY dashed refs; o.diag draws y=x
  function scatter(box, pts, o) {
    o = o || {}; box.innerHTML = '';
    pts = pts.filter(function (p) { return num(p.x) && num(p.y); });
    if (!pts.length) { box.innerHTML = '<p class="an-empty">' + (o.empty || 'No data yet.') + '</p>'; return; }
    var W = cw(box), H = Math.min(o.h || 330, Math.max(240, W * .62)), pl = 54, pr = 16, pt = 12, pb = 44;
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var xt = niceTicks(Math.min.apply(null, xs), Math.max.apply(null, xs), 6), yt = niceTicks(Math.min.apply(null, ys), Math.max.apply(null, ys), 5);
    var x0 = xt[0], x1 = xt[xt.length - 1], y0 = yt[0], y1 = yt[yt.length - 1];
    var X = function (v) { return pl + (v - x0) / (x1 - x0) * (W - pl - pr); }, Y = function (v) { return pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title || 'scatter plot' });
    var g = svg('g', { class: 'grid' }, s);
    yt.forEach(function (t) { svg('line', { x1: pl, x2: W - pr, y1: Y(t), y2: Y(t) }, g); svg('text', { x: pl - 6, y: Y(t) + 4, 'text-anchor': 'end' }, s).textContent = tickFmt(t); });
    xt.forEach(function (t) { svg('line', { x1: X(t), x2: X(t), y1: pt, y2: H - pb }, g); svg('text', { x: X(t), y: H - pb + 15, 'text-anchor': 'middle' }, s).textContent = tickFmt(t); });
    svg('text', { x: (pl + W - pr) / 2, y: H - 6, 'text-anchor': 'middle', class: 'lbl' }, s).textContent = o.xLabel || '';
    var yl = svg('text', { x: 12, y: (pt + H - pb) / 2, 'text-anchor': 'middle', class: 'lbl', transform: 'rotate(-90 12 ' + (pt + H - pb) / 2 + ')' }, s); yl.textContent = o.yLabel || '';
    var dash = { stroke: css('--ink'), 'stroke-width': 1.2, 'stroke-dasharray': '4 3', opacity: .7 };
    if (num(o.refX)) svg('line', Object.assign({ x1: X(o.refX), x2: X(o.refX), y1: pt, y2: H - pb }, dash), s);
    if (num(o.refY)) svg('line', Object.assign({ x1: pl, x2: W - pr, y1: Y(o.refY), y2: Y(o.refY) }, dash), s);
    if (o.diag) { var a = Math.max(x0, y0), b = Math.min(x1, y1); if (b > a) svg('line', Object.assign({ x1: X(a), y1: Y(a), x2: X(b), y2: Y(b) }, dash), s); }
    if (o.fit) {
      var clip = function (xv) { return Math.max(y0, Math.min(y1, o.fit.a + o.fit.b * xv)); };
      svg('line', { x1: X(x0), y1: Y(clip(x0)), x2: X(x1), y2: Y(clip(x1)), stroke: css('--s2'), 'stroke-width': 2 }, s);
    }
    var order = pts.slice().sort(function (p, q) { return (p.hi ? 1 : 0) - (q.hi ? 1 : 0); });
    order.forEach(function (p) {
      var c = svg('circle', { cx: X(p.x), cy: Y(p.y), r: p.r || (p.hi ? 7 : 5), fill: p.color || css('--s1'), stroke: css('--surface'), 'stroke-width': 2, 'fill-opacity': p.hi ? 1 : (o.alpha || .85) }, s);
      var hit = svg('circle', { cx: X(p.x), cy: Y(p.y), r: 11, fill: 'transparent' }, s);
      hover(hit, '<b>' + esc(p.label || '') + '</b>' + esc(o.xLabel || 'x') + ': ' + f(p.x, 2) + '<br>' + esc(o.yLabel || 'y') + ': ' + f(p.y, 2) + (p.extra ? '<br>' + p.extra : ''));
      if (p.hi && p.label) { var t = svg('text', { x: X(p.x) + 10, y: Y(p.y) - 8, class: 'lbl', 'font-weight': 700 }, s); t.textContent = p.label; }
      void c;
    });
    box.appendChild(s);
  }

  // Grouped horizontal bars: rows [{label, a, b}] two series
  function barPair(box, rows, o) {
    box.innerHTML = '';
    var W = cw(box), rowH = 40, padL = W < 480 ? 80 : 110, padR = 50, padT = 6, H = padT + rows.length * rowH;
    var hi = Math.max.apply(null, rows.map(function (r) { return Math.max(r.a || 0, r.b || 0); }).concat([o.max || 0]));
    var X = function (v) { return padL + v / hi * (W - padL - padR); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title || 'comparison bars' });
    rows.forEach(function (r, i) {
      var y = padT + i * rowH;
      svg('text', { x: padL - 8, y: y + 18, 'text-anchor': 'end', class: 'lbl' }, s).textContent = r.label;
      [['a', o.colorA, 0], ['b', o.colorB, 16]].forEach(function (k) {
        var v = r[k[0]]; if (!num(v)) return;
        var w = Math.max(1, X(v) - padL), yy = y + 3 + k[2];
        svg('path', { d: 'M' + padL + ',' + yy + 'H' + (padL + w - 4) + 'q4,0 4,4v6q0,4 -4,4H' + padL + 'Z', fill: k[1] }, s);
        svg('text', { x: padL + w + 5, y: yy + 11, class: 'lbl' }, s).textContent = f(v, k[0] === 'b' ? 1 : 0);
      });
      var hit = svg('rect', { x: 0, y: y, width: W, height: rowH, fill: 'transparent' }, s);
      hover(hit, '<b>' + esc(r.label) + '</b>' + esc(o.nameA) + ': ' + f(r.a, 0) + '<br>' + esc(o.nameB) + ': ' + f(r.b, 1));
    });
    box.appendChild(s);
  }

  // Correlation heatmap (diverging blue <-> gray <-> red)
  function heat(box, names, M) {
    box.innerHTML = '';
    var n = names.length, cell = Math.max(28, Math.min(52, Math.floor(520 / n))), padL = 150, padT = 120, W = padL + n * cell + 10, H = padT + n * cell + 10;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'correlation matrix', style: 'max-width:' + W + 'px' });
    function mix(c1, c2, t) {
      var p = function (c) { c = c.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16); }); };
      var a = p(c1), b = p(c2); return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
    }
    var neg = css('--div-neg'), mid = css('--div-mid'), pos = css('--div-pos');
    names.forEach(function (nm, i) {
      svg('text', { x: padL - 6, y: padT + i * cell + cell / 2 + 4, 'text-anchor': 'end', class: 'lbl' }, s).textContent = nm.length > 20 ? nm.slice(0, 19) + '…' : nm;
      var tx = padL + i * cell + cell / 2;
      var t = svg('text', { x: tx, y: padT - 6, 'text-anchor': 'start', class: 'lbl', transform: 'rotate(-55 ' + tx + ' ' + (padT - 6) + ')' }, s); t.textContent = nm.length > 20 ? nm.slice(0, 19) + '…' : nm;
      names.forEach(function (nm2, j) {
        var r = M[i][j], col = !num(r) ? mid : (r >= 0 ? mix(mid, pos, r) : mix(mid, neg, -r));
        var rc = svg('rect', { x: padL + j * cell + 1, y: padT + i * cell + 1, width: cell - 2, height: cell - 2, rx: 3, fill: col }, s);
        var tt = svg('text', { x: padL + j * cell + cell / 2, y: padT + i * cell + cell / 2 + 4, 'text-anchor': 'middle', style: 'fill:' + (num(r) && Math.abs(r) > .55 ? '#fff' : css('--ink')) + ';font-size:10.5px' }, s);
        tt.textContent = num(r) ? r.toFixed(2).replace('0.', '.').replace('-.', '−.') : '–';
        hover(rc, '<b>' + esc(nm) + ' × ' + esc(nm2) + '</b>r = ' + (num(r) ? r.toFixed(3) : 'n/a'));
      });
    });
    box.appendChild(s);
  }

  // ---------- statistics ----------
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5; t -= (x + .5) * Math.log(t); var s = 1.000000000190015;
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; var hh = d;
    for (var m = 1; m <= 200; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; hh *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d;
      var del = d * c; hh *= del; if (Math.abs(del - 1) < 3e-12) break;
    }
    return hh;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function pT(t, df) { return ibeta(df / (df + t * t), df / 2, .5); }            // two-sided p
  function pF(F, d1, d2) { return F <= 0 ? 1 : ibeta(d2 / (d2 + d1 * F), d2 / 2, d1 / 2); } // upper tail
  function tCrit(df) { var lo = 0, hi = 50; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (pT(m, df) > .05) lo = m; else hi = m; } return (lo + hi) / 2; }
  function erf(x) { var t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
  function pZ(z) { return 1 - erf(Math.abs(z) / Math.SQRT2); }                // two-sided p

  function inv(A) {
    var n = A.length, M = A.map(function (r, i) { return r.slice().concat(A.map(function (_, j) { return i === j ? 1 : 0; })); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-9 * (Math.abs(A[c][c]) || 1)) return null; // column explained by the others (perfect overlap)
      var tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      var pv = M[c][c]; for (var k = 0; k < 2 * n; k++) M[c][k] /= pv;
      for (r = 0; r < n; r++) if (r !== c) { var fct = M[r][c]; if (fct) for (k = 0; k < 2 * n; k++) M[r][k] -= fct * M[c][k]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }
  function XtX(X, w) { var k = X[0].length, A = []; for (var i = 0; i < k; i++) { A.push(new Array(k).fill(0)); } X.forEach(function (row, r) { var wr = w ? w[r] : 1; for (var i = 0; i < k; i++) for (var j = i; j < k; j++) A[i][j] += row[i] * row[j] * wr; }); for (var a = 0; a < k; a++) for (var c = 0; c < a; c++) A[a][c] = A[c][a]; return A; }
  function Xty(X, y, w) { var k = X[0].length, v = new Array(k).fill(0); X.forEach(function (row, r) { for (var i = 0; i < k; i++) v[i] += row[i] * y[r] * (w ? w[r] : 1); }); return v; }
  function mv(A, v) { return A.map(function (r) { return r.reduce(function (s, x, i) { return s + x * v[i]; }, 0); }); }

  function ols(X, y) {
    var n = X.length, k = X[0].length, Ai = inv(XtX(X)); if (!Ai) return { error: 'collinear' };
    var b = mv(Ai, Xty(X, y)), yhat = X.map(function (r) { return r.reduce(function (s, x, i) { return s + x * b[i]; }, 0); });
    var ym = mean(y), sse = 0, sst = 0; y.forEach(function (v, i) { sse += Math.pow(v - yhat[i], 2); sst += Math.pow(v - ym, 2); });
    var df = n - k, s2 = sse / df, se = Ai.map(function (r, i) { return Math.sqrt(Math.max(0, r[i] * s2)); });
    var r2 = sst ? 1 - sse / sst : 0, adj = 1 - (1 - r2) * (n - 1) / df, F = k > 1 ? ((sst - sse) / (k - 1)) / s2 : null, tc = tCrit(df);
    return {
      type: 'ols', n: n, k: k, df: df, b: b, se: se, yhat: yhat, resid: y.map(function (v, i) { return v - yhat[i]; }),
      stat: b.map(function (v, i) { return se[i] ? v / se[i] : null; }), p: b.map(function (v, i) { return se[i] ? pT(v / se[i], df) : null; }),
      lo: b.map(function (v, i) { return v - tc * se[i]; }), hi: b.map(function (v, i) { return v + tc * se[i]; }),
      r2: r2, adj: adj, F: F, pF: F != null ? pF(F, k - 1, df) : null, rmse: Math.sqrt(sse / n)
    };
  }
  function logit(X, y) {
    var n = X.length, k = X[0].length, b = new Array(k).fill(0), Ai, sep = false, ll = 0;
    for (var it = 0; it < 60; it++) {
      var p = X.map(function (r) { var z = r.reduce(function (s, x, i) { return s + x * b[i]; }, 0); return 1 / (1 + Math.exp(-z)); });
      var w = p.map(function (v) { return Math.max(v * (1 - v), 1e-9); });
      Ai = inv(XtX(X, w)); if (!Ai) return { error: 'collinear' };
      var g = Xty(X, y.map(function (v, i) { return v - p[i]; }));
      var step = mv(Ai, g); b = b.map(function (v, i) { return v + step[i]; });
      if (b.some(function (v) { return Math.abs(v) > 30; })) { sep = true; break; }
      if (Math.max.apply(null, step.map(Math.abs)) < 1e-8) break;
    }
    var ph = X.map(function (r) { var z = r.reduce(function (s, x, i) { return s + x * b[i]; }, 0); return 1 / (1 + Math.exp(-z)); });
    ll = 0; y.forEach(function (v, i) { var q = Math.min(1 - 1e-12, Math.max(1e-12, ph[i])); ll += v * Math.log(q) + (1 - v) * Math.log(1 - q); });
    var ybar = mean(y), ll0 = y.length * (ybar * Math.log(ybar || 1e-12) + (1 - ybar) * Math.log((1 - ybar) || 1e-12));
    var se = Ai.map(function (r, i) { return Math.sqrt(Math.max(0, r[i])); }), acc = ph.filter(function (q, i) { return (q >= .5 ? 1 : 0) === y[i]; }).length / n;
    return {
      type: 'logit', n: n, k: k, b: b, se: se, yhat: ph, sep: sep,
      stat: b.map(function (v, i) { return se[i] ? v / se[i] : null; }), p: b.map(function (v, i) { return se[i] ? pZ(v / se[i]) : null; }),
      lo: b.map(function (v, i) { return v - 1.96 * se[i]; }), hi: b.map(function (v, i) { return v + 1.96 * se[i]; }),
      ll: ll, ll0: ll0, mcf: ll0 ? 1 - ll / ll0 : null, acc: acc
    };
  }
  function corr(a, b) {
    var pairs = a.map(function (v, i) { return [v, b[i]]; }).filter(function (p) { return num(p[0]) && num(p[1]); });
    if (pairs.length < 3) return null;
    var ma = mean(pairs.map(function (p) { return p[0]; })), mb = mean(pairs.map(function (p) { return p[1]; })), sab = 0, saa = 0, sbb = 0;
    pairs.forEach(function (p) { sab += (p[0] - ma) * (p[1] - mb); saa += Math.pow(p[0] - ma, 2); sbb += Math.pow(p[1] - mb, 2); });
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
  }
  function stars(p) { return !num(p) ? '' : p < .001 ? '***' : p < .01 ? '**' : p < .05 ? '*' : p < .1 ? '†' : ''; }

  // ---------- match model (same formula as engine/simulate.py) ----------
  var MOD = D.model;
  function xg(att, def) { return MOD.xg_floor + MOD.xg_span / (1 + Math.exp(-(att - def) / MOD.xg_scale)); }
  function pois(l, k) { var p = Math.exp(-l); for (var i = 1; i <= k; i++) p *= l / i; return p; }
  function probs(hx, ax) {
    var w = 0, d = 0, l = 0, grid = [];
    for (var i = 0; i <= 10; i++) for (var j = 0; j <= 10; j++) { var p = pois(hx, i) * pois(ax, j); grid.push({ h: i, a: j, p: p }); if (i > j) w += p; else if (i === j) d += p; else l += p; }
    var s = w + d + l; grid.sort(function (a, b) { return b.p - a.p; });
    return { w: w / s, d: d / s, l: l / s, top: grid.slice(0, 5) };
  }

  // ---------- data dictionary (Analysis Lab) ----------
  var DATASETS = {
    team_matches: {
      title: 'Team match log', unit: 'one row per team per match',
      rows: function () { return D.team_matches; },
      vars: [
        ['round', 'num', 'Round number'], ['team', 'cat', 'Team'], ['opponent', 'cat', 'Opponent'],
        ['home', 'bin', '1 = home match, 0 = away'], ['formation', 'cat', 'Formation used'], ['strategy', 'cat', 'Strategy used'],
        ['opp_formation', 'cat', "Opponent's formation"], ['opp_strategy', 'cat', "Opponent's strategy"],
        ['xi_avg_ovr', 'num', 'Average OVR of the starting XI'], ['xi_avg_age', 'num', 'Average age of the starting XI'],
        ['xi_star_power', 'num', 'Average star power of the XI'], ['xi_payroll_m', 'num', 'Salary of the XI ($M)'],
        ['attack', 'num', 'Lineup attack rating (formation, strategy, condition, home bonus)'], ['defense', 'num', 'Lineup defense rating'],
        ['opp_attack', 'num', "Opponent's attack rating"], ['opp_defense', 'num', "Opponent's defense rating"],
        ['attack_edge', 'num', 'Own attack minus opponent defense'],
        ['model_xg', 'num', 'Model expected goals for'], ['model_xg_against', 'num', 'Model expected goals against'],
        ['model_win_prob', 'num', 'Model pre-match win probability (0–1)'],
        ['goals_for', 'num', 'Goals scored'], ['goals_against', 'num', 'Goals conceded'], ['goal_diff', 'num', 'Goal difference'],
        ['win', 'bin', '1 = win, 0 = draw or loss'], ['points', 'num', 'League points (3/1/0)'],
        ['attendance', 'num', 'Home attendance (home rows only)'], ['ticket_price', 'num', 'Home ticket price $ (home rows only)'],
        ['gate_revenue_m', 'num', 'Home gate revenue $M (home rows only)']
      ]
    },
    players: {
      title: 'Players', unit: 'one row per player',
      rows: function () { return D.players; },
      vars: [
        ['name', 'id', 'Player'], ['team', 'cat', 'Team (or Free agent)'], ['position', 'cat', 'Position'],
        ['age', 'num', 'Age'], ['att', 'num', 'Attack rating'], ['def', 'num', 'Defense rating'], ['pace', 'num', 'Pace'], ['phy', 'num', 'Physical'],
        ['ovr', 'num', 'Overall rating'], ['star_power', 'num', 'Star power (fan draw)'], ['salary_m', 'num', 'Salary ($M)'],
        ['starts', 'num', 'Matches started'], ['goals', 'num', 'Goals'], ['goals_per_start', 'num', 'Goals per start'],
        ['clean_sheets', 'num', 'Clean sheets (GK only)'], ['goals_against', 'num', 'Goals conceded (GK only)'],
        ['strike_goals', 'num', 'Goals from strikes'], ['header_goals', 'num', 'Header goals'], ['set_piece_goals', 'num', 'Corner, free-kick and penalty goals']
      ]
    },
    team_season: {
      title: 'Team season totals', unit: 'one row per team',
      rows: function () { return D.team_season; },
      vars: [
        ['team', 'id', 'Team'], ['played', 'num', 'Matches played'], ['wins', 'num', 'Wins'], ['draws', 'num', 'Draws'], ['losses', 'num', 'Losses'],
        ['goals_for', 'num', 'Goals for'], ['goals_against', 'num', 'Goals against'], ['goal_diff', 'num', 'Goal difference'], ['points', 'num', 'Points'],
        ['points_per_game', 'num', 'Points per game'], ['goals_for_per_game', 'num', 'Goals for per game'], ['goals_against_per_game', 'num', 'Goals against per game'],
        ['avg_model_xg', 'num', 'Average model xG for'], ['avg_model_xg_against', 'num', 'Average model xG against'], ['expected_points', 'num', 'Model expected points'],
        ['roster_size', 'num', 'Players on roster'], ['roster_avg_ovr', 'num', 'Roster average OVR'], ['payroll_m', 'num', 'Payroll ($M)'],
        ['avg_home_attendance', 'num', 'Average home attendance'], ['ticket_revenue_m', 'num', 'Ticket revenue ($M)'],
        ['sponsorship_revenue_m', 'num', 'Sponsorship revenue ($M)'], ['tv_revenue_m', 'num', 'TV revenue, national + local ($M)'], ['merch_revenue_m', 'num', 'Jersey revenue ($M)'], ['total_revenue_m', 'num', 'Total revenue ($M)']
      ]
    }
  };

  function toCSV(rows, cols) {
    var q = function (v) { if (v == null) return ''; v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return [cols.map(q).join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return q(r[c]); }).join(','); })).join('\r\n');
  }
  function download(name, text) {
    var blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- state ----------
  var sess = (window.AUL && AUL.session && AUL.session()) || null;
  var myTeam = sess && sess.team_id != null && D.teams.some(function (t) { return String(t.team_id) === String(sess.team_id); }) ? +sess.team_id : null;
  var played = D.rounds_played > 0;
  var C = function () { return { s1: css('--s1'), s2: css('--s2'), s3: css('--s3'), n: css('--neutral'), ink: css('--ink') }; };
  var teamOpts = function (sel) { return D.teams.slice().sort(function (a, b) { return a.team.localeCompare(b.team); }).map(function (t) { return '<option value="' + t.team_id + '"' + (t.team_id === sel ? ' selected' : '') + '>' + esc(t.team) + (t.team_id === myTeam ? ' (you)' : '') + '</option>'; }).join(''); };
  var defTeam = myTeam != null ? myTeam : (D.team_season.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0); })[0] || D.teams[0] || {}).team_id;

  // ================= DASHBOARD =================
  function renderDashboard(root) {
    var TM = D.team_matches, homeRows = TM.filter(function (r) { return r.home; });
    var gpm = homeRows.length ? mean(homeRows.map(function (r) { return r.goals_for + r.goals_against; })) : null;
    var hw = homeRows.length ? homeRows.filter(function (r) { return r.result === 'W'; }).length / homeRows.length : null;
    var dr = homeRows.length ? homeRows.filter(function (r) { return r.result === 'D'; }).length / homeRows.length : null;
    var att = mean(homeRows.map(function (r) { return r.attendance; }));
    var status = played ? 'After ' + D.rounds_played + ' round' + (D.rounds_played === 1 ? '' : 's') + ' played' : (D.phase === 'pre-draft' ? 'Pre-season: rosters fill on Draft Day and match stats start after Round 1' : 'No rounds played yet');
    root.innerHTML =
      '<span class="an-status">' + esc(status) + '</span>' +
      '<h2>League at a glance</h2><div class="an-tiles">' +
      tile('Rounds played', D.rounds_played, D.next_round ? 'next: Round ' + D.next_round : '') +
      tile('Goals per match', f(gpm, 2), 'league average') +
      tile('Home win rate', pct(hw), 'of matches') + tile('Draw rate', pct(dr), 'of matches') +
      tile('Avg attendance', num(att) ? Math.round(att).toLocaleString() : '–', 'per home match') + '</div>' +

      '<h2>Team stats</h2><div class="an-filters"><label for="an-team">Team</label><select id="an-team">' + teamOpts(defTeam) + '</select></div>' +
      '<div class="an-tiles" id="an-team-tiles"></div>' +
      '<div class="an-grid two" style="margin-top:14px">' +
      card('Points by round', 'Cumulative points: selected team vs league average', '<div class="an-chart" id="an-cum"></div>') +
      card('Points table', 'Total points per team, dashed line = league average', '<div class="an-chart" id="an-pts"></div>') +
      card('Attack vs defense', 'Goals scored vs conceded per game; dashed lines = league average. Lower-right is best.', '<div class="an-chart" id="an-ad"></div>') +
      card('Results vs the model', 'Actual points minus model expected points. Positive = did better than the lineups predicted (luck or finishing).', '<div class="an-chart" id="an-luck"></div>') +
      '</div>' +

      '<h2>Player stats</h2><div class="an-filters"><label for="an-pq">Find a player</label><input id="an-pq" type="search" list="an-plist" placeholder="Type a name" autocomplete="off">' +
      '<datalist id="an-plist">' + D.players.map(function (p) { return '<option value="' + esc(p.name) + ' · ' + esc(p.position) + ' · ' + esc(p.team) + '">'; }).join('') + '</datalist>' +
      '<label for="an-ppos">Position</label><select id="an-ppos"><option value="">All</option><option>GK</option><option>DF</option><option>MF</option><option>FW</option></select>' +
      '<label for="an-pteam">Team</label><select id="an-pteam"><option value="">All teams</option>' + teamOpts(null) + '</select></div>' +
      '<div class="an-grid two">' +
      card('Player profile', 'Ratings vs the average player at the same position', '<div id="an-prof"><p class="an-empty">Choose a player above.</p></div>') +
      card('Top scorers', 'Goals this season', '<div class="an-chart" id="an-top"></div>') +
      card('Salary vs overall rating', 'Each dot is a player (filtered above). Hover for details.', '<div class="an-chart" id="an-sal"></div>') +
      card('Position averages', 'League-wide averages by position', '<div id="an-posavg"></div>') +
      '</div>' +

      '<h2>Tactics</h2><div class="an-grid two">' +
      card('Points per game by formation', 'All matches so far; n = team-matches', '<div class="an-chart" id="an-form"></div>') +
      card('Points per game by strategy', 'All matches so far; n = team-matches', '<div class="an-chart" id="an-strat"></div>') +
      '</div>';

    var sel = root.querySelector('#an-team');
    sel.onchange = function () { teamPart(+sel.value); };
    teamPart(defTeam);
    leaguePart();
    playerPart(root);
  }
  function tile(k, v, c) { return '<div class="an-tile"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="c">' + (c || '') + '</div></div>'; }
  function card(t, sub, body) { return '<section class="an-card"><h3>' + t + '</h3><p class="an-sub">' + sub + '</p>' + body + '</section>'; }

  function teamPart(tid) {
    var c = C(), S = D.team_season, me = S.filter(function (s) { return s.team_id === tid; })[0] || {};
    var avg = function (k) { return mean(S.filter(function (s) { return s.played; }).map(function (s) { return s[k]; })); };
    var avgAll = function (k) { return mean(S.map(function (s) { return s[k]; })); };
    var rank = S.slice().sort(function (a, b) { return (b.points - a.points) || (b.goal_diff - a.goal_diff); }).map(function (s) { return s.team_id; }).indexOf(tid) + 1;
    document.getElementById('an-team-tiles').innerHTML =
      tile('Record', played ? me.wins + '–' + me.draws + '–' + me.losses : '–', played ? 'W–D–L · #' + rank + ' of ' + S.length : 'no matches yet') +
      tile('Points / game', f(me.points_per_game, 2), 'league avg ' + f(avg('points_per_game'), 2)) +
      tile('Goals for / game', f(me.goals_for_per_game, 2), 'league avg ' + f(avg('goals_for_per_game'), 2)) +
      tile('Goals against / game', f(me.goals_against_per_game, 2), 'league avg ' + f(avg('goals_against_per_game'), 2)) +
      tile('Model xG / game', f(me.avg_model_xg, 2), 'league avg ' + f(avg('avg_model_xg'), 2)) +
      tile('Roster avg OVR', f(me.roster_avg_ovr, 1), 'league avg ' + f(avgAll('roster_avg_ovr'), 1)) +
      tile('Payroll', money(me.payroll_m), 'league avg ' + money(avgAll('payroll_m'))) +
      tile('Total revenue', money(me.total_revenue_m), 'league avg ' + money(avgAll('total_revenue_m')));

    // cumulative points
    var rounds = []; D.team_matches.forEach(function (r) { if (rounds.indexOf(r.round) < 0) rounds.push(r.round); }); rounds.sort(function (a, b) { return a - b; });
    var cum = function (filter) { var tot = 0; return rounds.map(function (rd) { var rs = D.team_matches.filter(function (r) { return r.round === rd && filter(r); }); tot += rs.length ? rs.reduce(function (s, r) { return s + r.points; }, 0) / (filter.all ? D.teams.length : 1) : 0; return [rd, +tot.toFixed(2)]; }); };
    var allF = function () { return true; }; allF.all = true;
    var nm = teamName(tid);
    lines(document.getElementById('an-cum'), [
      { name: 'League avg', color: c.n, dash: '5 4', points: cum(allF) },
      { name: nm, color: c.s1, points: cum(function (r) { return r.team_id === tid; }) }
    ], { xLabel: 'Round', empty: 'Appears after Round 1.', dec: 1 });
    document.getElementById('an-cum').insertAdjacentHTML('afterbegin', played ? legend([{ label: nm, color: c.s1, line: 1 }, { label: 'League average', color: c.n, line: 1 }]) : '');

    var ptsRows = S.slice().sort(function (a, b) { return (b.points - a.points) || (b.goal_diff - a.goal_diff); }).map(function (s) {
      return { label: s.team, value: s.points, color: s.team_id === tid ? c.s1 : c.n, bold: s.team_id === tid, tip: s.points + ' pts · ' + s.wins + '–' + s.draws + '–' + s.losses + ' · GD ' + (s.goal_diff > 0 ? '+' : '') + s.goal_diff };
    });
    barH(document.getElementById('an-pts'), played ? ptsRows : [], { ref: avgAll('points'), fmt: function (v) { return f(v, 0); }, empty: 'Appears after Round 1.' });

    scatter(document.getElementById('an-ad'), played ? S.filter(function (s) { return s.played; }).map(function (s) {
      return { x: s.goals_for_per_game, y: s.goals_against_per_game, label: s.team, hi: s.team_id === tid, color: s.team_id === tid ? c.s1 : c.n, extra: s.points + ' pts' };
    }) : [], { xLabel: 'Goals for per game', yLabel: 'Goals against per game', refX: avg('goals_for_per_game'), refY: avg('goals_against_per_game'), empty: 'Appears after Round 1.' });

    var luck = S.filter(function (s) { return num(s.expected_points); }).map(function (s) { return { s: s, v: +(s.points - s.expected_points).toFixed(2) }; })
      .sort(function (a, b) { return b.v - a.v; }).map(function (o) {
        return { label: o.s.team, value: o.v, color: o.s.team_id === tid ? c.s1 : c.n, bold: o.s.team_id === tid, tip: 'Actual ' + o.s.points + ' pts · model expected ' + f(o.s.expected_points, 1) };
      });
    barH(document.getElementById('an-luck'), luck, { fmt: function (v) { return (v > 0 ? '+' : '') + f(v, 1); }, empty: 'Appears after Round 1.' });
  }

  function leaguePart() {
    var c = C(), TM = D.team_matches;
    function by(key, box) {
      var groups = {}; TM.forEach(function (r) { (groups[r[key]] = groups[r[key]] || []).push(r.points); });
      var rows = Object.keys(groups).map(function (k) { return { label: k + '  (n=' + groups[k].length + ')', value: +mean(groups[k]).toFixed(2), color: c.s1, tip: f(mean(groups[k]), 2) + ' points per game · n=' + groups[k].length }; })
        .sort(function (a, b) { return b.value - a.value; });
      barH(document.getElementById(box), rows, { fmt: function (v) { return f(v, 2); }, padL: 170, empty: 'Appears after Round 1.' });
    }
    by('formation', 'an-form'); by('strategy', 'an-strat');
  }

  function playerPart(root) {
    var c = C(), q = root.querySelector('#an-pq'), ps = root.querySelector('#an-ppos'), pt = root.querySelector('#an-pteam'), cur = null;
    var posAvg = {}; ['GK', 'DF', 'MF', 'FW'].forEach(function (pos) {
      var g = D.players.filter(function (p) { return p.position === pos; });
      posAvg[pos] = {}; ['att', 'def', 'pace', 'phy', 'ovr', 'star_power', 'age', 'salary_m', 'goals', 'starts'].forEach(function (k) { posAvg[pos][k] = mean(g.map(function (p) { return p[k]; })); });
      posAvg[pos].n = g.length;
    });
    document.getElementById('an-posavg').innerHTML = '<div class="an-scroll" style="max-height:none"><table><thead><tr><th>Pos</th><th class="n">Players</th><th class="n">OVR</th><th class="n">ATT</th><th class="n">DEF</th><th class="n">Pace</th><th class="n">PHY</th><th class="n">Star</th><th class="n">Age</th><th class="n">Salary</th><th class="n">Goals</th></tr></thead><tbody>' +
      ['GK', 'DF', 'MF', 'FW'].map(function (pos) { var a = posAvg[pos]; return '<tr><td>' + pos + '</td><td class="n">' + a.n + '</td><td class="n">' + f(a.ovr) + '</td><td class="n">' + f(a.att) + '</td><td class="n">' + f(a.def) + '</td><td class="n">' + f(a.pace) + '</td><td class="n">' + f(a.phy) + '</td><td class="n">' + f(a.star_power) + '</td><td class="n">' + f(a.age) + '</td><td class="n">' + money(a.salary_m) + '</td><td class="n">' + f(a.goals, 2) + '</td></tr>'; }).join('') + '</tbody></table></div>';

    function filtered() { return D.players.filter(function (p) { return (!ps.value || p.position === ps.value) && (!pt.value || String(p.team_id) === pt.value); }); }
    function draw() {
      var list = filtered();
      var top = list.filter(function (p) { return p.goals > 0; }).sort(function (a, b) { return b.goals - a.goals || b.ovr - a.ovr; }).slice(0, 10)
        .map(function (p) { return { label: p.name, value: p.goals, color: cur && cur.player_id === p.player_id ? c.s1 : c.n, bold: cur && cur.player_id === p.player_id, tip: p.goals + ' goals · ' + p.starts + ' starts · ' + esc(p.team) }; });
      if (top.length && !top.some(function (r) { return r.bold; })) top.forEach(function (r) { r.color = c.s1; });
      barH(document.getElementById('an-top'), top, { fmt: function (v) { return f(v, 0); }, empty: played ? 'No goals for this filter yet.' : 'Appears after Round 1.' });
      scatter(document.getElementById('an-sal'), list.map(function (p) {
        var hi = cur && cur.player_id === p.player_id;
        return { x: p.ovr, y: p.salary_m, label: p.name, hi: hi, color: hi ? c.s1 : c.n, r: hi ? 7 : 4, extra: p.position + ' · ' + esc(p.team) + ' · ' + p.goals + ' goals' };
      }), { xLabel: 'Overall rating (OVR)', yLabel: 'Salary ($M)', alpha: .7 });
    }
    function profile(p) {
      cur = p; var box = document.getElementById('an-prof'), a = posAvg[p.position];
      box.innerHTML = '<p style="margin:0 0 6px;display:flex;align-items:center;flex-wrap:wrap">' + aulHead(p.player_id, 'ph-lg') + '<b style="font-size:18px">' + esc(p.name) + '</b> · ' + p.position + ' · ' + esc(p.team) + ' · age ' + p.age + ' · ' + money(p.salary_m) + '</p>' +
        '<div class="an-tiles">' + tile('Starts', p.starts) + tile('Goals', p.goals, f(p.goals_per_start, 2) + ' per start') +
        (p.position === 'GK' ? tile('Clean sheets', p.clean_sheets) + tile('Conceded', p.goals_against) : tile('Headers', p.header_goals) + tile('Set pieces', p.set_piece_goals)) + '</div>' +
        legend([{ label: p.name, color: c.s1 }, { label: p.position + ' average', color: c.n }]) + '<div class="an-chart" id="an-pbars"></div>';
      barPair(document.getElementById('an-pbars'), [['OVR', 'ovr'], ['Attack', 'att'], ['Defense', 'def'], ['Pace', 'pace'], ['Physical', 'phy'], ['Star power', 'star_power']].map(function (k) {
        return { label: k[0], a: p[k[1]], b: a[k[1]] };
      }), { colorA: c.s1, colorB: c.n, nameA: p.name, nameB: p.position + ' average', max: 100 });
      draw();
    }
    q.addEventListener('change', function () {
      var name = q.value.split(' · ')[0].trim().toLowerCase();
      var hit = D.players.filter(function (p) { return p.name.toLowerCase() === name; });
      if (q.value.indexOf(' · ') > 0) { var parts = q.value.split(' · '); hit = hit.filter(function (p) { return p.position === parts[1] && p.team === parts[2]; }).concat(hit).slice(0, 1); }
      if (hit[0]) profile(hit[0]);
    });
    ps.onchange = pt.onchange = draw;
    if (myTeam != null) pt.value = String(myTeam);
    var start = D.players.filter(function (p) { return (myTeam == null || p.team_id === myTeam); }).sort(function (a, b) { return b.goals - a.goals || b.ovr - a.ovr; })[0];
    if (start) profile(start); else draw();
  }

  // ================= PREDICTIONS =================
  function renderPredict(root) {
    var ready = D.strength.some(function (s) { return num(s.attack); });
    root.innerHTML =
      '<h2>' + (D.next_round ? 'Round ' + D.next_round + ' win probabilities' : 'Win probabilities') + '</h2>' +
      '<p class="an-sub">Each team is rated on its best available XI (injured players left out) in the formation and strategy it used last. ' +
      'The match engine\'s own formula turns ratings into expected goals, then into chances of a home win, draw or away win. Real lineups, weekly condition and luck will move these.</p>' +
      legend([{ label: 'Home win', color: css('--s1') }, { label: 'Draw', color: css('--neutral') }, { label: 'Away win', color: css('--s2') }]) +
      '<div class="an-card" id="an-fx"></div>' +
      '<h2>Head-to-head predictor</h2><p class="an-sub">Pick any two teams to see the model\'s prediction.</p>' +
      '<div class="an-card"><div class="an-filters"><label for="an-hh">Home</label><select id="an-hh">' + teamOpts(myTeam != null ? myTeam : D.teams[0] && D.teams[0].team_id) + '</select>' +
      '<label for="an-ha">Away</label><select id="an-ha">' + teamOpts((D.teams[1] || D.teams[0] || {}).team_id) + '</select></div><div id="an-h2h"></div></div>' +
      '<h2>Team strength ratings</h2><p class="an-sub">Attack and defense of each team\'s best XI (the inputs to the predictions).</p><div class="an-card" id="an-str"></div>' +
      '<h2>How accurate is the model?</h2><p class="an-sub">Matches grouped by the model\'s pre-match win probability, compared with how often those teams actually won.</p><div class="an-card"><div class="an-chart" id="an-cal"></div></div>';

    var fx = root.querySelector('#an-fx');
    if (!ready || !D.fixtures.length) fx.innerHTML = '<p class="an-empty">' + (!ready ? 'Predictions appear after Draft Day, once every team has a roster.' : 'No upcoming fixtures: the regular season is complete.') + '</p>';
    else fx.innerHTML = D.fixtures.map(function (m) {
      if (!num(m.p_home)) return '<div class="an-fx"><div class="t">' + esc(m.home) + '</div><div class="an-empty">not enough players to predict</div><div class="t r">' + esc(m.away) + '</div></div>';
      return '<div class="an-fx"><div class="t">' + esc(m.home) + '<small>xG ' + f(m.home_xg, 2) + '</small></div>' + pbar(m.p_home, m.p_draw, m.p_away) +
        '<div class="t r">' + esc(m.away) + '<small>xG ' + f(m.away_xg, 2) + '</small></div></div>';
    }).join('');

    var hh = root.querySelector('#an-hh'), ha = root.querySelector('#an-ha');
    function h2h() {
      var a = D.strength.filter(function (s) { return s.team_id === +hh.value; })[0], b = D.strength.filter(function (s) { return s.team_id === +ha.value; })[0], box = root.querySelector('#an-h2h');
      if (!a || !b || !num(a.attack) || !num(b.attack)) { box.innerHTML = '<p class="an-empty">Available after Draft Day.</p>'; return; }
      if (a.team_id === b.team_id) { box.innerHTML = '<p class="an-empty">Pick two different teams.</p>'; return; }
      var hx = xg(a.attack * MOD.home_advantage, b.defense), ax = xg(b.attack, a.defense), P = probs(hx, ax);
      box.innerHTML = '<div class="an-fx"><div class="t">' + esc(a.team) + '<small>xG ' + f(hx, 2) + '</small></div>' + pbar(P.w, P.d, P.l) + '<div class="t r">' + esc(b.team) + '<small>xG ' + f(ax, 2) + '</small></div></div>' +
        '<p class="an-note"><b>Most likely scores:</b> ' + P.top.map(function (s) { return s.h + '–' + s.a + ' (' + pct(s.p) + ')'; }).join(' · ') + '</p>' +
        '<p class="an-caveat">' + esc(a.team) + ': ' + a.formation + ' ' + a.strategy + ' · ' + esc(b.team) + ': ' + b.formation + ' ' + b.strategy + ' · home attack +' + Math.round((MOD.home_advantage - 1) * 100) + '%</p>';
    }
    hh.onchange = ha.onchange = h2h; h2h();

    var str = root.querySelector('#an-str');
    if (!ready) str.innerHTML = '<p class="an-empty">Available after Draft Day.</p>';
    else str.innerHTML = '<div class="an-scroll" style="max-height:none"><table><thead><tr><th>Team</th><th>Setup used</th><th class="n">Attack</th><th class="n">Defense</th><th class="n">Win % vs avg team (home)</th></tr></thead><tbody>' +
      (function () {
        var ok = D.strength.filter(function (s) { return num(s.attack); }), aa = mean(ok.map(function (s) { return s.attack; })), ad = mean(ok.map(function (s) { return s.defense; }));
        return ok.map(function (s) { var P = probs(xg(s.attack * MOD.home_advantage, ad), xg(aa, s.defense)); return { s: s, w: P.w }; })
          .sort(function (x, y) { return y.w - x.w; }).map(function (o) {
            var s = o.s; return '<tr' + (s.team_id === myTeam ? ' class="sig"' : '') + '><td>' + esc(s.team) + '</td><td>' + s.formation + ' ' + s.strategy + '</td><td class="n">' + f(s.attack) + '</td><td class="n">' + f(s.defense) + '</td><td class="n">' + pct(o.w) + '</td></tr>';
          }).join('');
      })() + '</tbody></table></div>';

    // calibration
    var rows = D.team_matches.filter(function (r) { return num(r.model_win_prob); }), bins = [[0, .2], [.2, .4], [.4, .6], [.6, .8], [.8, 1.01]];
    var cal = root.querySelector('#an-cal');
    if (rows.length < 10) { cal.innerHTML = '<p class="an-empty">Appears after a few rounds have been played.</p>'; return; }
    var c = C(), data = bins.map(function (b) { var g = rows.filter(function (r) { return r.model_win_prob >= b[0] && r.model_win_prob < b[1]; }); return { b: b, n: g.length, pred: mean(g.map(function (r) { return r.model_win_prob; })), act: g.length ? mean(g.map(function (r) { return r.win; })) : null }; }).filter(function (d) { return d.n; });
    scatter(cal, data.map(function (d) { return { x: d.pred * 100, y: d.act * 100, label: Math.round(d.b[0] * 100) + '–' + Math.min(100, Math.round(d.b[1] * 100)) + '% group', color: c.s1, r: Math.min(14, 4 + Math.sqrt(d.n)), extra: 'n = ' + d.n + ' team-matches' }; }),
      { xLabel: 'Model win % (average in group)', yLabel: 'Actual win %', diag: true, h: 300 });
    cal.insertAdjacentHTML('beforeend', '<p class="an-caveat">Dashed line = perfect prediction. Dot size = number of team-matches (' + rows.length + ' in all). Draws count as not a win.</p>');
  }
  function pbar(w, d, l) {
    var lab = function (v) { return v >= .09 ? pct(v) : ''; };
    return '<div class="an-pbar" role="img" aria-label="Home win ' + pct(w) + ', draw ' + pct(d) + ', away win ' + pct(l) + '">' +
      '<span class="h" style="flex:' + w + '" title="Home win ' + pct(w, 1) + '">' + lab(w) + '</span><span class="d" style="flex:' + d + '" title="Draw ' + pct(d, 1) + '">' + lab(d) + '</span><span class="a" style="flex:' + l + '" title="Away win ' + pct(l, 1) + '">' + lab(l) + '</span></div>';
  }

  // ================= BETTING ODDS =================
  // Priced from the match model's fair probabilities plus a sportsbook margin
  // ("vig"): 3-way moneyline ~6%, 2-way spread and total ~4.5%. Classroom
  // analysis only: nothing here takes or records a bet.
  var VIG3 = 1.06, VIG2 = 1.045;
  function american(q) { // q = implied probability incl. margin
    var v = q >= .5 ? -100 * q / (1 - q) : 100 * (1 - q) / q;
    v = Math.round(v / 5) * 5; if (Math.abs(v) < 100) v = v < 0 ? -100 : 100;
    return v;
  }
  function amStr(v) { return v > 0 ? '+' + v : String(v); }
  function decimalOf(am) { return am > 0 ? 1 + am / 100 : 1 + 100 / -am; }
  function priced(p, vig, fmt) { var q = Math.min(.97, p * vig), am = american(q); return { am: am, txt: fmt === 'dec' ? decimalOf(am).toFixed(2) : amStr(am), imp: 1 / decimalOf(am) }; }

  function renderOdds(root) {
    var R = D.odds_rounds || [], ready = R.some(function (r) { return r.games.some(function (g) { return num(g.p_home); }); });
    var nextR = (R.filter(function (r) { return !r.played; })[0] || R[R.length - 1] || {}).round;
    root.innerHTML =
      '<h2>Betting odds</h2><p class="an-sub">Sportsbook-style lines for every game, set from the match model. For class analysis only: no bets, no money.</p>' +
      '<div class="an-filters"><label for="od-r">Round</label><select id="od-r">' + R.map(function (r) { return '<option value="' + r.round + '"' + (r.round === nextR ? ' selected' : '') + '>Round ' + r.round + (r.played ? ' (final)' : '') + '</option>'; }).join('') + '</select>' +
      '<label for="od-f">Odds format</label><select id="od-f"><option value="am">American (+150 / −120)</option><option value="dec">Decimal (2.50)</option></select></div>' +
      '<div id="od-list"></div>' +
      '<div class="an-grid two" style="margin-top:16px">' +
      card('How to read the lines', 'American odds', '<ul class="an-note">' +
        '<li><b>Moneyline:</b> pick the result after 90 minutes (home win, draw or away win). <b>+250</b> means a $100 stake wins $250. <b>−150</b> means you stake $150 to win $100.</li>' +
        '<li><b>Spread:</b> the favorite gives a goal handicap. <b>−1.5</b> covers only by winning by 2 or more. <b>+1.5</b> covers by winning, drawing or losing by just 1. Bigger mismatches get bigger lines (−2.5, −3.5).</li>' +
        '<li><b>Total:</b> over or under the posted number of goals (for example 3.5), both teams combined. Each game gets the line closest to a 50/50 split.</li>' +
        '<li><b>Implied probability</b> = 1 ÷ decimal odds. Add up both sides of a line and you get more than 100%: the extra is the sportsbook\'s margin (the "vig"), how the house profits whatever happens.</li></ul>') +
      card('How these odds are set', 'Same model as Win Predictions', '<ul class="an-note">' +
        '<li>Upcoming games: each team\'s best healthy XI in the setup it used last. Final rounds: the actual starting XIs (the "closing line").</li>' +
        '<li>Expected goals from the match engine\'s formula, then every possible scoreline from a Poisson model.</li>' +
        '<li>Margin added: about 6% on the moneyline, 4.5% on spread and total. Hover any price to see its implied probability.</li></ul>') +
      '</div><h2>Season so far</h2><div id="od-season"></div>';
    var rs = root.querySelector('#od-r'), fm = root.querySelector('#od-f');
    function cell(o, label, won) { return '<td class="n od-p' + (won ? ' od-win' : '') + '" title="Implied probability ' + pct(o.imp, 1) + '">' + (label ? '<span class="od-l">' + label + '</span> ' : '') + o.txt + (won ? ' ✓' : '') + '</td>'; }
    function draw() {
      var r = R.filter(function (x) { return x.round === +rs.value; })[0], box = root.querySelector('#od-list'), f = fm.value;
      if (!r) { box.innerHTML = '<p class="an-empty">No games scheduled.</p>'; return; }
      if (!ready) { box.innerHTML = '<div class="an-card"><p class="an-empty">Odds appear after Draft Day, once every team has a roster.</p></div>'; return; }
      box.innerHTML = '<div class="an-odds">' + r.games.map(function (g) {
        if (!num(g.p_home)) return '<div class="an-card od-game"><p><b>' + esc(g.home) + '</b> vs <b>' + esc(g.away) + '</b></p><p class="an-empty">Not enough players to price this game.</p></div>';
        var hm = priced(g.p_home, VIG3, f), dr = priced(g.p_draw, VIG3, f), aw = priced(g.p_away, VIG3, f);
        var favHome = g.spread_fav === 'home', L = g.spread_line;
        var hs = priced(favHome ? g.p_fav_cover : 1 - g.p_fav_cover, VIG2, f), as_ = priced(favHome ? 1 - g.p_fav_cover : g.p_fav_cover, VIG2, f);
        var ov = priced(g.p_over, VIG2, f), un = priced(1 - g.p_over, VIG2, f), T = g.total_line;
        var fin = r.played && g.home_goals != null, d = fin ? g.home_goals - g.away_goals : 0, tot = fin ? g.home_goals + g.away_goals : 0;
        var homeCov = fin && (favHome ? d > L : d > -L), awayCov = fin && !homeCov;
        var hl = (favHome ? '−' : '+') + L, al = (favHome ? '+' : '−') + L;
        return '<div class="an-card od-game">' +
          (fin ? '<p class="od-final">Final: <b>' + esc(g.home) + ' ' + g.home_goals + '–' + g.away_goals + ' ' + esc(g.away) + '</b></p>' : '<p class="od-final">xG ' + f2(g.home_xg) + ' – ' + f2(g.away_xg) + '</p>') +
          '<table class="od-t"><thead><tr><th></th><th class="n">Spread</th><th class="n">Moneyline</th><th class="n">Total</th></tr></thead><tbody>' +
          '<tr><td><b>' + esc(g.home) + '</b> <small>home</small></td>' + cell(hs, hl, homeCov) + cell(hm, '', fin && d > 0) + cell(ov, 'O ' + T, fin && tot > T) + '</tr>' +
          '<tr><td>Draw</td><td></td>' + cell(dr, '', fin && d === 0) + '<td></td></tr>' +
          '<tr><td><b>' + esc(g.away) + '</b> <small>away</small></td>' + cell(as_, al, awayCov) + cell(aw, '', fin && d < 0) + cell(un, 'U ' + T, fin && tot < T) + '</tr>' +
          '</tbody></table></div>';
      }).join('') + '</div>' + (r.played ? '<p class="an-caveat">✓ = the side of each line that won.</p>' : '');
    }
    function f2(v) { return f(v, 2); }
    function season() {
      var box = root.querySelector('#od-season'), g = [];
      R.forEach(function (r) { if (r.played) r.games.forEach(function (x) { if (num(x.p_home) && x.home_goals != null) g.push(x); }); });
      if (!g.length) { box.innerHTML = '<div class="an-card"><p class="an-empty">Appears after Round 1: how often favorites won, how often they covered the spread, and how often games went over the total.</p></div>'; return; }
      var favW = 0, cov = 0, over = 0, upset = [], draws = 0;
      g.forEach(function (x) {
        var d = x.home_goals - x.away_goals, fh = x.p_home >= x.p_away;
        if ((fh && d > 0) || (!fh && d < 0)) favW++;
        if (d === 0) draws++;
        if (x.spread_fav === 'home' ? d > x.spread_line : -d > x.spread_line) cov++;
        if (x.home_goals + x.away_goals > x.total_line) over++;
        var dogP = fh ? x.p_away : x.p_home;
        if ((fh && d < 0) || (!fh && d > 0)) upset.push({ x: x, p: dogP });
      });
      upset.sort(function (a, b) { return a.p - b.p; });
      box.innerHTML = '<div class="an-tiles">' + tile('Games priced', g.length) + tile('Favorites won', pct(favW / g.length), favW + ' of ' + g.length) + tile('Draws', pct(draws / g.length)) +
        tile('Favorites covered', pct(cov / g.length), 'the spread') + tile('Went over the total', pct(over / g.length), 'of games') + '</div>' +
        (upset.length ? '<div class="an-card" style="margin-top:12px"><h3>Biggest upsets</h3><p class="an-sub">Underdogs that won, longest odds first</p><ul class="an-note">' +
          upset.slice(0, 5).map(function (u) { var x = u.x, dog = x.p_home >= x.p_away ? x.away : x.home; return '<li><b>' + esc(dog) + '</b> won at ' + amStr(american(Math.min(.97, u.p * VIG3))) + ': ' + esc(x.home) + ' ' + x.home_goals + '–' + x.away_goals + ' ' + esc(x.away) + '</li>'; }).join('') + '</ul></div>' : '');
    }
    rs.onchange = fm.onchange = draw; draw(); season();
  }

  // ================= ANALYSIS LAB =================
  function renderLab(root) {
    root.innerHTML =
      '<h2>Analysis Lab</h2><p class="an-sub">Download the league data as a spreadsheet, or build your own regression model right here: pick an outcome (Y) and the factors that might explain it (X). Everything runs in your browser.</p>' +
      '<div class="an-steps">' +
      '<section class="an-card"><p class="an-step-h">Step 1 · Choose data</p><div class="an-filters"><label for="lab-ds">Dataset</label><select id="lab-ds">' +
      Object.keys(DATASETS).map(function (k) { return '<option value="' + k + '">' + DATASETS[k].title + '</option>'; }).join('') + '</select>' +
      '<label for="lab-team">Team</label><select id="lab-team"><option value="">All teams</option>' + teamOpts(null) + '</select>' +
      '<span id="lab-extra"></span></div><p class="an-sub" id="lab-info"></p>' +
      '<div class="an-row"><button class="an-btn" id="lab-dl">Download spreadsheet (CSV)</button><button class="an-btn ghost" id="lab-dict">Download data dictionary</button><button class="an-btn ghost" id="lab-prev-t">Show data preview</button></div>' +
      '<div id="lab-prev" hidden style="margin-top:12px"></div></section>' +
      '<section class="an-card"><p class="an-step-h">Step 2 · Build a model</p>' +
      '<div class="an-filters"><label for="lab-y">Outcome (Y)</label><select id="lab-y"></select><label for="lab-type">Model</label><select id="lab-type"><option value="ols">Linear regression (OLS)</option><option value="logit">Logistic regression (Y is 0/1)</option></select></div>' +
      '<p class="an-sub" style="margin-bottom:6px">Predictors (X): tick one or more. Text variables (team, formation, strategy…) become dummy variables automatically, compared with their first category.</p>' +
      '<div class="an-vars" id="lab-x"></div>' +
      '<div class="an-row" style="margin-top:12px"><button class="an-btn" id="lab-run">Run regression</button><button class="an-btn ghost" id="lab-corr">Correlation matrix</button><button class="an-btn ghost" id="lab-clear">Clear X</button></div></section>' +
      '<section class="an-card" id="lab-out" hidden></section></div>';

    var ds = root.querySelector('#lab-ds'), tm = root.querySelector('#lab-team'), extra = root.querySelector('#lab-extra');
    function cfg() { return DATASETS[ds.value]; }
    function rows() {
      var r = cfg().rows();
      if (tm.value !== '') r = r.filter(function (x) { return String(x.team_id) === tm.value; });
      var pos = root.querySelector('#lab-pos'); if (pos && pos.value) r = r.filter(function (x) { return x.position === pos.value; });
      var r0 = root.querySelector('#lab-r0'), r1 = root.querySelector('#lab-r1');
      if (r0 && r0.value) r = r.filter(function (x) { return x.round >= +r0.value; });
      if (r1 && r1.value) r = r.filter(function (x) { return x.round <= +r1.value; });
      var ho = root.querySelector('#lab-home'); if (ho && ho.value !== '') r = r.filter(function (x) { return String(x.home) === ho.value; });
      return r;
    }
    function setup() {
      var c = cfg();
      tm.parentNode.querySelector('label[for=lab-team]').hidden = tm.hidden = ds.value === 'team_season';
      if (ds.value === 'team_season') tm.value = '';
      extra.innerHTML = ds.value === 'players' ? '<label for="lab-pos">Position</label> <select id="lab-pos"><option value="">All</option><option>GK</option><option>DF</option><option>MF</option><option>FW</option></select>'
        : ds.value === 'team_matches' ? '<label for="lab-r0">Rounds</label> <input id="lab-r0" type="number" min="1" style="width:70px" placeholder="from"> <input id="lab-r1" type="number" min="1" style="width:70px" placeholder="to"> <label for="lab-home">Venue</label> <select id="lab-home"><option value="">Home + away</option><option value="1">Home only</option><option value="0">Away only</option></select>' : '';
      extra.querySelectorAll('select,input').forEach(function (e) { e.onchange = info; });
      var ys = c.vars.filter(function (v) { return v[1] === 'num' || v[1] === 'bin'; });
      var defY = { team_matches: 'points', players: 'goals', team_season: 'points' }[ds.value];
      root.querySelector('#lab-y').innerHTML = ys.map(function (v) { return '<option value="' + v[0] + '"' + (v[0] === defY ? ' selected' : '') + '>' + v[0] + ' – ' + esc(v[2]) + '</option>'; }).join('');
      drawX(); info();
    }
    function drawX() {
      var y = root.querySelector('#lab-y').value;
      root.querySelector('#lab-x').innerHTML = cfg().vars.filter(function (v) { return v[1] !== 'id' && v[0] !== y; }).map(function (v) {
        return '<label><input type="checkbox" value="' + v[0] + '"><span>' + v[0] + (v[1] === 'cat' ? ' <small>(categories)</small>' : '') + '<small>' + esc(v[2]) + '</small></span></label>';
      }).join('');
      var yv = cfg().vars.filter(function (v) { return v[0] === y; })[0];
      root.querySelector('#lab-type').value = yv && yv[1] === 'bin' ? 'logit' : 'ols';
    }
    function info() {
      var r = rows();
      root.querySelector('#lab-info').textContent = cfg().title + ': ' + cfg().unit + ' · ' + r.length + ' rows · ' + cfg().vars.length + ' columns' + (r.length ? '' : ' (no rows yet: data appears as the season is played)');
      var pv = root.querySelector('#lab-prev'); if (!pv.hidden) preview();
    }
    function preview() {
      var r = rows(), cols = cfg().vars.map(function (v) { return v[0]; }), pv = root.querySelector('#lab-prev');
      pv.innerHTML = r.length ? '<div class="an-scroll"><table><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
        r.slice(0, 100).map(function (x) { return '<tr>' + cols.map(function (c) { return '<td' + (typeof x[c] === 'number' ? ' class="n"' : '') + '>' + (x[c] == null ? '' : esc(x[c])) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div><p class="an-caveat">Showing ' + Math.min(100, r.length) + ' of ' + r.length + ' rows. The download has all of them.</p>' : '<p class="an-empty">No rows yet.</p>';
    }
    ds.onchange = setup; tm.onchange = info;
    root.querySelector('#lab-y').onchange = drawX;
    root.querySelector('#lab-clear').onclick = function () { root.querySelectorAll('#lab-x input').forEach(function (i) { i.checked = false; }); };
    root.querySelector('#lab-prev-t').onclick = function () { var pv = root.querySelector('#lab-prev'); pv.hidden = !pv.hidden; this.textContent = pv.hidden ? 'Show data preview' : 'Hide data preview'; if (!pv.hidden) preview(); };
    root.querySelector('#lab-dl').onclick = function () {
      var tag = tm.value !== '' ? '_' + teamName(+tm.value).replace(/\W+/g, '_') : '';
      download('AUSL_' + ds.value + tag + '_after_R' + D.last_round + '.csv', toCSV(rows(), cfg().vars.map(function (v) { return v[0]; })));
    };
    root.querySelector('#lab-dict').onclick = function () {
      var out = [];
      Object.keys(DATASETS).forEach(function (k) { DATASETS[k].vars.forEach(function (v) { out.push({ dataset: DATASETS[k].title, variable: v[0], type: { num: 'number', bin: '0/1', cat: 'category', id: 'label' }[v[1]], description: v[2] }); }); });
      download('AUSL_data_dictionary.csv', toCSV(out, ['dataset', 'variable', 'type', 'description']));
    };
    root.querySelector('#lab-corr').onclick = function () {
      var y = root.querySelector('#lab-y').value, xs = checked(), vt = varType();
      var names = [y].concat(xs).filter(function (v) { return vt[v] === 'num' || vt[v] === 'bin'; });
      if (names.length < 2) names = cfg().vars.filter(function (v) { return v[1] === 'num' || v[1] === 'bin'; }).map(function (v) { return v[0]; }).slice(0, 10);
      var r = rows(), M = names.map(function (a) { return names.map(function (b) { return corr(r.map(function (x) { return x[a]; }), r.map(function (x) { return x[b]; })); }); });
      var out = root.querySelector('#lab-out'); out.hidden = false;
      out.innerHTML = '<p class="an-step-h">Correlation matrix</p><p class="an-sub">Pearson r for ' + r.length + ' rows (pairs with a missing value are skipped). Blue = move together, red = move in opposite directions. Tick X variables to choose which appear.</p><div class="an-chart" id="lab-heat" style="overflow-x:auto"></div>';
      heat(out.querySelector('#lab-heat'), names, M); out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    root.querySelector('#lab-run').onclick = run;
    function checked() { return [].slice.call(root.querySelectorAll('#lab-x input:checked')).map(function (i) { return i.value; }); }
    function varType() { var t = {}; cfg().vars.forEach(function (v) { t[v[0]] = v[1]; }); return t; }
    function desc(v) { return (cfg().vars.filter(function (x) { return x[0] === v; })[0] || [])[2] || v; }

    function run() {
      var out = root.querySelector('#lab-out'), y = root.querySelector('#lab-y').value, xs = checked(), type = root.querySelector('#lab-type').value, vt = varType();
      out.hidden = false;
      if (!xs.length) { out.innerHTML = '<div class="an-warn">Tick at least one X variable.</div>'; return; }
      var r = rows().filter(function (x) { return num(x[y]) && xs.every(function (v) { return vt[v] === 'cat' ? x[v] != null && x[v] !== '' : num(x[v]); }); });
      // design matrix with dummies
      var cols = ['(Intercept)'], builders = [function () { return 1; }], notes = [];
      xs.forEach(function (v) {
        if (vt[v] === 'cat') {
          var levels = []; r.forEach(function (x) { if (levels.indexOf(x[v]) < 0) levels.push(x[v]); }); levels.sort();
          if (levels.length < 2) { notes.push(v + ' has only one category in these rows, so it was left out.'); return; }
          notes.push(v + ': compared with "' + levels[0] + '".');
          levels.slice(1).forEach(function (l) { cols.push(v + ' = ' + l); builders.push(function (x) { return x[v] === l ? 1 : 0; }); });
        } else { cols.push(v); builders.push(function (x) { return x[v]; }); }
      });
      var k = cols.length;
      if (k < 2) { out.innerHTML = '<div class="an-warn">No usable X variables for these rows.</div>'; return; }
      if (r.length <= k + 1) { out.innerHTML = '<div class="an-warn">Not enough rows: ' + r.length + ' complete rows for ' + k + ' coefficients. Use fewer X variables, widen the filters, or wait for more rounds.</div>'; return; }
      var X = r.map(function (x) { return builders.map(function (b) { return b(x); }); }), Y = r.map(function (x) { return x[y]; });
      if (type === 'logit' && Y.some(function (v) { return v !== 0 && v !== 1; })) { out.innerHTML = '<div class="an-warn">Logistic regression needs a 0/1 outcome (like <b>win</b> or <b>home</b>). Pick a 0/1 Y, or switch to linear regression.</div>'; return; }
      var m = type === 'logit' ? logit(X, Y) : ols(X, Y);
      if (m.error) { out.innerHTML = '<div class="an-warn">These X variables overlap perfectly (for example, attack_edge = attack − opp_defense, or goal_diff = goals_for − goals_against), so the model can\'t separate them. Remove one of the overlapping variables.</div>'; return; }
      var statName = type === 'logit' ? 'z' : 't';
      var eq = (type === 'logit' ? 'log-odds(' + y + ' = 1)' : y) + ' = ' + m.b.map(function (b, i) { return (i ? (b < 0 ? ' − ' : ' + ') + f(Math.abs(b), 3) + '×' + (cols[i].indexOf(' = ') > 0 ? '[' + cols[i].replace(' = ', '=') + ']' : cols[i]) : f(b, 3)); }).join('');
      var fit = type === 'logit'
        ? tile('Observations', m.n) + tile('McFadden R²', f(m.mcf, 3), 'pseudo R²') + tile('Accuracy', pct(m.acc, 1), 'predicted ≥ 50% = 1') + tile('Log-likelihood', f(m.ll, 1))
        : tile('Observations', m.n) + tile('R²', f(m.r2, 3), 'share of Y variation explained') + tile('Adjusted R²', f(m.adj, 3)) + tile('F test', m.F != null ? f(m.F, 2) : '–', 'p ' + (m.pF != null ? (m.pF < .001 ? '< .001' : '= ' + f(m.pF, 3)) : '')) + tile('RMSE', f(m.rmse, 3), 'typical prediction error');
      var table = '<div class="an-scroll" style="max-height:none"><table><thead><tr><th>Variable</th><th class="n">Coefficient</th>' + (type === 'logit' ? '<th class="n">Odds ratio</th>' : '') + '<th class="n">Std. error</th><th class="n">' + statName + '</th><th class="n">p-value</th><th class="n">95% CI</th><th></th></tr></thead><tbody>' +
        cols.map(function (c, i) {
          return '<tr' + (i && m.p[i] < .05 ? ' class="sig"' : '') + '><td>' + esc(c) + '</td><td class="n">' + f(m.b[i], 4) + '</td>' + (type === 'logit' ? '<td class="n">' + (i ? f(Math.exp(m.b[i]), 3) : '') + '</td>' : '') +
            '<td class="n">' + f(m.se[i], 4) + '</td><td class="n">' + f(m.stat[i], 2) + '</td><td class="n">' + (m.p[i] < .001 ? '&lt; .001' : f(m.p[i], 3)) + '</td><td class="n">[' + f(m.lo[i], 3) + ', ' + f(m.hi[i], 3) + ']</td><td>' + stars(m.p[i]) + '</td></tr>';
        }).join('') + '</tbody></table></div><p class="an-caveat">*** p &lt; .001 · ** p &lt; .01 · * p &lt; .05 · † p &lt; .10 · bold rows are significant at .05</p>';
      var interp = cols.map(function (c, i) {
        if (!i || !(m.p[i] < .05)) return '';
        var b = m.b[i], isD = c.indexOf(' = ') > 0, dir = b > 0 ? 'higher' : 'lower';
        if (type === 'logit') { var or = Math.exp(b); return '<li><b>' + esc(c) + '</b>: ' + (isD ? 'compared with the base category, ' : 'each +1 in ' + esc(c) + ' ') + 'multiplies the odds of ' + esc(y) + ' = 1 by ' + f(or, 2) + ' (' + (or > 1 ? '+' : '−') + f(Math.abs(or - 1) * 100, 0) + '%), holding the other X variables constant.</li>'; }
        return '<li><b>' + esc(c) + '</b>: ' + (isD ? 'compared with the base category, ' + esc(y) + ' is ' : 'each +1 in ' + esc(c) + ' goes with ' + esc(y) + ' ') + f(Math.abs(b), 3) + ' ' + dir + (isD ? '' : '') + ', holding the other X variables constant.</li>';
      }).filter(Boolean);
      var warn = [];
      if (m.sep) warn.push('The logistic model did not settle (some X perfectly predicts Y). Treat these coefficients with caution or remove that variable.');
      if (m.n < 30) warn.push('Only ' + m.n + ' rows: results can change a lot as more rounds are played.');
      if (xs.some(function (v) { return /^(goals_for|goals_against|goal_diff|points|win|result)$/.test(v); }) && /^(goals_for|goals_against|goal_diff|points|win)$/.test(y)) warn.push('Some X variables are part of the same result as Y (for example goals_for explains points almost by definition). That inflates R² without telling you why teams win.');
      out.innerHTML = '<p class="an-step-h">Results · ' + (type === 'logit' ? 'Logistic' : 'Linear (OLS)') + ' regression of ' + esc(y) + '</p>' +
        '<div class="an-tiles">' + fit + '</div><p class="an-sub" style="margin:10px 0 4px">Fitted equation</p><div class="an-eq">' + esc(eq) + '</div>' +
        (notes.length ? '<p class="an-caveat">' + notes.map(esc).join(' ') + '</p>' : '') + warn.map(function (w) { return '<div class="an-warn">' + esc(w) + '</div>'; }).join('') +
        '<p class="an-sub" style="margin:14px 0 6px">Coefficients</p>' + table +
        '<p class="an-sub" style="margin:14px 0 4px">What it says</p>' + (interp.length ? '<ul class="an-note">' + interp.join('') + '</ul>' : '<p class="an-note">No X variable is significant at the .05 level with these rows. That can mean no real effect, or too little data so far.</p>') +
        '<div class="an-grid two" style="margin-top:12px"><div><p class="an-sub" style="margin:0">' + chartTitle() + '</p><div class="an-chart" id="lab-c1"></div></div><div><p class="an-sub" style="margin:0" id="lab-c2t"></p><div class="an-chart" id="lab-c2"></div></div></div>' +
        '<div class="an-row" style="margin-top:12px"><button class="an-btn ghost" id="lab-dlres">Download results (CSV)</button><button class="an-btn ghost" id="lab-dlfit">Download data + predictions (CSV)</button></div>';
      function chartTitle() { return (k === 2 && vt[xs[0]] !== 'cat') ? esc(y) + ' vs ' + esc(xs[0]) + ' with fitted ' + (type === 'logit' ? 'probability' : 'line') : 'Actual vs predicted ' + esc(y); }
      var c = C();
      if (k === 2 && vt[xs[0]] !== 'cat' && type === 'ols') {
        scatter(out.querySelector('#lab-c1'), r.map(function (x) { return { x: x[xs[0]], y: x[y], label: x.name || x.team, color: c.s1, r: 4, extra: x.round ? 'Round ' + x.round + (x.opponent ? ' vs ' + esc(x.opponent) : '') : '' }; }),
          { xLabel: xs[0], yLabel: y, fit: { a: m.b[0], b: m.b[1] }, alpha: .55 });
      } else {
        scatter(out.querySelector('#lab-c1'), r.map(function (x, i) { return { x: m.yhat[i], y: Y[i] + (type === 'logit' ? (Math.random() - .5) * .08 : 0), label: x.name || x.team, color: c.s1, r: 4, extra: x.round ? 'Round ' + x.round : '' }; }),
          { xLabel: type === 'logit' ? 'Predicted probability' : 'Predicted ' + y, yLabel: 'Actual ' + y + (type === 'logit' ? ' (jittered)' : ''), diag: type !== 'logit', alpha: .55 });
      }
      if (type === 'ols') {
        out.querySelector('#lab-c2t').textContent = 'Residuals vs predicted (look for patterns: a random cloud is good)';
        scatter(out.querySelector('#lab-c2'), r.map(function (x, i) { return { x: m.yhat[i], y: m.resid[i], label: x.name || x.team, color: c.s1, r: 4 }; }), { xLabel: 'Predicted ' + y, yLabel: 'Residual', refY: 0, alpha: .55 });
      } else {
        out.querySelector('#lab-c2t').textContent = 'Odds ratios (bars right of 1 raise the odds)';
        barH(out.querySelector('#lab-c2'), cols.slice(1).map(function (cn, i) { var orr = Math.exp(m.b[i + 1]); return { label: cn, value: +(orr - 1).toFixed(3), color: m.p[i + 1] < .05 ? c.s1 : c.n, tip: 'odds ratio ' + f(orr, 3) + ' · p ' + f(m.p[i + 1], 3) }; }),
          { fmt: function (v) { return '×' + f(v + 1, 2); }, tickFmt: function (v) { return '×' + (+(v + 1).toFixed(2)); }, padL: 170 });
      }
      out.querySelector('#lab-dlres').onclick = function () {
        var rowsOut = cols.map(function (cn, i) { return { variable: cn, coefficient: m.b[i], std_error: m.se[i], stat: m.stat[i], p_value: m.p[i], ci_low: m.lo[i], ci_high: m.hi[i], odds_ratio: type === 'logit' && i ? Math.exp(m.b[i]) : '' }; });
        var head = type === 'logit' ? 'Logistic regression; Y=' + y + '; n=' + m.n + '; McFadden R2=' + f(m.mcf, 4) + '; accuracy=' + f(m.acc, 4) : 'OLS regression; Y=' + y + '; n=' + m.n + '; R2=' + f(m.r2, 4) + '; adj R2=' + f(m.adj, 4) + '; F=' + f(m.F, 3) + '; p(F)=' + f(m.pF, 4);
        download('AUSL_regression_' + y + '.csv', head + '; dataset=' + cfg().title + '\r\n' + toCSV(rowsOut, ['variable', 'coefficient', 'std_error', 'stat', 'p_value', 'ci_low', 'ci_high', 'odds_ratio']));
      };
      out.querySelector('#lab-dlfit').onclick = function () {
        var idc = cfg().vars.filter(function (v) { return v[1] === 'id' || v[0] === 'team' || v[0] === 'round' || v[0] === 'opponent'; }).map(function (v) { return v[0]; });
        var cc = idc.concat([y]).concat(xs.filter(function (v) { return idc.indexOf(v) < 0; })), data = r.map(function (x, i) { var o = {}; cc.forEach(function (k2) { o[k2] = x[k2]; }); o.predicted = +m.yhat[i].toFixed(4); if (type === 'ols') o.residual = +m.resid[i].toFixed(4); return o; });
        download('AUSL_model_data_' + y + '.csv', toCSV(data, cc.concat(type === 'ols' ? ['predicted', 'residual'] : ['predicted'])));
      };
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setup();
  }

  // ---------- tabs ----------
  var panes = {}, tabs = document.querySelectorAll('.an-tabs [data-tab]'), drawn = {};
  var KEYS = (app.dataset.panes || 'dashboard,predict,odds,lab').split(',');
  // old links to the dashboard section of this page go to the Dashboard page
  function toDash() { if (location.hash === '#dashboard' && KEYS.indexOf('dashboard') < 0) { location.replace(location.pathname.replace(/analytics\/?$/, '') + 'data-dashboard/'); return true; } }
  if (toDash()) return;
  app.innerHTML = '';
  KEYS.forEach(function (k) { panes[k] = app.appendChild(h('<div role="tabpanel" id="pane-' + k + '"></div>')); });
  var R = { dashboard: renderDashboard, predict: renderPredict, odds: renderOdds, lab: renderLab };
  function show(k) {
    if (!panes[k]) k = KEYS[0];
    tabs.forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === k)); });
    Object.keys(panes).forEach(function (p) { panes[p].hidden = p !== k; });
    if (!drawn[k]) { drawn[k] = 1; R[k](panes[k]); }
    if (KEYS.length > 1 && location.hash.slice(1) !== k) history.replaceState(null, '', '#' + k);
  }
  tabs.forEach(function (b) { b.onclick = function () { show(b.dataset.tab); scrollTo(0, 0); }; });
  addEventListener('hashchange', function () { if (!toDash()) show(location.hash.slice(1)); });
  // Data menu links to this same page switch section here instead of opening a new window
  window.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="analytics/#"]'); if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var u = new URL(a.href, location.href); if (u.pathname !== location.pathname) return;
    e.preventDefault(); e.stopPropagation(); show(u.hash.slice(1)); scrollTo(0, 0);
    var open = document.querySelector('.aul-grp [aria-expanded="true"]'); if (open) open.click();
    var scrim = document.querySelector('.aul-scrim'); if (scrim) scrim.click();
  }, true);
  show(location.hash.slice(1) || KEYS[0]);
  // redraw charts when the color theme changes (chart colors are read from CSS)
  var mq = matchMedia('(prefers-color-scheme: dark)');
  // redraw charts (the Lab keeps its inputs and results)
  var redraw = function () { var cur = location.hash.slice(1) || KEYS[0]; ['dashboard', 'predict', 'odds'].forEach(function (p) { if (drawn[p]) { drawn[p] = 0; panes[p].innerHTML = ''; } }); show(cur); };
  if (mq.addEventListener) mq.addEventListener('change', redraw);
  var lastW = innerWidth, rt; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (Math.abs(innerWidth - lastW) > 40) { lastW = innerWidth; redraw(); } }, 250); });
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
