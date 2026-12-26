/* =====================================================================
 * Nossa Fazenda 💛 — aplicação do planejador
 *
 * Baseado no Stardew Planner v2 (https://github.com/hpeinar/stardewplanner,
 * Henrik Peinar, licença Apache 2.0). Esta versão adiciona:
 *  - plano do casal com link compartilhado e edição em tempo real (MQTT + merge 3 vias)
 *  - desfazer/refazer, salvamento automático no aparelho
 *  - "Nosso cantinho": nomes, metas e recadinhos sincronizados
 *  - carimbo de coração de flores, exportar PNG / backup JSON
 *  - interface em português, sem anúncios e sem rastreadores
 * ===================================================================== */
(function ($, global) {
    'use strict';

    var KEY_PROFILE = 'nossaFazenda.v1.profile';
    var KEY_DRAFT = 'nossaFazenda.v1.draft';
    var KEY_ROOMS = 'nossaFazenda.v1.rooms';
    var KEY_CLIENT = 'nossaFazenda.v1.clientId';
    var KEY_SLOTS = 'nossaFazenda.v1.slots';
    var KEY_PREFS = 'nossaFazenda.v1.prefs';
    var MAX_UNDO = 60;
    var TILE = 16;

    // coração 9x8: '#' = flor
    var HEART_PATTERN = [
        '.##...##.',
        '####.####',
        '#########',
        '#########',
        '.#######.',
        '..#####..',
        '...###...',
        '....#....'
    ];

    var HIGHLIGHT_CLASSES = {
        sprinkler: '.highlight-sprinkler',
        scarecrow: '.highlight-scarecrow',
        hive: '.highlight-bee',
        junimo: '.highlight-junimo-hut'
    };

    var DEFAULT_GOALS = [
        'Terminar o Centro Comunitário',
        'Casar no jogo 💍',
        'Ter um celeiro cheio de bichinhos',
        'Juntar 1 milhão de gold'
    ];

    // 💛 Declarações de amor mostradas toda vez que o app inicia — para Myrella (Momolada <3)
    var LOVE_DECLARATIONS = [
        'Myrella, meu amor, minha Momolada <3: você é o meu lugar favorito no mundo. Em qualquer estação, com qualquer clima, eu escolho você — hoje, amanhã e em todas as fazendas que a gente ainda vai viver. 💛',
        'Se a vida fosse um Stardew Valley, eu plantaria um campo inteiro de flores só pra ver você sorrir. Te amo, Myrella. 🌷',
        'Oie, Momolada <3! Passando só pra lembrar: você é amada, é especial e é a minha pessoa favorita no mundo inteiro. 💌',
        'Toda fazenda precisa de sol, água e carinho — e a minha sorte é que eu tenho você, Myrella. Meu coração é todinho seu, Momolada <3. 🌻',
        'Contigo até dia de chuva na fazenda fica bonito. Você é a minha pessoa favorita, Myrella. Te amo demais, Momolada <3. 💛',
        'Se eu pudesse escolher de novo, escolheria você mil vezes: Myrella, a dona do meu coração e das minhas melhores aventuras. 💛',
        'Nossa fazenda vai ficar linda, mas nada vai ser mais bonito do que a sua risada, Momolada <3. Te amo, Myrella. 🌻✨',
        'Myrella, você é o meu sol, a minha colheita favorita e o meu final feliz. Te amo, minha Momolada <3. 💛'
    ];

    /* ------------------------------ estado ------------------------------ */
    var board = null;
    var applying = false;
    var lastDocSnapshot = null;   // JSON do último doc conhecido (detecta mudanças locais e alimenta o undo)
    var lastFlat = {};            // último estado "achatado" (doc + meta) para carimbar só o que mudou
    var stamps = {};              // carimbo LWW por chave (tiles, buildings, opções e meta)
    var hlcLast = 0;              // relógio lógico (ms, monotônico)
    var clientTag = '????';       // desempate determinístico entre aparelhos
    var undoStack = [];
    var redoStack = [];
    var meta = defaultMeta();
    var profile = { me: '', love: '' };
    var clientId = '';
    var roomId = null;
    var roomSeeding = false;
    var nfsync = null;
    var syncStatus = 'closed';
    var partner = null;
    var pendingRemote = null;
    var pendingRemoteInfo = null;
    var pendingRemoteTimer = null;
    var stamping = false;
    var saveTimer = null;
    var lastRemoteToastAt = 0;
    var lastQrUrl = '';
    var welcomeMode = 'solo';
    var welcomeRoomId = null;
    var continueDraft = false;
    var spriteNames = {};
    var initialized = false;

    /* ------------------------------ 💬 chat ------------------------------ */
    var CHAT_MAX = 60;
    var CHAT_EMOTES = [
        ['heart', '💛', 'coração'], ['happy', '😄', 'feliz'], ['laugh', '😂', 'riso'], ['sad', '😢', 'triste'],
        ['angry', '😠', 'raiva'], ['surprised', '😲', 'surpresa'], ['kiss', '😘', 'beijo'], ['wave', '👋', 'oi'],
        ['sunflower', '🌻', 'girassol'], ['sparkle', '✨', 'brilho'], ['idea', '💡', 'ideia'], ['music', '🎵', 'música'],
        ['sleep', '😴', 'sono'], ['question', '❓', 'dúvida'], ['yes', '✔️', 'sim'], ['no', '✖️', 'não']
    ];
    var EMOTE_MAP = {};
    CHAT_EMOTES.forEach(function (e) { EMOTE_MAP[e[0]] = e; });
    var chatOpen = false;
    var chatEmotesOpen = false;
    var chatSeenIds = {};
    var chatPrimed = false;
    var chatIgnoreNextRemote = false;
    var chatHideTimer = null;
    var emoteBubbleTimer = null;
    var chatAudioCtx = null;
    var chatOfflineHintShown = false;
    var cacheClearing = false;
    var prefs = { zoom: 1, chatSound: true };

    /* --------------------------- 💛 declaração de amor --------------------------- */
    // Aparece TODA VEZ que o aplicativo inicia (a cada carregamento da página).
    function initLoveSplash() {
        var splash = document.getElementById('nf-love-splash');
        if (!splash) return;
        var textEl = document.getElementById('nf-love-text');
        if (textEl) {
            textEl.textContent = LOVE_DECLARATIONS[Math.floor(Math.random() * LOVE_DECLARATIONS.length)];
        }
        splash.style.display = '';
        splash.classList.remove('is-leaving');
        var closed = false;
        var autoTimer = null;

        function close() {
            if (closed) return;
            closed = true;
            clearTimeout(autoTimer);
            splash.classList.add('is-leaving');
            if (typeof burstHearts === 'function') burstHearts(12, ['💛', '🌻', '💕', '✨']);
            setTimeout(function () { splash.style.display = 'none'; }, 540);
        }

        var btn = document.getElementById('nf-love-enter');
        if (btn) {
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                close();
            });
        }
        // clicar no fundo (fora do cartão) também fecha
        splash.addEventListener('click', function (e) {
            if (e.target === splash) close();
        });
        // Enter / Espaço / Esc fecham (menos enquanto digita em algum campo)
        document.addEventListener('keydown', function (e) {
            if (closed) return;
            var tag = ((e.target && e.target.tagName) || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'Escape') {
                close();
            }
        }, true);

        autoTimer = setTimeout(close, 11000);
    }

    /* ------------------------------ utils ------------------------------ */
    function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
    function randId(len) {
        var chars = 'abcdefghijkmnpqrstuvwxyz23456789';
        var out = '';
        for (var i = 0; i < (len || 10); i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
        return out;
    }
    function readJSON(key, fallback) {
        try {
            var raw = global.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    function writeJSON(key, value) {
        try { global.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }
    function isOn(sel) { return $(sel).hasClass('active'); }
    function cleanStr(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : ''; }
    function nowMs() { return Date.now(); }

    function toast(message, type) {
        var wrap = document.getElementById('nf-toasts');
        if (!wrap) return;
        var el = document.createElement('div');
        el.className = 'nf-toast' + (type === 'love' ? ' love' : '');
        el.textContent = message;
        wrap.appendChild(el);
        while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild);
        setTimeout(function () {
            el.classList.add('out');
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
        }, 3600);
    }

    function burstHearts(count, emojis) {
        var box = document.getElementById('nf-heartburst');
        if (!box) return;
        var pool = emojis || ['💛', '💖', '🌻', '💕', '✨'];
        for (var i = 0; i < count; i++) {
            var s = document.createElement('span');
            s.textContent = pool[Math.floor(Math.random() * pool.length)];
            s.style.left = (6 + Math.random() * 88) + 'vw';
            s.style.fontSize = (20 + Math.random() * 22) + 'px';
            s.style.animationDelay = (Math.random() * 0.45) + 's';
            s.style.animationDuration = (2.3 + Math.random() * 1.1) + 's';
            s.style.setProperty('--nf-rot', (Math.random() * 80 - 40) + 'deg');
            box.appendChild(s);
            (function (node) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 3900); })(s);
        }
    }

    /* ------------------------------ modelos ------------------------------ */
    function defaultOptions() {
        return {
            highlights: { sprinkler: false, scarecrow: false, hive: false, junimo: false },
            greenhouseFixed: false,
            coordinates: false,
            grid: true,
            overwriting: false,
            freemode: false,
            objectCount: false,
            tooltips: true,
            restriction: true,
            season: 'spring'
        };
    }
    function defaultDoc(layoutName) {
        return { layout: layoutName || 'regular', farm: { tiles: [], buildings: [] }, options: defaultOptions() };
    }
    function defaultMeta() {
        return {
            names: { me: '', love: '' },
            goals: DEFAULT_GOALS.map(function (text) { return { id: randId(8), text: text, done: false }; }),
            note: '',
            hearts: 0,
            chat: []
        };
    }

    function sanitizeOptions(o) {
        var out = defaultOptions();
        if (!o || typeof o !== 'object') return out;
        var h = o.highlights || {};
        out.highlights.sprinkler = !!h.sprinkler;
        out.highlights.scarecrow = !!h.scarecrow;
        out.highlights.hive = !!h.hive;
        out.highlights.junimo = !!h.junimo;
        out.greenhouseFixed = !!o.greenhouseFixed;
        out.coordinates = !!o.coordinates;
        out.grid = o.grid === undefined ? true : !!o.grid;
        out.overwriting = !!o.overwriting;
        out.freemode = !!o.freemode;
        out.objectCount = !!o.objectCount;
        out.tooltips = o.tooltips === undefined ? true : !!o.tooltips;
        out.restriction = o.restriction === undefined ? true : !!o.restriction;
        out.season = ['spring', 'summer', 'fall', 'winter'].indexOf(o.season) !== -1 ? o.season : 'spring';
        return out;
    }

    function normalizeFarm(farm) {
        var tiles = [];
        var seen = {};
        var rawTiles = farm && Array.isArray(farm.tiles) ? farm.tiles : [];
        for (var i = 0; i < rawTiles.length && i < 40000; i++) {
            var t = rawTiles[i];
            if (!t || typeof t.type !== 'string' || data.tiles.indexOf(t.type) === -1) continue;
            var x = Number(t.x), y = Number(t.y);
            if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x > 8192 || y > 8192) continue;
            var key = x + ',' + y;
            if (seen[key]) continue;
            seen[key] = true;
            tiles.push({ type: t.type, x: x, y: y });
        }
        tiles.sort(function (a, b) { return a.y - b.y || a.x - b.x; });

        var buildings = [];
        var rawBuildings = farm && Array.isArray(farm.buildings) ? farm.buildings : [];
        var usedIds = {};
        for (var j = 0; j < rawBuildings.length && j < 3000; j++) {
            var b = rawBuildings[j];
            if (!b || typeof b.type !== 'string' || !data.buildings[b.type]) continue;
            var bx = Number(b.x), by = Number(b.y);
            if (!isFinite(bx) || !isFinite(by) || bx < 0 || by < 0 || bx > 8192 || by > 8192) continue;
            if (!(bx > 0 || by > 0)) continue;
            var id = (typeof b.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(b.id)) ? b.id : randId(12);
            while (usedIds[id]) id = randId(12);
            usedIds[id] = true;
            var nb = { id: id, type: b.type, x: bx, y: by };
            if (b.restriction === 'accessible') nb.restriction = 'accessible';
            buildings.push(nb);
        }
        return { tiles: tiles, buildings: buildings };
    }

    function sanitizeDoc(doc) {
        var out = defaultDoc('regular');
        if (!doc || typeof doc !== 'object') return out;
        out.layout = (typeof doc.layout === 'string' && layouts[doc.layout]) ? doc.layout : 'regular';
        out.farm = normalizeFarm(doc.farm);
        out.options = sanitizeOptions(doc.options);
        return out;
    }

    function sanitizeMeta(m) {
        var out = defaultMeta();
        out.goals = [];
        if (!m || typeof m !== 'object') return out;
        var names = (m.names && typeof m.names === 'object') ? m.names : {};
        out.names = { me: cleanStr(names.me, 20).trim(), love: cleanStr(names.love, 20).trim() };
        if (Array.isArray(m.goals)) {
            for (var i = 0; i < m.goals.length && out.goals.length < 60; i++) {
                var g = m.goals[i];
                if (!g || typeof g.text !== 'string') continue;
                var text = cleanStr(g.text, 90).trim();
                if (!text) continue;
                var id = (typeof g.id === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(g.id)) ? g.id : randId(8);
                out.goals.push({ id: id, text: text, done: !!g.done });
            }
        }
        out.note = cleanStr(m.note, 1200);
        out.hearts = (typeof m.hearts === 'number' && isFinite(m.hearts) && m.hearts >= 0) ? Math.min(Math.floor(m.hearts), 999999) : 0;
        out.chat = [];
        if (Array.isArray(m.chat)) {
            for (var ci = 0; ci < m.chat.length && out.chat.length < CHAT_MAX; ci++) {
                var cm = m.chat[ci];
                if (!cm || typeof cm !== 'object') continue;
                var cid = (typeof cm.id === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(cm.id)) ? cm.id : randId(10);
                var cfrom = cleanStr(cm.from, 20).trim() || 'Amor';
                var cts = (typeof cm.ts === 'number' && isFinite(cm.ts) && cm.ts > 0) ? cm.ts : 0;
                if (typeof cm.emote === 'string' && EMOTE_MAP[cm.emote]) {
                    out.chat.push({ id: cid, from: cfrom, emote: cm.emote, ts: cts });
                } else {
                    var ctext = cleanStr(cm.text, 240).trim();
                    if (!ctext) continue;
                    out.chat.push({ id: cid, from: cfrom, text: ctext, ts: cts });
                }
            }
            out.chat.sort(function (a, b) { return a.ts - b.ts; });
            if (out.chat.length > CHAT_MAX) out.chat = out.chat.slice(out.chat.length - CHAT_MAX);
        }
        return out;
    }

    /** valida e limpa um envelope vindo da rede; devolve null se inválido */
    function sanitizeEnvelope(s) {
        if (!s || typeof s !== 'object') return null;
        if (typeof s.by !== 'string' || !s.by) return null;
        if (!s.doc || typeof s.doc !== 'object' || !s.meta || typeof s.meta !== 'object') return null;
        return {
            v: 1,
            rev: typeof s.rev === 'number' && isFinite(s.rev) ? s.rev : 0,
            by: s.by.slice(0, 64),
            byName: cleanStr(s.byName, 40),
            updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
            doc: sanitizeDoc(s.doc),
            meta: sanitizeMeta(s.meta),
            stamps: sanitizeStamps(s.stamps)
        };
    }

    /* --------------------------- estado local --------------------------- */
    function captureDoc() {
        var farm = normalizeFarm(board.exportData());
        return {
            layout: board.layout.name,
            farm: farm,
            options: {
                highlights: {
                    sprinkler: isOn(HIGHLIGHT_CLASSES.sprinkler),
                    scarecrow: isOn(HIGHLIGHT_CLASSES.scarecrow),
                    hive: isOn(HIGHLIGHT_CLASSES.hive),
                    junimo: isOn(HIGHLIGHT_CLASSES.junimo)
                },
                greenhouseFixed: !!(board.greenhouse && board.greenhouse.type === 'greenhouse-fixed'),
                coordinates: isOn('.coordinates'),
                grid: isOn('.hide-stuff'),
                overwriting: !!board.brush.overwriting,
                freemode: !!board.brush.freemode,
                objectCount: isOn('.count-switch'),
                tooltips: isOn('.tooltip-switch'),
                restriction: !!board.restrictionCheck,
                season: ['spring', 'summer', 'fall', 'winter'].indexOf(board.currentSeason) !== -1 ? board.currentSeason : 'spring'
            }
        };
    }

    function captureState() {
        return { doc: captureDoc(), meta: clone(meta), stamps: clone(stamps) };
    }

    /* ------------------- estado LWW (união sem conflitos) ------------------- */
    // Cada item (célula de tile, construção, opção e campo das metas) tem um carimbo
    // de tempo próprio. O merge escolhe, por chave, o valor com o carimbo mais novo.
    // É comutativo, associativo e idempotente: os dois aparelhos sempre convergem e
    // edições simultâneas em lugares diferentes não se apagam.
    var OPTION_KEYS = ['highlights.sprinkler', 'highlights.scarecrow', 'highlights.hive', 'highlights.junimo',
        'greenhouseFixed', 'coordinates', 'grid', 'overwriting', 'freemode', 'objectCount', 'tooltips', 'restriction'];

    function nextStamp() {
        hlcLast = Math.max(Date.now(), hlcLast + 1);
        return hlcLast.toString(36) + '.' + clientTag;
    }
    function makeStampAt(ms) {
        var t = (typeof ms === 'number' && isFinite(ms) && ms > 0) ? ms : Date.now();
        hlcLast = Math.max(hlcLast, t);
        return hlcLast.toString(36) + '.' + clientTag;
    }
    function observeStamp(v) {
        if (typeof v !== 'string' || !v) return;
        var n = parseInt(v.split('.')[0], 36);
        if (isFinite(n) && n > hlcLast) hlcLast = n;
    }
    function stampCmp(a, b) {
        a = (typeof a === 'string') ? a : '';
        b = (typeof b === 'string') ? b : '';
        if (a === b) return 0;
        if (!a) return -1;
        if (!b) return 1;
        var na = parseInt(a.split('.')[0], 36) || 0, nb = parseInt(b.split('.')[0], 36) || 0;
        if (na !== nb) return na - nb;
        return a < b ? -1 : 1;
    }
    function sanitizeStamps(raw) {
        var out = {};
        if (!raw || typeof raw !== 'object') return out;
        var n = 0;
        Object.keys(raw).forEach(function (k) {
            if (++n > 60000) return;
            if (typeof k !== 'string' || k.length > 90) return;
            var v = raw[k];
            if (typeof v !== 'string' || v.length > 32) return;
            out[k] = v;
        });
        return out;
    }

    function flattenState(doc, m) {
        var flat = {};
        var farm = (doc && doc.farm) || { tiles: [], buildings: [] };
        (farm.tiles || []).forEach(function (t) { flat['t:' + t.x + ',' + t.y] = t.type; });
        (farm.buildings || []).forEach(function (b) {
            flat['b:' + b.id] = JSON.stringify([b.type, b.x, b.y, b.restriction || '']);
        });
        flat['o:layout'] = (doc && doc.layout) || 'regular';
        var opts = (doc && doc.options) || defaultOptions();
        flat['o:season'] = ['spring', 'summer', 'fall', 'winter'].indexOf(opts.season) !== -1 ? opts.season : 'spring';
        OPTION_KEYS.forEach(function (k) {
            var v;
            if (k.indexOf('.') !== -1) { var p = k.split('.'); v = opts[p[0]] ? opts[p[0]][p[1]] : false; }
            else v = opts[k];
            flat['o:' + k] = v ? '1' : '0';
        });
        var mm = m || {};
        flat['m:names.me'] = (mm.names && mm.names.me) || '';
        flat['m:names.love'] = (mm.names && mm.names.love) || '';
        flat['m:goals'] = JSON.stringify((mm.goals || []).map(function (g) { return [g.text, g.done ? 1 : 0]; }));
        flat['m:note'] = mm.note || '';
        flat['m:hearts'] = String(mm.hearts || 0);
        (mm.chat || []).forEach(function (c) {
            if (!c || !c.id) return;
            flat['c:' + c.id] = JSON.stringify([c.from || '', c.text || '', c.ts || 0, c.emote || '']);
        });
        return flat;
    }

    function canonicalFlat(flat) {
        return Object.keys(flat).sort().map(function (k) { return k + '\u0001' + flat[k]; }).join('\u0002');
    }

    function buildFromFlat(flat) {
        var doc = defaultDoc('regular');
        var tiles = [], buildings = [], chatArr = [];
        Object.keys(flat).forEach(function (k) {
            if (k.indexOf('t:') === 0) {
                var c = k.slice(2).split(',');
                var x = +c[0], y = +c[1];
                if (isFinite(x) && isFinite(y) && typeof flat[k] === 'string' && data.tiles.indexOf(flat[k]) !== -1) tiles.push({ type: flat[k], x: x, y: y });
            } else if (k.indexOf('b:') === 0) {
                try {
                    var arr = JSON.parse(flat[k]);
                    var b = { id: k.slice(2), type: arr[0], x: +arr[1], y: +arr[2] };
                    if (arr[3] === 'accessible') b.restriction = 'accessible';
                    if (data.buildings && data.buildings[b.type] && isFinite(b.x) && isFinite(b.y)) buildings.push(b);
                } catch (e) { /* ignore */ }
            } else if (k.indexOf('c:') === 0) {
                // mensagem do chat (LWW por id)
                try {
                    var cid = k.slice(2);
                    if (!/^[a-zA-Z0-9_-]{1,24}$/.test(cid)) { return; }
                    var ca = JSON.parse(flat[k]);
                    var cfrom = cleanStr(ca[0], 20).trim() || 'Amor';
                    var cts = +ca[2] || 0;
                    if (ca[3] && EMOTE_MAP[ca[3]]) {
                        chatArr.push({ id: cid, from: cfrom, emote: ca[3], ts: cts });
                    } else {
                        var ctext = cleanStr(ca[1], 240);
                        if (ctext.trim()) chatArr.push({ id: cid, from: cfrom, text: ctext, ts: cts });
                    }
                } catch (e2) { /* ignore */ }
            }
        });
        chatArr.sort(function (a, b) { return a.ts - b.ts; });
        tiles.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
        doc.farm = { tiles: tiles, buildings: buildings };
        doc.layout = layouts[flat['o:layout']] ? flat['o:layout'] : 'regular';
        OPTION_KEYS.forEach(function (k) {
            var v = flat['o:' + k] === '1';
            if (k.indexOf('.') !== -1) { var p = k.split('.'); doc.options[p[0]][p[1]] = v; }
            else doc.options[k] = v;
        });
        doc.options.season = ['spring', 'summer', 'fall', 'winter'].indexOf(flat['o:season']) !== -1 ? flat['o:season'] : 'spring';
        var m = defaultMeta();
        m.names = { me: cleanStr(flat['m:names.me'] || '', 20), love: cleanStr(flat['m:names.love'] || '', 20) };
        m.goals = [];
        try {
            var goals = JSON.parse(flat['m:goals'] || '[]');
            if (Array.isArray(goals)) {
                goals.slice(0, 60).forEach(function (g) {
                    if (Array.isArray(g) && typeof g[0] === 'string' && g[0].trim()) {
                        m.goals.push({ id: randId(8), text: cleanStr(g[0], 90).trim(), done: !!g[1] });
                    }
                });
            }
        } catch (e) { m.goals = []; }
        m.note = cleanStr(flat['m:note'] || '', 1200);
        var h = parseInt(flat['m:hearts'] || '0', 10);
        m.hearts = (isFinite(h) && h >= 0) ? Math.min(h, 999999) : 0;
        m.chat = chatArr.slice(chatArr.length > CHAT_MAX ? chatArr.length - CHAT_MAX : 0);
        m = sanitizeMeta(m);
        return { doc: sanitizeDoc(doc), meta: m };
    }

    /** união LWW de dois estados {doc, meta, stamps} */
    function lwwMerge(local, remote) {
        var ls = sanitizeStamps(local.stamps), rs = sanitizeStamps(remote.stamps);
        var flatL = flattenState(local.doc, local.meta), flatR = flattenState(remote.doc, remote.meta);
        var keys = {};
        [flatL, flatR, ls, rs].forEach(function (o) { Object.keys(o).forEach(function (k) { keys[k] = 1; }); });
        var mergedFlat = {}, mergedStamps = {};
        Object.keys(keys).forEach(function (k) {
            var lsv = ls[k] || '', rsv = rs[k] || '';
            var cmp = stampCmp(lsv, rsv);
            var useLocal;
            if (cmp > 0) useLocal = true;
            else if (cmp < 0) useLocal = false;
            else {
                var hasL = Object.prototype.hasOwnProperty.call(flatL, k);
                var hasR = Object.prototype.hasOwnProperty.call(flatR, k);
                useLocal = hasL || !hasR;
            }
            var src = useLocal ? flatL : flatR;
            if (Object.prototype.hasOwnProperty.call(src, k)) mergedFlat[k] = src[k];
            mergedStamps[k] = cmp >= 0 ? lsv : rsv;
            observeStamp(mergedStamps[k]);
        });
        var built = buildFromFlat(mergedFlat);
        return { doc: built.doc, meta: built.meta, stamps: mergedStamps, flat: mergedFlat };
    }

    /** detecta o que mudou localmente e carimba (tiles, construções, opções e meta) */
    function refreshLocalChanges() {
        if (!board) return { docChanged: false, stamped: false, docSnap: null };
        var doc = captureDoc();
        var docSnap = JSON.stringify(doc);
        var flat = flattenState(doc, meta);
        var stamped = false, k;
        for (k in flat) {
            if (Object.prototype.hasOwnProperty.call(flat, k) && lastFlat[k] !== flat[k]) {
                stamps[k] = nextStamp();
                stamped = true;
            }
        }
        for (k in lastFlat) {
            if (Object.prototype.hasOwnProperty.call(lastFlat, k) && !Object.prototype.hasOwnProperty.call(flat, k)) {
                stamps[k] = nextStamp(); // lápide: item removido localmente
                stamped = true;
            }
        }
        lastFlat = flat;
        return { docChanged: docSnap !== lastDocSnapshot, stamped: stamped, docSnap: docSnap };
    }

    /** redefine as linhas de base depois de aplicar um estado (local ou remoto) */
    function syncBaseline() {
        lastDocSnapshot = board ? JSON.stringify(captureDoc()) : null;
        lastFlat = board ? flattenState(captureDoc(), meta) : {};
    }

    /** garante carimbo para todo item atual (usado ao carregar estados antigos/sem carimbo) */
    function stampMissing(fallbackMs) {
        var flat = flattenState(captureDoc(), meta);
        var changed = false;
        Object.keys(flat).forEach(function (k) {
            if (!stamps[k]) { stamps[k] = makeStampAt(fallbackMs); changed = true; }
            observeStamp(stamps[k]);
        });
        return changed;
    }

    /* -------------------------- aplicar no board -------------------------- */
    function showLayoutAlert(layout) {
        var $note = $('#nf-mod-note');
        if (!layout) { $note.hide(); return; }
        if (!layout.official) {
            $note.find('.layout-author').text(layout.author || 'alguém da comunidade');
            $note.find('.layout-name').text(layout.prettyName || layout.name);
            $note.find('.layout-url').attr('href', layout.url || '#');
            $note.show();
        } else {
            $note.hide();
        }
    }

    function switchLayout(layoutName, farmData) {
        var layout = layouts[layoutName] || layouts.regular;
        if (board) {
            try {
                board.destroy();
                board.R.clear();
                board.R.undrag();
                board.R.unmousemove();
                board.R.unmouseup();
            } catch (e) { /* ignore */ }
        }
        $('#editor').html('');
        var w = Math.max(layout.width || 1280, 1280);
        var h = Math.max(layout.height || 1040, 1040);
        board = new Board('#editor', layout.width, layout.height);
        global.board = board;
        $('#nf-editor').css({ width: w + 'px', height: h + 'px' });
        $('#editor').attr({ width: w, height: h }).css({ width: w + 'px', height: h + 'px' });
        board.loadLayout(layout);
        if (farmData) board.importData(farmData);
        renderCount();
        applyZoom(prefs.zoom || 1);
    }

    function setToggle($el, on) {
        $el.toggleClass('active', !!on);
        var $i = $el.find('i').first();
        if ($i.length) $i.attr('class', on ? 'fa fa-check' : 'fa fa-remove');
    }

    function applyHighlightState(type, on) {
        var $el = $(HIGHLIGHT_CLASSES[type]);
        setToggle($el, on);
        if (on) board.showHighlights(type); else board.hideHighlights(type);
    }

    function applyOptions(opts) {
        opts = sanitizeOptions(opts);
        Object.keys(HIGHLIGHT_CLASSES).forEach(function (type) {
            var on = !!opts.highlights[type];
            setToggle($(HIGHLIGHT_CLASSES[type]), on);
            if (on) board.showHighlights(type); else board.hideHighlights(type);
        });

        var isFixed = !!(board.greenhouse && board.greenhouse.type === 'greenhouse-fixed');
        if (!!opts.greenhouseFixed !== isFixed) {
            board.toggleGreenhouse(opts.greenhouseFixed ? 'greenhouse-fixed' : 'greenhouse');
        }
        setToggle($('.greenhouse-switch'), opts.greenhouseFixed);

        setToggle($('.coordinates'), opts.coordinates);
        if (opts.coordinates) board.showCoords(); else board.hideCoords();

        setToggle($('.hide-stuff'), opts.grid);
        if (opts.grid) board.showStuff(); else board.hideStuff();

        setToggle($('.brush-overwrite'), opts.overwriting);
        board.brush.overwriting = !!opts.overwriting;

        setToggle($('.freemode'), opts.freemode);
        board.brush.freemode = !!opts.freemode;

        setToggle($('.count-switch'), opts.objectCount);
        $('#nf-count').toggle(!!opts.objectCount);

        setToggle($('.tooltip-switch'), opts.tooltips);
        if (opts.tooltips) board.tooltipsOn(); else board.tooltipsOff();

        setToggle($('.restriction-check'), opts.restriction);
        board.restrictionCheck = !!opts.restriction;

        board.currentSeason = opts.season;
        board.applySeason(opts.season);

        renderCount();
        syncSettingsUI();
    }

    function applyDoc(doc, opts) {
        opts = opts || {};
        applying = true;
        try {
            if (!board || board.layout.name !== doc.layout) {
                switchLayout(doc.layout, doc.farm);
            } else {
                board.clear();
                board.importData(doc.farm);
            }
            applyOptions(doc.options);
            showLayoutAlert(layouts[doc.layout]);
            renderCount();
        } finally {
            applying = false;
        }
        if (opts.resetHistory) {
            undoStack = [];
            redoStack = [];
        }
        updateUndoButtons();
    }

    /** aplica uma mudança local "estrutural" (desfazer, refazer, trocar mapa, resetar, importar):
     *  atualiza a linha de base e carimba o que mudou em relação ao último estado conhecido. */
    function commitLocalApply() {
        lastDocSnapshot = JSON.stringify(captureDoc());
        refreshLocalChanges();
        updateUndoButtons();
        onLocalDocChanged();
    }

    /* -------------------------- histórico (undo) -------------------------- */
    function updateUndoButtons() {
        $('#nf-undo').toggleClass('is-disabled', undoStack.length === 0);
        $('#nf-redo').toggleClass('is-disabled', redoStack.length === 0);
    }

    function restoreSnapshot(snapStr) {
        var doc;
        try { doc = JSON.parse(snapStr); } catch (e) { return; }
        applyDoc(sanitizeDoc(doc), { resetHistory: false });
        commitLocalApply();
    }

    function undo() {
        if (applying || !undoStack.length) return;
        var current = lastDocSnapshot;
        var prev = undoStack.pop();
        redoStack.push(current);
        restoreSnapshot(prev);
    }

    function redo() {
        if (applying || !redoStack.length) return;
        var current = lastDocSnapshot;
        var prev = redoStack.pop();
        undoStack.push(current);
        restoreSnapshot(prev);
    }

    function tick() {
        if (applying || !board || board.placingBuilding) return;
        var r;
        try { r = refreshLocalChanges(); } catch (e) { return; }
        if (r.docChanged) {
            undoStack.push(lastDocSnapshot);
            if (undoStack.length > MAX_UNDO) undoStack.shift();
            redoStack = [];
            lastDocSnapshot = r.docSnap;
            updateUndoButtons();
            try { if (board && board.buildings && board.buildings.length) board.buildingsToTop(); } catch (e) { /* ignore */ }
        }
        if (r.docChanged || r.stamped) onLocalDocChanged();
    }

    function onLocalDocChanged() {
        scheduleSave();
        if (nfsync && roomId) nfsync.localChanged();
    }

    /* ------------------------------ salvar ------------------------------ */
    function setSavePill(state) {
        var $pill = $('#nf-save-pill');
        var $txt = $('#nf-save-text');
        if (state === 'saving') {
            $pill.addClass('is-saving');
            $txt.text('Salvando...');
        } else {
            $pill.removeClass('is-saving');
            $txt.text('Salvo ✓');
        }
    }

    function scheduleSave() {
        setSavePill('saving');
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveNow, 420);
    }

    function saveNow() {
        clearTimeout(saveTimer);
        saveTimer = null;
        if (!board || cacheClearing) return;
        var state = { doc: captureDoc(), meta: clone(meta), stamps: clone(stamps), ts: nowMs() };
        if (roomId) {
            var rooms = readJSON(KEY_ROOMS, {}) || {};
            rooms[roomId] = state;
            // mantém no máximo 12 salas em cache
            var ids = Object.keys(rooms);
            if (ids.length > 12) {
                ids.sort(function (a, b) { return (rooms[a].ts || 0) - (rooms[b].ts || 0); });
                ids.slice(0, ids.length - 12).forEach(function (id) { delete rooms[id]; });
            }
            writeJSON(KEY_ROOMS, rooms);
        } else {
            writeJSON(KEY_DRAFT, state);
        }
        setSavePill('saved');
    }

    /* ------------------------- interface de status ------------------------- */
    function prettyName(n) { return n && n !== 'Você' ? n : 'Você'; }

    function displayNames() {
        var me = (meta.names && meta.names.me) || profile.me || '';
        var love = (meta.names && meta.names.love) || profile.love || '';
        return { me: me, love: love };
    }

    function updateTitle() {
        var n = displayNames();
        if (n.me && n.love) {
            document.title = n.me + ' 💛 ' + n.love + ' · Nossa Fazenda';
        } else if (n.me || n.love) {
            document.title = 'Nossa Fazenda 💛 ' + (n.me || n.love);
        } else {
            document.title = 'Nossa Fazenda 💛 — Planejador de Stardew Valley';
        }
    }

    function updateRoomUI() {
        var $pill = $('#nf-room-pill');
        var $text = $('#nf-room-text');
        $pill.removeClass('is-live is-connecting is-offline');
        if (!roomId) {
            $text.text('Plano solo');
            $pill.attr('title', 'Este plano está salvo só neste aparelho. Use Compartilhar para chamar o amor.');
        } else if (syncStatus === 'live') {
            $text.text('Plano do casal · ao vivo');
            $pill.addClass('is-live');
            $pill.attr('title', 'Sala ' + roomId + ' — as mudanças aparecem no aparelho do amor em segundos.');
        } else if (syncStatus === 'offline') {
            $text.text('Sem conexão — reconectando...');
            $pill.addClass('is-offline');
            $pill.attr('title', 'Não conseguimos falar com a sala agora. Suas mudanças ficam salvas e serão enviadas quando a conexão voltar.');
        } else if (syncStatus === 'connecting') {
            $text.text('Conectando à sala...');
            $pill.addClass('is-connecting');
            $pill.attr('title', 'Entrando na sala compartilhada...');
        } else {
            $text.text('Sala encerrada');
            $pill.attr('title', '');
        }
        updatePartnerUI();
        updateShareModal();
    }

    function updatePartnerUI() {
        var $p = $('#nf-partner');
        $p.empty();
        if (!roomId || !partner || syncStatus !== 'live') {
            $p.prop('hidden', true);
            return;
        }
        var dot = $('<span>').text('💛 ' + (partner.name || 'Amor') + ' está aqui');
        var btn = $('<button type="button" title="Mandar um oi">Oi! 👋</button>').on('click', function (e) {
            e.preventDefault();
            sendLoveEvent('wave');
        });
        $p.append(dot).append(btn);
        $p.prop('hidden', false);
    }

    function showHint(text) {
        var $h = $('#nf-hint');
        $h.text(text).prop('hidden', false);
    }
    function hideHint() {
        $('#nf-hint').prop('hidden', true);
    }

    /* ------------------------- "Nosso cantinho" (meta) ------------------------- */
    function setInputValue(el, value) {
        if (!el) return;
        if (document.activeElement !== el) el.value = value;
    }

    function renderGoals() {
        var $list = $('#nf-goals');
        if (!$list.length) return;
        $list.empty();
        if (!meta.goals.length) {
            $list.append($('<li class="nf-empty">').text('Nenhuma meta ainda. Que tal começar com "casar no jogo"? 💍'));
            return;
        }
        meta.goals.forEach(function (g) {
            var $li = $('<li>').toggleClass('done', !!g.done);
            var $cb = $('<input type="checkbox" aria-label="Concluída">').prop('checked', !!g.done).on('change', function () {
                g.done = this.checked;
                $li.toggleClass('done', !!g.done);
                onMetaChanged();
            });
            var $txt = $('<span class="nf-goal-text">').text(g.text).on('click', function () {
                g.done = !g.done;
                $cb.prop('checked', g.done);
                $li.toggleClass('done', g.done);
                onMetaChanged();
            });
            var $del = $('<button type="button" class="nf-goal-del" title="Remover meta">✕</button>').on('click', function () {
                meta.goals = meta.goals.filter(function (x) { return x.id !== g.id; });
                renderGoals();
                onMetaChanged();
            });
            $li.append($cb).append($txt).append($del);
            $list.append($li);
        });
    }

    function renderMetaUI(opts) {
        opts = opts || {};
        var names = meta.names || { me: '', love: '' };
        var meEl = document.getElementById('nf-name-me');
        var loveEl = document.getElementById('nf-name-love');
        var noteEl = document.getElementById('nf-note');
        if (meEl && !opts.keepInputs) setInputValue(meEl, names.me || '');
        if (loveEl && !opts.keepInputs) setInputValue(loveEl, names.love || '');
        if (noteEl && (!opts.keepInputs || document.activeElement !== noteEl)) setInputValue(noteEl, meta.note || '');
        $('#nf-heart-count').text('🌻 ' + meta.hearts + (meta.hearts === 1 ? ' coração plantado' : ' corações plantados'));
        renderGoals();
        updateTitle();
        renderChat();
    }

    function onMetaChanged() {
        renderMetaUI({ keepInputs: true });
        refreshLocalChanges(); // carimba na hora o que mudou (metas, nomes, recado, corações...)
        scheduleSave();
        if (nfsync && roomId) nfsync.localChanged();
        if (nfsync) nfsync.setName(profile.me || '');
    }

    function applyMeta(m) {
        meta = sanitizeMeta(m);
        renderMetaUI();
    }

    /* ------------------------------ 💬 chat estilo Stardew ------------------------------ */
    function chatMyName() {
        // quem está digitando neste aparelho é sempre "profile.me" (o nome escolhido por quem está usando)
        return profile.me || (meta.names && meta.names.me) || 'Você';
    }

    function chatColorFor(name) {
        var mine = chatMyName();
        if (name === mine) return '#ffd75e';
        var n = meta.names || {};
        if ((n.love && name === n.love && n.love !== mine) || (n.me && name === n.me && n.me !== mine)) return '#ff9fb2';
        var palette = ['#ff9fb2', '#8fd3ff', '#9be38f', '#ffb86b', '#d7a8ff', '#ffe066'];
        var h = 0;
        for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
        return palette[h % palette.length];
    }

    function primeChat(chat) {
        (chat || []).forEach(function (m) { if (m && m.id) chatSeenIds[m.id] = true; });
    }

    function playChatBlip() {
        if (prefs.chatSound === false) return;
        try {
            var AC = global.AudioContext || global.webkitAudioContext;
            if (!AC) return;
            if (!chatAudioCtx) chatAudioCtx = new AC();
            if (chatAudioCtx.state === 'suspended') chatAudioCtx.resume();
            var t = chatAudioCtx.currentTime;
            var o = chatAudioCtx.createOscillator(), g = chatAudioCtx.createGain();
            o.type = 'square';
            o.frequency.setValueAtTime(740, t);
            o.frequency.setValueAtTime(988, t + 0.055);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.04, t + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
            o.connect(g); g.connect(chatAudioCtx.destination);
            o.start(t); o.stop(t + 0.16);
        } catch (e) { /* sem áudio, tudo bem */ }
    }

    function showEmoteBubble(emoteKey, mine) {
        var el = document.getElementById('nf-emote-bubble');
        var e = EMOTE_MAP[emoteKey];
        if (!el || !e) return;
        el.textContent = e[1];
        el.classList.remove('at-partner', 'at-me');
        el.classList.add(mine ? 'at-me' : 'at-partner');
        el.hidden = false;
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
        clearTimeout(emoteBubbleTimer);
        emoteBubbleTimer = setTimeout(function () { el.hidden = true; }, 2600);
    }

    function scrollChatToBottom() {
        var log = document.getElementById('nf-chat-log');
        if (log) log.scrollTop = log.scrollHeight;
    }

    function peekChat() {
        var log = document.getElementById('nf-chat-log');
        if (!log) return;
        log.classList.add('show');
        clearTimeout(chatHideTimer);
        if (!chatOpen) {
            chatHideTimer = setTimeout(function () {
                if (!chatOpen) log.classList.remove('show');
            }, 9000);
        }
    }

    function updateChatDot() {
        var dot = document.getElementById('nf-chat-fab-dot');
        if (dot) dot.hidden = chatOpen || !(meta.chat && meta.chat.length);
    }

    function renderChat() {
        var log = document.getElementById('nf-chat-log');
        if (!log) return;
        var prevScroll = log.scrollTop;
        var nearBottom = (log.scrollHeight - log.scrollTop - log.clientHeight) < 40;
        var chat = meta.chat || [];
        var hasNewUnseen = false;

        chat.forEach(function (msg) {
            if (chatSeenIds[msg.id]) return;
            chatSeenIds[msg.id] = true;
            if (!chatPrimed) return; // primeira renderização: só marca como vistas
            var mine = msg.from === chatMyName();
            hasNewUnseen = true;
            if (msg.emote) {
                showEmoteBubble(msg.emote, mine);
                if (msg.emote === 'heart') burstHearts(6, ['💛', '💖']);
                else if (msg.emote === 'kiss') burstHearts(6, ['💋', '💖']);
                else if (msg.emote === 'sunflower') burstHearts(6, ['🌻', '✨']);
            }
            if (!mine) playChatBlip();
        });
        chatPrimed = true;

        // (re)desenha o histórico
        log.innerHTML = '';
        if (!chat.length) {
            var empty = document.createElement('div');
            empty.className = 'nf-chat-line is-system';
            empty.textContent = roomId ? 'Diga um oi para o amor! 💛  (/emote coração · /ajuda)' : 'Compartilhe o plano para conversar com o amor. 💌';
            log.appendChild(empty);
        }
        chat.forEach(function (msg) {
            var line = document.createElement('div');
            line.className = 'nf-chat-line' + (msg.emote ? ' is-emote' : '');
            var name = document.createElement('span');
            name.className = 'nf-chat-name';
            name.style.color = chatColorFor(msg.from);
            name.textContent = msg.from;
            line.appendChild(name);
            line.appendChild(document.createTextNode(': '));
            var body = document.createElement('span');
            body.className = 'nf-chat-text';
            if (msg.emote) {
                body.className += ' nf-chat-emoji';
                body.textContent = EMOTE_MAP[msg.emote] ? EMOTE_MAP[msg.emote][1] : '💬';
                body.title = 'emote';
            } else {
                body.textContent = msg.text;
            }
            line.appendChild(body);
            log.appendChild(line);
        });

        if (hasNewUnseen) {
            peekChat();
            updateChatDot();
            scrollChatToBottom();
        } else if (nearBottom || chatOpen) {
            scrollChatToBottom();
        } else {
            log.scrollTop = prevScroll;
        }
    }

    function resolveEmote(word) {
        var w = String(word || '').toLowerCase().trim();
        var found = null;
        CHAT_EMOTES.forEach(function (e) { if (e[0] === w || e[2] === w) found = e[0]; });
        if (!found && (w === 'amor' || w.indexOf('cora') === 0)) found = 'heart';
        if (!found && w === 'beijinho') found = 'kiss';
        if (!found && w === 'oi') found = 'wave';
        if (!found && w === 'feliz' ) found = 'happy';
        return found;
    }

    function pushChat(partial) {
        var msg = { id: randId(10), from: chatMyName(), ts: Date.now() };
        if (partial.emote) msg.emote = partial.emote; else msg.text = partial.text;
        meta.chat = (meta.chat || []).concat([msg]);
        if (meta.chat.length > CHAT_MAX) meta.chat = meta.chat.slice(meta.chat.length - CHAT_MAX);
        chatSeenIds[msg.id] = true;
        if (msg.emote) {
            showEmoteBubble(msg.emote, true);
            if (msg.emote === 'heart') burstHearts(5, ['💛', '💖']);
            else if (msg.emote === 'kiss') burstHearts(5, ['💋', '💖']);
            else if (msg.emote === 'sunflower') burstHearts(5, ['🌻', '✨']);
        }
        onMetaChanged();
        peekChat();
        scrollChatToBottom();
        updateChatDot();
        if (!roomId && !chatOfflineHintShown) {
            chatOfflineHintShown = true;
            toast('Dica: use Compartilhar para criar um link e conversar com o amor em tempo real. 💌');
        }
    }

    function sendChatText(raw) {
        var text = cleanStr(raw, 240).replace(/\s+/g, ' ').trim();
        if (!text) return;
        var low = text.toLowerCase();
        if (low === '/ajuda' || low === '/help') {
            toast('Chat: T abre, Enter envia, Esc fecha. /emote <coração|feliz|riso|beijo|girassol|...> manda um emoticon. /limpar limpa o chat.');
            return;
        }
        if (low === '/limpar' || low === '/clear') {
            if (meta.chat && meta.chat.length) {
                meta.chat = [];
                hideEmotePanel();
                onMetaChanged();
                toast('Chat limpo. 🧹');
            }
            return;
        }
        var em = text.match(/^\/emote\s+(.+)$/i);
        if (em) {
            var key = resolveEmote(em[1]);
            if (!key) {
                toast('Emote não encontrado. Experimente: coração, feliz, riso, triste, raiva, surpresa, beijo, oi, girassol, ideia, música, sono…');
                return;
            }
            pushChat({ emote: key });
            return;
        }
        pushChat({ text: text });
    }

    function welcomeVisible() {
        var w = document.getElementById('nf-welcome');
        if (!w) return false;
        var cs = global.getComputedStyle ? global.getComputedStyle(w) : null;
        return !w.hidden && (!cs || cs.display !== 'none');
    }

    function splashVisible() {
        var sp = document.getElementById('nf-love-splash');
        if (!sp) return false;
        var cs = global.getComputedStyle ? global.getComputedStyle(sp) : null;
        return !!(cs && cs.display !== 'none' && cs.visibility !== 'hidden');
    }

    function hideEmotePanel() {
        chatEmotesOpen = false;
        var p = document.getElementById('nf-chat-emotes');
        if (p) p.hidden = true;
    }

    function renderEmotePanel() {
        var p = document.getElementById('nf-chat-emotes');
        if (!p) return;
        p.innerHTML = '';
        CHAT_EMOTES.forEach(function (e) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = e[1];
            b.title = '/emote ' + e[2];
            b.addEventListener('click', function (ev) {
                ev.preventDefault();
                pushChat({ emote: e[0] });
                hideEmotePanel();
                var input = document.getElementById('nf-chat-input');
                if (input && chatOpen) input.focus();
            });
            p.appendChild(b);
        });
    }

    function toggleEmotePanel() {
        var p = document.getElementById('nf-chat-emotes');
        if (!p) return;
        if (!chatEmotesOpen) {
            renderEmotePanel();
            p.hidden = false;
            chatEmotesOpen = true;
        } else {
            hideEmotePanel();
        }
    }

    function openChat(prefill) {
        if (splashVisible() || welcomeVisible()) return;
        chatOpen = true;
        var el = document.getElementById('nf-chat');
        if (el) el.classList.add('open');
        var form = document.getElementById('nf-chat-form');
        if (form) form.hidden = false;
        var input = document.getElementById('nf-chat-input');
        if (input) {
            if (typeof prefill === 'string' && !input.value) input.value = prefill;
            setTimeout(function () { try { input.focus(); } catch (e) { /* ignore */ } }, 30);
        }
        var log = document.getElementById('nf-chat-log');
        if (log) log.classList.add('show');
        clearTimeout(chatHideTimer);
        renderChat();
        scrollChatToBottom();
        updateChatDot();
    }

    function closeChat() {
        if (!chatOpen) return;
        chatOpen = false;
        hideEmotePanel();
        var el = document.getElementById('nf-chat');
        if (el) el.classList.remove('open');
        var form = document.getElementById('nf-chat-form');
        if (form) form.hidden = true;
        var input = document.getElementById('nf-chat-input');
        if (input) { try { input.blur(); } catch (e) { /* ignore */ } }
        clearTimeout(chatHideTimer);
        chatHideTimer = setTimeout(function () {
            if (!chatOpen) {
                var log = document.getElementById('nf-chat-log');
                if (log) log.classList.remove('show');
            }
        }, 4500);
        updateChatDot();
    }

    function onChatKeydown(e) {
        var t = e.target || {};
        var tag = (t.tagName || '').toLowerCase();
        var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
        var key = e.key || '';
        if (typing) {
            if (t.id === 'nf-chat-input' && key === 'Escape') {
                e.preventDefault();
                closeChat();
            }
            return;
        }
        if (splashVisible() || welcomeVisible()) return;
        if (!$('#nf-share-modal').prop('hidden') || $('#nf-notes').hasClass('open')) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (key === 't' || key === 'T') {
            e.preventDefault();
            if (!chatOpen) openChat(); else closeChat();
            return;
        }
        if (key === 'Enter' && !chatOpen) {
            e.preventDefault();
            openChat();
            return;
        }
        if ((key === 'PageUp' || key === 'PageDown') && (chatOpen || $('#nf-chat-log').hasClass('show'))) {
            var log = document.getElementById('nf-chat-log');
            if (log) {
                e.preventDefault();
                log.scrollTop += (key === 'PageUp' ? -1 : 1) * Math.max(44, log.clientHeight * 0.6);
            }
        }
    }

    /* --------------------------- baralho de eventos --------------------------- */
    function openDrawer() {
        if (chatOpen) closeChat();
        renderMetaUI();
        $('#nf-notes').addClass('open').attr('aria-hidden', 'false');
        $('#nf-drawer-backdrop').prop('hidden', false);
    }
    function closeDrawer() {
        $('#nf-notes').removeClass('open').attr('aria-hidden', 'true');
        $('#nf-drawer-backdrop').prop('hidden', true);
    }
    function anyOverlayOpen() {
        return !$('#nf-share-modal').prop('hidden') || $('#nf-notes').hasClass('open');
    }

    function openShareModal() {
        if (chatOpen) closeChat();
        stopHeartStamp();
        updateShareModal();
        $('#nf-share-modal').prop('hidden', false);
    }
    function closeModal(id) {
        $('#' + id).prop('hidden', true);
    }

    function buildRoomUrl(id) {
        var url = new URL(global.location.href);
        url.hash = '';
        url.searchParams.set('p', id);
        return url.toString();
    }

    function copyText(text, okMsg) {
        function fallback() {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                var ok = document.execCommand('copy');
                document.body.removeChild(ta);
                toast(ok ? okMsg : 'Não deu pra copiar sozinho — selecione o link e copie. 🙈');
            } catch (e) {
                toast('Não deu pra copiar sozinho — selecione o link e copie. 🙈');
            }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
        } else {
            fallback();
        }
    }

    function renderQr(url) {
        var box = document.getElementById('nf-qr');
        if (!box || lastQrUrl === url) return;
        lastQrUrl = url;
        try {
            box.innerHTML = '';
            var qr = global.qrcode(0, 'M');
            qr.addData(url);
            qr.make();
            box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
        } catch (e) {
            box.innerHTML = '';
        }
    }

    function updateShareModal() {
        var $empty = $('#nf-share-empty'), $live = $('#nf-share-live');
        if (!$empty.length) return;
        if (!roomId) {
            if (!$('#nf-share-modal').prop('hidden')) { $empty.prop('hidden', false); $live.prop('hidden', true); }
            else { $empty.prop('hidden', false); $live.prop('hidden', true); }
            return;
        }
        $empty.prop('hidden', true);
        $live.prop('hidden', false);
        var url = buildRoomUrl(roomId);
        var $url = $('#nf-share-url');
        if ($url.val() !== url) $url.val(url);
        var wa = 'https://wa.me/?text=' + encodeURIComponent('Bora planejar nossa fazenda no Stardew Valley, Momolada? 💛\n' + url);
        $('#nf-share-wa').attr('href', wa);
        renderQr(url);

        var $st = $('#nf-share-status');
        $st.removeClass('is-live is-offline');
        if (syncStatus === 'live') {
            $st.addClass('is-live');
            $st.text(partner ? ('Ao vivo — ' + partner.name + ' está por aqui agora 💛') : 'Ao vivo — abra o link no outro aparelho para editar junto 💛');
        } else if (syncStatus === 'offline') {
            $st.addClass('is-offline');
            $st.text('Sem conexão com a sala. Suas mudanças ficam salvas e vão sozinhas quando a conexão voltar. 💾');
        } else if (syncStatus === 'connecting') {
            $st.text('Conectando à sala...');
        } else {
            $st.text('Sala encerrada.');
        }
    }

    /* --------------------------- carimbo de coração --------------------------- */
    function startHeartStamp() {
        closeDrawer();
        if (board.placingBuilding) board.deselectBuilding();
        board.brush.changeBrush('select');
        stamping = true;
        $('#nf-editor').addClass('nf-stamping');
        showHint('Clique num lugar livre do mapa para plantar um coração de flores 💛 · Esc cancela');
    }

    function stopHeartStamp() {
        if (!stamping) return;
        stamping = false;
        $('#nf-editor').removeClass('nf-stamping');
        hideHint();
    }

    function isTileBlocked(x, y) {
        if (!board.restrictionCheck) return false;
        var acc = board.restrictionMap && board.restrictionMap.accessible;
        if (!acc || !acc.length) return false;
        return acc.indexOf(x + ', ' + y) !== -1;
    }

    function stampHeart(cx, cy) {
        var rows = HEART_PATTERN;
        var h = rows.length;
        var w = rows[0].length;
        var ox = cx - Math.floor(w / 2);
        var oy = cy - 3;
        var maxCols = Math.floor((board.layout.width || 1280) / TILE);
        var maxRows = Math.floor((board.layout.height || 1040) / TILE);
        var cells = [];
        for (var r = 0; r < h; r++) {
            for (var c = 0; c < w; c++) {
                if (rows[r].charAt(c) !== '#') continue;
                var x = ox + c, y = oy + r;
                if (x < 0 || y < 0 || x >= maxCols || y >= maxRows) return 'blocked';
                if (isTileBlocked(x, y)) return 'blocked';
                var existing = board.tiles[y] && board.tiles[y][x];
                if (existing) continue; // não destrói o que já está no mapa
                cells.push({ x: x, y: y });
            }
        }
        if (!cells.length) {
            toast('Já tem flores (ou outras coisas) em todo o coração 😊');
            return 'empty';
        }
        cells.forEach(function (cell) {
            board.drawTile({ x: cell.x * TILE, y: cell.y * TILE }, 'tulips', true);
        });
        board.buildingsToTop();
        global.dispatchEvent(new Event('updateCount'));

        meta.hearts = (meta.hearts || 0) + 1;
        onMetaChanged();
        burstHearts(14);
        toast('Coração de flores plantado! 💛', 'love');
        if (nfsync && roomId && nfsync.isConnected()) nfsync.sendEvent('heart');
        return 'ok';
    }

    function onEditorMouseDownCapture(e) {
        if (!stamping) return;
        if (e.button !== undefined && e.button !== 0) return;
        var svg = document.getElementById('editor');
        if (!svg) return;
        var target = e.target;
        if (target !== svg && !(svg.contains && svg.contains(target))) return;
        // ignora cliques em avisos/botões que ficam sobre o mapa
        if ($(target).closest('.notification, .nf-status, .nf-partner, .nf-hint, .tooltip, .tileTooltip').length) return;
        e.preventDefault();
        e.stopPropagation();

        var rect = svg.getBoundingClientRect();
        var vb = svg.viewBox && svg.viewBox.baseVal;
        var logicalW = (vb && vb.width) ? vb.width : (svg.width.baseVal ? svg.width.baseVal.value : 1280);
        var scaleX = rect.width ? logicalW / rect.width : 1;
        var px = (e.clientX - rect.left) * scaleX;
        var py = (e.clientY - rect.top) * scaleX;
        var cx = Math.floor(px / TILE), cy = Math.floor(py / TILE);
        var res = stampHeart(cx, cy);
        if (res === 'ok') stopHeartStamp();
    }

    /* ------------------------------ sala / sync ------------------------------ */
    function updateUrlRoom(id) {
        try {
            var url = new URL(global.location.href);
            if (id) url.searchParams.set('p', id); else url.searchParams.delete('p');
            url.hash = '';
            global.history.replaceState(null, '', url.toString());
        } catch (e) { /* ignore */ }
    }

    function getRoomFromUrl() {
        try {
            var p = new URL(global.location.href).searchParams.get('p');
            return p ? p.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48) : null;
        } catch (e) { return null; }
    }

    function createSync() {
        if (!global.NFSync) return;
        nfsync = new global.NFSync({
            clientId: clientId,
            name: profile.me || '',
            getLocalState: function () { return captureState(); },
            sanitizeState: sanitizeEnvelope,
            getSeedState: function () {
                if (!roomSeeding) return null;
                return captureState();
            },
            onRemoteState: handleRemoteState,
            onStatus: function (status, detail) {
                syncStatus = status;
                updateRoomUI();
            },
            onPartner: function (p) {
                partner = p;
                updatePartnerUI();
                updateShareModal();
            },
            onEvent: handleLoveEvent
        });
    }

    function startRoom(id, seedCurrent) {
        id = String(id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48);
        if (!id || !nfsync) return;
        roomId = id;
        pendingRemote = null;
        partner = null;
        lastQrUrl = '';
        chatIgnoreNextRemote = false;
        updateUrlRoom(id);
        var rooms = readJSON(KEY_ROOMS, {}) || {};
        var cached = rooms[id];
        if (cached && cached.doc) {
            // plano já conhecido neste aparelho: usa o cache (com os carimbos) e sincroniza
            applying = true;
            try {
                applyDoc(sanitizeDoc(cached.doc), { resetHistory: true });
                meta = sanitizeMeta(cached.meta);
                primeChat(meta.chat);
                stamps = sanitizeStamps(cached.stamps);
                stampMissing(cached.ts || nowMs());
                syncBaseline();
                renderMetaUI();
            } finally { applying = false; }
            roomSeeding = true;
            nfsync.join(id);
        } else if (seedCurrent) {
            // quem cria a sala semeia com o plano que está na tela (os carimbos atuais valem)
            roomSeeding = true;
            refreshLocalChanges();
            if (profile.me) nfsync.setName(profile.me);
            nfsync.join(id);
            saveNow();
        } else {
            // visitante: espera o plano do amor chegar; começa num mapa vazio
            applying = true;
            try {
                var names = displayNames();
                applyDoc(defaultDoc('regular'), { resetHistory: true });
                meta = defaultMeta();
                meta.names = { me: names.me || profile.me || '', love: names.love || '' };
                // sem carimbos: tudo que vier da sala (com carimbo) tem prioridade sobre estes padrões
                stamps = {};
                chatIgnoreNextRemote = true; // histórico que chegar do amor não dispara "mensagem nova"
                syncBaseline();
                renderMetaUI();
            } finally { applying = false; }
            roomSeeding = false;
            nfsync.join(id);
        }
        updateRoomUI();
    }

    function leaveRoom(silent) {
        if (!roomId) return;
        if (nfsync) nfsync.leave(false);
        roomId = null;
        partner = null;
        syncStatus = 'closed';
        roomSeeding = false;
        pendingRemote = null;
        updateUrlRoom(null);
        updateRoomUI();
        saveNow(); // o plano atual vira o rascunho solo deste aparelho
        if (!silent) toast('Você saiu da sala. O plano continua salvo aqui neste aparelho. 💾');
    }

    function schedulePendingRemote() {
        if (pendingRemoteTimer) return;
        pendingRemoteTimer = setInterval(function () {
            if (!pendingRemote) { clearInterval(pendingRemoteTimer); pendingRemoteTimer = null; return; }
            if (board && board.placingBuilding) return;
            clearInterval(pendingRemoteTimer);
            pendingRemoteTimer = null;
            var st = pendingRemote, inf = pendingRemoteInfo;
            pendingRemote = null; pendingRemoteInfo = null;
            handleRemoteState(st, inf);
        }, 220);
    }

    function handleRemoteState(remote, info) {
        info = info || {};
        if (!board || board.placingBuilding) {
            pendingRemote = remote;
            pendingRemoteInfo = info;
            schedulePendingRemote();
            return;
        }
        // captura qualquer edição local que ainda não tenha sido carimbada
        refreshLocalChanges();
        var local = captureState();
        var merged = lwwMerge(local, remote);
        if (chatIgnoreNextRemote) {
            // histórico que chega ao entrar na sala não deve disparar "mensagem nova"
            chatIgnoreNextRemote = false;
            primeChat(merged.meta.chat);
        }
        var localCanon = canonicalFlat(flattenState(local.doc, local.meta));
        var remoteCanon = canonicalFlat(flattenState(remote.doc, remote.meta));
        var mergedCanon = canonicalFlat(merged.flat);
        var gainedFromRemote = (mergedCanon !== localCanon);
        var remoteLacks = (mergedCanon !== remoteCanon);
        if (!gainedFromRemote && !remoteLacks) return;

        stopHeartStamp();
        applying = true;
        try {
            applyDoc(merged.doc, { resetHistory: true });
            meta = merged.meta;
            stamps = clone(merged.stamps);
            renderMetaUI();
            syncBaseline();
        } finally { applying = false; }
        saveNow();
        updateRoomUI();
        if (remoteLacks && nfsync && roomId) {
            // temos informação que o outro aparelho ainda não tem (ex.: edição simultânea)
            nfsync.publishState({ doc: merged.doc, meta: merged.meta, stamps: merged.stamps });
        }
        if (gainedFromRemote) {
            var who = (remote.byName && remote.byName !== profile.me) ? remote.byName : 'Amor';
            var ts = nowMs();
            if (remoteLacks) {
                toast('💛 ' + who + ' estava editando junto — juntamos as mudanças de vocês!', 'love');
                burstHearts(8);
                lastRemoteToastAt = ts;
            } else if (ts - lastRemoteToastAt > 4500) {
                toast('💛 Plano atualizado por ' + who + '.', 'love');
                lastRemoteToastAt = ts;
            }
        }
    }

    function handleLoveEvent(evt) {
        if (!evt) return;
        var who = evt.name || 'Amor';
        if (evt.type === 'wave') {
            toast('💛 ' + who + ' mandou um oi!', 'love');
            burstHearts(7);
        } else if (evt.type === 'kiss') {
            toast('💋 ' + who + ' mandou um beijinho!', 'love');
            burstHearts(9, ['💋', '💖', '💕', '💘']);
        } else if (evt.type === 'heart') {
            toast('🌷 ' + who + ' plantou um coração de flores!', 'love');
            burstHearts(8);
        }
    }

    function sendLoveEvent(type) {
        if (!roomId) return;
        if (!nfsync || !nfsync.isConnected()) {
            toast('Ainda estamos conectando à sala... tente de novo em instantes. ⏳');
            return;
        }
        nfsync.sendEvent(type);
        if (type === 'wave') {
            toast(partner ? 'Você mandou um oi! 👋' : 'Oi enviado! Se o amor estiver com o plano aberto, ele recebe agora. 💌');
            burstHearts(4);
        } else {
            toast(partner ? 'Beijinho enviado! 💋' : 'Beijinho enviado! Se o amor estiver com o plano aberto, ele recebe agora. 💌');
            burstHearts(4, ['💋', '💖', '💕']);
        }
    }

    function configureRoom() {
        if (roomId || !nfsync) return;
        var id = global.NFSync.makeRoomId();
        startRoom(id, true);
        toast('Link criado! Mande para o amor 💌', 'love');
        burstHearts(10);
        setTimeout(updateShareModal, 50);
    }

    /* --------------------------- zoom (preferência do aparelho) --------------------------- */
    function savePrefs() {
        writeJSON(KEY_PREFS, { zoom: prefs.zoom, chatSound: prefs.chatSound });
    }

    function applyZoom(z) {
        z = Math.max(0.5, Math.min(1.5, +z || 1));
        prefs.zoom = z;
        savePrefs();
        if (board) board.zoom = z;
        var $svg = $('#editor');
        if (!$svg.length || !board) return;
        var layout = board.layout || {};
        var w = Math.max(layout.width || 1280, 1280), h = Math.max(layout.height || 1040, 1040);
        $svg.attr({ width: w, height: h }).css({ transform: 'scale(' + z + ')', transformOrigin: 'top left', width: w + 'px', height: h + 'px' });
        $('#nf-editor').css({ width: Math.round(w * z) + 'px', height: Math.round(h * z) + 'px' });
    }

    /** aplica uma mudança de opção vinda dos modais e já carimba/salva/publica */
    function nudgeLocalChange() {
        var r = refreshLocalChanges();
        if (r.docChanged) {
            undoStack.push(lastDocSnapshot);
            if (undoStack.length > MAX_UNDO) undoStack.shift();
            redoStack = [];
            lastDocSnapshot = r.docSnap;
            updateUndoButtons();
        }
        if (r.docChanged || r.stamped) onLocalDocChanged();
    }

    /* --------------------------- configurações (Settings) --------------------------- */
    function layoutLabel(name) {
        var $item = $('.switch-layout[data-layout="' + name + '"]');
        if ($item.length) return $.trim($item.first().text());
        return (layouts[name] && (layouts[name].prettyName || layouts[name].name)) || name;
    }

    function fillFarmSelect() {
        var $sel = $('#nf-set-farm');
        if (!$sel.length || $sel.data('filled')) return;
        $sel.data('filled', true);
        $sel.empty();
        var seen = {};
        Object.keys(layouts).forEach(function (k) {
            if (seen[k] || !layouts[k]) return;
            seen[k] = true;
            $sel.append($('<option>').val(k).text(layoutLabel(k) + (layouts[k].official === false ? ' (mod)' : '')));
        });
    }

    function syncSettingsUI() {
        if (!$('#nf-settings-modal').length) return;
        if (board) {
            $('#nf-set-farm').val(board.layout.name);
            $('#nf-set-greenhouse').val(board.greenhouse && board.greenhouse.type === 'greenhouse-fixed' ? 'fixed' : 'broken');
            $('#nf-set-season').val(['spring', 'summer', 'fall', 'winter'].indexOf(board.currentSeason) !== -1 ? board.currentSeason : 'spring');
            $('#nf-set-collision').val(board.restrictionCheck ? 'on' : 'off');
        }
        $('#nf-set-hl-sprinkler').prop('checked', isOn(HIGHLIGHT_CLASSES.sprinkler));
        $('#nf-set-hl-scarecrow').prop('checked', isOn(HIGHLIGHT_CLASSES.scarecrow));
        $('#nf-set-hl-bee').prop('checked', isOn(HIGHLIGHT_CLASSES.hive));
        $('#nf-set-hl-junimo').prop('checked', isOn(HIGHLIGHT_CLASSES.junimo));
        $('#nf-set-grid').prop('checked', isOn('.hide-stuff'));
        $('#nf-set-sound').prop('checked', prefs.chatSound !== false);
        var pct = Math.round((prefs.zoom || 1) * 100);
        $('#nf-set-zoom').val(pct);
        $('#nf-set-zoom-val').text(pct + '%');
    }

    function openSettings() {
        if (chatOpen) closeChat();
        fillFarmSelect();
        syncSettingsUI();
        $('#nf-settings-modal').prop('hidden', false);
    }

    function switchFarmLayout(name) {
        if (!layouts[name] || !board || name === board.layout.name) return;
        stopHeartStamp();
        var doc = captureDoc();
        doc.layout = name;
        undoStack.push(lastDocSnapshot);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        applyDoc(doc, { resetHistory: false });
        commitLocalApply();
        syncSettingsUI();
    }

    /* --------------------------- salvos (4 espaços) --------------------------- */
    function readSlots() {
        var sl = readJSON(KEY_SLOTS, {});
        return (sl && typeof sl === 'object') ? sl : {};
    }

    function slotSummary(slot) {
        if (!slot || !slot.doc) return '';
        var d = new Date(slot.ts || Date.now());
        function p(n) { return n < 10 ? '0' + n : '' + n; }
        var farm = slot.doc.farm || { tiles: [], buildings: [] };
        var names = (slot.meta && slot.meta.names) || {};
        var who = [names.me, names.love].filter(Boolean).join(' 💛 ');
        return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) +
            ' · ' + ((farm.tiles || []).length + (farm.buildings || []).length) + ' itens' + (who ? ' · ' + who : '');
    }

    function renderSlots() {
        var $wrap = $('#nf-slots');
        if (!$wrap.length) return;
        var slots = readSlots();
        $wrap.empty();
        for (var i = 1; i <= 4; i++) {
            (function (idx) {
                var slot = slots[idx];
                var has = !!(slot && slot.doc);
                var $card = $('<div class="nf-slot">').toggleClass('is-empty', !has);
                var $head = $('<div class="nf-slot-head">')
                    .append($('<b>').text('Espaço ' + idx))
                    .append($('<span class="nf-slot-info">').text(has ? slotSummary(slot) : 'vazio'));
                var $actions = $('<div class="nf-slot-actions">');
                $actions.append($('<button type="button" class="nf-btn nf-btn-small nf-btn-primary">').text(has ? 'Sobrescrever' : 'Salvar aqui').on('click', function () { saveSlot(idx); }));
                $actions.append($('<button type="button" class="nf-btn nf-btn-small nf-btn-ghost">').text('Carregar').prop('disabled', !has).on('click', function () { loadSlot(idx, slot); }));
                $actions.append($('<button type="button" class="nf-btn nf-btn-small nf-btn-ghost">').text('Apagar').prop('disabled', !has).on('click', function () { deleteSlot(idx); }));
                $card.append($head).append($actions);
                $wrap.append($card);
            })(i);
        }
    }

    function saveSlot(idx) {
        var slots = readSlots();
        if (slots[idx] && slots[idx].doc && !global.confirm('O espaço ' + idx + ' já tem um plano salvo. Sobrescrever?')) return;
        slots[idx] = { ts: Date.now(), doc: captureDoc(), meta: clone(meta), stamps: clone(stamps) };
        writeJSON(KEY_SLOTS, slots);
        renderSlots();
        toast('Plano salvo no espaço ' + idx + '! 💾');
    }

    function loadSlot(idx, slot) {
        if (!slot || !slot.doc) return;
        var extra = roomId ? '\n\nVocês estão em uma sala compartilhada: o plano carregado também vai para o aparelho do amor.' : '';
        if (!global.confirm('Carregar o plano do espaço ' + idx + '? O plano atual será substituído.' + extra)) return;
        var oldFlat = lastFlat, oldDocSnap = lastDocSnapshot;
        undoStack.push(oldDocSnap);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        applying = true;
        try {
            applyDoc(sanitizeDoc(slot.doc), { resetHistory: false });
            meta = sanitizeMeta(slot.meta);
            stamps = sanitizeStamps(slot.stamps);
            stampMissing(slot.ts || nowMs());
            renderMetaUI();
        } finally { applying = false; }
        lastFlat = oldFlat;
        lastDocSnapshot = oldDocSnap;
        var r = refreshLocalChanges();
        lastDocSnapshot = r.docSnap;
        updateUndoButtons();
        onLocalDocChanged();
        saveNow();
        closeModal('nf-saves-modal');
        toast('Plano do espaço ' + idx + ' carregado! 💾');
    }

    function deleteSlot(idx) {
        var slots = readSlots();
        if (!slots[idx]) return;
        if (!global.confirm('Apagar o plano salvo no espaço ' + idx + '?')) return;
        delete slots[idx];
        writeJSON(KEY_SLOTS, slots);
        renderSlots();
        toast('Espaço ' + idx + ' apagado. 🧹');
    }

    function openSaves() {
        if (chatOpen) closeChat();
        renderSlots();
        $('#nf-saves-modal').prop('hidden', false);
    }

    /* ------------------------------ exportar ------------------------------ */
    function dateStamp() {
        var d = new Date();
        function p(n) { return n < 10 ? '0' + n : '' + n; }
        return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
    }

    function exportPng() {
        function replaceImages(svg, callback) {
            svg = $(svg).clone(); // não modifica o original
            var images = svg.find('image');
            var remaining = images.length;
            if (!remaining) { callback(svg); return; }
            images.each(function (i, e) {
                var element = $(e);
                $('<img/>')
                    .on('load', function () {
                        try {
                            var canvas = document.createElement('canvas');
                            canvas.width = this.naturalWidth || this.width || 16;
                            canvas.height = this.naturalHeight || this.height || 16;
                            canvas.getContext('2d').drawImage(this, 0, 0);
                            element.attr('href', canvas.toDataURL());
                        } catch (err) { /* mantém a URL original */ }
                        if (--remaining < 1) callback(svg);
                    })
                    .on('error', function () { if (--remaining < 1) callback(svg); })
                    .attr('src', Board.toFullPath(element.attr('href') || element.attr('xlink:href') || ''));
            });
        }
        function drawSvgToCanvas(svg, callback) {
            var data = new XMLSerializer().serializeToString(svg[0]);
            var img = new Image();
            img.onload = function () {
                var rect = $('#editor')[0].getBoundingClientRect();
                var canvas = document.createElement('canvas');
                // exporta sempre no tamanho lógico (independente do zoom na tela)
                var logicalW = +($('#editor').attr('width')) || 1280;
                var logicalH = +($('#editor').attr('height')) || 1040;
                canvas.width = Math.round(logicalW);
                canvas.height = Math.round(logicalH);
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                callback(canvas);
            };
            img.onerror = function () { toast('Não conseguimos gerar a imagem agora. 😕'); };
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
        }
        toast('Gerando a imagem do nosso mapa... 🖼️');
        replaceImages($('#editor'), function (svg) {
            drawSvgToCanvas(svg, function (canvas) {
                canvas.toBlob(function (blob) {
                    if (!blob) { toast('Não conseguimos gerar a imagem agora. 😕'); return; }
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = 'nossa-fazenda-' + dateStamp() + '.png';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
                    toast('Imagem salva! 🖼️💛');
                }, 'image/png');
            });
        });
    }

    function exportJson() {
        var payload = { app: 'nossa-fazenda', version: 1, exportedAt: new Date().toISOString(), doc: captureDoc(), meta: clone(meta), stamps: clone(stamps) };
        var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'nossa-fazenda-backup-' + dateStamp() + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        toast('Backup baixado! Guarde com carinho. 💾');
    }

    function importJsonFile(file) {
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
            try {
                var obj = JSON.parse(reader.result);
                var doc = null, newMeta = null;
                if (obj && obj.doc) {
                    doc = sanitizeDoc(obj.doc);
                    if (obj.meta) newMeta = sanitizeMeta(obj.meta);
                } else if (obj && (obj.tiles || obj.buildings)) {
                    doc = sanitizeDoc({ layout: board.layout.name, farm: obj, options: captureDoc().options });
                }
                if (!doc) throw new Error('formato desconhecido');
                undoStack.push(lastDocSnapshot);
                if (undoStack.length > MAX_UNDO) undoStack.shift();
                redoStack = [];
                applyDoc(doc, { resetHistory: false });
                if (newMeta) { meta = newMeta; renderMetaUI(); }
                if (obj && obj.stamps) stamps = sanitizeStamps(obj.stamps);
                commitLocalApply();
                toast('Backup importado! 🌻');
            } catch (e) {
                toast('Não consegui ler esse arquivo de backup. 😕');
            }
        };
        reader.readAsText(file);
    }

    function resetMap() {
        var msg = roomId
            ? 'Recomeçar o mapa do zero? Isso apaga o mapa para vocês dois (dá pra desfazer com Ctrl+Z).'
            : 'Recomeçar o mapa do zero? Dá pra desfazer com Ctrl+Z.';
        if (!global.confirm(msg)) return;
        var doc = defaultDoc(board.layout.name);
        undoStack.push(lastDocSnapshot);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        applyDoc(doc, { resetHistory: false });
        commitLocalApply();
        toast('Mapa limpo! Bora de novo 🌱');
    }

    /* --------------------------- zerar cache do aparelho --------------------------- */
    function clearAppCache() {
        var inRoom = !!roomId;
        var msg = 'Zerar o cache deste aparelho?\n\nIsso apaga deste navegador: rascunho local, planos salvos em cache, nomes, metas e preferências' +
            (inRoom ? ', e sai da sala compartilhada atual' : '') +
            '.\n\nO plano guardado na sala compartilhada (para vocês dois) NÃO é apagado, e um backup em .json também não é afetado. A página vai recarregar do zero.';
        if (!global.confirm(msg)) return;
        cacheClearing = true;
        try { clearTimeout(saveTimer); } catch (e0) { /* ignore */ }
        saveTimer = null;
        try { if (chatOpen) closeChat(); } catch (e1) { /* ignore */ }
        try { if (nfsync && roomId) nfsync.leave(false); } catch (e2) { /* ignore */ }
        try {
            var toRemove = [];
            for (var i = 0; i < global.localStorage.length; i++) {
                var k = global.localStorage.key(i);
                if (k && k.indexOf('nossaFazenda.') === 0) toRemove.push(k);
            }
            toRemove.forEach(function (key) {
                try { global.localStorage.removeItem(key); } catch (e3) { /* ignore */ }
            });
        } catch (e4) { /* ignore */ }
        try { global.sessionStorage.removeItem(KEY_CLIENT); } catch (e5) { /* ignore */ }
        // se o navegador tiver armazenamento de cache (PWA/arquivos), limpa também
        try {
            if (global.caches && global.caches.keys) {
                global.caches.keys().then(function (names) {
                    (names || []).forEach(function (n) { try { global.caches.delete(n); } catch (e6) { /* ignore */ } });
                }).catch(function () {});
            }
        } catch (e7) { /* ignore */ }
        try {
            if (global.indexedDB && global.indexedDB.databases) {
                global.indexedDB.databases().then(function (dbs) {
                    (dbs || []).forEach(function (d) {
                        if (d && d.name) { try { global.indexedDB.deleteDatabase(d.name); } catch (e8) { /* ignore */ } }
                    });
                }).catch(function () {});
            }
        } catch (e9) { /* ignore */ }
        // recarrega do zero: sem o código da sala e com um parâmetro novo para o navegador buscar os arquivos atualizados
        try {
            var url = new URL(global.location.href);
            url.search = '';
            url.hash = '';
            url.searchParams.set('fresh', String(Date.now()));
            global.location.replace(url.toString());
        } catch (e10) {
            global.location.href = global.location.pathname;
        }
    }

    /* ------------------------------ contagem ------------------------------ */
    function spriteName(id) {
        if (spriteNames[id]) return spriteNames[id];
        var name = String(id || '').replace(/-/g, ' ');
        return name.charAt(0).toUpperCase() + name.slice(1);
    }
    global.getNFSpriteName = function (id) { return spriteNames[id]; };

    function buildSpriteNames() {
        var names = {};
        $('li.tools').each(function () {
            var $li = $(this);
            var id = $li.data('id');
            var type = $li.data('type');
            if (!id && !type) return;
            var text = $.trim($li.children('.link').clone().children().remove().end().text());
            if (!text) return;
            if (id && !names[id]) names[id] = text;
            if (type && !names[type]) names[type] = text;
        });
        spriteNames = names;
    }

    function renderCount() {
        var $content = $('#nf-count .content');
        if (!$content.length) return;
        var farm;
        try { farm = board.exportData(); } catch (e) { return; }
        var counts = {};
        (farm.tiles || []).forEach(function (t) { counts[t.type] = (counts[t.type] || 0) + 1; });
        (farm.buildings || []).forEach(function (b) { counts[b.type] = (counts[b.type] || 0) + 1; });
        var entries = Object.keys(counts).map(function (id) { return { id: id, name: spriteName(id), count: counts[id] }; });
        entries.sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'); });
        $content.empty();
        if (!entries.length) {
            $content.append($('<div class="count-report-row">').text('Nada colocado ainda — o mapa tá esperando vocês 🌱'));
            return;
        }
        entries.forEach(function (entry) {
            $content.append($('<div class="count-report-row">')
                .append($('<div class="count-report-name">').text(entry.name + ': '))
                .append($('<div class="count-report-count">').text(entry.count)));
        });
    }

    /* ------------------------------ welcome ------------------------------ */
    function showWelcome(mode) {
        welcomeMode = mode;
        var $w = $('#nf-welcome');
        $('#nf-welcome-name-a').val(profile.me || '');
        $('#nf-welcome-name-b').val(profile.love || '');
        if (mode === 'room') {
            $('#nf-welcome-love-label').prop('hidden', true);
            $('#nf-welcome-room').prop('hidden', false);
            $('#nf-welcome-hint').prop('hidden', true);
            $('#nf-welcome-continue').text('Entrar no nosso plano 💛');
            $('#nf-welcome-fresh').prop('hidden', true);
            $('#nf-welcome-name-a').attr('placeholder', 'Como o amor te chama?');
        } else {
            $('#nf-welcome-love-label').prop('hidden', false);
            $('#nf-welcome-room').prop('hidden', true);
            $('#nf-welcome-hint').prop('hidden', false);
            $('#nf-welcome-continue').text(continueDraft ? 'Continuar de onde paramos 💛' : 'Começar a planejar 💛');
            $('#nf-welcome-fresh').prop('hidden', !continueDraft);
            $('#nf-welcome-name-a').attr('placeholder', 'ex.: Myrella');
            $('#nf-welcome-name-b').attr('placeholder', 'ex.: Momolada <3');
        }
        $w.prop('hidden', false);
        setTimeout(function () {
            var el = document.getElementById('nf-welcome-name-a');
            if (el) try { el.focus(); } catch (e) { /* ignore */ }
        }, 60);
    }

    function hideWelcome() {
        $('#nf-welcome').prop('hidden', true);
    }

    function readWelcomeNames() {
        return {
            me: cleanStr($('#nf-welcome-name-a').val(), 20).trim(),
            love: cleanStr($('#nf-welcome-name-b').val(), 20).trim()
        };
    }

    function startFreshSolo(names) {
        meta = defaultMeta();
        meta.names = { me: names.me || '', love: names.love || '' };
        applyDoc(defaultDoc('regular'), { resetHistory: true });
        renderMetaUI();
        lastDocSnapshot = JSON.stringify(captureDoc());
        refreshLocalChanges();
        updateUndoButtons();
        saveNow();
        updateRoomUI();
        setSavePill('saved');
    }

    function onWelcomeContinue(e) {
        if (e) e.preventDefault();
        var names = readWelcomeNames();
        if (welcomeMode === 'room') {
            profile.me = names.me || profile.me || '';
            if (!profile.me) {
                // nome é opcional, mas ajuda o amor a saber quem está editando
                profile.me = 'Fazendeiro(a)';
            }
            writeJSON(KEY_PROFILE, profile);
            hideWelcome();
            if (nfsync) nfsync.setName(profile.me);
            startRoom(welcomeRoomId, false);
            return;
        }
        profile.me = names.me;
        profile.love = names.love;
        writeJSON(KEY_PROFILE, profile);
        hideWelcome();
        if (continueDraft) {
            meta.names = { me: names.me || meta.names.me || '', love: names.love || meta.names.love || '' };
            continueDraft = false;
            renderMetaUI();
            refreshLocalChanges();
            saveNow();
        } else {
            startFreshSolo(names);
        }
    }

    function onWelcomeFresh(e) {
        if (e) e.preventDefault();
        var names = readWelcomeNames();
        profile.me = names.me;
        profile.love = names.love;
        writeJSON(KEY_PROFILE, profile);
        continueDraft = false;
        hideWelcome();
        startFreshSolo(names);
    }

    /* ------------------------------ atalhos ------------------------------ */
    function isTypingTarget(e) {
        var t = e.target || {};
        var tag = (t.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
    }

    function onGlobalKeydown(e) {
        if (isTypingTarget(e)) return;
        var key = (e.key || '').toLowerCase();
        var mod = e.ctrlKey || e.metaKey;
        if (mod && key === 'z' && !e.shiftKey) {
            e.preventDefault();
            undo();
            return;
        }
        if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
            e.preventDefault();
            redo();
            return;
        }
        if (key === 'escape') {
            if (chatOpen) { closeChat(); return; }
            if ($('#nf-notes').hasClass('open')) { closeDrawer(); return; }
            if (!$('#nf-settings-modal').prop('hidden')) { closeModal('nf-settings-modal'); return; }
            if (!$('#nf-saves-modal').prop('hidden')) { closeModal('nf-saves-modal'); return; }
            if (!$('#nf-share-modal').prop('hidden')) { closeModal('nf-share-modal'); return; }
            if (stamping) { stopHeartStamp(); return; }
        }
    }

    /* ------------------------------ bindings ------------------------------ */
    function bindUI() {
        // menus de ferramentas
        $('.brush').on('click', function (e) {
            e.preventDefault();
            stopHeartStamp();
            board.deselectBuilding();
            board.brush.changeBrush($(this).data('type'), $(this).data('restriction'));
        });
        $('.building').on('click', function (e) {
            e.preventDefault();
            stopHeartStamp();
            board.placeBuilding($(this).data('id'), $(this).data('restriction'));
        });

        // mapas
        $('.switch-layout').on('click', function (e) {
            e.preventDefault();
            var name = $(this).data('layout');
            if (!layouts[name] || name === board.layout.name) return;
            stopHeartStamp();
            var doc = captureDoc();
            doc.layout = name;
            undoStack.push(lastDocSnapshot);
            if (undoStack.length > MAX_UNDO) undoStack.shift();
            redoStack = [];
            applyDoc(doc, { resetHistory: false });
            commitLocalApply();
        });

        // opções
        $('.toggle-highlight').on('click', function (e) {
            e.preventDefault();
            var $el = $(this);
            var type = $el.data('highlight');
            var on = !$el.hasClass('active');
            setToggle($el, on);
            if (on) board.showHighlights(type); else board.hideHighlights(type);
        });
        $('.greenhouse-switch').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            board.toggleGreenhouse(on ? 'greenhouse-fixed' : 'greenhouse');
        });
        $('.coordinates').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            if (on) board.showCoords(); else board.hideCoords();
        });
        $('.hide-stuff').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            if (on) board.showStuff(); else board.hideStuff();
        });
        $('.brush-overwrite').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            board.brush.overwriting = on;
        });
        $('.freemode').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            board.brush.freemode = on;
        });
        $('.count-switch').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            $('#nf-count').toggle(on);
            if (on) renderCount();
        });
        $('.tooltip-switch').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            if (on) board.tooltipsOn(); else board.tooltipsOff();
        });
        $('.restriction-check').on('click', function (e) {
            e.preventDefault();
            var on = !$(this).hasClass('active');
            setToggle($(this), on);
            board.restrictionCheck = on;
        });
        $('.building-layer').on('click', function (e) { e.preventDefault(); board.drawDataLayer(board.restrictionMap.buildable); });
        $('.tillable-layer').on('click', function (e) { e.preventDefault(); board.drawDataLayer(board.restrictionMap.tillable); });
        $('.accessibility-layer').on('click', function (e) { e.preventDefault(); board.drawDataLayer(board.restrictionMap.accessable || board.restrictionMap.accessible); });
        $('.clear-layer').on('click', function (e) { e.preventDefault(); board.removeDataLayers(); });

        $('#nf-count-close').on('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            setToggle($('.count-switch'), false);
            $('#nf-count').hide();
        });

        // histórico
        $('#nf-undo').on('click', function (e) { e.preventDefault(); undo(); });
        $('#nf-redo').on('click', function (e) { e.preventDefault(); redo(); });

        // cantinho / compartilhar
        $('#nf-notes-btn').on('click', function (e) { e.preventDefault(); openDrawer(); });
        $('#nf-notes-close, #nf-drawer-backdrop').on('click', function (e) { e.preventDefault(); closeDrawer(); });
        $('#nf-share-btn').on('click', function (e) { e.preventDefault(); openShareModal(); });
        $('[data-close]').on('click', function (e) { e.preventDefault(); closeModal($(this).data('close')); });

        // campos do cantinho
        $('#nf-name-me').on('input', function () {
            meta.names.me = cleanStr(this.value, 20);
            profile.me = meta.names.me;
            writeJSON(KEY_PROFILE, profile);
            updateTitle();
            onMetaChanged();
        });
        $('#nf-name-love').on('input', function () {
            meta.names.love = cleanStr(this.value, 20);
            profile.love = meta.names.love;
            writeJSON(KEY_PROFILE, profile);
            updateTitle();
            onMetaChanged();
        });
        $('#nf-note').on('input', function () {
            meta.note = cleanStr(this.value, 1200);
            onMetaChanged();
        });
        $('#nf-goal-form').on('submit', function (e) {
            e.preventDefault();
            var text = cleanStr($('#nf-goal-input').val(), 90).trim();
            if (!text) return;
            if (meta.goals.length >= 60) { toast('Já são 60 metas! Bora concluir algumas 😄'); return; }
            meta.goals.push({ id: randId(8), text: text, done: false });
            $('#nf-goal-input').val('');
            renderMetaUI({ keepInputs: true });
            scheduleSave();
            if (nfsync && roomId) nfsync.localChanged();
        });
        $('#nf-heart-stamp').on('click', function (e) { e.preventDefault(); startHeartStamp(); });

        // compartilhar
        $('#nf-create-room').on('click', function (e) { e.preventDefault(); configureRoom(); });
        $('#nf-copy-link').on('click', function (e) {
            e.preventDefault();
            if (!roomId) return;
            var url = buildRoomUrl(roomId);
            $('#nf-share-url').val(url);
            copyText(url, 'Link copiado! Agora é só mandar pro amor 💌');
        });
        $('#nf-leave-room').on('click', function (e) {
            e.preventDefault();
            if (!roomId) return;
            leaveRoom(false);
            updateShareModal();
        });
        $('#nf-wave-btn').on('click', function (e) { e.preventDefault(); sendLoveEvent('wave'); });
        $('#nf-kiss-btn').on('click', function (e) { e.preventDefault(); sendLoveEvent('kiss'); });

        // configurações
        $('#nf-settings-btn').on('click', function (e) { e.preventDefault(); openSettings(); });
        $('#nf-set-farm').on('change', function () { switchFarmLayout($(this).val()); });
        $('#nf-set-greenhouse').on('change', function () {
            var want = $(this).val() === 'fixed';
            var cur = !!(board.greenhouse && board.greenhouse.type === 'greenhouse-fixed');
            if (want !== cur) board.toggleGreenhouse(want ? 'greenhouse-fixed' : 'greenhouse');
            setToggle($('.greenhouse-switch'), want);
            nudgeLocalChange();
        });
        $('#nf-set-season').on('change', function () {
            var season = $(this).val();
            if (['spring', 'summer', 'fall', 'winter'].indexOf(season) === -1) season = 'spring';
            board.currentSeason = season;
            board.applySeason(season);
            nudgeLocalChange();
        });
        $('#nf-set-collision').on('change', function () {
            var on = $(this).val() === 'on';
            setToggle($('.restriction-check'), on);
            board.restrictionCheck = on;
            nudgeLocalChange();
        });
        $('#nf-set-hl-sprinkler, #nf-set-hl-scarecrow, #nf-set-hl-bee, #nf-set-hl-junimo').on('change', function () {
            var map = { 'nf-set-hl-sprinkler': 'sprinkler', 'nf-set-hl-scarecrow': 'scarecrow', 'nf-set-hl-bee': 'hive', 'nf-set-hl-junimo': 'junimo' };
            var type = map[this.id], on = this.checked;
            setToggle($(HIGHLIGHT_CLASSES[type]), on);
            if (on) board.showHighlights(type); else board.hideHighlights(type);
            nudgeLocalChange();
        });
        $('#nf-set-grid').on('change', function () {
            var on = this.checked;
            setToggle($('.hide-stuff'), on);
            if (on) board.showStuff(); else board.hideStuff();
            nudgeLocalChange();
        });
        $('#nf-set-sound').on('change', function () {
            prefs.chatSound = !!this.checked;
            savePrefs();
        });
        $('#nf-set-zoom').on('input change', function () {
            var z = Math.max(50, Math.min(150, +this.value || 100)) / 100;
            applyZoom(z);
            $('#nf-set-zoom-val').text(Math.round(z * 100) + '%');
        });
        $('#nf-settings-reset').on('click', function (e) {
            e.preventDefault();
            applyOptions(defaultOptions());
            nudgeLocalChange();
            applyZoom(1);
            prefs.chatSound = true;
            savePrefs();
            syncSettingsUI();
            toast('Configurações restauradas. ⚙️');
        });

        // salvos
        $('#nf-saves-btn').on('click', function (e) { e.preventDefault(); openSaves(); });
        $('#nf-saves-png').on('click', function (e) { e.preventDefault(); exportPng(); });
        $('#nf-saves-json').on('click', function (e) { e.preventDefault(); exportJson(); });
        $('#nf-saves-import').on('click', function (e) { e.preventDefault(); closeModal('nf-saves-modal'); $('#nf-import-file').trigger('click'); });

        // exportar / importar / resetar
        $('#nf-export-png').on('click', function (e) { e.preventDefault(); exportPng(); });
        $('#nf-export-json').on('click', function (e) { e.preventDefault(); exportJson(); });
        $('#nf-import-json').on('click', function (e) { e.preventDefault(); $('#nf-import-file').trigger('click'); });
        $('#nf-import-file').on('change', function () {
            if (this.files && this.files[0]) importJsonFile(this.files[0]);
            this.value = '';
        });
        $('#nf-reset').on('click', function (e) { e.preventDefault(); resetMap(); });
        $('#nf-clear-cache, #nf-clear-cache-drawer').on('click', function (e) { e.preventDefault(); clearAppCache(); });

        // welcome
        $('#nf-welcome-continue').on('click', onWelcomeContinue);
        $('#nf-welcome-fresh').on('click', onWelcomeFresh);
        $('#nf-welcome input').on('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); onWelcomeContinue(e); }
        });

        // contagem
        global.addEventListener('updateCount', function () {
            if (isOn('.count-switch')) renderCount();
        });

        // chat
        $('#nf-chat-form').on('submit', function (e) {
            e.preventDefault();
            var input = document.getElementById('nf-chat-input');
            var val = input ? input.value : '';
            if (input) input.value = '';
            sendChatText(val);
        });
        $('#nf-chat-fab').on('click', function (e) { e.preventDefault(); if (chatOpen) closeChat(); else openChat(); });
        $('#nf-chat-emote-btn').on('click', function (e) { e.preventDefault(); toggleEmotePanel(); });
        $(document).on('keydown', onChatKeydown);

        // teclado global
        $(global).on('keydown', onGlobalKeydown);

        // carimbo de coração (fase de captura, antes do board)
        var ed = document.getElementById('nf-editor');
        if (ed) ed.addEventListener('mousedown', onEditorMouseDownCapture, true);

        // presença ao voltar pra aba
        $(document).on('visibilitychange', function () {
            if (!document.hidden && nfsync && roomId && nfsync.isConnected()) nfsync.kickPresence();
        });

        // ao fechar a aba, salva na hora e tenta avisar que saiu (o LWT do MQTT cobre quedas bruscas)
        $(global).on('pagehide', function () {
            if (!cacheClearing) {
                try { if (board) saveNow(); } catch (e) { /* ignore */ }
            }
            if (nfsync && roomId) { try { nfsync.leave(true); } catch (e) { /* ignore */ } }
        });
    }

    /* ------------------------------- boot ------------------------------- */
    function boot() {
        profile = readJSON(KEY_PROFILE, { me: '', love: '' }) || {};
        profile.me = cleanStr(profile.me, 20).trim();
        profile.love = cleanStr(profile.love, 20).trim();

        prefs = readJSON(KEY_PREFS, { zoom: 1, chatSound: true }) || { zoom: 1, chatSound: true };
        prefs.zoom = Math.max(0.5, Math.min(1.5, +prefs.zoom || 1));
        prefs.chatSound = prefs.chatSound !== false;

        try {
            clientId = global.sessionStorage.getItem(KEY_CLIENT) || '';
            if (!/^[a-z0-9]{10,24}$/.test(clientId)) {
                clientId = (global.NFSync && global.NFSync.makeClientId) ? global.NFSync.makeClientId() : randId(14);
                global.sessionStorage.setItem(KEY_CLIENT, clientId);
            }
        } catch (e) {
            clientId = (global.NFSync && global.NFSync.makeClientId) ? global.NFSync.makeClientId() : randId(14);
        }

        clientTag = (clientId + 'zzzz').slice(0, 4);

        buildSpriteNames();

        // board inicial (mapa padrão)
        applying = true;
        try {
            switchLayout('regular', null);
            applyOptions(defaultOptions());
            meta = defaultMeta();
            stamps = {};
            lastFlat = {};
            stampMissing(nowMs());
            syncBaseline();
        } finally {
            applying = false;
        }
        updateUndoButtons();

        bindUI();
        createSync();

        var roomParam = getRoomFromUrl();
        if (roomParam) {
            welcomeRoomId = roomParam;
            if (!profile.me) {
                showWelcome('room');
            } else {
                if (nfsync) nfsync.setName(profile.me);
                startRoom(roomParam, false);
            }
        } else {
            var draft = readJSON(KEY_DRAFT, null);
            if (draft && draft.doc) {
                applying = true;
                try {
                    applyDoc(sanitizeDoc(draft.doc), { resetHistory: true });
                    meta = sanitizeMeta(draft.meta);
                    if ((!meta.names.me && !meta.names.love) && (profile.me || profile.love)) {
                        meta.names = { me: profile.me, love: profile.love };
                    }
                    stamps = sanitizeStamps(draft.stamps);
                    stampMissing(draft.ts || nowMs());
                    syncBaseline();
                    renderMetaUI();
                } finally { applying = false; }
                if (!profile.me && !profile.love) {
                    continueDraft = true;
                    showWelcome('solo');
                }
            } else {
                meta = defaultMeta();
                meta.names = { me: profile.me, love: profile.love };
                applying = true;
                try {
                    applyDoc(defaultDoc('regular'), { resetHistory: true });
                    stamps = {};
                    lastFlat = {};
                    lastDocSnapshot = JSON.stringify(captureDoc());
                    refreshLocalChanges();
                    renderMetaUI();
                    if (profile.me || profile.love) saveNow();
                } finally { applying = false; }
                if (!profile.me && !profile.love) {
                    continueDraft = false;
                    showWelcome('solo');
                }
            }
        }

        updateRoomUI();
        setSavePill('saved');
        $('#nf-loader').fadeOut(260);

        initialized = true;
        setInterval(tick, 380);
    }

    $(function () {
        // a declaração de amor abre primeiro, em cima de tudo, em todo início do app
        try { initLoveSplash(); } catch (e) { /* nunca impede o planejador de abrir */ }
        try {
            boot();
        } catch (err) {
            if (global.console && console.error) console.error('Falha ao iniciar Nossa Fazenda', err);
            $('#nf-loader').hide();
            var wrap = document.getElementById('nf-toasts');
            if (wrap) {
                var el = document.createElement('div');
                el.className = 'nf-toast';
                el.textContent = 'Ops! Algo deu errado ao carregar o planejador. Recarregue a página, por favor. 🙏';
                wrap.appendChild(el);
            }
        }
    });

    /* API de depuração / testes */
    global.NFApp = {
        undo: undo,
        redo: redo,
        captureDoc: captureDoc,
        captureState: captureState,
        getBoard: function () { return board; },
        getMeta: function () { return meta; },
        getRoomId: function () { return roomId; },
        getPartner: function () { return partner; },
        getSyncStatus: function () { return syncStatus; },
        createRoom: configureRoom,
        startRoom: startRoom,
        leaveRoom: leaveRoom,
        sendEvent: sendLoveEvent,
        openDrawer: openDrawer,
        closeDrawer: closeDrawer,
        openShare: openShareModal,
        stampHeartAt: function (x, y) { return stampHeart(x, y); },
        saveNow: saveNow,
        toast: toast,
        clearCache: clearAppCache,
        openSettings: openSettings,
        openSaves: openSaves,
        applyZoom: applyZoom,
        getPrefs: function () { return prefs; },
        chat: {
            open: openChat,
            close: closeChat,
            send: sendChatText,
            isOpen: function () { return chatOpen; }
        },
        _lwwMerge: lwwMerge,
        _flattenState: flattenState,
        _sanitizeDoc: sanitizeDoc,
        _sanitizeMeta: sanitizeMeta,
        getStamps: function () { return stamps; },
        getSnapshot: function () { return lastDocSnapshot; }
    };
})(jQuery, window);
