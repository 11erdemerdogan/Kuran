/**
 * Ufuk — Real TV Casting & Second-Screen Sync Controller
 * Zero server / zero API keys / 100% free.
 *
 * Supports:
 * 1) W3C Presentation API (Chromecast / Wireless Display on Chrome/Edge/Android)
 * 2) Dedicated Second-Screen / Popout TV Window (`window.open` + `BroadcastChannel`)
 * 3) Direct Receiver Mode (`#tv` or `#tv/<page>` opened in a Smart TV browser)
 */

const CHANNEL_NAME = 'ufuk_tv_sync_v1';

export class TvCastController {
  constructor({ onReceiveState, onStatusChange, onToast } = {}) {
    this.onReceiveState = onReceiveState;
    this.onStatusChange = onStatusChange;
    this.onToast = onToast;

    this.channel = null;
    this.presentationRequest = null;
    this.senderConn = null;
    this.receiverConns = new Set();
    this.popupWin = null;
    this.isReceiver = false;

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
          conn.addEventListener('close', () => {
            this.receiverConns.delete(conn);
          });
          conn.addEventListener('terminate', () => {
            this.receiverConns.delete(conn);
          });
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

  get hasActiveCast() {
    const connOpen = this.senderConn && this.senderConn.state === 'connected';
    const popupOpen = this.popupWin && !this.popupWin.closed;
    return Boolean(connOpen || popupOpen);
  }

  _emitStatus() {
    this.onStatusChange?.(this.hasActiveCast);
  }

  broadcast(payload) {
    if (!payload) return;
    const msg = { type: 'ufuk-tv-state', payload, ts: Date.now() };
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
  }

  /**
   * Starts a real dedicated TV cast session:
   * - Tries native Presentation API (Chromecast / external display) first
   * - Falls back cleanly to opening a borderless second-screen TV window
   */
  async startCast(page = 1, initialPayload = null) {
    const url = this.buildTvUrl(page);

    // 1. Native W3C Presentation API (Chromecast / Android / Chrome / Edge)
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
        if (initialPayload) {
          setTimeout(() => this.broadcast(initialPayload), 450);
        }
        this.onToast?.('TV ekranına bağlandı — kumanda gibi yönetebilirsiniz');
        return { mode: 'presentation', ok: true, url };
      } catch (err) {
        // User cancelled chooser: do not force a popup
        if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') {
          return { mode: 'cancelled', ok: false, url };
        }
        // Otherwise fall through to dedicated second-screen window
      }
    }

    // 2. iOS (iPhone / iPad): Apple restricts ALL iOS browsers (incl. Chrome/Edge) from using
    //    PresentationRequest / native Chromecast / AirPlay custom web receivers.
    //    Do NOT open a confusing popup tab on the phone; copy the clean #tv URL directly.
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      try {
        await navigator.clipboard?.writeText(url);
      } catch {}
      this.onToast?.('iPhone tarayıcıları TV’ye ayrı ekran gönderemiyor. TV bağlantısı (#tv) kopyalandı — TV tarayıcısında açın.');
      return { mode: 'ios-copy', ok: false, url };
    }

    // 3. Dedicated Second-Screen / Extended Display Window (works on Mac/PC/HDMI/AirPlay Display)
    try {
      const win = window.open(
        url,
        'ufuk_tv_display',
        'popup=yes,width=1280,height=720,menubar=no,toolbar=no,location=no,status=no'
      );
      if (win) {
        this.popupWin = win;
        this._emitStatus();
        if (initialPayload) {
          setTimeout(() => this.broadcast(initialPayload), 650);
        }
        this.onToast?.('TV ekranı ayrı pencerede açıldı — TV’ye taşıyıp tam ekran yapabilirsiniz');
        return { mode: 'popup', ok: true, url };
      }
    } catch {}

    // 4. Fallback: copy direct #tv link
    try {
      await navigator.clipboard?.writeText(url);
    } catch {}
    this.onToast?.(`TV linki kopyalandı: ${url}`);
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
      if (this.popupWin && !this.popupWin.closed) {
        this.popupWin.close();
      }
      this.popupWin = null;
    } catch {}
    this._emitStatus();
  }
}
