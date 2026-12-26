/* =====================================================================
 * Nossa Fazenda 💛 — sincronização do plano do casal
 *
 * Transporte sem servidor próprio:
 *  - MQTT público da HiveMQ (wss://broker.hivemq.com:8884/mqtt)
 *  - tópicos: nossafazenda/v1/<sala>/state     (mensagem retida = plano salvo)
 *             nossafazenda/v1/<sala>/presence  (quem está online agora)
 *             nossafazenda/v1/<sala>/events    (oi, beijinho, coração plantado)
 *
 * Os conflitos NÃO são resolvidos aqui: o app mantém um estado LWW
 * (last-write-wins por item, com carimbos de tempo) e faz a união dos
 * estados (merge comutativo/idempotente). Este módulo só entrega os
 * estados remotos ao app e publica o que o app mandar.
 * ===================================================================== */
(function (global) {
    'use strict';

    var BROKER_URL = 'wss://broker.hivemq.com:8884/mqtt';
    var TOPIC_ROOT = 'nossafazenda/v1/';
    var PRESENCE_EVERY_MS = 15000;
    var PRESENCE_STALE_MS = 46000;
    var INITIAL_WAIT_MS = 2400;
    var PUBLISH_DEBOUNCE_MS = 420;
    var PUBLISH_MIN_GAP_MS = 900;
    var EVENT_MIN_GAP_MS = 2200;

    function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
    function log() {
        if (global.console && console.log && global.NF_DEBUG) {
            console.log.apply(console, ['[NFSync]'].concat([].slice.call(arguments)));
        }
    }

    function randomAlnum(len) {
        var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        var out = '';
        var buf = null;
        if (global.crypto && global.crypto.getRandomValues) {
            buf = new Uint8Array(len);
            global.crypto.getRandomValues(buf);
        }
        for (var i = 0; i < len; i++) {
            var r = buf ? buf[i] : Math.floor(Math.random() * 256);
            out += chars.charAt(r % chars.length);
        }
        return out;
    }

    function encodeTopicPart(s) {
        // ids de sala são [a-z0-9-]; nada de curingas (#, +) ou barras
        return String(s || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48);
    }

    function NFSync(opts) {
        this.opts = opts || {};
        this.me = this.opts.clientId;
        this.name = this.opts.name || '';
        this.client = null;
        this.roomId = null;
        this.connected = false;
        this.subscribed = false;
        this.gotRetained = false;
        this.status = 'closed';
        this.partner = null;           // { id, name, lastSeen }
        this.initialTimer = null;
        this.pendingTimer = null;
        this.seedTimer = null;
        this.presenceTimer = null;
        this.partnerTimer = null;
        this.lastPresenceSent = 0;
        this.lastReplyAt = 0;
        this.lastPublishAt = 0;
        this.lastEventAt = 0;
        this.rev = 0;
    }

    NFSync.makeRoomId = function () {
        return 'amor-' + randomAlnum(12);
    };

    NFSync.makeClientId = function () {
        return randomAlnum(14);
    };

    NFSync.prototype._topics = function () {
        var base = TOPIC_ROOT + this.roomId;
        return { state: base + '/state', presence: base + '/presence', events: base + '/events' };
    };

    NFSync.prototype._setStatus = function (status, detail) {
        if (this.status === status && status !== 'connecting') return;
        this.status = status;
        if (this.opts.onStatus) this.opts.onStatus(status, detail || {});
    };

    NFSync.prototype.setName = function (name) {
        this.name = name || '';
        if (this.connected && this.roomId) this._sendPresence(true);
    };

    /** Entra numa sala. O app já carregou (ou não) o estado local antes de chamar. */
    NFSync.prototype.join = function (roomId) {
        this.leave(true);
        var clean = encodeTopicPart(roomId);
        if (!clean) return false;
        this.roomId = clean;
        this.connected = false;
        this.subscribed = false;
        this.gotRetained = false;
        this.partner = null;
        this.rev = 0;
        this._connect();
        return true;
    };

    NFSync.prototype._connect = function () {
        var self = this;
        var t = this._topics();
        if (!global.mqtt || !global.WebSocket) {
            this._setStatus('offline', { reason: 'sem-suporte' });
            return;
        }
        this._setStatus('connecting', {});
        var client;
        try {
            client = global.mqtt.connect(BROKER_URL, {
                clientId: 'nf' + this.me,
                clean: true,
                connectTimeout: 9000,
                reconnectPeriod: 3500,
                keepalive: 25,
                protocolVersion: 4,
                will: {
                    topic: t.presence,
                    payload: JSON.stringify({ id: this.me, name: this.name, ts: Date.now(), off: true }),
                    qos: 0,
                    retain: false
                }
            });
        } catch (e) {
            log('falha ao criar cliente', e);
            this._setStatus('offline', { reason: 'conexao' });
            return;
        }
        this.client = client;

        client.on('connect', function () {
            if (self.client !== client) return;
            self._onConnect();
        });
        client.on('reconnect', function () {
            if (self.client !== client) return;
            self.connected = false;
            self.subscribed = false;
            self._setStatus('connecting', { reconnecting: true });
        });
        client.on('offline', function () {
            if (self.client !== client) return;
            self.connected = false;
            self.subscribed = false;
            self._setStatus('offline', {});
        });
        client.on('close', function () {
            if (self.client !== client) return;
            if (self.status !== 'closed' && self.status !== 'offline') {
                self.connected = false;
                self.subscribed = false;
                self._setStatus('offline', {});
            }
        });
        client.on('error', function (err) {
            if (self.client !== client) return;
            log('erro', err && err.message);
            self._setStatus('offline', { reason: (err && err.message) || 'erro' });
        });
        client.on('message', function (topic, payload) {
            if (self.client !== client) return;
            self._onMessage(topic, payload);
        });
    };

    NFSync.prototype._onConnect = function () {
        var self = this;
        var client = this.client;
        var t = this._topics();
        this.connected = true;
        this.gotRetained = false;
        this._setStatus('connecting', { subscribing: true });
        this._clearTimer('initial');
        this._clearTimer('pending');

        // mqtt.js espera um mapa { topico: { qos } }
        var subscription = {};
        subscription[t.state] = { qos: 1 };
        subscription[t.presence] = { qos: 0 };
        subscription[t.events] = { qos: 0 };
        client.subscribe(subscription, function (err, granted) {
            if (self.client !== client) return;
            if (err) {
                log('subscribe falhou', err && err.message);
                self._setStatus('offline', { reason: 'inscricao' });
                return;
            }
            log('inscrito', granted);
            self.subscribed = true;
            self._setStatus('live', {});
            self.initialTimer = setTimeout(function () {
                self.initialTimer = null;
                if (self.client !== client || !self.connected) return;
                if (!self.gotRetained) {
                    self._seedOrWait();
                } else if (self.opts.onConnectedAndSynced) {
                    self.opts.onConnectedAndSynced();
                }
                self._sendPresence(true);
            }, INITIAL_WAIT_MS);
        });

        this._startTimers();
    };

    NFSync.prototype._seedOrWait = function () {
        // Ninguém publicou nada nesta sala ainda. Quem criou a sala (ou tem o plano em cache) semeia.
        var self = this;
        var seed = null;
        try { seed = this.opts.getSeedState ? this.opts.getSeedState() : null; } catch (e) { log('seed falhou', e); }
        if (seed && seed.doc && seed.meta) {
            log('semeando a sala');
            this.publishState(seed);
        } else {
            this._clearTimer('seed');
            this.seedTimer = setTimeout(function () {
                self.seedTimer = null;
                if (self.connected && !self.gotRetained) self._seedOrWait();
            }, 3000);
        }
    };

    NFSync.prototype._startTimers = function () {
        var self = this;
        this._clearTimer('presenceTimer');
        this._clearTimer('partnerTimer');
        this.presenceTimer = setInterval(function () {
            if (!self.connected) return;
            if (global.document && global.document.visibilityState === 'hidden') return;
            self._sendPresence(false);
        }, PRESENCE_EVERY_MS);
        this.partnerTimer = setInterval(function () {
            self._checkPartner();
        }, 4000);
    };

    NFSync.prototype._clearTimer = function (name) {
        if (this[name]) {
            if (name === 'presenceTimer' || name === 'partnerTimer') clearInterval(this[name]);
            else clearTimeout(this[name]);
            this[name] = null;
        }
    };

    NFSync.prototype._sendPresence = function (force) {
        if (!this.connected || !this.client || !this.roomId) return;
        var now = Date.now();
        if (!force && now - this.lastPresenceSent < PRESENCE_EVERY_MS - 800) return;
        this.lastPresenceSent = now;
        try {
            this.client.publish(this._topics().presence, JSON.stringify({
                id: this.me, name: this.name || '', ts: now
            }), { qos: 0, retain: false });
        } catch (e) { log('presence erro', e); }
    };

    NFSync.prototype.kickPresence = function () {
        this._sendPresence(true);
    };

    NFSync.prototype._handlePresence = function (text) {
        var p;
        try { p = JSON.parse(text); } catch (e) { return; }
        if (!p || !p.id || p.id === this.me) return;
        if (p.off) {
            if (this.partner && this.partner.id === p.id) {
                this.partner = null;
                if (this.opts.onPartner) this.opts.onPartner(null);
            }
            return;
        }
        var now = Date.now();
        var isNew = !this.partner || this.partner.id !== p.id || (now - this.partner.lastSeen > PRESENCE_STALE_MS);
        this.partner = { id: String(p.id), name: String(p.name || 'Amor').slice(0, 24), lastSeen: now };
        if (this.opts.onPartner) this.opts.onPartner({ id: this.partner.id, name: this.partner.name, online: true });
        // Responde na hora se o amor acabou de entrar (para ele nos ver rapidinho),
        // sem entrar em pingue-pongue com os heartbeats.
        var freshAnnounce = typeof p.ts === 'number' && Math.abs(now - p.ts) < 3500;
        if (isNew || (freshAnnounce && now - (this.lastReplyAt || 0) > 4000)) {
            this.lastReplyAt = now;
            this._sendPresence(true);
        }
    };

    NFSync.prototype._checkPartner = function () {
        if (this.partner && Date.now() - this.partner.lastSeen > PRESENCE_STALE_MS) {
            this.partner = null;
            if (this.opts.onPartner) this.opts.onPartner(null);
        }
    };

    NFSync.prototype.sendEvent = function (type) {
        if (!this.connected || !this.client || !this.roomId) return false;
        var now = Date.now();
        if (now - this.lastEventAt < EVENT_MIN_GAP_MS) return true;
        this.lastEventAt = now;
        var evt = { type: type, id: this.me, name: this.name || '', ts: now, n: randomAlnum(6) };
        try {
            this.client.publish(this._topics().events, JSON.stringify(evt), { qos: 0, retain: false });
            return true;
        } catch (e) {
            return false;
        }
    };

    NFSync.prototype._handleEvent = function (text) {
        var e;
        try { e = JSON.parse(text); } catch (err) { return; }
        if (!e || !e.type || !e.id || e.id === this.me) return;
        if (typeof e.ts !== 'number' || Math.abs(Date.now() - e.ts) > 25000) return;
        if (['wave', 'kiss', 'heart'].indexOf(e.type) === -1) return;
        if (this.opts.onEvent) this.opts.onEvent({ type: e.type, name: String(e.name || 'Amor').slice(0, 24) });
    };

    NFSync.prototype._onMessage = function (topic, payload) {
        var text = payload ? payload.toString() : '';
        var t = this._topics();
        if (topic === t.state) this._handleState(text);
        else if (topic === t.presence) this._handlePresence(text);
        else if (topic === t.events) this._handleEvent(text);
    };

    NFSync.prototype._handleState = function (text) {
        var remote;
        try { remote = JSON.parse(text); } catch (e) { return; }
        if (!remote || remote.v !== 1 || typeof remote.by !== 'string' || !remote.by ||
            !remote.doc || typeof remote.doc !== 'object' || !remote.meta || typeof remote.meta !== 'object') {
            return;
        }
        if (this.opts.sanitizeState) {
            var clean = this.opts.sanitizeState(remote);
            if (!clean) return;
            remote = clean;
        }
        this.gotRetained = true;
        if (remote.by === this.me) return; // nosso próprio eco
        if (typeof remote.rev === 'number' && remote.rev > this.rev) this.rev = remote.rev;
        if (this.opts.onRemoteState) {
            try {
                this.opts.onRemoteState(remote);
            } catch (e) {
                log('onRemoteState falhou', e);
                if (global.console && console.error) console.error('Falha ao aplicar estado remoto', e);
            }
        }
    };

    NFSync.prototype.localChanged = function () {
        if (!this.roomId || !this.connected) return;
        this._schedulePublish(PUBLISH_DEBOUNCE_MS);
    };

    NFSync.prototype._schedulePublish = function (delay) {
        var self = this;
        if (!this.roomId || !this.connected || this.pendingTimer) return;
        var now = Date.now();
        var wait = Math.max(delay || 0, this.lastPublishAt + PUBLISH_MIN_GAP_MS - now);
        this.pendingTimer = setTimeout(function () {
            self.pendingTimer = null;
            if (!self.connected || !self.roomId) return;
            var local = self.opts.getLocalState ? self.opts.getLocalState() : null;
            if (local) self.publishState(local);
        }, wait);
    };

    NFSync.prototype._envelope = function (state) {
        this.rev = Math.max(Date.now(), this.rev + 1);
        return {
            v: 1,
            rev: this.rev,
            by: this.me,
            byName: this.name || '',
            updatedAt: Date.now(),
            doc: state.doc,
            meta: state.meta,
            stamps: state.stamps || {}
        };
    };

    /** Publica um estado completo (retido). Usado para edições locais e para o resultado de merges. */
    NFSync.prototype.publishState = function (state) {
        if (!this.connected || !this.client || !this.roomId || !state) return;
        var env = this._envelope(state);
        this.lastPublishAt = Date.now();
        log('publicando', 'rev=' + env.rev, 'por=' + env.byName, 'tiles=' + ((env.doc.farm && env.doc.farm.tiles.length) || 0), 'buildings=' + ((env.doc.farm && env.doc.farm.buildings.length) || 0));
        try {
            this.client.publish(this._topics().state, JSON.stringify(env), { qos: 1, retain: true });
        } catch (e) {
            log('publish erro', e);
        }
    };

    NFSync.prototype.leave = function (silent) {
        var client = this.client;
        var t = this.roomId ? this._topics() : null;
        this._clearTimer('initial');
        this._clearTimer('pending');
        this._clearTimer('seed');
        this._clearTimer('presenceTimer');
        this._clearTimer('partnerTimer');
        this.client = null;
        this.connected = false;
        this.subscribed = false;
        this.roomId = null;
        this.partner = null;
        this.lastReplyAt = 0;
        this.lastPresenceSent = 0;
        if (client) {
            try {
                if (t && client.connected) {
                    client.publish(t.presence, JSON.stringify({ id: this.me, name: this.name || '', ts: Date.now(), off: true }), { qos: 0, retain: false });
                }
            } catch (e) { /* ignore */ }
            try {
                if (!silent) {
                    setTimeout(function () { try { client.end(true); } catch (e) {} }, 120);
                } else {
                    client.end(true);
                }
            } catch (e) { /* ignore */ }
        }
        if (!silent) {
            this._setStatus('closed', {});
            if (this.opts.onPartner) this.opts.onPartner(null);
        }
    };

    NFSync.prototype.getPartner = function () { return this.partner; };
    NFSync.prototype.isConnected = function () { return this.connected && !!this.roomId; };

    global.NFSync = NFSync;
})(window);
