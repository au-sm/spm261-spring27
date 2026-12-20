"""
Renders broadcast-site/index.html -- the 3D Match Broadcast page: a game replay of
every played match in an original 3D stadium with TV-style graphics
(assets/live/*.js, three.js). The play engine is the same as the Matchday Replay
page (real line-ups, score, scorers, goal minutes; play between goals is
illustrative). Students pick a round and watch any match, about 2 minutes each.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from site_nav import NAV_CSS, render_nav, APP_VERSION
from render_matchday_replay import match_entries

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THREE_VER = "0.160.0"


def load_json(name, default=None):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def render(config, matches):
    entries = match_entries(config, matches)
    for e in entries:
        e.pop("summary", None)
    data = {"league": config.get("league_name", ""), "matches": entries,
            "latest_round": max([e["round"] for e in entries], default=0)}
    html = TEMPLATE
    for k, v in {
        "__NAV_CSS__": NAV_CSS, "__NAV__": render_nav("broadcast"),
        "__LEAGUE__": config.get("league_name", "").replace("&", "&amp;").replace("<", "&lt;"),
        "__DATA__": json.dumps(data).replace("</", "<\\/"),
        "__THREE__": THREE_VER, "__V__": APP_VERSION,
    }.items():
        html = html.replace(k, v)
    return html


TEMPLATE = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>3D Match Broadcast</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;700;800;900&family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@500;600;700;800&display=swap">
<style>
:root{--bg:#070b12;--panel:#0e1522;--line:#1f2a3c;--txt:#eef2f8;--muted:#8a97ab;--red:#d7263d;--gold:#ffc857;}
*{box-sizing:border-box;}
body{margin:0;background:var(--bg);color:var(--txt);font-family:Inter,system-ui,sans-serif;}
.wrap{max-width:1500px;margin:0 auto;padding:16px clamp(8px,2vw,28px) 60px;}
.top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;}
h1{font-family:"Big Shoulders Display",sans-serif;font-weight:900;text-transform:uppercase;letter-spacing:.02em;font-size:clamp(26px,4vw,40px);margin:0;line-height:1;}
.sub{color:var(--muted);font-family:"IBM Plex Mono",monospace;font-size:12px;margin-top:4px;}
.mode{font-family:"IBM Plex Mono",monospace;font-size:12px;padding:6px 10px;border-radius:999px;border:1px solid var(--line);color:var(--muted);}
.mode.on{background:var(--red);color:#fff;border-color:var(--red);}
.stage{position:relative;width:100%;aspect-ratio:16/9;max-height:80vh;background:#0b1a10;border-radius:12px;overflow:hidden;box-shadow:0 30px 80px -30px #000;}
.stage canvas{position:absolute;inset:0;width:100%!important;height:100%!important;display:block;}
.bug{position:absolute;left:clamp(8px,2vw,22px);top:clamp(8px,2vw,20px);display:flex;align-items:stretch;font-family:"Big Shoulders Display",sans-serif;font-weight:800;text-transform:uppercase;box-shadow:0 6px 24px rgba(0,0,0,.45);border-radius:6px;overflow:hidden;font-size:clamp(14px,1.9vw,22px);}
.bug .live{background:var(--red);color:#fff;padding:0 10px;display:flex;align-items:center;gap:6px;font-size:.75em;letter-spacing:.08em;}
.bug .live i{width:7px;height:7px;border-radius:50%;background:#fff;animation:bl 1.2s infinite;}
@keyframes bl{50%{opacity:.25}}
.bug .tm{display:flex;align-items:center;gap:7px;background:rgba(10,14,22,.9);color:#fff;padding:6px 10px;}
.bug .tm s{width:6px;align-self:stretch;margin:-6px 0 -6px -10px;text-decoration:none;}
.bug .sc{background:#fff;color:#0b1220;padding:6px 10px;min-width:62px;text-align:center;letter-spacing:.04em;}
.bug .sc.pop{animation:pop .7s ease;} @keyframes pop{0%,100%{transform:scale(1)}40%{transform:scale(1.25)}}
.bug .clk{background:rgba(10,14,22,.9);color:var(--gold);padding:6px 10px;font-family:"IBM Plex Mono",monospace;font-weight:600;font-size:.72em;display:flex;align-items:center;}
.tag{position:absolute;transform:translate(-50%,-100%);pointer-events:none;font:600 12px Inter,sans-serif;color:#fff;background:rgba(8,12,20,.72);padding:2px 7px;border-radius:4px;white-space:nowrap;border-bottom:2px solid var(--k,#fff);}
.bar{position:absolute;left:50%;bottom:clamp(10px,2.4vw,26px);transform:translateX(-50%);width:min(760px,86%);background:var(--red);color:#fff;text-align:center;font-weight:700;font-size:clamp(12px,1.5vw,16px);padding:7px 14px;border-radius:5px;box-shadow:0 6px 22px rgba(0,0,0,.4);transition:background .3s;}
.bar.goal{background:#0f9d58;}
.banner{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) scale(.7);opacity:0;pointer-events:none;text-align:center;transition:opacity .3s,transform .4s cubic-bezier(.2,1.4,.4,1);}
.banner.show{opacity:1;transform:translate(-50%,-50%) scale(1);}
.banner b{display:block;font-family:"Big Shoulders Display",sans-serif;font-weight:900;font-size:clamp(50px,10vw,140px);line-height:.85;color:#fff;text-shadow:0 8px 40px rgba(0,0,0,.7);letter-spacing:.04em;}
.banner span{display:inline-block;margin-top:10px;background:rgba(8,12,20,.85);padding:6px 14px;border-radius:6px;font-weight:700;border-left:5px solid var(--k,#fff);}
.cover{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,7,12,.55);backdrop-filter:blur(2px);transition:opacity .4s;}
.cover.hide{opacity:0;pointer-events:none;}
.cover .card{background:rgba(10,15,24,.92);border:1px solid var(--line);border-radius:14px;padding:18px 28px;text-align:center;max-width:90%;}
.cover .card small{display:block;font-family:"IBM Plex Mono",monospace;letter-spacing:.16em;color:var(--muted);font-size:11px;}
.cover .card b{display:block;font-family:"Big Shoulders Display",sans-serif;font-size:clamp(30px,5vw,52px);color:var(--gold);margin:4px 0;}
.cover .card p{margin:4px 0 0;color:var(--muted);font-size:14px;}
.cover .meter{height:6px;border-radius:4px;background:#1c2638;margin-top:12px;overflow:hidden;} .cover .meter i{display:block;height:100%;width:0;background:var(--gold);transition:width .2s;}
.stage:fullscreen{max-height:none;border-radius:0;aspect-ratio:auto;}
.squad{margin-top:8px;background:var(--panel);border:1px solid var(--line);border-radius:10px;display:flex;overflow-x:auto;}
.squad .lead{flex:none;padding:8px 12px;border-right:1px solid var(--line);display:flex;flex-direction:column;justify-content:center;gap:6px;min-width:120px;}
.squad .lead button{font:600 11px "IBM Plex Mono",monospace;background:#16203a;color:var(--txt);border:1px solid var(--line);border-radius:6px;padding:5px 8px;cursor:pointer;text-align:left;}
.squad .lead button.on{border-color:var(--gold);color:var(--gold);}
.squad .c{flex:1 0 82px;padding:6px 4px 8px;text-align:center;border-right:1px solid var(--line);}
.squad .c:last-child{border-right:0;}
.squad .c .ps{font:700 11px Inter,sans-serif;color:var(--muted);letter-spacing:.04em;}
.squad .c svg{display:block;margin:4px auto 2px;}
.squad .c .hs{display:block;width:34px;height:34px;margin:4px auto 2px;border-radius:50%;object-fit:cover;border:2px solid;background:#22335f;}
.squad .c .nm{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.squad .c.ball{background:rgba(255,200,87,.12);} .squad .c.ball .nm{color:var(--gold);}
.row{display:grid;grid-template-columns:1fr 340px;gap:12px;margin-top:12px;}
@media (max-width:900px){.row{grid-template-columns:1fr;}}
.card2,.squad,.empty{color:var(--txt);}
.card2{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;}
.card2 h3{margin:0 0 8px;font-family:"Big Shoulders Display",sans-serif;text-transform:uppercase;font-size:18px;letter-spacing:.03em;}
.ctrls{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.btn{background:#16203a;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:8px 12px;font:600 12.5px "IBM Plex Mono",monospace;cursor:pointer;}
.btn:hover{border-color:var(--gold);} .btn.on{background:var(--gold);color:#1a1205;border-color:var(--gold);}
select.btn{padding:8px 10px;max-width:100%;}
.feed{list-style:none;margin:0;padding:0;max-height:260px;overflow:auto;font-size:13.5px;}
.feed li{padding:6px 0;border-bottom:1px dashed var(--line);} .feed li .m{font-family:"IBM Plex Mono",monospace;color:var(--gold);margin-right:8px;}
.feed li.goal{font-weight:700;color:#fff;} .feed li.goal .m{color:#3ddc84;} .feed li.hl{color:var(--muted);}
.scores{list-style:none;margin:0;padding:0;}
.scores li{display:grid;grid-template-columns:1fr auto 1fr auto;gap:8px;align-items:center;padding:7px 8px;border-radius:7px;cursor:pointer;font-size:13.5px;}
.scores li:hover{background:#141d30;} .scores li.on{background:#18233b;outline:1px solid var(--gold);}
.scores li .a{text-align:right;} .scores li .s{font-family:"IBM Plex Mono",monospace;font-weight:700;background:#fff;color:#0b1220;border-radius:4px;padding:1px 7px;}
.scores li .s.flash{animation:pop .8s ease;background:#3ddc84;}
.scores li .mn{font-family:"IBM Plex Mono",monospace;color:var(--muted);font-size:11.5px;}
.note{color:var(--muted);font-size:12.5px;font-family:"IBM Plex Mono",monospace;margin-top:10px;}
.empty{background:var(--panel);border:1px dashed var(--line);border-radius:10px;padding:28px;color:var(--muted);font-family:"IBM Plex Mono",monospace;text-align:center;}
__NAV_CSS__
</style>
</head>
<body>
__NAV__
<div class="wrap">
  <div class="top">
    <div><h1>3D Match Broadcast</h1><div class="sub">__LEAGUE__ &middot; game replay of every played match &middot; about 2 minutes per match</div></div>
    <span class="mode" id="mode">Game replay</span>
  </div>
  <div id="app">
    <div class="stage" id="stage">
      <div class="bug" id="bug"><div class="live" id="bugLive">REPLAY</div>
        <div class="tm"><s id="hk"></s><span id="hn">HOM</span></div><div class="sc" id="sc">0 &ndash; 0</div>
        <div class="tm"><s id="ak"></s><span id="an">AWY</span></div><div class="clk" id="clk">00:00</div></div>
      <div class="banner" id="banner"><b>GOAL!</b><span id="bannerT"></span></div>
      <div class="bar" id="bar">Loading the stadium&hellip;</div>
      <div class="cover" id="cover"><div class="card"><small id="coverK">LOADING</small><b id="coverB">3D Match Broadcast</b><p id="coverP">Building the stadium and the players&hellip;</p><div class="meter"><i id="meter"></i></div></div></div>
    </div>
    <div class="squad" id="squad"></div>
    <div class="row">
      <div class="card2">
        <div class="ctrls" id="ctrls">
          <select class="btn" id="pick" aria-label="Match"></select>
          <button class="btn" id="play">&#10073;&#10073; Pause</button>
          <button class="btn" id="restart">&#8634; Restart</button>
          <span class="ctrls" id="speeds"><button class="btn on" data-s="1">1&times;</button><button class="btn" data-s="2">2&times;</button><button class="btn" data-s="4">4&times;</button></span>
          <span class="ctrls" id="cams"><button class="btn on" data-c="tv">TV camera</button><button class="btn" data-c="high">Tactical</button><button class="btn" data-c="near">Close</button></span>
          <button class="btn" id="fs">&#x26F6; Full screen</button>
          <select class="btn" id="quality" aria-label="Graphics quality"><option value="auto">Quality: auto</option><option value="high">Quality: high</option><option value="low">Quality: low</option></select>
        </div>
        <h3 style="margin-top:14px">Commentary</h3>
        <ul class="feed" id="feed"></ul>
      </div>
      <div class="card2"><h3 id="scoresH">Scores this round</h3><ul class="scores" id="scores"></ul>
        <p class="note">Line-ups, score, scorers and goal minutes are the real result. The play between goals is an illustration of the match.</p></div>
    </div>
  </div>
  <div class="empty" id="empty" hidden>No matches played yet &mdash; matches appear here after each round is simulated.</div>
</div>
<script>window.LIVE_DATA = __DATA__;</script>
<script src="../assets/config.js?v=__V__"></script>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@__THREE__/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@__THREE__/examples/jsm/","aul/sim":"../assets/live/sim.js?v=__V__","aul/players":"../assets/live/players.js?v=__V__"}}</script>
<script type="module" src="../assets/live/live.js?v=__V__"></script>
</body>
</html>'''


if __name__ == "__main__":
    html = render(load_json("league_config.json"), load_json("matches.json", []))
    out_dir = os.path.join(BASE, "broadcast-site")
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "index.html"), "w") as f:
        f.write(html)
    print(f"Rendered -> {out_dir}/index.html")
