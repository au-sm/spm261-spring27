/* Fan Dashboard charts. Data: window.FANS (built by engine/fan_metrics.py). Plain SVG/HTML, no libraries. */
(function () {
  "use strict";
  var D = window.FANS || { rounds: [], teams: [], players: [], emotions: [] };
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg";
  var BASE = (function () {
    var l = document.querySelector('link[href*="assets/fans.css"]');
    return l ? l.getAttribute("href").replace(/assets\/fans\.css.*$/, "") : "/";
  })();
  var PLAT_COL = ["var(--s1)", "var(--s2)", "var(--s3)"];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };
  var kfmt = function (n) { return n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "k" : fmt(n); };
  var money = function (n) { return "$" + fmt(n); };
  var head = function (id) { return '<img class="ph" loading="lazy" alt="" src="' + BASE + "assets/heads/" + esc(id) + '.svg" onerror="this.style.visibility=\'hidden\'">'; };
  var shortName = function (n) { return n.length <= 12 ? n : n.split(" ").slice(-1)[0].slice(0, 12); };
  var teamById = {}; D.teams.forEach(function (t) { teamById[t.id] = t; });
  var sel = $("fd-team");

  function sessionTeam() {
    try { if (window.AUL && AUL.session) { var s = AUL.session(); if (s && s.team_id != null) return +s.team_id; } } catch (e) {}
    try { var v = localStorage.getItem("fans_team"); if (v) return +v; } catch (e) {}
    return null;
  }
  var sorted = D.teams.slice().sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
  sel.innerHTML = sorted.map(function (t) { return '<option value="' + t.id + '">' + esc(t.name) + "</option>"; }).join("");
  var start = sessionTeam();
  if (start != null && teamById[start]) sel.value = start;
  sel.addEventListener("change", function () { try { localStorage.setItem("fans_team", sel.value); } catch (e) {} draw(); });

  /* ---------- helpers ---------- */
  // series value per round label (null for a bye), with "Start" first
  function series(t, key) {
    var by = {}; t.hist.forEach(function (h) { by[h.r] = h; });
    var pts = [{ r: "Start", v: t.start[key], h: null }];
    D.rounds.forEach(function (r) { pts.push({ r: r, v: by[r] ? by[r][key] : null, h: by[r] || null }); });
    // carry the last value through a bye so the line stays continuous
    var last = pts[0].v;
    pts.forEach(function (p) { if (p.v == null) { p.v = last; p.bye = true; } else last = p.v; });
    return pts;
  }
  function leagueAvg(key) {
    var all = D.teams.map(function (t) { return series(t, key); });
    return all[0] ? all[0].map(function (_, i) {
      var s = 0; all.forEach(function (a) { s += a[i].v; }); return { r: all[0][i].r, v: s / all.length };
    }) : [];
  }
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceMax(v) { var p = Math.pow(10, Math.floor(Math.log10(v || 1))); var m = Math.ceil(v / p); return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }

  /* line chart: lines = [{pts, color, dash, label}], tipFn(i) -> html */
  function lineChart(box, lines, opt) {
    box.innerHTML = "";
    var W = Math.max(300, Math.round(box.clientWidth) || 620), H = W < 500 ? 220 : 260, L = 46, R = 92, T = 12, B = 28;
    var n = lines[0].pts.length;
    var vals = []; lines.forEach(function (l) { l.pts.forEach(function (p) { vals.push(p.v); }); });
    var lo = opt.min != null ? opt.min : Math.min.apply(null, vals), hi = opt.max != null ? opt.max : Math.max.apply(null, vals);
    if (opt.min == null) { var pad = (hi - lo) * 0.12 || hi * 0.05 || 1; lo = Math.max(0, lo - pad); hi = hi + pad; }
    var x = function (i) { return L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); };
    var y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opt.aria || "" }, box);
    // grid + y labels
    for (var g = 0; g <= 4; g++) {
      var gv = lo + (hi - lo) * g / 4, gy = y(gv);
      el("line", { x1: L, x2: W - R, y1: gy, y2: gy, stroke: "var(--grid)", "stroke-width": 1 }, svg);
      el("text", { x: L - 6, y: gy + 4, "text-anchor": "end" }, svg).textContent = opt.yfmt(gv);
    }
    // x labels (thin out when crowded)
    var step = Math.ceil(n / (W < 500 ? 5 : 10));
    lines[0].pts.forEach(function (p, i) {
      if (i % step && i !== n - 1) return;
      el("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, svg).textContent = p.r;
    });
    // lines
    var ends = [];
    lines.forEach(function (l) {
      var d = l.pts.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1); }).join(" ");
      el("path", { d: d, fill: "none", stroke: l.color, "stroke-width": 2, "stroke-dasharray": l.dash || "", "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
      var lp = l.pts[n - 1];
      el("circle", { cx: x(n - 1), cy: y(lp.v), r: 4, fill: l.color, stroke: "var(--surface)", "stroke-width": 2 }, svg);
      ends.push({ y: y(lp.v), label: l.label, v: lp.v });
    });
    // direct end labels, nudged apart
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
    ends.forEach(function (e) {
      var t = el("text", { x: W - R + 8, y: e.y + 4, class: "lab" }, svg);
      t.textContent = e.label + " " + opt.yfmt(e.v);
    });
    // hover crosshair
    var cross = el("line", { y1: T, y2: H - B, stroke: "var(--ref)", "stroke-width": 1, visibility: "hidden" }, svg);
    var tip = document.createElement("div"); tip.className = "tip"; box.appendChild(tip);
    var hit = el("rect", { x: L - 10, y: 0, width: W - L - R + 20, height: H, fill: "transparent" }, svg);
    function move(ev) {
      var r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
      var i = Math.max(0, Math.min(n - 1, Math.round(n === 1 ? 0 : (sx - L) / ((W - L - R) / (n - 1)))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      tip.innerHTML = opt.tip(i); tip.style.display = "block";
      tip.style.left = (x(i) / W * r.width) + "px"; tip.style.top = (y(lines[0].pts[i].v) / H * r.height) + "px";
    }
    hit.addEventListener("mousemove", move);
    hit.addEventListener("touchstart", function (e) { move(e.touches[0]); }, { passive: true });
    hit.addEventListener("mouseleave", function () { cross.setAttribute("visibility", "hidden"); tip.style.display = "none"; });
  }

  /* horizontal bars: rows = [{name, sub, v, label, me, img}] */
  function bars(box, rows, maxV) {
    var mx = maxV || Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
    box.innerHTML = rows.map(function (r) {
      return '<div class="row' + (r.me ? " me" : "") + '" title="' + esc(r.title || (r.name + ": " + r.label)) + '">' +
        '<div class="nm">' + (r.img || "") + "<span>" + esc(r.name) + (r.sub ? "<small>" + esc(r.sub) + "</small>" : "") + "</span></div>" +
        '<div class="track"><div class="bar" style="width:' + Math.max(0.4, r.v / mx * 100).toFixed(2) + '%"></div></div>' +
        '<div class="val">' + esc(r.label) + "</div></div>";
    }).join("");
  }
  function table(box, head, rows, numCols) {
    box.innerHTML = '<div class="table-scroll"><table><thead><tr>' + head.map(function (h, i) {
      return "<th" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + h + "</th>";
    }).join("") + "</tr></thead><tbody>" + rows.map(function (r) {
      return "<tr>" + r.map(function (c, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + c + "</td>"; }).join("") + "</tr>";
    }).join("") + "</tbody></table></div>";
  }
  function lastEmo(t) { return t.hist.length ? t.hist[t.hist.length - 1].emo : null; }
  function stackRow(name, emo, me, title) {
    var segs = D.emotions.map(function (e, i) {
      var v = emo ? emo[e] : 100 / D.emotions.length;
      return '<span class="e' + i + '" style="flex:' + v + '" title="' + esc((title ? title + " · " : "") + e + " " + (emo ? v.toFixed(0) + "%" : "no match yet")) + '"></span>';
    }).join("");
    return '<div class="stack' + (me ? " me" : "") + '"><div class="nm">' + esc(name) + '</div><div class="seg"' + (emo ? "" : ' style="opacity:.25"') + ">" + segs + "</div></div>";
  }

  /* ---------- draw ---------- */
  function draw() {
    var me = +sel.value, T = teamById[me];
    if (!T) return;
    var pTeam = D.players.filter(function (p) { return p.team_id === me; });
    var satS = series(T, "sat"), folS = series(T, "followers");
    var satAvg = leagueAvg("sat"), folAvg = leagueAvg("followers");
    var emo = lastEmo(T);
    var topEmo = emo ? D.emotions.slice().sort(function (a, b) { return emo[b] - emo[a]; })[0] : null;
    var satD = T.sat - T.start.sat, folG = (T.followers / T.start.followers - 1) * 100;
    var rep = { due: 0, ans: 0, tsum: 0, eff: 0, tone: null };
    T.hist.forEach(function (h) { var r = h.replies || {}; rep.due += r.due || 0; rep.ans += r.answered || 0; rep.eff += r.effect || 0; if (r.tone != null) rep.tsum += r.tone * r.answered; });
    if (rep.ans) rep.tone = rep.tsum / rep.ans;
    var satRank = D.teams.slice().sort(function (a, b) { return b.sat - a.sat; }).indexOf(T) + 1;

    $("fd-tiles").innerHTML = [
      ["Fan satisfaction", T.sat.toFixed(0) + "/100", (satD >= 0 ? "+" : "") + satD.toFixed(1) + " this season" + (D.rounds.length ? " · #" + satRank + " of " + D.teams.length : "")],
      ["Social followers", kfmt(T.followers), (folG >= 0 ? "+" : "") + folG.toFixed(1) + "% since the start"],
      ["Jerseys sold", fmt(T.jersey_units), money(T.jersey_units * D.jersey_price) + " in sales"],
      ["Fan replies", rep.due ? rep.ans + "/" + rep.due : "—", rep.due ? (rep.tone == null ? "no replies yet" : "avg tone " + (rep.tone > 0 ? "+" : "") + rep.tone.toFixed(1) + " of ±2") + " · " + (rep.eff >= 0 ? "+" : "") + rep.eff.toFixed(1) + " satisfaction" : "no fan posts yet"],
      ["Fan mood now", topEmo || "—", topEmo ? emo[topEmo].toFixed(0) + "% of fan reactions" : "no match played yet"]
    ].map(function (t) { return '<div class="tile"><div class="k">' + t[0] + '</div><div class="v">' + esc(t[1]) + '</div><div class="d">' + esc(t[2]) + "</div></div>"; }).join("");

    /* satisfaction */
    $("fd-sat-t").textContent = T.name + " vs league average, by round";
    lineChart($("fd-sat"), [
      { pts: satS, color: "var(--s1)", label: shortName(T.name) },
      { pts: satAvg, color: "var(--ref)", dash: "5 4", label: "League" }
    ], {
      min: 0, max: 100, yfmt: function (v) { return v.toFixed(0); }, aria: "Fan satisfaction by round",
      tip: function (i) {
        var p = satS[i], h = p.h;
        return "<b>" + p.r + "</b> " + (h ? h.res + " " + h.score + " vs " + esc(h.opp) : p.bye ? "bye" : "before Round 1") +
          "<br>" + esc(T.name) + ": " + p.v.toFixed(1) + " · league avg " + satAvg[i].v.toFixed(1) +
          (h && h.replies && h.replies.due ? "<br>Owner replies: " + h.replies.answered + "/" + h.replies.due + " answered (" + (h.replies.effect >= 0 ? "+" : "") + h.replies.effect.toFixed(1) + ")" : "");
      }
    });
    bars($("fd-sat-all"), D.teams.slice().sort(function (a, b) { return b.sat - a.sat; }).map(function (t) {
      return { name: t.name, v: t.sat, label: t.sat.toFixed(0), me: t.id === me };
    }), 100);
    table($("fd-sat-tab"), ["Round", "Result", "Owner replies", "Reply effect", "Satisfaction", "League avg"], satS.map(function (p, i) {
      var r = p.h && p.h.replies;
      return [p.r, p.h ? p.h.res + " " + p.h.score + " vs " + esc(p.h.opp) : (p.bye ? "bye" : "—"),
        r && r.due ? r.answered + "/" + r.due : "—", r && r.due ? (r.effect >= 0 ? "+" : "") + r.effect.toFixed(1) : "—", p.v.toFixed(1), satAvg[i].v.toFixed(1)];
    }), [3, 4, 5]);

    /* sentiment */
    $("fd-emo-leg").innerHTML = D.emotions.map(function (e, i) { return '<span><i class="e' + i + '"></i>' + e + "</span>"; }).join("");
    $("fd-emo").innerHTML = D.teams.slice().sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }).map(function (t) {
      var h = t.hist[t.hist.length - 1];
      return stackRow(t.name, lastEmo(t), t.id === me, h ? h.r + " " + h.res + " " + h.score : "");
    }).join("");
    $("fd-emo-t2").textContent = T.name + " — mood after each match";
    $("fd-emo-trend").innerHTML = T.hist.length ? T.hist.map(function (h) {
      return stackRow(h.r + " " + h.res + " " + h.score, h.emo, false, "vs " + h.opp);
    }).join("") : '<p class="empty">No matches played yet.</p>';
    table($("fd-emo-tab"), ["Club", "Latest match"].concat(D.emotions.map(function (e) { return e + " %"; })), D.teams.map(function (t) {
      var e = lastEmo(t), h = t.hist[t.hist.length - 1];
      return [esc(t.name), h ? h.r + " " + h.res + " " + h.score : "—"].concat(D.emotions.map(function (k) { return e ? e[k].toFixed(0) : "—"; }));
    }), [2, 3, 4, 5, 6, 7]);

    /* followers */
    $("fd-fol-t").textContent = T.name + " vs league average, by round";
    lineChart($("fd-fol"), [
      { pts: folS, color: "var(--s1)", label: shortName(T.name) },
      { pts: folAvg, color: "var(--ref)", dash: "5 4", label: "League" }
    ], {
      yfmt: kfmt, aria: "Social media followers by round",
      tip: function (i) {
        var p = folS[i], h = p.h;
        return "<b>" + p.r + "</b> " + (h ? h.res + " " + h.score : p.bye ? "bye" : "before Round 1") + "<br>" + fmt(p.v) + " followers · league avg " + fmt(folAvg[i].v);
      }
    });
    var pl = Object.keys(T.platforms);
    $("fd-plat").innerHTML = '<h3>By platform</h3><div class="plat">' + pl.map(function (k, i) {
      return '<span style="flex:' + T.platforms[k] + ";background:" + PLAT_COL[i] + '" title="' + k + " " + fmt(T.followers * T.platforms[k]) + '"></span>';
    }).join("") + '</div><div class="platlab">' + pl.map(function (k, i) {
      return '<span><i style="background:' + PLAT_COL[i] + '"></i>' + k + " " + kfmt(T.followers * T.platforms[k]) + " (" + (T.platforms[k] * 100).toFixed(0) + "%)</span>";
    }).join("") + "</div>";
    bars($("fd-fol-all"), D.teams.slice().sort(function (a, b) { return b.followers - a.followers; }).map(function (t) {
      return { name: t.name, v: t.followers, label: kfmt(t.followers), me: t.id === me };
    }));
    table($("fd-fol-tab"), ["Club"].concat(["Start"], D.rounds, ["Instagram", "TikTok", "X"]), D.teams.map(function (t) {
      var s = series(t, "followers");
      return [esc(t.name)].concat(s.map(function (p) { return fmt(p.v); }), pl.map(function (k) { return fmt(t.followers * t.platforms[k]); }));
    }), Array.from({ length: D.rounds.length + 4 }, function (_, i) { return i + 1; }));

    /* jerseys */
    var top = D.players.slice(0, 10);
    bars($("fd-jer-top"), top.map(function (p) {
      var t = teamById[p.team_id];
      return { name: p.name, sub: (t ? t.name : "") + " · " + p.pos, v: p.units, label: fmt(p.units), me: p.team_id === me, img: head(p.id),
        title: p.name + " (" + (t ? t.name : "") + "): " + fmt(p.units) + " jerseys, " + money(p.units * D.jersey_price) };
    }));
    bars($("fd-jer-team"), D.teams.slice().sort(function (a, b) { return b.jersey_units - a.jersey_units; }).map(function (t) {
      return { name: t.name, v: t.jersey_units, label: fmt(t.jersey_units), me: t.id === me, title: t.name + ": " + fmt(t.jersey_units) + " jerseys, " + money(t.jersey_units * D.jersey_price) };
    }));
    $("fd-jer-t3").textContent = T.name + " — jerseys by player";
    var tot = pTeam.reduce(function (s, p) { return s + p.units; }, 0) || 1;
    if (!pTeam.length) { $("fd-jer-club").innerHTML = '<p class="empty">No roster yet.</p>'; return; }
    table($("fd-jer-club"), ["Player", "Pos", "Star Power", "Goals", "Jerseys", "Share", "Sales"], pTeam.map(function (p) {
      return ['<span class="pl">' + head(p.id) + esc(p.name) + "</span>", p.pos, p.star, p.goals, fmt(p.units), (p.units / tot * 100).toFixed(1) + "%", money(p.units * D.jersey_price)];
    }), [2, 3, 4, 5, 6]);
  }
  draw();
  var lastW = window.innerWidth, rt;
  window.addEventListener("resize", function () { if (window.innerWidth === lastW) return; lastW = window.innerWidth; clearTimeout(rt); rt = setTimeout(draw, 150); });
})();
