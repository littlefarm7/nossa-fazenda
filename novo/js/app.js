/* =====================================================================
 * Nossa Fazenda 2.0 💛 — planejador novo (engine própria em Canvas)
 * Inspirado no stardewplanner.com + nosso cantinho do casal:
 *  - barra lateral de categorias e painel de itens com sprites completos
 *  - estações do ano (mapa Padrão), zoom, grade, colisão, alcance de aspersores
 *  - salvos em 4 espaços, PNG, exportar/importar plano, zerar cache
 *  - multiplayer em tempo real (link + QR), presença, chat estilo Stardew
 *  - declaração de amor para Myrella (Momolada <3) a cada início
 * ===================================================================== */
(function () {
'use strict';

var T = 16, RES = 2;
var KEY_PROFILE = 'nf2.profile', KEY_DRAFT = 'nf2.draft', KEY_ROOMS = 'nf2.rooms', KEY_SLOTS = 'nf2.slots', KEY_PREFS = 'nf2.prefs', KEY_CLIENT = 'nf2.clientId';
var CAT = window.NF_CATALOG;
var LABELS = CAT.labels;

var LOVE = [
    'Myrella, meu amor, minha Momolada <3: você é o meu lugar favorito no mundo. Em qualquer estação, com qualquer clima, eu escolho você — hoje, amanhã e em todas as fazendas que a gente ainda vai viver. 💛',
    'Se a vida fosse um Stardew Valley, eu plantaria um campo inteiro de flores só pra ver você sorrir. Te amo, Myrella. 🌷',
    'Oie, Momolada <3! Passando só pra lembrar: você é amada, é especial e é a minha pessoa favorita no mundo inteiro. 💌',
    'Toda fazenda precisa de sol, água e carinho — e a minha sorte é que eu tenho você, Myrella. Meu coração é todinho seu, Momolada <3. 🌻',
    'Contigo até dia de chuva na fazenda fica bonito. Você é a minha pessoa favorita, Myrella. Te amo demais, Momolada <3. 💛',
    'Se eu pudesse escolher de novo, escolheria você mil vezes: Myrella, a dona do meu coração e das minhas melhores aventuras. 💛',
    'Nossa fazenda vai ficar linda, mas nada vai ser mais bonito do que a sua risada, Momolada <3. Te amo, Myrella. 🌻✨',
    'Myrella, você é o meu sol, a minha colheita favorita e o meu final feliz. Te amo, minha Momolada <3. 💛'
];
var EMOTES = [
    ['heart', '💛', 'coração'], ['happy', '😄', 'feliz'], ['laugh', '😂', 'riso'], ['sad', '😢', 'triste'],
    ['angry', '😠', 'raiva'], ['surprised', '😲', 'surpresa'], ['kiss', '😘', 'beijo'], ['wave', '👋', 'oi'],
    ['sunflower', '🌻', 'girassol'], ['sparkle', '✨', 'brilho'], ['idea', '💡', 'ideia'], ['music', '🎵', 'música'],
    ['sleep', '😴', 'sono'], ['question', '❓', 'dúvida'], ['yes', '✔️', 'sim'], ['no', '✖️', 'não']
];
var EMAP = {};
EMOTES.forEach(function (e) { EMAP[e[0]] = e; });
var CHAT_MAX = 60;
var SPRINKLER = {
    'sprinkler': [1, 'cross'], 'pressured-sprinkler': [1, 'square'],
    'q-sprinkler': [1, 'square'], 'q-pressured-sprinkler': [2, 'square'],
    'irid-sprinkler': [2, 'square'], 'irid-pressured-sprinkler': [3, 'square']
};

/* ------------------------------ utils ------------------------------ */
function $(id) { return document.getElementById(id); }
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function randId(n) { var c = 'abcdefghijkmnpqrstuvwxyz23456789', o = ''; for (var i = 0; i < (n || 10); i++) o += c.charAt(Math.floor(Math.random() * c.length)); return o; }
function readJSON(k, fb) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function clean(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : ''; }
function nowMs() { return Date.now(); }
function toast(msg, type) {
    var w = $('toasts'); if (!w) return;
    var el = document.createElement('div'); el.className = 'toast' + (type === 'love' ? ' love' : ''); el.textContent = msg; w.appendChild(el);
    while (w.children.length > 4) w.removeChild(w.firstChild);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260); }, 3600);
}
function burst(n, pool) {
    var box = $('heartburst'); if (!box) return;
    pool = pool || ['💛', '💖', '🌻', '💕', '✨'];
    for (var i = 0; i < n; i++) {
        var s = document.createElement('span'); s.textContent = pool[Math.floor(Math.random() * pool.length)];
        s.style.left = (6 + Math.random() * 88) + 'vw'; s.style.fontSize = (20 + Math.random() * 22) + 'px';
        s.style.animationDelay = (Math.random() * .45) + 's'; s.style.animationDuration = (2.3 + Math.random() * 1.1) + 's';
        box.appendChild(s);
        (function (node) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 3900); })(s);
    }
}
function assetBase() { return location.href.replace(/novo\/.*$/, ''); }
function tileUrl(id) { return assetBase() + 'img/tiles/' + id + '.png'; }
function bldEntry(id) { return data.buildings[id] || null; }
function bldUrl(id) { var e = bldEntry(id); var s = (e && e.sprite) || 'img/tiles/placeholder.png'; return assetBase() + s.replace(/^\.\//, ''); }
function itemKind(id) { return data.tiles.indexOf(id) !== -1 ? 'tile' : (data.buildings[id] ? 'object' : null); }
function itemUrl(id) { return itemKind(id) === 'tile' ? tileUrl(id) : bldUrl(id); }
function labelOf(id) { return LABELS[id] || String(id).replace(/-/g, ' '); }
function bgUrl(layout, season) {
    if (layout.name === 'regular') return assetBase() + 'img/layouts/seasons/standard-' + (season || 'spring') + '.jpg';
    return assetBase() + 'img/layouts/' + layout.backgroundImage;
}

/* --------------------------- 💛 declaração --------------------------- */
function initSplash() {
    var sp = $('loveSplash'); if (!sp) return;
    $('loveText').textContent = LOVE[Math.floor(Math.random() * LOVE.length)];
    var closed = false, timer = null;
    function close() {
        if (closed) return; closed = true; clearTimeout(timer);
        sp.classList.add('leaving'); burst(12, ['💛', '🌻', '💕', '✨']);
        setTimeout(function () { sp.style.display = 'none'; }, 540);
    }
    $('loveEnter').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) close(); });
    document.addEventListener('keydown', function (e) {
        if (closed) return; var tag = ((e.target && e.target.tagName) || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') close();
    }, true);
    timer = setTimeout(close, 11000);
}
function splashVisible() { var sp = $('loveSplash'); return !!(sp && sp.style.display !== 'none' && !sp.classList.contains('leaving')); }

/* --------------------------- modelos/estado --------------------------- */
function defOpts() { return { season: 'spring', grid: true, restriction: true, ranges: false }; }
function defDoc(layout) { return { layout: layout || 'regular', farm: { tiles: [], buildings: [] }, options: defOpts() }; }
function defMeta() { return { names: { me: '', love: '' }, note: '', chat: [] }; }
function sanitizeOptions(o) {
    var d = defOpts(); if (!o || typeof o !== 'object') return d;
    d.season = ['spring', 'summer', 'fall', 'winter'].indexOf(o.season) !== -1 ? o.season : 'spring';
    d.grid = o.grid === undefined ? true : !!o.grid;
    d.restriction = o.restriction === undefined ? true : !!o.restriction;
    d.ranges = !!o.ranges; return d;
}
function sanitizeFarm(farm) {
    var tiles = [], seen = {}, raw = farm && Array.isArray(farm.tiles) ? farm.tiles : [];
    for (var i = 0; i < raw.length && i < 40000; i++) {
        var t = raw[i]; if (!t || typeof t.type !== 'string' || data.tiles.indexOf(t.type) === -1) continue;
        var x = Number(t.x), y = Number(t.y); if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x > 4096 || y > 4096) continue;
        var k = x + ',' + y; if (seen[k]) continue; seen[k] = 1; tiles.push({ type: t.type, x: x, y: y });
    }
    var bs = [], ids = {}, rawB = farm && Array.isArray(farm.buildings) ? farm.buildings : [];
    for (var j = 0; j < rawB.length && j < 3000; j++) {
        var b = rawB[j]; if (!b || !data.buildings[b.type]) continue;
        var bx = Number(b.x), by = Number(b.y); if (!isFinite(bx) || !isFinite(by) || bx < 0 || by < 0 || bx > 4096 || by > 4096) continue;
        var id = (typeof b.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(b.id)) ? b.id : randId(12); while (ids[id]) id = randId(12); ids[id] = 1;
        var nb = { id: id, type: b.type, x: bx, y: by }; if (b.restriction === 'accessible') nb.restriction = 'accessible';
        bs.push(nb);
    }
    return { tiles: tiles, buildings: bs };
}
function sanitizeDoc(d) {
    var out = defDoc('regular'); if (!d || typeof d !== 'object') return out;
    out.layout = (typeof d.layout === 'string' && layouts[d.layout]) ? d.layout : 'regular';
    out.farm = sanitizeFarm(d.farm); out.options = sanitizeOptions(d.options); return out;
}
function sanitizeMeta(m) {
    var out = defMeta(); if (!m || typeof m !== 'object') return out;
    var n = (m.names && typeof m.names === 'object') ? m.names : {};
    out.names = { me: clean(n.me, 20).trim(), love: clean(n.love, 20).trim() };
    out.note = clean(m.note, 800);
    out.chat = [];
    if (Array.isArray(m.chat)) {
        for (var i = 0; i < m.chat.length && out.chat.length < CHAT_MAX; i++) {
            var c = m.chat[i]; if (!c || typeof c !== 'object') continue;
            var id = (typeof c.id === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(c.id)) ? c.id : randId(10);
            var from = clean(c.from, 20).trim() || 'Amor', ts = (typeof c.ts === 'number' && isFinite(c.ts) && c.ts > 0) ? c.ts : 0;
            if (typeof c.emote === 'string' && EMAP[c.emote]) out.chat.push({ id: id, from: from, emote: c.emote, ts: ts });
            else { var tx = clean(c.text, 240).trim(); if (tx) out.chat.push({ id: id, from: from, text: tx, ts: ts }); }
        }
        out.chat.sort(function (a, b) { return a.ts - b.ts; });
        if (out.chat.length > CHAT_MAX) out.chat = out.chat.slice(out.chat.length - CHAT_MAX);
    }
    return out;
}
function sanitizeStamps(raw) {
    var out = {}; if (!raw || typeof raw !== 'object') return out; var n = 0;
    Object.keys(raw).forEach(function (k) { if (++n > 60000 || typeof k !== 'string' || k.length > 90) return; var v = raw[k]; if (typeof v === 'string' && v.length <= 32) out[k] = v; });
    return out;
}
function sanitizeEnvelope(s) {
    if (!s || typeof s !== 'object' || typeof s.by !== 'string' || !s.by || !s.doc || typeof s.doc !== 'object' || !s.meta || typeof s.meta !== 'object') return null;
    return { v: 1, rev: typeof s.rev === 'number' && isFinite(s.rev) ? s.rev : 0, by: s.by.slice(0, 64), byName: clean(s.byName, 40), updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(), doc: sanitizeDoc(s.doc), meta: sanitizeMeta(s.meta), stamps: sanitizeStamps(s.stamps) };
}

/* ------------------------------ LWW ------------------------------ */
var hlc = 0, clientTag = '????', stamps = {}, lastFlat = {};
function nextStamp() { hlc = Math.max(Date.now(), hlc + 1); return hlc.toString(36) + '.' + clientTag; }
function makeStampAt(ms) { var t = (typeof ms === 'number' && isFinite(ms) && ms > 0) ? ms : Date.now(); hlc = Math.max(hlc, t); return hlc.toString(36) + '.' + clientTag; }
function observeStamp(v) { if (typeof v !== 'string' || !v) return; var n = parseInt(v.split('.')[0], 36); if (isFinite(n) && n > hlc) hlc = n; }
function stampCmp(a, b) {
    a = typeof a === 'string' ? a : ''; b = typeof b === 'string' ? b : '';
    if (a === b) return 0; if (!a) return -1; if (!b) return 1;
    var na = parseInt(a.split('.')[0], 36) || 0, nb = parseInt(b.split('.')[0], 36) || 0;
    if (na !== nb) return na - nb; return a < b ? -1 : 1;
}
function flattenState(d, m) {
    var f = {};
    d.farm.tiles.forEach(function (t) { f['t:' + t.x + ',' + t.y] = t.type; });
    d.farm.buildings.forEach(function (b) { f['b:' + b.id] = JSON.stringify([b.type, b.x, b.y, b.restriction || '']); });
    f['o:layout'] = d.layout; f['o:season'] = d.options.season;
    f['o:grid'] = d.options.grid ? '1' : '0'; f['o:restriction'] = d.options.restriction ? '1' : '0'; f['o:ranges'] = d.options.ranges ? '1' : '0';
    f['m:names.me'] = m.names.me || ''; f['m:names.love'] = m.names.love || ''; f['m:note'] = m.note || '';
    (m.chat || []).forEach(function (c) { f['c:' + c.id] = JSON.stringify([c.from || '', c.text || '', c.ts || 0, c.emote || '']); });
    return f;
}
function canon(f) { return Object.keys(f).sort().map(function (k) { return k + '\u0001' + f[k]; }).join('\u0002'); }
function buildFromFlat(flat) {
    var d = defDoc('regular'), tiles = [], blds = [], chat = [];
    Object.keys(flat).forEach(function (k) {
        if (k.indexOf('t:') === 0) {
            var c = k.slice(2).split(','), x = +c[0], y = +c[1];
            if (isFinite(x) && isFinite(y) && typeof flat[k] === 'string' && data.tiles.indexOf(flat[k]) !== -1) tiles.push({ type: flat[k], x: x, y: y });
        } else if (k.indexOf('b:') === 0) {
            try { var a = JSON.parse(flat[k]); var b = { id: k.slice(2), type: a[0], x: +a[1], y: +a[2] }; if (a[3] === 'accessible') b.restriction = 'accessible'; if (data.buildings[b.type] && isFinite(b.x) && isFinite(b.y)) blds.push(b); } catch (e) {}
        } else if (k.indexOf('c:') === 0) {
            try {
                var id = k.slice(2); if (!/^[a-zA-Z0-9_-]{1,24}$/.test(id)) return;
                var ca = JSON.parse(flat[k]), from = clean(ca[0], 20).trim() || 'Amor', ts = +ca[2] || 0;
                if (ca[3] && EMAP[ca[3]]) chat.push({ id: id, from: from, emote: ca[3], ts: ts });
                else { var tx = clean(ca[1], 240); if (tx.trim()) chat.push({ id: id, from: from, text: tx, ts: ts }); }
            } catch (e2) {}
        }
    });
    tiles.sort(function (a, b) { return a.y - b.y || a.x - b.x; }); chat.sort(function (a, b) { return a.ts - b.ts; });
    d.farm = { tiles: tiles, buildings: blds };
    d.layout = layouts[flat['o:layout']] ? flat['o:layout'] : 'regular';
    d.options = { season: ['spring', 'summer', 'fall', 'winter'].indexOf(flat['o:season']) !== -1 ? flat['o:season'] : 'spring', grid: flat['o:grid'] === '1', restriction: flat['o:restriction'] !== '0', ranges: flat['o:ranges'] === '1' };
    var m = defMeta();
    m.names = { me: clean(flat['m:names.me'] || '', 20), love: clean(flat['m:names.love'] || '', 20) };
    m.note = clean(flat['m:note'] || '', 800); m.chat = chat.slice(chat.length > CHAT_MAX ? chat.length - CHAT_MAX : 0);
    return { doc: sanitizeDoc(d), meta: sanitizeMeta(m) };
}
function lwwMerge(local, remote) {
    var ls = sanitizeStamps(local.stamps), rs = sanitizeStamps(remote.stamps);
    var fl = flattenState(local.doc, local.meta), fr = flattenState(remote.doc, remote.meta), keys = {};
    [fl, fr, ls, rs].forEach(function (o) { Object.keys(o).forEach(function (k) { keys[k] = 1; }); });
    var mf = {}, ms = {};
    Object.keys(keys).forEach(function (k) {
        var a = ls[k] || '', b = rs[k] || '', c = stampCmp(a, b), useL;
        if (c > 0) useL = true; else if (c < 0) useL = false;
        else { var hl = Object.prototype.hasOwnProperty.call(fl, k), hr = Object.prototype.hasOwnProperty.call(fr, k); useL = hl || !hr; }
        var src = useL ? fl : fr; if (Object.prototype.hasOwnProperty.call(src, k)) mf[k] = src[k];
        ms[k] = c >= 0 ? a : b; observeStamp(ms[k]);
    });
    var built = buildFromFlat(mf);
    return { doc: built.doc, meta: built.meta, stamps: ms, flat: mf };
}
function captureState() { return { doc: clone(doc), meta: clone(meta), stamps: clone(stamps) }; }
function refreshLocalChanges() {
    var flat = flattenState(doc, meta), stamped = false, k;
    for (k in flat) if (Object.prototype.hasOwnProperty.call(flat, k) && lastFlat[k] !== flat[k]) { stamps[k] = nextStamp(); stamped = true; }
    for (k in lastFlat) if (Object.prototype.hasOwnProperty.call(lastFlat, k) && !Object.prototype.hasOwnProperty.call(flat, k)) { stamps[k] = nextStamp(); stamped = true; }
    lastFlat = flat; return stamped;
}
function syncBaseline() { lastFlat = flattenState(doc, meta); }
function stampMissing(ms) { var flat = flattenState(doc, meta); Object.keys(flat).forEach(function (k) { if (!stamps[k]) stamps[k] = makeStampAt(ms); observeStamp(stamps[k]); }); }

/* ------------------------------ estado global ------------------------------ */
var profile = { me: '', love: '' }, prefs = { zoom: 1, sound: true }, clientId = '';
var doc = defDoc('regular'), meta = defMeta();
var undoStack = [], redoStack = [];
var boardW = 1280, boardH = 1040, cols = 80, rows = 65, curLayout = layouts.regular;
var restrictions = { accessible: new Set(), buildable: new Set(), tillable: new Set() }, restrLoading = null;
var tileIndex = new Map(), bldIndex = new Map();
var hover = null, tool = { mode: 'select', kind: null, id: null, cat: null }, selCat = null, moving = null, moveSnap = null, drag = null;
var IMG = {}, needRender = false;
var roomId = null, nfsync = null, syncStatus = 'closed', partner = null, roomSeeding = false, chatIgnoreNextRemote = false;
var innerW = 0, innerH = 0, canvas, ctx;
var saveTimer = null, cacheClearing = false, ready = false, welcomeMode = 'solo', welcomeRoomId = null, continueDraft = false;
var chatOpen = false, chatSeen = {}, chatPrimed = false, chatHideTimer = null, emoteTimer = null, audioCtx = null, chatEmotesOpen = false;
var lastQrUrl = '', lastToastAt = 0, recadoIdx = Math.floor(Math.random() * LOVE.length);

/* ------------------------------ imagens / render ------------------------------ */
function getImg(url) {
    if (!IMG[url]) {
        var im = new Image();
        im.onload = function () { requestRender(); };
        im.onerror = function () { IMG[url] = im; };
        im.src = url; IMG[url] = im;
    }
    return IMG[url];
}
function requestRender() {
    if (needRender) return; needRender = true;
    requestAnimationFrame(function () { needRender = false; render(); });
}
function indexFarm() {
    tileIndex = new Map(); bldIndex = new Map();
    doc.farm.tiles.forEach(function (t) { tileIndex.set(t.x + ',' + t.y, t); });
    doc.farm.buildings.forEach(function (b) { bldIndex.set(b.id, b); });
}
function applyLayoutMeta() {
    curLayout = layouts[doc.layout] || layouts.regular;
    boardW = Math.max(curLayout.width || 1280, 1280); boardH = Math.max(curLayout.height || 1040, 1040);
    cols = Math.floor(boardW / T); rows = Math.floor(boardH / T);
    if (canvas) { canvas.width = boardW * RES; canvas.height = boardH * RES; }
    loadRestrictions(curLayout.name);
    applyZoom(prefs.zoom);
}
function loadRestrictions(name) {
    restrictions = { accessible: new Set(), buildable: new Set(), tillable: new Set() };
    var base = assetBase() + 'js/data/layer-information/' + name;
    restrLoading = Promise.all([
        fetch(base + '_accessible.json').then(function (r) { return r.json(); }),
        fetch(base + '_buildable.json').then(function (r) { return r.json(); }),
        fetch(base + '_tillable.json').then(function (r) { return r.json(); })
    ]).then(function (arr) {
        if (curLayout.name !== name) return;
        var acc = arr[0]['accessible.impassable'].Tiles || [];
        var bld = (arr[1]['buildable.not-buildable'].Tiles || []).concat(acc);
        var til = (arr[2]['tillable.not-tillable'].Tiles || []).concat(arr[2]['tillable.occupied'].Tiles || [], acc);
        restrictions.accessible = new Set(acc); restrictions.buildable = new Set(bld); restrictions.tillable = new Set(til);
        requestRender();
    }).catch(function () { /* sem camadas: libera tudo */ });
}
function drawBuildingSprite(b, skipMoving) {
    if (skipMoving && moving && b.id === moving.id) return;
    var e = bldEntry(b.type); if (!e) return;
    var img = getImg(bldUrl(b.type)); if (!img.complete || !img.naturalWidth) return;
    var aw = e.artW || e.width, ah = e.artH || e.height, dx = e.artDx || 0, dy = e.artDy || 0;
    ctx.drawImage(img, b.x + dx, b.y + dy, aw, ah);
}
function drawMapBuilding(id, tx, ty) {
    var e = bldEntry(id); if (!e) return;
    var img = getImg(bldUrl(id)); if (!img.complete || !img.naturalWidth) return;
    ctx.drawImage(img, tx * T + (e.artDx || 0), ty * T + (e.artDy || 0), e.artW || e.width, e.artH || e.height);
}
function sortedBuildings() {
    return doc.farm.buildings.slice().sort(function (a, b) {
        var ea = bldEntry(a.type) || {}, eb = bldEntry(b.type) || {};
        var ay = a.y + (ea.height || 0), by = b.y + (eb.height || 0);
        return ay !== by ? ay - by : a.x - b.x;
    });
}
function tileBlocked(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return true;
    if (!doc.options.restriction) return false;
    return restrictions.accessible.has(tx + ', ' + ty);
}
function objectBlocked(type, x, y, restriction) {
    var e = bldEntry(type); if (!e) return true;
    var tx = x / T, ty = y / T, w = e.width / T, h = e.height / T;
    if (tx < 0 || ty < 0 || tx + w > cols || ty + h > rows) return true;
    if (!doc.options.restriction) return false;
    var set = restriction === 'accessible' ? restrictions.accessible : restrictions.buildable;
    for (var dy = 0; dy < h; dy++) for (var dx = 0; dx < w; dx++) if (set.has((tx + dx) + ', ' + (ty + dy))) return true;
    return false;
}
function restrictionOf(b) { return b.restriction === 'accessible' ? 'accessible' : 'buildable'; }

function render() {
    if (!ctx || !canvas) return;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.clearRect(0, 0, boardW, boardH);
    ctx.fillStyle = '#14100c'; ctx.fillRect(0, 0, boardW, boardH);
    var bg = getImg(bgUrl(curLayout, doc.options.season));
    if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, boardW, boardH);
    if (curLayout.house) drawMapBuilding('house', curLayout.house.x, curLayout.house.y);
    if (curLayout.greenhouse) drawMapBuilding('greenhouse-fixed', curLayout.greenhouse.x, curLayout.greenhouse.y);

    // tiles (só as visíveis, caso o mapa seja grande)
    doc.farm.tiles.forEach(function (t) {
        if (t.x >= boardW || t.y >= boardH) return;
        var im = getImg(tileUrl(t.type)); if (!im.complete || !im.naturalWidth) return;
        ctx.drawImage(im, t.x, t.y, T, T);
    });

    // construções/objetos por profundidade
    sortedBuildings().forEach(function (b) { drawBuildingSprite(b, true); });

    // efeito: alcance dos aspersores
    if (doc.options.ranges) {
        doc.farm.buildings.forEach(function (b) {
            var def = SPRINKLER[b.type]; if (!def) return;
            var r = def[0];
            for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
                if (dx === 0 && dy === 0) continue;
                if (def[1] === 'cross' && Math.abs(dx) + Math.abs(dy) !== 1) continue;
                var cx = b.x + dx * T, cy = b.y + dy * T;
                if (cx < 0 || cy < 0 || cx + T > boardW || cy + T > boardH) continue;
                ctx.fillStyle = 'rgba(84,170,255,.30)'; ctx.fillRect(cx, cy, T, T);
                ctx.strokeStyle = 'rgba(170,225,255,.55)'; ctx.lineWidth = 1; ctx.strokeRect(cx + .5, cy + .5, T - 1, T - 1);
            }
        });
    }

    // grade
    if (doc.options.grid) {
        ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.lineWidth = 1; ctx.beginPath();
        for (var gx = 0; gx <= boardW; gx += T) { ctx.moveTo(gx + .5, 0); ctx.lineTo(gx + .5, boardH); }
        for (var gy = 0; gy <= boardH; gy += T) { ctx.moveTo(0, gy + .5); ctx.lineTo(boardW, gy + .5); }
        ctx.stroke();
    }

    // pré-visualizações
    if (moving) {
        var me = bldEntry(moving.type), mx = snapX(), my = snapY();
        var bad = objectBlocked(moving.type, mx, my, restrictionOf(moving));
        var mim = getImg(bldUrl(moving.type));
        if (mim.complete && mim.naturalWidth) { ctx.globalAlpha = .72; ctx.drawImage(mim, mx + (me.artDx || 0), my + (me.artDy || 0), me.artW || me.width, me.artH || me.height); ctx.globalAlpha = 1; }
        outlineRect(mx, my, me.width, me.height, bad ? '#ff6b6b' : '#7ee081');
    } else if (hover && hover.inside) {
        if (tool.mode === 'tile' && tool.id) {
            if (drag && drag.rect) {
                drag.rect.cells.forEach(function (c) {
                    var im = getImg(tileUrl(tool.id));
                    if (im.complete && im.naturalWidth) { ctx.globalAlpha = .6; ctx.drawImage(im, c.x * T, c.y * T, T, T); ctx.globalAlpha = 1; }
                });
                outlineRect(drag.rect.x0 * T, drag.rect.y0 * T, (Math.abs(drag.rect.x1 - drag.rect.x0) + 1) * T, (Math.abs(drag.rect.y1 - drag.rect.y0) + 1) * T, drag.rect.bad ? '#ff6b6b' : '#7ee081');
            } else {
                var tx = hover.tx, ty = hover.ty, tb = tileBlocked(tx, ty);
                var tim = getImg(tileUrl(tool.id));
                if (tim.complete && tim.naturalWidth) { ctx.globalAlpha = .65; ctx.drawImage(tim, tx * T, ty * T, T, T); ctx.globalAlpha = 1; }
                outlineRect(tx * T, ty * T, T, T, tb ? '#ff6b6b' : '#7ee081');
            }
        } else if (tool.mode === 'object' && tool.id) {
            var oe = bldEntry(tool.id), ox = snapX(), oy = snapY();
            var ob = objectBlocked(tool.id, ox, oy, tool.restriction || 'buildable');
            var oim = getImg(bldUrl(tool.id));
            if (oim.complete && oim.naturalWidth) { ctx.globalAlpha = .7; ctx.drawImage(oim, ox + (oe.artDx || 0), oy + (oe.artDy || 0), oe.artW || oe.width, oe.artH || oe.height); ctx.globalAlpha = 1; }
            outlineRect(ox, oy, oe.width, oe.height, ob ? '#ff6b6b' : '#7ee081');
        } else if (tool.mode === 'eraser') {
            outlineRect(hover.tx * T, hover.ty * T, T, T, '#ff6b6b');
            var hb = objectAt(hover.px, hover.py);
            if (hb) { var he = bldEntry(hb.type); outlineRect(hb.x, hb.y, he.width, he.height, '#ff6b6b'); }
        } else if (tool.mode === 'select') {
            var sb = objectAt(hover.px, hover.py);
            if (sb) { var se = bldEntry(sb.type); outlineRect(sb.x, sb.y, se.width, se.height, '#ffd760'); }
        }
    }
}
function outlineRect(x, y, w, h, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([5, 3]); ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); ctx.setLineDash([]);
}
function objectAt(px, py) {
    var list = sortedBuildings();
    for (var i = list.length - 1; i >= 0; i--) {
        var b = list[i]; if (moving && b.id === moving.id) continue;
        var e = bldEntry(b.type); if (!e) continue;
        var ax = b.x + (e.artDx || 0), ay = b.y + (e.artDy || 0), aw = e.artW || e.width, ah = e.artH || e.height;
        if (px >= ax && px < ax + aw && py >= ay && py < ay + ah) return b;
    }
    return null;
}

/* ------------------------------ zoom ------------------------------ */
function applyZoom(z) {
    z = Math.max(0.5, Math.min(1.5, +z || 1)); prefs.zoom = z; savePrefs();
    var wrap = $('mapWrap'), cv = canvas; if (!wrap || !cv) return;
    wrap.style.width = Math.round(boardW * z) + 'px'; wrap.style.height = Math.round(boardH * z) + 'px';
    cv.style.width = Math.round(boardW * z) + 'px'; cv.style.height = Math.round(boardH * z) + 'px';
    var lbl = $('zoomLabel'); if (lbl) lbl.textContent = Math.round(z * 100) + '%';
    var rng = $('setZoom'); if (rng) { rng.value = Math.round(z * 100); $('setZoomVal').textContent = Math.round(z * 100) + '%'; }
}
function savePrefs() { writeJSON(KEY_PREFS, { zoom: prefs.zoom, sound: prefs.sound }); }

/* ------------------------------ ponteiro ------------------------------ */
function evPos(e) {
    var r = canvas.getBoundingClientRect();
    return { px: (e.clientX - r.left) * (boardW / r.width), py: (e.clientY - r.top) * (boardH / r.height), tx: Math.floor((e.clientX - r.left) * (boardW / r.width) / T), ty: Math.floor((e.clientY - r.top) * (boardH / r.height) / T) };
}
function snapX() { return hover ? Math.floor(hover.px / T) * T : 0; }
function snapY() { return hover ? Math.floor(hover.py / T) * T : 0; }

function onMove(e) {
    if (!ready) return;
    var p = evPos(e); p.inside = p.px >= 0 && p.py >= 0 && p.px < boardW && p.py < boardH;
    hover = p;
    if (moving) { requestRender(); return; }
    if (drag) {
        if (drag.type === 'paint') { paintLine(drag.lastTx, drag.lastTy, p.tx, p.ty); drag.lastTx = p.tx; drag.lastTy = p.ty; }
        else if (drag.type === 'rect') {
            drag.rect.x1 = p.tx; drag.rect.y1 = p.ty; drag.rect = computeRect(drag.rect.x0, drag.rect.y0, p.tx, p.ty);
        } else if (drag.type === 'erase') { eraseAt(p.tx, p.ty, p.px, p.py); }
    }
    requestRender();
}
function onDown(e) {
    if (!ready || !hover) return;
    var p = evPos(e); p.inside = true; hover = p;
    if (e.button === 2) { eraseAt(p.tx, p.ty, p.px, p.py); requestRender(); return; }
    if (e.button !== 0) return;
    if (moving) { placeMoving(); return; }
    if (tool.mode === 'select') {
        var b = objectAt(p.px, p.py);
        if (b) { moving = b; moveSnap = getDocSnap(); closePanel(); requestRender(); }
        return;
    }
    if (tool.mode === 'eraser') { drag = { type: 'erase', snap: getDocSnap(), changed: false }; eraseAt(p.tx, p.ty, p.px, p.py); return; }
    if (tool.mode === 'tile' && tool.id) {
        if (e.shiftKey) { drag = { type: 'rect', startX: p.tx, startY: p.ty, rect: computeRect(p.tx, p.ty, p.tx, p.ty) }; requestRender(); return; }
        if (tileBlocked(p.tx, p.ty)) { toast('Não dá pra pintar aí (lugar bloqueado). 🌱'); return; }
        pushUndo();
        drag = { type: 'paint', lastTx: p.tx, lastTy: p.ty };
        setTile(p.tx, p.ty, tool.id); commit();
        return;
    }
    if (tool.mode === 'object' && tool.id) {
        var x = snapX(), y = snapY(), r = tool.restriction || 'buildable';
        if (objectBlocked(tool.id, x, y, r)) { toast(tool.kind === 'object' ? 'Não dá pra construir aí. 🚧' : 'Lugar bloqueado.'); return; }
        pushUndo();
        var bld = { id: randId(12), type: tool.id, x: x, y: y }; if (r === 'accessible') bld.restriction = 'accessible';
        doc.farm.buildings.push(bld); bldIndex.set(bld.id, bld); commit();
    }
}
function onUp(e) {
    if (!drag) return;
    if (drag.type === 'rect' && drag.rect) {
        if (drag.rect.cells.length) { pushUndo(drag.snap); drag.rect.cells.forEach(function (c) { setTile(c.x, c.y, tool.id); }); commit(); }
    } else if (drag.changed) { pushUndo(drag.snap); undoStack[undoStack.length - 1] = drag.snap; commit(); }
    drag = null; requestRender();
}
function computeRect(x0, y0, x1, y1) {
    var ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1), cells = [], bad = false;
    for (var y = ay; y <= by; y++) for (var x = ax; x <= bx; x++) { if (tileBlocked(x, y)) { bad = true; continue; } cells.push({ x: x, y: y }); }
    return { x0: ax, y0: ay, x1: bx, y1: by, cells: cells, bad: bad };
}
function setTile(tx, ty, type) {
    if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return false;
    var k = tx + ',' + ty, cur = tileIndex.get(k), x = tx * T, y = ty * T;
    if (cur) { if (cur.type === type) return false; cur.type = type; return true; }
    var t = { type: type, x: x, y: y }; doc.farm.tiles.push(t); tileIndex.set(k, t); return true;
}
function paintLine(x0, y0, x1, y1) {
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy, changed = false;
    while (true) {
        if (!tileBlocked(x0, y0) && setTile(x0, y0, tool.id)) changed = true;
        if (x0 === x1 && y0 === y1) break;
        var e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sx; } if (e2 < dx) { err += dx; y0 += sy; }
    }
    if (changed) commit();
}
function eraseAt(tx, ty, px, py) {
    var changed = false;
    var b = px !== undefined ? objectAt(px, py) : null;
    if (b) { doc.farm.buildings = doc.farm.buildings.filter(function (x) { return x.id !== b.id; }); bldIndex.delete(b.id); changed = true; }
    var k = tx + ',' + ty, t = tileIndex.get(k);
    if (t) { doc.farm.tiles = doc.farm.tiles.filter(function (x) { return !(x.x === t.x && x.y === t.y); }); tileIndex.delete(k); changed = true; }
    if (changed) { if (drag) drag.changed = true; commit(); }
    return changed;
}
function placeMoving() {
    if (!moving || !hover) return;
    var x = snapX(), y = snapY(), r = restrictionOf(moving);
    if (objectBlocked(moving.type, x, y, r)) { toast('Não dá pra colocar aí. 🚧'); return; }
    pushUndo(moveSnap); moveSnap = null;
    moving.x = x; moving.y = y; moving = null;
    commit(); requestRender();
}
function cancelMoving() {
    if (!moving) return;
    moving = null; moveSnap = null; document.body.classList.remove('moving'); toast('Movimento cancelado.'); requestRender();
}
function deleteMoving() {
    if (!moving) return;
    pushUndo(moveSnap); var id = moving.id; moving = null; moveSnap = null;
    doc.farm.buildings = doc.farm.buildings.filter(function (b) { return b.id !== id; });
    commit(); requestRender();
}

/* ------------------------------ commits / undo ------------------------------ */
function getDocSnap() { return JSON.stringify(doc); }
function pushUndo(snap) { undoStack.push(snap || getDocSnap()); if (undoStack.length > 60) undoStack.shift(); redoStack = []; updateUndoBtns(); }
function updateUndoBtns() { $('btnUndo').disabled = !undoStack.length; $('btnRedo').disabled = !redoStack.length; }
function commit() {
    refreshLocalChanges(); scheduleSave(); updateUndoBtns(); requestRender();
    if (roomId && nfsync) nfsync.localChanged();
}
function restoreDoc(str) {
    doc = sanitizeDoc(JSON.parse(str)); indexFarm();
    if (curLayout.name !== doc.layout) applyLayoutMeta(); else requestRender();
    refreshLocalChanges(); scheduleSave(); updateUndoBtns();
    if (roomId && nfsync) nfsync.localChanged();
    syncSettingsUI();
}
function undo() { if (!undoStack.length || moving) return; redoStack.push(getDocSnap()); restoreDoc(undoStack.pop()); }
function redo() { if (!redoStack.length || moving) return; undoStack.push(getDocSnap()); restoreDoc(redoStack.pop()); }

/* ------------------------------ salvar ------------------------------ */
function setSavePill(s) { var p = $('savePill'); if (!p) return; p.textContent = s === 'saving' ? 'Salvando...' : 'Salvo ✓'; }
function scheduleSave() { setSavePill('saving'); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 380); }
function saveNow() {
    clearTimeout(saveTimer); saveTimer = null; if (cacheClearing) return;
    var st = { doc: clone(doc), meta: clone(meta), stamps: clone(stamps), ts: nowMs() };
    if (roomId) { var rooms = readJSON(KEY_ROOMS, {}) || {}; rooms[roomId] = st; var ids = Object.keys(rooms); if (ids.length > 12) { ids.sort(function (a, b) { return (rooms[a].ts || 0) - (rooms[b].ts || 0); }); ids.slice(0, ids.length - 12).forEach(function (k) { delete rooms[k]; }); } writeJSON(KEY_ROOMS, rooms); }
    else writeJSON(KEY_DRAFT, st);
    setSavePill('saved');
}

/* ------------------------------ interface: topo/categorias ------------------------------ */
function buildToolbar() {
    var tb = $('toolbar'); tb.innerHTML = '';
    var SHORT = { buildings: 'Construir', paths: 'Pisos', fences: 'Cercas', machines: 'Máquinas', sprinklers: 'Aspersor', crops: 'Cultivos', nature: 'Natureza' };
    CAT.categories.forEach(function (cat) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.dataset.cat = cat.id; b.title = cat.name;
        b.innerHTML = '<span>' + cat.icon + '</span><small>' + (SHORT[cat.id] || cat.name) + '</small>';
        b.addEventListener('click', function () { openCat(cat.id); });
        tb.appendChild(b);
    });
}
function openCat(catId) {
    var cat = CAT.categories.filter(function (c) { return c.id === catId; })[0]; if (!cat) return;
    if (selCat === catId && !$('itemPanel').hidden && !tool.id) { closePanel(); return; }
    selCat = catId;
    document.querySelectorAll('.tb').forEach(function (b) { b.classList.toggle('on', b.dataset.cat === catId); });
    $('ipTitle').textContent = cat.icon + ' ' + cat.name;
    var grid = $('ipGrid'); grid.innerHTML = '';
    cat.items.forEach(function (id) {
        var kind = itemKind(id); if (!kind) return;
        var restr = (kind === 'object' && (cat.id === 'buildings' || cat.id === 'crops')) ? 'buildable' : 'accessible';
        var el = document.createElement('button'); el.type = 'button'; el.className = 'ip-item'; el.title = labelOf(id); el.dataset.id = id;
        el.innerHTML = '<img alt="" loading="lazy" src="' + itemUrl(id) + '"><span>' + labelOf(id) + '</span>';
        el.addEventListener('click', function () { selectItem(cat, id, kind, restr); });
        grid.appendChild(el);
    });
    $('itemPanel').hidden = false;
    syncPanelTools();
}
function closePanel() { $('itemPanel').hidden = true; selCat = null; document.querySelectorAll('.tb').forEach(function (b) { b.classList.remove('on'); }); }
function selectItem(cat, id, kind, restr) {
    cancelMoving();
    tool = { mode: kind === 'tile' ? 'tile' : 'object', kind: kind, id: id, cat: cat.id, restriction: restr };
    document.querySelectorAll('.ip-item').forEach(function (el) { el.classList.toggle('on', el.dataset.id === id); });
    syncPanelTools();
    var stage = $('stage'); stage.classList.remove('tool-select', 'tool-erase'); stage.classList.add(kind === 'tile' ? 'tool-tile' : 'tool-object');
    $('ipHint').textContent = kind === 'tile' ? 'Clique ou arraste para pintar. Shift+arrastar = retângulo. Botão direito apaga.' : 'Clique no mapa para colocar. Continua ativo para colocar vários. Botão direito apaga.';
    requestRender();
}
function setMode(mode) {
    cancelMoving();
    tool = { mode: mode, kind: null, id: null, restriction: null };
    document.querySelectorAll('.ip-item').forEach(function (el) { el.classList.remove('on'); });
    syncPanelTools();
    var stage = $('stage'); stage.classList.remove('tool-tile', 'tool-object', 'tool-select', 'tool-erase');
    stage.classList.add('tool-' + mode);
    $('ipHint').textContent = mode === 'select' ? 'Clique numa construção para mover. Esc cancela; Delete apaga.' : 'Clique ou arraste para apagar (tiles e construções).';
    requestRender();
}
function syncPanelTools() {
    var sel = tool.mode === 'select', era = tool.mode === 'eraser';
    $('toolSelect').classList.toggle('on', sel); $('toolErase').classList.toggle('on', era);
    document.querySelectorAll('.ip-item').forEach(function (el) { if (tool.id && el.dataset.id === tool.id) el.classList.add('on'); });
}

/* ------------------------------ configurações ------------------------------ */
function fillFarmSelect() {
    var sel = $('setFarm'); if (sel.dataset.filled) return; sel.dataset.filled = '1';
    Object.keys(layouts).forEach(function (k) {
        if (!layouts[k]) return; var o = document.createElement('option'); o.value = k;
        var known = { regular: 'Fazenda Padrão', combat: 'Fazenda de Combate', fishing: 'Fazenda de Pesca', foraging: 'Fazenda de Coleta', mining: 'Fazenda de Mineração', ranching: 'Fazenda de Criação', beach: 'Fazenda na Praia', fourcorners: 'Quatro Cantos', ginger_island: 'Ilha Gengibre', greenhouse: 'Estufa', barn: 'Celeiro', 'barn-big': 'Celeiro grande', 'barn-deluxe': 'Celeiro de luxo', coop: 'Galinheiro', 'coop-big': 'Galinheiro grande', 'coop-deluxe': 'Galinheiro de luxo', shed: 'Barracão', 'shed-big': 'Barracão grande' };
        o.textContent = known[k] || (layouts[k].prettyName || k);
        sel.appendChild(o);
    });
}
function syncSettingsUI() {
    var sm = $('settingsModal'); if (!sm) return;
    fillFarmSelect();
    $('setFarm').value = doc.layout; $('setSeason').value = doc.options.season;
    $('setRanges').checked = !!doc.options.ranges; $('setGrid').checked = !!doc.options.grid;
    $('setCollision').checked = !!doc.options.restriction; $('setSound').checked = prefs.sound !== false;
    $('setZoom').value = Math.round(prefs.zoom * 100); $('setZoomVal').textContent = Math.round(prefs.zoom * 100) + '%';
}
function nudge() { refreshLocalChanges(); scheduleSave(); if (roomId && nfsync) nfsync.localChanged(); syncSettingsUI(); requestRender(); }
function openModal(id) { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }

/* ------------------------------ salvos ------------------------------ */
function readSlots() { var s = readJSON(KEY_SLOTS, {}); return s && typeof s === 'object' ? s : {}; }
function slotSummary(sl) {
    if (!sl || !sl.doc) return '';
    var d = new Date(sl.ts || Date.now()); function p(n) { return n < 10 ? '0' + n : '' + n; }
    var f = sl.doc.farm || { tiles: [], buildings: [] }, nm = (sl.meta && sl.meta.names) || {}, who = [nm.me, nm.love].filter(Boolean).join(' 💛 ');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' · ' + ((f.tiles || []).length + (f.buildings || []).length) + ' itens' + (who ? ' · ' + who : '');
}
function renderSlots() {
    var wrap = $('slots'); if (!wrap) return; wrap.innerHTML = '';
    var slots = readSlots();
    for (var i = 1; i <= 4; i++) {
        (function (idx) {
            var sl = slots[idx], has = !!(sl && sl.doc);
            var card = document.createElement('div'); card.className = 'slot' + (has ? '' : ' empty');
            card.innerHTML = '<div class="slot-head"><b>Espaço ' + idx + '</b><span class="slot-info">' + (has ? slotSummary(sl) : 'vazio') + '</span></div>';
            var act = document.createElement('div'); act.className = 'slot-actions';
            var bSave = document.createElement('button'); bSave.type = 'button'; bSave.className = 'btn primary small'; bSave.textContent = has ? 'Sobrescrever' : 'Salvar aqui'; bSave.onclick = function () { saveSlot(idx); };
            var bLoad = document.createElement('button'); bLoad.type = 'button'; bLoad.className = 'btn ghost small'; bLoad.textContent = 'Carregar'; bLoad.disabled = !has; bLoad.onclick = function () { loadSlot(idx, sl); };
            var bDel = document.createElement('button'); bDel.type = 'button'; bDel.className = 'btn ghost small'; bDel.textContent = 'Apagar'; bDel.disabled = !has; bDel.onclick = function () { deleteSlot(idx); };
            act.appendChild(bSave); act.appendChild(bLoad); act.appendChild(bDel); card.appendChild(act); wrap.appendChild(card);
        })(i);
    }
}
function saveSlot(idx) {
    var slots = readSlots();
    if (slots[idx] && slots[idx].doc && !confirm('O espaço ' + idx + ' já tem um plano salvo. Sobrescrever?')) return;
    slots[idx] = { ts: Date.now(), doc: clone(doc), meta: clone(meta), stamps: clone(stamps) };
    writeJSON(KEY_SLOTS, slots); renderSlots(); toast('Plano salvo no espaço ' + idx + '! 💾');
}
function loadSlot(idx, sl) {
    if (!sl || !sl.doc) return;
    if (!confirm('Carregar o plano do espaço ' + idx + '? O plano atual será substituído.' + (roomId ? '\n\nVocês estão em uma sala compartilhada: o plano carregado também vai para o aparelho do amor.' : ''))) return;
    var oldFlat = lastFlat, oldDoc = doc, oldMeta = meta, oldStamps = stamps;
    undoStack.push(getDocSnap()); if (undoStack.length > 60) undoStack.shift(); redoStack = [];
    doc = sanitizeDoc(sl.doc); meta = sanitizeMeta(sl.meta); stamps = sanitizeStamps(sl.stamps); stampMissing(sl.ts || nowMs());
    applyLayoutMeta(); indexFarm();
    lastFlat = oldFlat; doc = lastFlatToDocGuard(doc);
    // carimba como edição local tudo o que mudou em relação ao estado anterior
    lastFlat = flattenState(oldDoc, oldMeta);
    refreshLocalChanges();
    saveNow(); renderMetaUI(); syncSettingsUI(); updateUndoBtns(); requestRender(); closeModal('savesModal');
    if (roomId && nfsync) nfsync.localChanged();
    toast('Plano do espaço ' + idx + ' carregado! 💾');
}
function lastFlatToDocGuard(d) { return d; }

/* ------------------------------ exportar / importar ------------------------------ */
function dateStamp() { var d = new Date(); function p(n) { return n < 10 ? '0' + n : '' + n; } return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }
function exportPng() {
    var wasHover = hover; hover = null; render();
    canvas.toBlob(function (blob) {
        hover = wasHover; requestRender();
        if (!blob) { toast('Não conseguimos gerar a imagem agora. 😕'); return; }
        var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'nossa-fazenda-' + dateStamp() + '.png';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        toast('Imagem salva! 🖼️💛');
    }, 'image/png');
}
function exportJson() {
    var payload = { app: 'nossa-fazenda-2', version: 2, exportedAt: new Date().toISOString(), doc: doc, meta: meta, stamps: stamps };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'nossa-fazenda-backup-' + dateStamp() + '.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000); toast('Backup baixado! Guarde com carinho. 💾');
}
function importJsonFile(file) {
    if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
        try {
            var obj = JSON.parse(rd.result), d = null, m = null, st = null;
            if (obj && obj.doc) { d = sanitizeDoc(obj.doc); if (obj.meta) m = sanitizeMeta(obj.meta); if (obj.stamps) st = sanitizeStamps(obj.stamps); }
            else if (obj && (obj.tiles || obj.buildings)) d = sanitizeDoc({ layout: doc.layout, farm: obj, options: doc.options });
            if (!d) throw new Error('formato');
            pushUndo();
            var oldFlat = lastFlat;
            doc = d; if (m) meta = m; if (st) stamps = st;
            applyLayoutMeta(); indexFarm();
            lastFlat = oldFlat; refreshLocalChanges();
            saveNow(); renderMetaUI(); syncSettingsUI(); updateUndoBtns(); requestRender(); closeModal('savesModal');
            if (roomId && nfsync) nfsync.localChanged();
            toast('Backup importado! 🌻');
        } catch (e) { toast('Não consegui ler esse arquivo de backup. 😕'); }
    };
    rd.readAsText(file);
}

/* ------------------------------ zerar cache ------------------------------ */
function clearCache() {
    if (!confirm('Zerar o cache deste aparelho?\n\nIsso apaga deste navegador: rascunho local, planos salvos em cache, slots, nomes e preferências' + (roomId ? ', e sai da sala compartilhada atual' : '') + '.\n\nO plano da sala compartilhada NÃO é apagado. A página vai recarregar do zero.')) return;
    cacheClearing = true; clearTimeout(saveTimer);
    try { if (chatOpen) closeChat(); } catch (e) {}
    try { if (nfsync && roomId) nfsync.leave(false); } catch (e2) {}
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('nf2.') === 0) localStorage.removeItem(k); }); } catch (e3) {}
    try { sessionStorage.removeItem(KEY_CLIENT); } catch (e4) {}
    try { location.replace(location.href.split('?')[0].split('#')[0] + '?fresh=' + Date.now()); } catch (e5) { location.reload(); }
}

/* ------------------------------ multiplayer ------------------------------ */
function buildRoomUrl(id) { var u = new URL(location.href); u.hash = ''; u.search = '?p=' + encodeURIComponent(id); return u.toString(); }
function updateUrlRoom(id) { try { var u = new URL(location.href); if (id) u.searchParams.set('p', id); else u.searchParams.delete('p'); u.hash = ''; history.replaceState(null, '', u.toString()); } catch (e) {} }
function roomFromUrl() { try { var p = new URL(location.href).searchParams.get('p'); return p ? p.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48) : null; } catch (e) { return null; } }
function updateRoomUI() {
    var pill = $('roomPill'); pill.classList.remove('live', 'offline');
    if (!roomId) pill.textContent = '🌱 Plano solo';
    else if (syncStatus === 'live') { pill.textContent = '💛 Sala ao vivo'; pill.classList.add('live'); }
    else if (syncStatus === 'offline') { pill.textContent = '⚡ Sem conexão — reconectando...'; pill.classList.add('offline'); }
    else pill.textContent = '⏳ Conectando à sala...';
    var pp = $('partnerPill');
    if (roomId && partner && syncStatus === 'live') { pp.hidden = false; pp.textContent = '💛 ' + partner.name + ' está aqui'; pp.onclick = function () { sendLove('wave'); }; }
    else pp.hidden = true;
    updateShareUI();
}
function createSync() {
    if (!window.NFSync) return;
    nfsync = new window.NFSync({
        clientId: clientId, name: profile.me || '',
        getLocalState: function () { return captureState(); },
        sanitizeState: sanitizeEnvelope,
        getSeedState: function () { return roomSeeding ? captureState() : null; },
        onRemoteState: handleRemote,
        onStatus: function (st) { syncStatus = st; updateRoomUI(); },
        onPartner: function (p) { partner = p; updateRoomUI(); },
        onEvent: function (ev) {
            var who = ev.name || 'Amor';
            if (ev.type === 'wave') { toast('💛 ' + who + ' mandou um oi!', 'love'); burst(7); }
            else if (ev.type === 'kiss') { toast('💋 ' + who + ' mandou um beijinho!', 'love'); burst(9, ['💋', '💖', '💕']); }
            else if (ev.type === 'heart') { toast('🌷 ' + who + ' plantou um coração de flores!', 'love'); burst(8); }
        }
    });
}
function startRoom(id, seedCurrent) {
    id = String(id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48); if (!id || !nfsync) return;
    if (!profile.me) profile.me = 'Fazendeiro(a)';
    if (nfsync) nfsync.setName(profile.me);
    roomId = id; partner = null; lastQrUrl = ''; chatIgnoreNextRemote = false; updateUrlRoom(id);
    var cached = (readJSON(KEY_ROOMS, {}) || {})[id];
    if (cached && cached.doc) {
        doc = sanitizeDoc(cached.doc); meta = sanitizeMeta(cached.meta); stamps = sanitizeStamps(cached.stamps); stampMissing(cached.ts || nowMs());
        applyLayoutMeta(); indexFarm(); syncBaseline(); primeChat(meta.chat); renderMetaUI();
        roomSeeding = true; nfsync.join(id);
    } else if (seedCurrent) {
        refreshLocalChanges(); roomSeeding = true; nfsync.join(id); saveNow();
    } else {
        doc = defDoc('regular'); meta = defMeta(); meta.names.me = profile.me; stamps = {}; chatIgnoreNextRemote = true;
        applyLayoutMeta(); indexFarm(); syncBaseline(); renderMetaUI();
        roomSeeding = false; nfsync.join(id);
    }
    updateRoomUI(); syncSettingsUI(); requestRender();
}
function leaveRoom(silent) {
    if (!roomId) return;
    if (nfsync) nfsync.leave(false);
    roomId = null; partner = null; syncStatus = 'closed'; roomSeeding = false;
    updateUrlRoom(null); updateRoomUI(); saveNow();
    if (!silent) toast('Você saiu da sala. O plano continua salvo aqui. 💾');
}
function publishState(state) { if (nfsync && roomId && nfsync.isConnected()) nfsync.publishState(state); }
function handleRemote(remote) {
    refreshLocalChanges();
    var local = captureState(), merged = lwwMerge(local, remote);
    if (chatIgnoreNextRemote) { chatIgnoreNextRemote = false; primeChat(merged.meta.chat); }
    var lc = canon(flattenState(local.doc, local.meta)), rc = canon(flattenState(remote.doc, remote.meta)), mc = canon(merged.flat);
    var gained = mc !== lc, lacks = mc !== rc;
    if (!gained && !lacks) return;
    if (moving) cancelMoving();
    var prevLayout = doc.layout, prevSeason = doc.options.season;
    doc = merged.doc; meta = merged.meta; stamps = clone(merged.stamps);
    if (doc.layout !== prevLayout || doc.options.season !== prevSeason) applyLayoutMeta(); else requestRender();
    indexFarm(); syncBaseline(); saveNow(); renderMetaUI(); syncSettingsUI(); updateRoomUI(); updateUndoBtns();
    if (lacks) publishState({ doc: doc, meta: meta, stamps: stamps });
    if (gained) {
        var who = (remote.byName && remote.byName !== profile.me) ? remote.byName : 'Amor', ts = Date.now();
        if (lacks) { toast('💛 ' + who + ' estava editando junto — juntamos as mudanças de vocês!', 'love'); burst(8); lastToastAt = ts; }
        else if (ts - lastToastAt > 4500) { toast('💛 Plano atualizado por ' + who + '.', 'love'); lastToastAt = ts; }
    }
}
function configureRoom() {
    if (roomId || !nfsync) return;
    startRoom(window.NFSync.makeRoomId(), true);
    toast('Link criado! Mande para o amor 💌', 'love'); burst(10);
    setTimeout(updateShareUI, 60);
}
function copyText(text, ok) {
    function fb() { try { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var r = document.execCommand('copy'); document.body.removeChild(ta); toast(r ? ok : 'Selecione o link e copie. 🙈'); } catch (e) { toast('Selecione o link e copie. 🙈'); } }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(ok); }, fb); else fb();
}
function updateShareUI() {
    var empty = $('shareEmpty'), live = $('shareLive'); if (!empty) return;
    if (!roomId) { empty.hidden = false; live.hidden = true; return; }
    empty.hidden = true; live.hidden = false;
    var url = buildRoomUrl(roomId), inp = $('shareUrl'); if (inp.value !== url) inp.value = url;
    $('shareWa').href = 'https://wa.me/?text=' + encodeURIComponent('Bora planejar nossa fazenda no Stardew Valley, Momolada? 💛\n' + url);
    if (lastQrUrl !== url) {
        lastQrUrl = url;
        try { var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make(); $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true }); } catch (e) { $('qr').innerHTML = ''; }
    }
    var st = $('shareStatus'); st.classList.remove('live', 'offline');
    if (syncStatus === 'live') { st.classList.add('live'); st.textContent = partner ? ('Ao vivo — ' + partner.name + ' está por aqui agora 💛') : 'Ao vivo — abra o link no outro aparelho para editar junto 💛'; }
    else if (syncStatus === 'offline') { st.classList.add('offline'); st.textContent = 'Sem conexão com a sala. Suas mudanças ficam salvas e vão sozinhas quando voltar. 💾'; }
    else st.textContent = 'Conectando à sala...';
}
function sendLove(type) {
    if (!roomId) return;
    if (!nfsync || !nfsync.isConnected()) { toast('Ainda conectando à sala... ⏳'); return; }
    nfsync.sendEvent(type);
    if (type === 'wave') { toast(partner ? 'Você mandou um oi! 👋' : 'Oi enviado! Se o amor estiver com o plano aberto, ele recebe agora. 💌'); burst(4); }
    else { toast(partner ? 'Beijinho enviado! 💋' : 'Beijinho enviado! Se o amor estiver com o plano aberto, ele recebe agora. 💌'); burst(4, ['💋', '💖', '💕']); }
}

/* ------------------------------ 💬 chat ------------------------------ */
function chatMyName() { return profile.me || meta.names.me || 'Você'; }
function chatColor(name) {
    var mine = chatMyName(); if (name === mine) return '#ffd75e';
    var n = meta.names || {};
    if ((n.love && name === n.love && n.love !== mine) || (n.me && name === n.me && n.me !== mine)) return '#ff9fb2';
    var pal = ['#ff9fb2', '#8fd3ff', '#9be38f', '#ffb86b', '#d7a8ff', '#ffe066'], h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return pal[h % pal.length];
}
function primeChat(chat) { (chat || []).forEach(function (m) { if (m && m.id) chatSeen[m.id] = 1; }); }
function blip() {
    if (prefs.sound === false) return;
    try {
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        if (!audioCtx) audioCtx = new AC(); if (audioCtx.state === 'suspended') audioCtx.resume();
        var t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'square'; o.frequency.setValueAtTime(740, t); o.frequency.setValueAtTime(988, t + 0.055);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.04, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.16);
    } catch (e) {}
}
function showEmoteBubble(key, mine) {
    var el = $('emoteBubble'), e = EMAP[key]; if (!el || !e) return;
    el.textContent = e[1]; el.classList.remove('at-partner', 'at-me'); el.classList.add(mine ? 'at-me' : 'at-partner'); el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(emoteTimer); emoteTimer = setTimeout(function () { el.hidden = true; }, 2600);
}
function peekChat() {
    var log = $('chatLog'); if (!log) return; log.classList.add('show'); clearTimeout(chatHideTimer);
    if (!chatOpen) chatHideTimer = setTimeout(function () { if (!chatOpen) $('chatLog').classList.remove('show'); }, 9000);
}
function updateChatDot() { var d = $('chatDot'); if (d) d.hidden = chatOpen || !(meta.chat && meta.chat.length); }
function scrollChat() { var log = $('chatLog'); if (log) log.scrollTop = log.scrollHeight; }
function renderChat() {
    var log = $('chatLog'); if (!log) return;
    var prev = log.scrollTop, nearBottom = (log.scrollHeight - log.scrollTop - log.clientHeight) < 40, chat = meta.chat || [], unseen = false;
    chat.forEach(function (m) {
        if (chatSeen[m.id]) return; chatSeen[m.id] = 1; if (!chatPrimed) return;
        var mine = m.from === chatMyName(); unseen = true;
        if (m.emote) { showEmoteBubble(m.emote, mine); if (m.emote === 'heart') burst(6, ['💛', '💖']); else if (m.emote === 'kiss') burst(6, ['💋', '💖']); else if (m.emote === 'sunflower') burst(6, ['🌻', '✨']); }
        if (!mine) blip();
    });
    chatPrimed = true; log.innerHTML = '';
    if (!chat.length) { var em = document.createElement('div'); em.className = 'chat-line sys'; em.textContent = roomId ? 'Diga um oi para o amor! 💛  (/emote coração · /ajuda)' : 'Compartilhe o plano para conversar com o amor. 💌'; log.appendChild(em); }
    chat.forEach(function (m) {
        var line = document.createElement('div'); line.className = 'chat-line';
        var nm = document.createElement('span'); nm.className = 'nm'; nm.style.color = chatColor(m.from); nm.textContent = m.from; line.appendChild(nm); line.appendChild(document.createTextNode(': '));
        var bd = document.createElement('span'); if (m.emote) { bd.className = 'em'; bd.textContent = EMAP[m.emote] ? EMAP[m.emote][1] : '💬'; } else bd.textContent = m.text;
        line.appendChild(bd); log.appendChild(line);
    });
    if (unseen) { peekChat(); updateChatDot(); scrollChat(); } else if (nearBottom || chatOpen) scrollChat(); else log.scrollTop = prev;
}
function resolveEmote(w) {
    w = String(w || '').toLowerCase().trim(); var f = null;
    EMOTES.forEach(function (e) { if (e[0] === w || e[2] === w) f = e[0]; });
    if (!f && (w === 'amor' || w.indexOf('cora') === 0)) f = 'heart'; if (!f && w === 'beijinho') f = 'kiss'; if (!f && w === 'oi') f = 'wave';
    return f;
}
function pushChat(part) {
    var m = { id: randId(10), from: chatMyName(), ts: Date.now() }; if (part.emote) m.emote = part.emote; else m.text = part.text;
    meta.chat = (meta.chat || []).concat([m]); if (meta.chat.length > CHAT_MAX) meta.chat = meta.chat.slice(meta.chat.length - CHAT_MAX);
    chatSeen[m.id] = 1;
    if (m.emote) { showEmoteBubble(m.emote, true); if (m.emote === 'heart') burst(5, ['💛', '💖']); else if (m.emote === 'kiss') burst(5, ['💋', '💖']); else if (m.emote === 'sunflower') burst(5, ['🌻', '✨']); }
    refreshLocalChanges(); renderChat(); peekChat(); updateChatDot(); scheduleSave(); if (roomId && nfsync) nfsync.localChanged();
    if (!roomId && !window.__chatHint) { window.__chatHint = 1; toast('Dica: use Compartilhar para conversar com o amor em tempo real. 💌'); }
}
function sendChatText(raw) {
    var text = clean(raw, 240).replace(/\s+/g, ' ').trim(); if (!text) return; var low = text.toLowerCase();
    if (low === '/ajuda' || low === '/help') { toast('Chat: T abre, Enter envia, Esc fecha. /emote <coração|feliz|riso|beijo|girassol|...> manda um emoticon. /limpar limpa o chat.'); return; }
    if (low === '/limpar' || low === '/clear') { if (meta.chat && meta.chat.length) { meta.chat = []; hideEmotes(); refreshLocalChanges(); renderChat(); scheduleSave(); if (roomId && nfsync) nfsync.localChanged(); toast('Chat limpo. 🧹'); } return; }
    var em = text.match(/^\/emote\s+(.+)$/i);
    if (em) { var k = resolveEmote(em[1]); if (!k) { toast('Emote não encontrado. Tente: coração, feliz, riso, triste, raiva, surpresa, beijo, oi, girassol, ideia, música, sono…'); return; } pushChat({ emote: k }); return; }
    pushChat({ text: text });
}
function hideEmotes() { chatEmotesOpen = false; $('chatEmotes').hidden = true; }
function toggleEmotes() {
    var p = $('chatEmotes'); if (!p) return;
    if (chatEmotesOpen) { hideEmotes(); return; }
    p.innerHTML = '';
    EMOTES.forEach(function (e) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = e[1]; b.title = '/emote ' + e[2];
        b.onclick = function (ev) { ev.preventDefault(); pushChat({ emote: e[0] }); hideEmotes(); if (chatOpen) $('chatInput').focus(); };
        p.appendChild(b);
    });
    p.hidden = false; chatEmotesOpen = true;
}
function openChat() {
    if (splashVisible() || !$('welcome').hidden) return;
    chatOpen = true; $('chat').classList.add('open'); $('chatForm').hidden = false; $('chatLog').classList.add('show'); clearTimeout(chatHideTimer);
    renderChat(); scrollChat(); updateChatDot(); setTimeout(function () { try { $('chatInput').focus(); } catch (e) {} }, 30);
}
function closeChat() {
    if (!chatOpen) return; chatOpen = false; hideEmotes(); $('chat').classList.remove('open'); $('chatForm').hidden = true; try { $('chatInput').blur(); } catch (e) {}
    clearTimeout(chatHideTimer); chatHideTimer = setTimeout(function () { if (!chatOpen) $('chatLog').classList.remove('show'); }, 4500); updateChatDot();
}
function onChatKey(e) {
    var t = e.target || {}, tag = (t.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable, key = e.key || '';
    if (typing) { if (t.id === 'chatInput' && key === 'Escape') { e.preventDefault(); closeChat(); } return; }
    if (splashVisible() || !$('welcome').hidden) return;
    if (!$('settingsModal').hidden || !$('savesModal').hidden || !$('shareModal').hidden || $('notesDrawer').classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === 't' || key === 'T') { e.preventDefault(); if (chatOpen) closeChat(); else openChat(); return; }
    if (key === 'Enter' && !chatOpen) { e.preventDefault(); openChat(); return; }
    if ((key === 'PageUp' || key === 'PageDown') && (chatOpen || $('chatLog').classList.contains('show'))) { var log = $('chatLog'); e.preventDefault(); log.scrollTop += (key === 'PageUp' ? -1 : 1) * Math.max(44, log.clientHeight * 0.6); }
}

/* ------------------------------ nosso cantinho ------------------------------ */
function showRecado() { recadoIdx = (recadoIdx + 1) % LOVE.length; $('recadoText').textContent = '“' + LOVE[recadoIdx] + '”'; }
function renderMetaUI() {
    var n = meta.names || {};
    if (document.activeElement !== $('noteNameMe')) $('noteNameMe').value = n.me || '';
    if (document.activeElement !== $('noteNameLove')) $('noteNameLove').value = n.love || '';
    if (document.activeElement !== $('noteText')) $('noteText').value = meta.note || '';
    if (!$('recadoText').textContent) $('recadoText').textContent = '“' + LOVE[recadoIdx] + '”';
    var nm = [n.me, n.love].filter(Boolean).join(' 💛 ');
    document.title = nm ? nm + ' · Nossa Fazenda 2.0 💛' : 'Nossa Fazenda 2.0 💛 — Planejador de Stardew Valley';
    renderChat();
}
function metaChanged() { refreshLocalChanges(); renderMetaUI(); scheduleSave(); if (roomId && nfsync) nfsync.localChanged(); if (nfsync) nfsync.setName(profile.me || ''); }
function openNotes() { if (chatOpen) closeChat(); renderMetaUI(); $('notesDrawer').classList.add('open'); $('drawerBg').hidden = false; }
function closeNotes() { $('notesDrawer').classList.remove('open'); $('drawerBg').hidden = true; }

/* ------------------------------ welcome / boot ------------------------------ */
function showWelcome(mode) {
    welcomeMode = mode;
    $('wNameA').value = profile.me || ''; $('wNameB').value = profile.love || '';
    if (mode === 'room') { $('wLoveLabel').hidden = true; $('wRoomNote').hidden = false; $('welcomeGo').textContent = 'Entrar no nosso plano 💛'; $('wNameA').placeholder = 'Como o amor te chama?'; }
    else { $('wLoveLabel').hidden = false; $('wRoomNote').hidden = true; $('welcomeGo').textContent = 'Começar a planejar 💛'; $('wNameA').placeholder = 'ex.: Myrella'; $('wNameB').placeholder = 'ex.: Momolada <3'; }
    $('welcome').hidden = false; setTimeout(function () { try { $('wNameA').focus(); } catch (e) {} }, 60);
}
function welcomeGo() {
    var a = clean($('wNameA').value, 20).trim(), b = clean($('wNameB').value, 20).trim();
    if (welcomeMode === 'room') { profile.me = a || profile.me || 'Fazendeiro(a)'; writeJSON(KEY_PROFILE, profile); $('welcome').hidden = true; if (nfsync) nfsync.setName(profile.me); startRoom(welcomeRoomId, false); return; }
    profile.me = a; profile.love = b; writeJSON(KEY_PROFILE, profile); $('welcome').hidden = true;
    if (continueDraft) { meta.names = { me: a || meta.names.me || '', love: b || meta.names.love || '' }; continueDraft = false; metaChanged(); saveNow(); }
    else { meta = defMeta(); meta.names = { me: a, love: b }; doc = defDoc('regular'); stamps = {}; applyLayoutMeta(); indexFarm(); lastFlat = {}; refreshLocalChanges(); syncBaseline(); saveNow(); renderMetaUI(); syncSettingsUI(); requestRender(); }
}

function bind() {
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('mouseleave', function () { if (!drag) { hover = null; requestRender(); } });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // topos
    $('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
    $('btnShare').onclick = function () { updateShareUI(); openModal('shareModal'); };
    $('btnNotes').onclick = openNotes; $('btnSettings').onclick = function () { syncSettingsUI(); openModal('settingsModal'); };
    document.querySelectorAll('[data-close]').forEach(function (el) { el.addEventListener('click', function () { closeModal(el.getAttribute('data-close')); }); });
    // modais
    $('createRoom').onclick = configureRoom;
    $('copyLink').onclick = function () { if (roomId) { var u = buildRoomUrl(roomId); $('shareUrl').value = u; copyText(u, 'Link copiado! Agora é só mandar pro amor 💌'); } };
    $('leaveRoom').onclick = function () { leaveRoom(false); updateShareUI(); };
    $('waveBtn').onclick = function () { sendLove('wave'); }; $('kissBtn').onclick = function () { sendLove('kiss'); };
    $('zoomIn').onclick = function () { applyZoom(Math.round((prefs.zoom + 0.1) * 10) / 10); requestRender(); };
    $('zoomOut').onclick = function () { applyZoom(Math.round((prefs.zoom - 0.1) * 10) / 10); requestRender(); };
    // settings
    $('setFarm').onchange = function () { if (layouts[this.value] && layouts[this.value].name !== doc.layout) { pushUndo(); doc.layout = this.value; applyLayoutMeta(); indexFarm(); commit(); } };
    $('setSeason').onchange = function () { doc.options.season = this.value; nudge(); };
    $('setRanges').onchange = function () { doc.options.ranges = this.checked; nudge(); };
    $('setGrid').onchange = function () { doc.options.grid = this.checked; nudge(); };
    $('setCollision').onchange = function () { doc.options.restriction = this.checked; nudge(); };
    $('setSound').onchange = function () { prefs.sound = this.checked; savePrefs(); };
    $('setZoom').oninput = function () { applyZoom((+this.value || 100) / 100); $('setZoomVal').textContent = Math.round(prefs.zoom * 100) + '%'; requestRender(); };
    $('setReset').onclick = function () { doc.options = defOpts(); nudge(); applyZoom(1); prefs.sound = true; savePrefs(); syncSettingsUI(); requestRender(); toast('Configurações restauradas. ⚙️'); };
    // salvos
    $('savesPng').onclick = exportPng; $('savesJson').onclick = exportJson;
    $('savesImport').onclick = function () { closeModal('savesModal'); $('importFile').click(); };
    $('importFile').onchange = function () { if (this.files && this.files[0]) importJsonFile(this.files[0]); this.value = ''; };
    // cantinho
    $('notesClose').onclick = closeNotes; $('drawerBg').onclick = closeNotes;
    $('recadoNext').onclick = showRecado;
    $('noteNameMe').oninput = function () { meta.names.me = clean(this.value, 20); profile.me = meta.names.me; writeJSON(KEY_PROFILE, profile); metaChanged(); };
    $('noteNameLove').oninput = function () { meta.names.love = clean(this.value, 20); profile.love = meta.names.love; writeJSON(KEY_PROFILE, profile); metaChanged(); };
    $('noteText').oninput = function () { meta.note = clean(this.value, 800); metaChanged(); };
    $('clearCache').onclick = clearCache;
    // painel de itens
    $('ipClose').onclick = function () { closePanel(); setMode('select'); };
    $('toolSelect').onclick = function () { setMode('select'); };
    $('toolErase').onclick = function () { setMode('eraser'); };
    // chat
    $('btnChat').onclick = function () { if (chatOpen) closeChat(); else openChat(); };
    $('chatForm').onsubmit = function (e) { e.preventDefault(); var v = $('chatInput').value; $('chatInput').value = ''; sendChatText(v); };
    $('chatEmoteBtn').onclick = function (e) { e.preventDefault(); toggleEmotes(); };
    document.addEventListener('keydown', onChatKey);
    // welcome
    $('welcomeGo').onclick = welcomeGo;
    $('welcome').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); welcomeGo(); } });
    // teclado global
    window.addEventListener('keydown', function (e) {
        var t = e.target || {}, tag = (t.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (splashVisible() || !$('welcome').hidden) return;
        var k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
        if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
        if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
        if (k === 'escape') {
            if (chatOpen) { closeChat(); return; }
            if (!$('settingsModal').hidden) { closeModal('settingsModal'); return; }
            if (!$('savesModal').hidden) { closeModal('savesModal'); return; }
            if (!$('shareModal').hidden) { closeModal('shareModal'); return; }
            if ($('notesDrawer').classList.contains('open')) { closeNotes(); return; }
            if (moving) { cancelMoving(); return; }
            if (tool.mode !== 'select') { setMode('select'); return; }
            return;
        }
        if (k === 'e') { if (!chatOpen) setMode(tool.mode === 'eraser' ? 'select' : 'eraser'); return; }
        if (k === 'v') { if (!chatOpen) setMode('select'); return; }
        if ((k === 'delete' || k === 'backspace') && moving) { e.preventDefault(); deleteMoving(); return; }
        if ((k === '+' || k === '=') && !chatOpen) { applyZoom(Math.round((prefs.zoom + 0.1) * 10) / 10); requestRender(); }
        if ((k === '-' || k === '_') && !chatOpen) { applyZoom(Math.round((prefs.zoom - 0.1) * 10) / 10); requestRender(); }
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && nfsync && roomId && nfsync.isConnected()) nfsync.kickPresence(); });
    window.addEventListener('pagehide', function () { if (!cacheClearing) { try { saveNow(); } catch (e) {} } if (nfsync && roomId) { try { nfsync.leave(true); } catch (e) {} } });
}

function boot() {
    profile = readJSON(KEY_PROFILE, { me: '', love: '' }) || {}; profile.me = clean(profile.me, 20).trim(); profile.love = clean(profile.love, 20).trim();
    prefs = readJSON(KEY_PREFS, { zoom: 1, sound: true }) || { zoom: 1, sound: true }; prefs.zoom = Math.max(0.5, Math.min(1.5, +prefs.zoom || 1)); prefs.sound = prefs.sound !== false;
    try { clientId = sessionStorage.getItem(KEY_CLIENT) || ''; if (!/^[a-z0-9]{10,24}$/.test(clientId)) { clientId = window.NFSync ? window.NFSync.makeClientId() : randId(14); sessionStorage.setItem(KEY_CLIENT, clientId); } } catch (e) { clientId = randId(14); }
    clientTag = (clientId + 'zzzz').slice(0, 4);
    $('app').hidden = false;
    canvas = $('map'); ctx = canvas.getContext('2d');
    fillFarmSelect(); buildToolbar(); bind(); createSync();

    var rp = roomFromUrl();
    if (rp) {
        welcomeRoomId = rp;
        if (!profile.me) { doc = defDoc('regular'); meta = defMeta(); applyLayoutMeta(); indexFarm(); showWelcome('room'); }
        else startRoom(rp, false);
    } else {
        var draft = readJSON(KEY_DRAFT, null);
        if (draft && draft.doc) {
            doc = sanitizeDoc(draft.doc); meta = sanitizeMeta(draft.meta);
            if ((!meta.names.me && !meta.names.love) && (profile.me || profile.love)) meta.names = { me: profile.me, love: profile.love };
            stamps = sanitizeStamps(draft.stamps); stampMissing(draft.ts || nowMs()); applyLayoutMeta(); indexFarm(); syncBaseline(); renderMetaUI();
            if (!profile.me && !profile.love) { continueDraft = true; showWelcome('solo'); }
        } else {
            doc = defDoc('regular'); meta = defMeta(); meta.names = { me: profile.me, love: profile.love };
            stamps = {}; applyLayoutMeta(); indexFarm(); lastFlat = {}; refreshLocalChanges(); syncBaseline(); renderMetaUI();
            if (!profile.me && !profile.love) { continueDraft = false; showWelcome('solo'); }
        }
    }
    updateRoomUI(); syncSettingsUI(); updateUndoBtns(); setSavePill('saved'); updateChatDot(); requestRender();
    ready = true;
}

/* API de testes */
window.NFApp = {
    getDoc: function () { return clone(doc); }, getMeta: function () { return clone(meta); }, getStamps: function () { return clone(stamps); },
    getRoomId: function () { return roomId; }, getSyncStatus: function () { return syncStatus; }, getPartner: function () { return partner; },
    getPrefs: function () { return clone(prefs); }, getTool: function () { return clone(tool); },
    undo: undo, redo: redo, openSettings: function () { syncSettingsUI(); openModal('settingsModal'); }, openSaves: function () { renderSlots(); openModal('savesModal'); },
    openShare: function () { updateShareUI(); openModal('shareModal'); }, openChat: openChat, closeChat: closeChat, chat: { isOpen: function () { return chatOpen; }, send: sendChatText },
    clearCache: clearCache, applyZoom: applyZoom, setMode: setMode, createRoom: configureRoom, leaveRoom: leaveRoom,
    _lwwMerge: lwwMerge, _flatten: flattenState
};

initSplash();
try { boot(); } catch (err) { if (window.console) console.error('Falha ao iniciar Nossa Fazenda 2.0', err); $('app').hidden = false; }
})();
