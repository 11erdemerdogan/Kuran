/**
 * Ufuk — Real TV Casting, 4-Digit Pairing Code Remote & Second-Screen Sync
 * Zero server / zero API keys / 100% free.
 *
 * Transports:
 * 1) Cross-device WSS MQTT Relay (iPhone Chrome/Safari ↔ Smart TV Browser via 4-digit code + QR)
 * 2) BroadcastChannel + postMessage (same-device second window / extended display)
 * 3) W3C Presentation API (Chromecast / wireless display on Chrome/Edge/Android)
 */

const CHANNEL_NAME = 'ufuk_tv_sync_v1';
const MQTT_CDN = 'https://cdn.jsdelivr.net/npm/mqtt@5.10.3/dist/mqtt.min.js';
const QR_CDN_VER = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];

function topicFor(code) {
  return `ufuk_q_tv_v1/${String(code).replace(/\D/g, '').slice(0, 4)}/msg`;
}

function generate4DigitCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function loadScriptOnce(src, globalCheck) {
  if (globalCheck()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Script load failed')));
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

export async function renderQrSvg(text, cellSize = 4) {
  try {
    await loadScriptOnce(QR_CDN_VER, () => typeof window.qrcode === 'function');
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag(cellSize, 2);
  } catch {
    return '';
  }
}

export class TvCastController {
  constructor({ onReceiveState, onReceiveCommand, onStatusChange, onToast } = {}) {
    this.onReceiveState = onReceiveState;
    this.onReceiveCommand = onReceiveCommand;
    this.onStatusChange = onStatusChange;
    this.onToast = onToast;

    this.channel = null;
    this.presentationRequest = null;
    this.senderConn = null;
    this.receiverConns = new Set();
    this.popupWin = null;
    this.isReceiver = false;

    // 4-digit pairing relay state
    this.mqttClient = null;
    this.pairCode = '';
    this.pairRole = ''; // 'tv' | 'remote' | ''
    this.pairConnected = false;
    this.remotePeerSeen = false;
    this.clientId = `ufuk_${Math.random().toString(36).slice(2, 10)}`;

    this._initChannel();
    this._initPresentationReceiver();
  }

  _initChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (evt) => {
        if (evt?.data?.type === 'ufuk-tv-state' && evt.data.payload) {
          this.onReceiveState?.(evt.data.payload);
        }
      };
    } catch {
      this.channel = null;
    }
  }

  _initPresentationReceiver() {
    const rx = typeof navigator !== 'undefined' ? navigator.presentation?.receiver : null;
    if (!rx?.connectionList) return;
    this.isReceiver = true;
    rx.connectionList
      .then((list) => {
        const wireConn = (conn) => {
          this.receiverConns.add(conn);
          conn.addEventListener('message', (evt) => {
            try {
              const msg = typeof evt.data === 'string' ? JSON.parse(evt.data) : evt.data;
              if (msg?.type === 'ufuk-tv-state' && msg.payload) {
                this.onReceiveState?.(msg.payload);
              }
            } catch {}
          });
          conn.addEventListener('close', () => this.receiverConns.delete(conn));
          conn.addEventListener('terminate', () => this.receiverConns.delete(conn));
        };
        list.connections.forEach(wireConn);
        list.addEventListener('connectionavailable', (e) => wireConn(e.connection));
      })
      .catch(() => {});
  }

  buildTvUrl(page = 1) {
    const p = Math.max(1, Math.min(604, Number(page) || 1));
    return `${window.location.origin}${window.location.pathname}#tv/${p}`;
  }

  buildRemoteUrl(code) {
    const c = String(code || this.pairCode || '').replace(/\D/g, '').slice(0, 4);
    return `${window.location.origin}${window.location.pathname}#remote/${c}`;
  }

  get hasActiveCast() {
    const connOpen = this.senderConn && this.senderConn.state === 'connected';
    const popupOpen = this.popupWin && !this.popupWin.closed;
    return Boolean(connOpen || popupOpen || (this.pairConnected && this.pairCode));
  }

  _emitStatus() {
    this.onStatusChange?.({
      active: this.hasActiveCast,
      pairCode: this.pairCode,
      pairRole: this.pairRole,
      pairConnected: this.pairConnected,
      remotePeerSeen: this.remotePeerSeen
    });
  }

  async _ensureMqttConnected(code, role) {
    const clean = String(code || '').replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) throw new Error('4 haneli kod girin');

    if (this.mqttClient && this.pairCode === clean && this.pairRole === role && this.pairConnected) {
      return this.pairCode;
    }
    this.disconnectPair(false);

    this.pairCode = clean;
    this.pairRole = role;
    this.remotePeerSeen = false;
    await loadScriptOnce(MQTT_CDN, () => typeof window.mqtt?.connect === 'function');

    const topic = topicFor(clean);
    let lastErr = null;
    for (const brokerUrl of MQTT_BROKERS) {
      try {
        const client = window.mqtt.connect(brokerUrl, {
          clientId: this.clientId,
          clean: true,
          connectTimeout: 5500,
          reconnectPeriod: 4000
        });
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => {
            try { client.end(true); } catch {}
            reject(new Error('timeout'));
          }, 6000);
          client.once('connect', () => {
            clearTimeout(t);
            resolve();
          });
          client.once('error', (err) => {
            clearTimeout(t);
            try { client.end(true); } catch {}
            reject(err);
          });
        });

        this.mqttClient = client;
        this.pairConnected = true;

        client.subscribe(topic, { qos: 0 });
        client.on('message', (_t, buf) => {
          try {
            const msg = JSON.parse(buf.toString());
            if (!msg || msg.from === this.clientId) return;
            this.remotePeerSeen = true;
            if (msg.type === 'ufuk-tv-state' && msg.payload) {
              this.onReceiveState?.(msg.payload);
            } else if (msg.type === 'ufuk-tv-cmd' && msg.cmd) {
              this.onReceiveCommand?.(msg.cmd, msg.payload);
            } else if (msg.type === 'ufuk-tv-hello') {
              this._emitStatus();
            }
          } catch {}
        });
        client.on('close', () => {
          if (this.mqttClient === client) {
            this.pairConnected = false;
            this._emitStatus();
          }
        });

        // Announce presence
        this._publishMqtt({ type: 'ufuk-tv-hello', role });
        this._emitStatus();
        return clean;
      } catch (err) {
        lastErr = err;
      }
    }
    this.pairConnected = false;
    this._emitStatus();
    throw lastErr || new Error('Bağlantı kurulamadı');
  }

  _publishMqtt(msg) {
    if (!this.mqttClient || !this.pairConnected || !this.pairCode) return;
    try {
      const payload = JSON.stringify({ ...msg, from: this.clientId, ts: Date.now() });
      this.mqttClient.publish(topicFor(this.pairCode), payload, { qos: 0, retain: false });
    } catch {}
  }

  /** Start hosting a TV screen session with a fresh (or given) 4-digit pairing code */
  async hostTvPair(preferredCode = '') {
    const code = /^\d{4}$/.test(String(preferredCode)) ? String(preferredCode) : generate4DigitCode();
    return this._ensureMqttConnected(code, 'tv');
  }

  /** Join an existing TV screen session from iPhone / phone as a remote control */
  async joinAsRemote(code) {
    return this._ensureMqttConnected(code, 'remote');
  }

  /** Send a remote command (step ayah, play/pause, reciter, meal, tafsir, theme, layout, scale) */
  sendCommand(cmd, payload = {}) {
    const msg = { type: 'ufuk-tv-cmd', cmd, payload, from: this.clientId, ts: Date.now() };
    this._publishMqtt(msg);
    try { this.channel?.postMessage(msg); } catch {}
  }

  disconnectPair(emit = true) {
    try {
      this.mqttClient?.end(true);
    } catch {}
    this.mqttClient = null;
    this.pairConnected = false;
    this.remotePeerSeen = false;
    this.pairCode = '';
    this.pairRole = '';
    if (emit) this._emitStatus();
  }

  broadcast(payload) {
    if (!payload) return;
    const msg = { type: 'ufuk-tv-state', payload, from: this.clientId, ts: Date.now() };
    try {
      this.channel?.postMessage(msg);
    } catch {}
    if (this.senderConn && this.senderConn.state === 'connected') {
      try {
        this.senderConn.send(JSON.stringify(msg));
      } catch {}
    }
    if (this.popupWin && !this.popupWin.closed) {
      try {
        this.popupWin.postMessage(msg, window.location.origin);
      } catch {}
    }
    if (this.pairConnected && this.pairCode) {
      this._publishMqtt(msg);
    }
  }

  async startPresentationOrPopup(page = 1, initialPayload = null) {
    const url = this.buildTvUrl(page);

    if (typeof window.PresentationRequest === 'function') {
      try {
        const req = new window.PresentationRequest([url]);
        this.presentationRequest = req;
        const conn = await req.start();
        this.senderConn = conn;
        conn.addEventListener('close', () => {
          this.senderConn = null;
          this._emitStatus();
        });
        conn.addEventListener('terminate', () => {
          this.senderConn = null;
          this._emitStatus();
        });
        this._emitStatus();
        if (initialPayload) setTimeout(() => this.broadcast(initialPayload), 450);
        this.onToast?.('TV ekranına bağlandı');
        return { mode: 'presentation', ok: true, url };
      } catch (err) {
        if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') {
          return { mode: 'cancelled', ok: false, url };
        }
      }
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      try { await navigator.clipboard?.writeText(url); } catch {}
      return { mode: 'ios-pair', ok: false, url };
    }

    try {
      const win = window.open(
        url,
        'ufuk_tv_display',
        'popup=yes,width=1280,height=720,menubar=no,toolbar=no,location=no,status=no'
      );
      if (win) {
        this.popupWin = win;
        this._emitStatus();
        if (initialPayload) setTimeout(() => this.broadcast(initialPayload), 650);
        this.onToast?.('Ayrı TV penceresi açıldı');
        return { mode: 'popup', ok: true, url };
      }
    } catch {}

    try { await navigator.clipboard?.writeText(url); } catch {}
    return { mode: 'copy', ok: false, url };
  }

  stopCast() {
    try {
      if (this.senderConn) {
        this.senderConn.terminate();
        this.senderConn = null;
      }
    } catch {}
    try {
      if (this.popupWin && !this.popupWin.closed) this.popupWin.close();
      this.popupWin = null;
    } catch {}
    this.disconnectPair(false);
    this._emitStatus();
  }
}
