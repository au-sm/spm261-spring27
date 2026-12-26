"""
Shared app shell injected into every AU Soccer League page: the PWA head
tags + shared stylesheet (NAV_CSS), and the header / bottom tab bar / shell
script (render_nav). Every renderer in engine/ imports this, so a change
here reaches every page on the next regenerate_all_pages().

SINGLE SOURCE OF TRUTH for page URLs and navigation groups. PAGES (absolute
live URLs) is still used by render_home.py and render_rulebook.py for their
own link cards; NAV_GROUPS drives the header and the phone tab bar.

Look and behaviour live in assets/app.css and assets/app.js (shared by all
pages); this file only emits markup.
"""

GH_BASE = "https://au-sm.github.io/spm261-spring27"

# Root-relative base path of the GitHub Pages site. Every shell link uses
# it, so the pages work under /spm261-spring27/ and inside the installed app.
BASE_PATH = "/spm261-spring27/"

# Bump APP_VERSION whenever assets/app.css, assets/app.js or sw.js change:
# it busts the browser cache for the shared shell files on every page.
# Keep it equal to VERSION in sw.js.
APP_VERSION = "2027.1.46"

PAGES = [
    ("home", "Home", f"{GH_BASE}/"),
    ("team", "My Team", f"{GH_BASE}/team/"),
    ("dashboard", "Dashboard", f"{GH_BASE}/dashboard/"),
    ("coach", "Head Coach", f"{GH_BASE}/coach/"),
    ("assistant", "Owner Assistant", f"{GH_BASE}/assistant/"),
    ("negotiate", "AI Sponsor Rep", f"{GH_BASE}/negotiate/"),
    ("tvrep", "AI TV Rep", f"{GH_BASE}/tv-rep/"),
    ("draftboard", "Draft Board", f"{GH_BASE}/draftboard/"),
    ("livedraft", "Live Draft", f"{GH_BASE}/draft/"),
    ("scoreboard", "Scoreboard", f"{GH_BASE}/scoreboard/"),
    ("schedule", "Schedule", f"{GH_BASE}/schedule/"),
    ("scouting", "Scouting Report", f"{GH_BASE}/scouting/"),
    ("playerstats", "Player Stats", f"{GH_BASE}/player-stats/"),
    ("budget", "Budget Dashboard", f"{GH_BASE}/budget/"),
    ("health", "Player Health Hub", f"{GH_BASE}/health/"),
    ("training", "Training Plan", f"{GH_BASE}/training/"),
    ("rulebook", "Rulebook", f"{GH_BASE}/rulebook/"),
    ("sponsorship", "Sponsorship Marketplace", f"{GH_BASE}/sponsorship/"),
    ("trade", "Trade Center", f"{GH_BASE}/trade/"),
    ("owners", "Owners' Meeting", f"{GH_BASE}/owners-meeting/"),
    ("tv", "TV Rights Marketplace", f"{GH_BASE}/tv/"),
    ("attendance", "Attendance &amp; Ticket Sales", f"{GH_BASE}/attendance/"),
    ("walkthrough", "Match Engine Walkthrough", f"{GH_BASE}/walkthrough/"),
    ("replay", "Matchday Replay", f"{GH_BASE}/matchday-replay/"),
    ("broadcast", "3D Match Broadcast", f"{GH_BASE}/broadcast/"),
    ("teamdash", "Dashboard", f"{GH_BASE}/league-dashboard/"),
    ("datadash", "Data Dashboard", f"{GH_BASE}/data-dashboard/"),
    ("fans", "Fan Dashboard", f"{GH_BASE}/fans/"),
    ("analytics", "Data Analysis", f"{GH_BASE}/analytics/"),
    ("tickets", "Tickets", f"{GH_BASE}/tickets/"),
    ("fanzone", "Fan Zone", f"{GH_BASE}/fanzone/"),
]

# NAV_CSS is dropped at the END of each page's <style> block in <head> by
# every renderer. It closes that block, adds the PWA head tags (manifest,
# icons, theme colour) and the shared stylesheet, then reopens an empty
# <style> so the renderer's own closing </style> stays valid. The shared
# stylesheet therefore loads AFTER each page's own CSS and wins over it.
HEAD_TAGS = (
    f'<link rel="manifest" href="{BASE_PATH}manifest.webmanifest">\n'
    '<meta name="theme-color" content="#0a1124">\n'
    '<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n'
    '<meta name="apple-mobile-web-app-title" content="AU League">\n'
    f'<link rel="apple-touch-icon" href="{BASE_PATH}assets/icons/apple-touch-icon.png">\n'
    f'<link rel="icon" type="image/png" sizes="192x192" href="{BASE_PATH}assets/icons/icon-192.png">\n'
    f'<link rel="stylesheet" href="{BASE_PATH}assets/app.css?v={APP_VERSION}">\n'
)
NAV_CSS = "/* shared app shell: assets/app.css */\n</style>\n" + HEAD_TAGS + "<style>"

# Navigation groups: the same five on the phone bottom tab bar and the
# desktop top nav. (key, label, href or None, [(page_key, label, href)])
NAV_GROUPS = [
    ("home", "Home", "team/", []),
    ("teamdash", "Dashboard", "league-dashboard/", []),
    ("lineup", "Lineup", None, [
        ("dashboard", "Weekly Lineup", "dashboard/#lineup"),
        ("tickets", "Tickets", "tickets/"),
        ("training", "Training Plan", "training/"),
        ("coach", "Head Coach", "coach/"),
    ]),
    ("league", "League", None, [
        ("home", "League Hub", ""),
        ("scoreboard", "Table &amp; Results", "scoreboard/"),
        ("fanzone", "Fan Zone", "fanzone/"),
        ("schedule", "Schedule", "schedule/"),
        ("broadcast", "3D Match Broadcast", "broadcast/"),
        ("replay", "Match Replay", "matchday-replay/"),
        ("playerstats", "Player Stats", "player-stats/"),
        ("scouting", "Scouting Report", "scouting/"),
        ("livedraft", "Live Draft", "draft/"),
        ("draftboard", "Draft Board", "draftboard/"),
        ("attendance", "Attendance", "attendance/"),
        ("rulebook", "Rulebook", "rulebook/"),
        ("walkthrough", "Match Engine", "walkthrough/"),
    ]),
    ("market", "Market", None, [
        ("sponsorship", "Sponsorship", "sponsorship/"),
        ("tv", "TV Rights", "tv/"),
        ("trade", "Trade Center", "trade/"),
        ("owners", "Owners' Meeting", "owners-meeting/"),
        ("health", "Health Hub", "health/"),
        ("budget", "Budget", "budget/"),
    ]),
    ("ai", "AI", None, [
        ("assistant", "Owner Assistant", "assistant/"),
        ("coach", "Head Coach", "coach/"),
        ("negotiate", "AI Sponsor Rep", "negotiate/"),
        ("tvrep", "AI TV Rep", "tv-rep/"),
    ]),
    ("data", "Data", None, [
        ("datadash", "Data Dashboard", "data-dashboard/"),
        ("fans", "Fan Dashboard", "fans/"),
        ("analytics", "Win Predictions", "analytics/#predict"),
        ("analytics_o", "Betting Odds", "analytics/#odds"),
    ]),
]

# original line icons for the tab bar
# Shorter labels for the phone tab bar only (8 tabs share a phone's width).
# The desktop top nav keeps the full label.
TAB_SHORT = {}

_ICONS = {
    "home": '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    "tickets": '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z"/><path d="M14 5v14" stroke-dasharray="2 2"/>',
    "lineup": '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M12 3v4M12 17v4"/><circle cx="12" cy="12" r="2.5"/>',
    "league": '<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/>',
    "market": '<path d="M4 8h16l-1.5 12h-13z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    "coach": '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    "teamdash": '<rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="4" rx="1.5"/><rect x="13" y="10" width="8" height="10" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/>',
    "data": '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/><path d="m7 9 4-3 4 2 5-4"/>',
    "ai": '<path d="M4 5h16v11H9l-5 4z"/><path d="M12 7.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
}

# the league crest (original design: shield, sash, ball, AU monogram)
CREST_SVG = (
    '<svg class="aul-crest" viewBox="0 0 64 72" aria-hidden="true">'
    '<path d="M32 3 59 11v23c0 18-11 29-27 35C16 63 5 52 5 34V11z" fill="#0f1d3d" stroke="#ffd23f" stroke-width="3.5"/>'
    '<path d="M9 44 55 24v9L11 52z" fill="#e63946"/>'
    '<circle cx="32" cy="29" r="11" fill="#fff"/>'
    '<path d="m32 22.5 6 4.4-2.3 7h-7.4l-2.3-7z" fill="#0f1d3d"/>'
    '<path d="M32 18v4.5M38 26.9l4.6-1.6M35.7 33.9l2.8 3.9M28.3 33.9l-2.8 3.9M26 26.9l-4.6-1.6" stroke="#0f1d3d" stroke-width="1.6"/>'
    '<text x="32" y="64" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" '
    'font-size="11" fill="#ffd23f" letter-spacing="1">AU</text></svg>'
)


def _group_of(active_key):
    if active_key == "dashboard":
        return "lineup"
    if active_key in ("team", "admin"):
        return "home"
    for gkey, _label, _href, items in NAV_GROUPS:
        if gkey == active_key or any(k == active_key for k, _l, _h in items):
            return gkey
    return ""


def _icon(key):
    return ('<svg class="aul-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
            f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{_ICONS[key]}</svg>')


# Links: pages of this site open in the same tab (students disliked new
# tabs). Exception the instructor asked for: the AU Soccer League logo
# (My Team) opens a new window -- a pop-up window inside the installed app. Links to other
# websites open a new tab.
NEWTAB_JS = (
    "<script>/* links: same tab inside the site; logo = new window; outside sites = new tab */(function(){"
    "function pop(a){return a.classList.contains('aul-brand')}"
    "function f(r){(r||document).querySelectorAll('a[href]').forEach(function(a){var h=a.getAttribute('href')||'';"
    "if(h.charAt(0)==='#'||/^(javascript|mailto|tel):/i.test(h)||a.hasAttribute('download'))return;"
    "var u;try{u=new URL(a.href,location.href)}catch(e){return}"
    "if(u.origin!==location.origin||pop(a)){a.target='_blank';a.rel='noopener'}else if(a.target==='_blank')a.removeAttribute('target')})}"
    "f();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){f()});"
    "new MutationObserver(function(){f()}).observe(document.documentElement,{childList:true,subtree:true});"
    # installed app: Chrome pulls same-site links back into the app window,
    # so open the logo link as a real pop-up window instead
    "function sa(){try{return matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: minimal-ui)').matches||navigator.standalone===true}catch(e){return false}}"
    "document.addEventListener('click',function(e){if(!sa()||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;"
    "var a=e.target.closest&&e.target.closest('a[href]');if(!a||!pop(a))return;"
    "var w=Math.min(1280,screen.availWidth-40),ht=Math.min(900,screen.availHeight-40);"
    "var nw=window.open(a.href,'_blank','popup=yes,width='+w+',height='+ht+',left='+(30+Math.round(Math.random()*60))+',top='+(30+Math.round(Math.random()*60)));"
    "if(nw){e.preventDefault();try{nw.opener=null}catch(x){}}},true)})();</script>"
)


# unsent form entries survive reload/close (PIN fields never stored); cleared after a successful submit
DRAFTS_JS = r'''<script>/* form drafts: unsent entries survive reload/close (PINs are never stored) */(function(){try{var K='spm-draft:'+location.pathname,W=7*864e5,S={},touched=new WeakSet(),t0=Date.now(),restoring=false;try{S=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}if(S._t&&Date.now()-S._t>W)S={};delete S._t;
function ok(el){if(el.closest&&el.closest('[data-nodraft]'))return false;var ty=(el.type||'').toLowerCase();if(/^(password|hidden|file|submit|button|reset|image)$/.test(ty))return false;if(/pin|password/i.test((el.id||'')+' '+(el.name||'')+' '+(el.className||'')))return false;return true}
function key(el){if(el.id)return '#'+el.id;var p=el.parentElement;while(p&&!p.id)p=p.parentElement;var root=p||document.body,tag=el.tagName.toLowerCase(),sel=tag+(el.name?'[name="'+el.name+'"]':'')+(el.className?'.'+String(el.className).trim().split(/\s+/)[0]:''),list=[].slice.call(root.querySelectorAll(sel));return (p?'#'+p.id:'body')+'>'+sel+'@'+list.indexOf(el)}
function get(el){return el.type==='checkbox'||el.type==='radio'?(el.checked?'1':'0'):el.value}
function save(){var o={_t:Date.now()},n=0;for(var k in S){o[k]=S[k];n++}try{if(n)localStorage.setItem(K,JSON.stringify(o));else localStorage.removeItem(K)}catch(e){}}
var tm;function later(){clearTimeout(tm);tm=setTimeout(save,300)}
document.addEventListener('input',rec,true);document.addEventListener('change',rec,true);
function rec(e){var el=e.target;if(restoring||!el||!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)||!ok(el))return;touched.add(el);S[key(el)]=get(el);later()}
var shown=false;function restore(){if(Date.now()-t0>20000)return;[].slice.call(document.querySelectorAll('input,select,textarea')).forEach(function(el){if(!ok(el)||touched.has(el))return;var k=key(el);if(!(k in S))return;var v=S[k];if(get(el)===v)return;if(el.tagName==='SELECT'&&![].some.call(el.options,function(o){return o.value===v}))return;if(el.type==='checkbox'||el.type==='radio')el.checked=v==='1';else el.value=v;restoring=true;try{el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}finally{restoring=false}if(!shown){shown=true;note()}})}
function note(){if(!document.body){return setTimeout(note,200)}var d=document.createElement('div');d.textContent='Your unsent entries were restored.';d.style.cssText='position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#1b1b1b;color:#fff;padding:9px 16px;border-radius:8px;font:14px system-ui,sans-serif;z-index:9999;box-shadow:0 4px 14px rgba(0,0,0,.25)';document.body.appendChild(d);setTimeout(function(){d.remove()},4500)}
function sent(m){var box=m.closest('form,.sub-card,section,article')||document.body;[].slice.call(box.querySelectorAll('input,select,textarea')).forEach(function(el){delete S[key(el)]});save()}
var pend;function tick(){clearTimeout(pend);pend=setTimeout(restore,120)}
new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==='attributes'&&m.target.classList&&m.target.classList.contains('ok')&&m.target.classList.contains('sub-msg'))sent(m.target)});tick()}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tick);else tick();addEventListener('load',tick)}catch(e){}})();</script>'''




def render_nav(active_key):
    """Shared app header for one page: desktop top nav with groups, phone
    bottom tab bar, notification bell, account chip, install button, then
    the shell script (assets/app.js) and the link / form-draft helpers."""
    B = BASE_PATH
    cur = _group_of(active_key)
    top = []
    for gkey, label, href, items in NAV_GROUPS:
        on = " is-active" if gkey == cur else ""
        if href is not None:
            cur_attr = ' aria-current="page"' if gkey == cur else ""
            top.append(f'<a class="aul-g{on}" href="{B}{href}"{cur_attr}>{label}</a>')
        else:
            links = "".join(
                f'<a href="{B}{h}"' + (' aria-current="page"' if k == active_key else "") + f'>{l}</a>'
                for k, l, h in items)
            top.append(f'<div class="aul-grp{on}"><button type="button" class="aul-g" aria-expanded="false" '
                       f'aria-controls="aul-m-{gkey}" data-grp="{gkey}">{label}<span class="aul-caret" aria-hidden="true"></span></button>'
                       f'<div class="aul-menu" id="aul-m-{gkey}" data-title="{label}">{links}</div></div>')
    tabs = []
    for gkey, label, href, items in NAV_GROUPS:
        on = " is-active" if gkey == cur else ""
        if href is None:
            tabs.append(f'<button type="button" class="aul-tab{on}" data-sheet="{gkey}" aria-haspopup="dialog">'
                        f'{_icon(gkey)}<span>{label}</span></button>')
        else:
            cur_attr = ' aria-current="page"' if gkey == cur else ""
            short = TAB_SHORT.get(gkey, label)
            aria = f' aria-label="{label}"' if short != label else ""
            tabs.append(f'<a class="aul-tab{on}" href="{B}{href}"{cur_attr}{aria}>{_icon(gkey)}<span>{short}</span></a>')
    bell = ('<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" '
            'stroke-linecap="round" stroke-linejoin="round"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/>'
            '<path d="M10 20a2 2 0 0 0 4 0"/></svg>')
    return (
        f'<a class="aul-skip" href="#aul-main">Skip to content</a>\n'
        f'<header class="aul-top" data-active="{active_key}">\n'
        f'  <a class="aul-brand" href="{B}team/" aria-label="AU Soccer League: My Team">{CREST_SVG}'
        f'<span class="aul-word">AU SOCCER <b>LEAGUE</b></span></a>\n'
        f'  <nav class="aul-groups" aria-label="Main">{"".join(top)}</nav>\n'
        f'  <div class="aul-tools">\n'
        f'    <button type="button" class="aul-install" hidden aria-label="Install app"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg><span>Install app</span></button>\n'
        f'    <button type="button" class="aul-bell" aria-label="Notifications" aria-expanded="false" aria-controls="aul-notes">{bell}'
        f'<span class="aul-badge" hidden>0</span></button>\n'
        f'    <a class="aul-acct" href="{B}team/">Sign in</a>\n'
        f'  </div>\n'
        f'</header>\n'
        f'<nav class="aul-tabbar" aria-label="App sections">{"".join(tabs)}</nav>\n'
        f'<span id="aul-main" tabindex="-1"></span>\n'
        f'<script src="{B}assets/app.js?v={APP_VERSION}"></script>'
    ) + NEWTAB_JS + DRAFTS_JS
