/**
 * Unified Quran Recitation Audio Engine
 * 1) QuranCDN Gapless Full-Surah Audio + REAL Millisecond Word-by-Word Segments
 *    (Alafasy, Husary, Abdulbasit Murattal & Mujawwad, Minshawi, Sudais, Shuraym, Shaatree, Dosari)
 * 2) Verse-by-Verse HTML5 Audio with Dual-CDN Failover (EveryAyah + Islamic Network CDN)
 *    with reciter-calibrated speech-window timing profiles
 * 3) Invisible YouTube IFrame Audio Bridge for Kurra Hafız Mehmet Çevik Hoca with:
 *    - Real Cüz phonetic page-density weights from AlQuran Cloud
 *    - Page-accurate seeking, automatic page turns, and live 1-click word sync calibration
 * 4) Optional local MP3 playback support
 */

import {
  getSurahMeta,
  MEHMET_CEVIK_ARCHIVE,
  tokenizeArabicWords,
  computeArabicWordWeight,
  computeHatimPageTimeline
} from './data.js?v=20261229o';
import {
  fetchQuranCdnSurahAudio,
  fetchJuzPageWeights,
  fetchMp3QuranSurahTimings,
  fetchHfSurahWordTimings,
  fetchSurahAyahWeights
} from './api.js?v=20261229o';

function pad3(num) {
  return String(num).padStart(3, '0');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function computeAyahWeight(arabicText) {
  const words = tokenizeArabicWords(arabicText);
  if (!words.length) return 10;
  let sum = 0;
  for (let i = 0; i < words.length; i++) {
    sum += computeArabicWordWeight(words[i], i === words.length - 1);
  }
  return Math.max(4, sum);
}

export function needsBesmele(item) {
  return Boolean(item && item.ayahInSurah === 1 && item.surahNumber !== 1 && item.surahNumber !== 9);
}

export function buildBesmeleCandidates(reciter, item) {
  const urls = [];
  if (!reciter) return urls;
  if (reciter.diyanetFolder) {
    const base = 'https://webdosya.diyanet.gov.tr/kuran/kuranikerim/Sound';
    if (item?.surahNumber) urls.push(`${base}/${reciter.diyanetFolder}/${item.surahNumber}_0.mp3`);
    urls.push(`${base}/${reciter.diyanetFolder}/2_0.mp3`);
  }
  if (reciter.everyAyah) {
    urls.push(`https://everyayah.com/data/${reciter.everyAyah}/001001.mp3`);
  }
  if (reciter.islamicNet) {
    urls.push(`https://cdn.islamic.network/quran/audio/${reciter.islamicNet.bitrate}/${reciter.islamicNet.edition}/1.mp3`);
  }
  return urls;
}

export function buildAudioCandidates(reciter, item) {
  const urls = [];
  if (!reciter || !item) return urls;

  if (reciter.diyanetFolder) {
    const base = 'https://webdosya.diyanet.gov.tr/kuran/kuranikerim/Sound';
    if (reciter.diyanetFolder === 'ar_mehmetcevik') {
      urls.push(`${base}/ar_mehmetcevik/${item.surahNumber}_${item.ayahInSurah}.mp3`);
      urls.push(`${base}/ar_MehmetCevik/${item.surahNumber}_${item.ayahInSurah}.mp3`);
      urls.push(`${base}/ar_mehmetCevik/${item.surahNumber}_${item.ayahInSurah}.mp3`);
    } else {
      urls.push(`${base}/${reciter.diyanetFolder}/${item.surahNumber}_${item.ayahInSurah}.mp3`);
    }
  }
  if (reciter.everyAyah) {
    urls.push(
      `https://everyayah.com/data/${reciter.everyAyah}/${pad3(item.surahNumber)}${pad3(item.ayahInSurah)}.mp3`
    );
  }
  if (reciter.islamicNet && item.globalNumber) {
    urls.push(
      `https://cdn.islamic.network/quran/audio/${reciter.islamicNet.bitrate}/${reciter.islamicNet.edition}/${item.globalNumber}.mp3`
    );
  }
  return urls;
}

/**
 * Lightweight, non-blocking Web Audio API speech-envelope analyzer for per-ayah MP3s
 * (especially Kurra Hafız Mehmet Çevik Hoca on Diyanet's CORS-open CDN).
 * Measures real voiced energy vs silence so Ok Takibi waits through leading silence,
 * pauses naturally during mid-ayah breath/waqf pauses, and finishes right on the final syllable.
 */
class SpeechEnvelopeAnalyzer {
  constructor() {
    this.cache = new Map(); // url -> Float32Array(201) | null
    this.inFlight = new Set();
    this.bins = 200;
  }

  _createOfflineDecoder() {
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) return null;
    try {
      // Pure in-memory offline context: never opens hardware audio device or alters OS audio routing
      return new OfflineCtx(1, 1, 44100);
    } catch {
      return null;
    }
  }

  getCurve(url) {
    return url ? this.cache.get(url) || null : null;
  }

  sample(url, rawRatio) {
    const curve = this.getCurve(url);
    if (!curve) return null;
    const r = clamp(rawRatio, 0, 1);
    const pos = r * this.bins;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = curve[Math.min(this.bins, idx)];
    const b = curve[Math.min(this.bins, idx + 1)];
    return a + (b - a) * frac;
  }

  async warm(url) {
    if (!url || this.cache.has(url) || this.inFlight.has(url)) return;
    const offlineCtx = this._createOfflineDecoder();
    if (!offlineCtx) return;

    this.inFlight.add(url);
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) {
        this.cache.set(url, null);
        return;
      }
      const arrayBuf = await res.arrayBuffer();
      const audioBuf = await offlineCtx.decodeAudioData(arrayBuf.slice(0));
      const ch = audioBuf.getChannelData(0);
      const totalSamples = ch.length;
      if (totalSamples < 400) {
        this.cache.set(url, null);
        return;
      }

      const bins = this.bins;
      const step = totalSamples / bins;
      const rms = new Float32Array(bins);
      let peak = 0;

      for (let i = 0; i < bins; i++) {
        const start = Math.floor(i * step);
        const end = Math.min(totalSamples, Math.floor((i + 1) * step));
        let sumSq = 0;
        // Stride by 4 samples for fast (<4ms) decoding with full envelope accuracy
        let count = 0;
        for (let s = start; s < end; s += 4) {
          const v = ch[s];
          sumSq += v * v;
          count++;
        }
        const val = count > 0 ? Math.sqrt(sumSq / count) : 0;
        rms[i] = val;
        if (val > peak) peak = val;
      }

      if (peak <= 0.001) {
        this.cache.set(url, null);
        return;
      }

      // Gate out room tone, leading/trailing silence, and mid-ayah breath pauses
      const gate = peak * 0.095;
      const curve = new Float32Array(bins + 1);
      let acc = 0;
      for (let i = 0; i < bins; i++) {
        const active = rms[i] > gate ? Math.pow((rms[i] - gate) / (peak - gate), 0.5) : 0;
        acc += active;
        curve[i + 1] = acc;
      }

      if (acc <= 0) {
        this.cache.set(url, null);
        return;
      }
      for (let i = 1; i <= bins; i++) {
        curve[i] /= acc;
      }

      if (this.cache.size >= 64) {
        const oldest = this.cache.keys().next().value;
        this.cache.delete(oldest);
      }
      this.cache.set(url, curve);
    } catch {
      // CORS unavailable or decode unsupported: fall back silently to calibrated linear window
      this.cache.set(url, null);
    } finally {
      this.inFlight.delete(url);
    }
  }
}

const speechEnvelope = new SpeechEnvelopeAnalyzer();

/**
 * Lazy-loaded offscreen YouTube IFrame API audio engine.
 * Supports 60fps clock interpolation and timestamp seeking for Mehmet Çevik Hoca.
 */
class YouTubeAudioBridge {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.player = null;
    this.readyPromise = null;
    this.isReady = false;
    this.loadedVideoId = null;
    this.pollTimer = null;
    this.lastTimeSec = 0;
    this.lastDurationSec = 0;
    this.lastPollPerfMs = 0;
    this.currentRate = 1;
    this.isPlayingState = false;
  }

  _ensureScript() {
    if (window.YT && window.YT.Player) {
      return Promise.resolve();
    }
    if (this._scriptPromise) return this._scriptPromise;

    this._scriptPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        resolve();
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('YouTube ses motoru yüklenemedi'));
      document.head.appendChild(tag);
    });
    return this._scriptPromise;
  }

  _ensurePlayer() {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = this._ensureScript().then(
      () =>
        new Promise((resolve) => {
          let host = document.getElementById('ytAudioBridgeHost');
          if (!host) {
            host = document.createElement('div');
            host.id = 'ytAudioBridgeHost';
            host.setAttribute('aria-hidden', 'true');
            host.style.cssText =
              'position:fixed;left:-9999px;top:-9999px;width:240px;height:135px;opacity:0;pointer-events:none;overflow:hidden;';
            const inner = document.createElement('div');
            inner.id = 'ytAudioBridgePlayer';
            host.appendChild(inner);
            document.body.appendChild(host);
          }

          this.player = new window.YT.Player('ytAudioBridgePlayer', {
            width: '240',
            height: '135',
            playerVars: {
              autoplay: 0,
              controls: 0,
              disablekb: 1,
              fs: 0,
              modestbranding: 1,
              rel: 0,
              playsinline: 1
            },
            events: {
              onReady: () => {
                this.isReady = true;
                resolve(this.player);
              },
              onStateChange: (ev) => this._handleStateChange(ev.data),
              onError: () => {
                this._stopPolling();
                this.isPlayingState = false;
                this.callbacks.onError?.();
              }
            }
          });
        })
    );

    return this.readyPromise;
  }

  _sampleClock() {
    if (!this.player || !this.isReady) return;
    try {
      const cur = Number(this.player.getCurrentTime?.() || 0);
      const dur = Number(this.player.getDuration?.() || 0);
      if (Number.isFinite(cur) && cur >= 0) {
        this.lastTimeSec = cur;
        this.lastPollPerfMs = performance.now();
      }
      if (Number.isFinite(dur) && dur > 0) {
        this.lastDurationSec = dur;
      }
      this.callbacks.onTimeUpdate?.(this.lastTimeSec, this.lastDurationSec);
    } catch {
      // Ignore transient YT API errors
    }
  }

  getInterpolatedTime() {
    if (!this.isPlayingState || !this.lastPollPerfMs) {
      return { current: this.lastTimeSec, duration: this.lastDurationSec };
    }
    const elapsedSec = Math.min(1.0, (performance.now() - this.lastPollPerfMs) / 1000);
    const est = this.lastTimeSec + elapsedSec * (this.currentRate || 1);
    const clamped = this.lastDurationSec > 0 ? Math.min(this.lastDurationSec, est) : est;
    return { current: clamped, duration: this.lastDurationSec };
  }

  _handleStateChange(ytState) {
    const YTState = window.YT?.PlayerState;
    if (!YTState) return;

    if (ytState === YTState.BUFFERING) {
      this.isPlayingState = false;
      this.callbacks.onLoading?.(true);
    } else if (ytState === YTState.PLAYING) {
      this.isPlayingState = true;
      this._sampleClock();
      this.callbacks.onLoading?.(false);
      this.callbacks.onPlaying?.(true);
      this._startPolling();
    } else if (ytState === YTState.PAUSED) {
      this.isPlayingState = false;
      this._sampleClock();
      this.callbacks.onLoading?.(false);
      this.callbacks.onPlaying?.(false);
      this._stopPolling();
    } else if (ytState === YTState.ENDED) {
      this.isPlayingState = false;
      this.callbacks.onPlaying?.(false);
      this._stopPolling();
      this.callbacks.onEnded?.();
    }
  }

  _startPolling() {
    this._stopPolling();
    this.pollTimer = setInterval(() => this._sampleClock(), 200);
  }

  _stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async playVideo(videoId, volume = 1, muted = false, rate = 1, startSeconds = null) {
    this.callbacks.onLoading?.(true);
    this.currentRate = rate || 1;
    try {
      const p = await this._ensurePlayer();
      p.setVolume(Math.round(volume * 100));
      if (muted) p.mute();
      else p.unMute();
      try {
        p.setPlaybackRate(rate);
      } catch {
        // Ignore unsupported rates
      }

      if (this.loadedVideoId === videoId) {
        if (startSeconds !== null && Number.isFinite(startSeconds) && startSeconds >= 0) {
          this.lastTimeSec = startSeconds;
          this.lastPollPerfMs = performance.now();
          p.seekTo(startSeconds, true);
        }
        p.playVideo();
      } else {
        this.loadedVideoId = videoId;
        this.lastDurationSec = 0;
        this.lastTimeSec = startSeconds && startSeconds > 0 ? startSeconds : 0;
        this.lastPollPerfMs = performance.now();
        if (startSeconds !== null && Number.isFinite(startSeconds) && startSeconds > 0) {
          p.loadVideoById({ videoId, startSeconds: Math.floor(startSeconds) });
        } else {
          p.loadVideoById(videoId);
        }
      }
    } catch {
      this.callbacks.onLoading?.(false);
      this.callbacks.onError?.();
    }
  }

  pause() {
    this._stopPolling();
    this.isPlayingState = false;
    if (this.player && this.isReady) {
      try {
        this.player.pauseVideo();
      } catch {
        // Ignore
      }
    }
  }

  stop() {
    this._stopPolling();
    this.isPlayingState = false;
    if (this.player && this.isReady) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore
      }
    }
    this.loadedVideoId = null;
    this.lastDurationSec = 0;
    this.lastTimeSec = 0;
  }

  seekToSeconds(sec) {
    if (!this.player || !this.isReady) return;
    try {
      const dur = this.lastDurationSec || this.player.getDuration?.() || 0;
      const target = dur > 0 ? clamp(sec, 0, Math.max(0, dur - 0.5)) : Math.max(0, sec);
      this.lastTimeSec = target;
      this.lastPollPerfMs = performance.now();
      this.player.seekTo(target, true);
      this.callbacks.onTimeUpdate?.(target, dur);
    } catch {
      // Ignore
    }
  }

  seekPercent(pct) {
    if (!this.player || !this.isReady) return;
    try {
      const dur = this.lastDurationSec || this.player.getDuration?.() || 0;
      if (dur && Number.isFinite(dur)) {
        this.seekToSeconds((clamp(pct, 0, 100) / 100) * dur);
      }
    } catch {
      // Ignore
    }
  }

  seekRelative(deltaSec) {
    if (!this.player || !this.isReady) return;
    const { current } = this.getInterpolatedTime();
    this.seekToSeconds(current + deltaSec);
  }

  setVolume(vol, muted) {
    if (!this.player || !this.isReady) return;
    try {
      this.player.setVolume(Math.round(vol * 100));
      if (muted) this.player.mute();
      else this.player.unMute();
    } catch {
      // Ignore
    }
  }

  setRate(rate) {
    this.currentRate = rate || 1;
    if (!this.player || !this.isReady) return;
    try {
      this.player.setPlaybackRate(rate);
    } catch {
      // Ignore
    }
  }
}

export class RecitationPlayer {
  constructor(callbacks = {}) {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.preservesPitch = true;
    this.audio.mozPreservesPitch = true;
    this.audio.webkitPreservesPitch = true;
    this.preloader = new Audio();
    this.preloader.preload = 'auto';

    this.callbacks = callbacks;
    this.playlist = [];
    this.reciter = null;
    this.currentIndex = 0;
    this.currentJuz = 1;
    this.useHatimFallback = false;
    this._perAyahLoadTimer = null;
    this.candidateIndex = 0;
    this.currentCandidates = [];
    this._loadToken = 0;

    // Engine 1: QuranCDN full-surah + real word-level segments state
    this.isCdnSurahMode = false;
    this.cdnSurahData = null; // { cdnReciterId, surahNumber, audioUrl, durationMs, timingsByKey }
    this.cdnLoadedKey = null; // `${cdnId}:${surahNumber}`
    this._pendingCdnSeekSec = null;
    this._cdnAdvancingLock = false;
    this._estimatedSurahCache = new Map();
    this._pendingEstimatedSurah = null;
    this.fineTuneMs = 0; // Optional user fine-tune in ms

    // Engine 3: Mehmet Çevik Hatim page-turn + real page-density weights + live calibration
    this.hatimTimeline = [];
    this.hatimTimelineVideoId = null;
    this.hatimTimelineDur = 0;
    this.hatimPageWeightsByJuz = new Map();
    this.hatimSyncOffsetSec = 0; // User live calibration offset (positive = arrow ahead, negative = arrow back)
    this.pendingHatimTarget = null; // { page, ayahFrac }
    this.lastAutoTurnedPage = null;
    this.hatimPageTurnCooldownUntil = 0;
    this._lastHatimAyahEmitIdx = -1;

    this.customFileUrl = null;
    this.customFileLabel = '';
    this.isCustomMode = false;

    this.isPlaying = false;
    this.isLoading = false;
    this.repeatMode = 'none'; // 'none' | 'ayah' | 'surah'
    this.ayahRepeatCount = 1; // 1 = tekrar yok, 2..99 = N kez tekrar, 0 = sonsuz (∞)
    this.ayahRepeatDone = 0;
    this.repeatScope = 'ayah'; // 'ayah' = her ayet ayrı tekrar | 'group' = seçili grup bitince baştan N tur
    this.groupRepeatDone = 0;
    this.loopPlaylist = false;
    this.selectedIndices = []; // boş = tüm sayfa/sure, dolu = yalnızca seçili ayetler
    this.playbackRate = 1;
    this.volume = 1;
    this.isMuted = false;
    this._rafId = null;

    this.ytBridge = new YouTubeAudioBridge({
      onLoading: (loading) => {
        if (!this._isYouTubeActive()) return;
        this.isLoading = loading;
        this._emitState();
      },
      onPlaying: (playing) => {
        if (!this._isYouTubeActive()) return;
        this.isPlaying = playing;
        this.isLoading = false;
        if (playing) {
          this._startProgressLoop();
        } else {
          this._stopProgressLoop();
        }
        this._emitState();
      },
      onTimeUpdate: (cur, dur) => {
        if (!this._isYouTubeActive()) return;
        this._ensureHatimTimeline(dur);
        this._applyPendingHatimSeek(dur);
        this.callbacks.onTimeUpdate?.(cur, dur);
      },
      onEnded: () => {
        if (!this._isYouTubeActive()) return;
        this._stopProgressLoop();
        this.hatimSyncOffsetSec = 0;
        if (this.repeatMode === 'ayah' || this.repeatMode === 'surah') {
          this.ytBridge.seekPercent(0);
          this.play();
        } else if (this.currentJuz < 30) {
          const nextJuz = this.currentJuz + 1;
          this.currentJuz = nextJuz;
          const nextPage = computeHatimPageTimeline(
            nextJuz,
            1000,
            this._getActiveVideoRec(nextJuz)
          )[0]?.page;
          if (nextPage) {
            this.lastAutoTurnedPage = nextPage;
            this.callbacks.onHatimPageChange?.(nextPage, nextJuz);
          }
          this.playYouTubeJuz(nextJuz, { page: nextPage, ayahFrac: 0 });
        } else {
          this.isPlaying = false;
          this._emitState();
        }
      },
      onError: () => {
        if (!this._isYouTubeActive()) return;
        this._stopProgressLoop();
        this.isPlaying = false;
        this.isLoading = false;
        this._emitState();
        this.callbacks.onError?.(
          'Mehmet Çevik Hoca kaydı bu ortamda yüklenemedi. Ayarlardan kendi MP3 dosyanızı bağlayabilir veya başka bir kari seçebilirsiniz.'
        );
      }
    });

    this._bindAudioEvents();
  }

  _isYouTubeActive() {
    if (this.isCustomMode || !this.reciter) return false;
    if (this.reciter.mode === 'youtube-hatim') return true;
    return Boolean(this.reciter.hatimFallback && this.useHatimFallback);
  }

  setFineTunePercent(percent) {
    // Convert slider percent (-20..+20) into gentle ±ms shift for exact word segments
    this.fineTuneMs = (Number(percent) || 0) * 14;
  }

  _getActiveVideoRec(juzNumber = this.currentJuz) {
    return MEHMET_CEVIK_ARCHIVE.juzVideos[juzNumber] || MEHMET_CEVIK_ARCHIVE.juzVideos[1];
  }

  async _ensureRealJuzWeights(juzNumber) {
    const juz = clamp(Number(juzNumber) || 1, 1, 30);
    if (this.hatimPageWeightsByJuz.has(juz)) {
      return this.hatimPageWeightsByJuz.get(juz);
    }
    const weights = await fetchJuzPageWeights(juz);
    if (weights) {
      this.hatimPageWeightsByJuz.set(juz, weights);
      // Rebuild Hatim timeline with real spoken-density page weights as soon as fetched!
      if (this._isYouTubeActive() && this.currentJuz === juz && this.hatimTimelineDur > 0) {
        const rec = this._getActiveVideoRec(juz);
        this.hatimTimeline = computeHatimPageTimeline(juz, this.hatimTimelineDur, rec, weights);
        this.hatimTimelineVideoId = rec.id;
      }
    }
    return weights;
  }

  _ensureHatimTimeline(durationSec) {
    if (!durationSec || durationSec <= 0) return;
    const rec = this._getActiveVideoRec(this.currentJuz);
    const realWeights = this.hatimPageWeightsByJuz.get(this.currentJuz) || null;
    if (
      this.hatimTimeline.length &&
      this.hatimTimelineVideoId === rec.id &&
      Math.abs(this.hatimTimelineDur - durationSec) < 2 &&
      (!realWeights || this._hatimTimelineUsedRealWeights === this.currentJuz)
    ) {
      return;
    }
    this.hatimTimeline = computeHatimPageTimeline(this.currentJuz, durationSec, rec, realWeights);
    this.hatimTimelineVideoId = rec.id;
    this.hatimTimelineDur = durationSec;
    this._hatimTimelineUsedRealWeights = realWeights ? this.currentJuz : null;
  }

  _getPageWindow(pageNumber) {
    if (!this.hatimTimeline.length) return null;
    return this.hatimTimeline.find((w) => w.page === Number(pageNumber)) || null;
  }

  _getAyahFracOnPage(ayahIndex) {
    if (!this.playlist.length) return 0;
    const targetItem = this.playlist[ayahIndex];
    if (!targetItem) return 0;
    const pageNum = targetItem.page;
    let totalW = 0;
    let beforeW = 0;
    for (let i = 0; i < this.playlist.length; i++) {
      const it = this.playlist[i];
      if (it.page !== pageNum) continue;
      const w = it.weight || 10;
      if (i < ayahIndex) beforeW += w;
      totalW += w;
    }
    return totalW > 0 ? beforeW / totalW : 0;
  }

  _getExpectedHatimSecForWord(pageNumber, ayahIndex, wordFrac = 0) {
    const win = this._getPageWindow(pageNumber);
    if (!win) return null;
    const targetItem = this.playlist[ayahIndex];
    if (!targetItem) return null;

    let totalW = 0;
    let beforeW = 0;
    let ayahW = targetItem.weight || 10;
    for (let i = 0; i < this.playlist.length; i++) {
      const it = this.playlist[i];
      if (it.page !== pageNumber) continue;
      const w = it.weight || 10;
      if (i < ayahIndex) beforeW += w;
      if (i === ayahIndex) ayahW = w;
      totalW += w;
    }
    const pageFrac = totalW > 0 ? (beforeW + clamp(wordFrac, 0, 1) * ayahW) / totalW : 0;
    return win.startSec + pageFrac * (win.endSec - win.startSec);
  }

  /**
   * Live 1-click drift calibration for Mehmet Çevik Hoca:
   * Locks the timeline offset so Ok Takibi immediately aligns to the exact word being recited
   * WITHOUT stopping or jumping the audio!
   */
  syncHatimToWord(pageNumber, ayahIndex, wordFrac = 0) {
    if (!this._isYouTubeActive()) return false;
    const { current, duration } = this.ytBridge.getInterpolatedTime();
    if (!duration || duration <= 0) return false;
    this._ensureHatimTimeline(duration);

    const expectedSec = this._getExpectedHatimSecForWord(pageNumber, ayahIndex, wordFrac);
    if (expectedSec === null) return false;

    this.hatimSyncOffsetSec = clamp(expectedSec - current, -180, 180);
    this.currentIndex = clamp(ayahIndex, 0, Math.max(0, this.playlist.length - 1));
    this._lastHatimAyahEmitIdx = this.currentIndex;
    this.callbacks.onHatimSyncChange?.(this.hatimSyncOffsetSec);
    return true;
  }

  nudgeHatimSync(deltaSec) {
    if (!this._isYouTubeActive()) return 0;
    this.hatimSyncOffsetSec = clamp((this.hatimSyncOffsetSec || 0) + Number(deltaSec || 0), -180, 180);
    this.callbacks.onHatimSyncChange?.(this.hatimSyncOffsetSec);
    if (this.isPlaying) {
      this._tickHatimProgress();
    }
    return this.hatimSyncOffsetSec;
  }

  resetHatimSync() {
    this.hatimSyncOffsetSec = 0;
    this.callbacks.onHatimSyncChange?.(0);
  }

  _applyPendingHatimSeek(durationSec) {
    if (!this.pendingHatimTarget || !durationSec || durationSec <= 0) return;
    this._ensureHatimTimeline(durationSec);
    const { page, ayahFrac } = this.pendingHatimTarget;
    const win = this._getPageWindow(page);
    this.pendingHatimTarget = null;
    if (!win) return;

    const targetSec = win.startSec + clamp(ayahFrac || 0, 0, 0.96) * (win.endSec - win.startSec);
    if (targetSec > 1.5 || Math.abs((this.ytBridge.lastTimeSec || 0) - targetSec) > 3) {
      this.hatimPageTurnCooldownUntil = performance.now() + 1400;
      this.ytBridge.seekToSeconds(targetSec);
    }
  }

  _tickHatimProgress() {
    const { current, duration } = this.ytBridge.getInterpolatedTime();
    if (!duration || duration <= 0) return;

    this._ensureHatimTimeline(duration);
    if (!this.hatimTimeline.length) return;

    const effectiveSec = clamp(current + (this.hatimSyncOffsetSec || 0), 0, duration);

    let activeWin = this.hatimTimeline[0];
    for (let i = 0; i < this.hatimTimeline.length; i++) {
      if (effectiveSec >= this.hatimTimeline[i].startSec) {
        activeWin = this.hatimTimeline[i];
      } else {
        break;
      }
    }
    if (!activeWin) return;

    const loadedPages = new Set(this.playlist.map((it) => it.page));
    const now = performance.now();

    if (!loadedPages.has(activeWin.page)) {
      if (now >= this.hatimPageTurnCooldownUntil && this.lastAutoTurnedPage !== activeWin.page) {
        this.lastAutoTurnedPage = activeWin.page;
        this.hatimPageTurnCooldownUntil = now + 1500;
        this._lastHatimAyahEmitIdx = -1;
        this.callbacks.onHatimPageChange?.(activeWin.page, this.currentJuz);
      }
      return;
    }

    if (this.lastAutoTurnedPage === activeWin.page) {
      this.lastAutoTurnedPage = null;
    }

    const segDur = Math.max(1, activeWin.endSec - activeWin.startSec);
    const pageProgress = clamp((effectiveSec - activeWin.startSec) / segDur, 0, 1);

    const pageEntries = [];
    let totalWeight = 0;
    for (let i = 0; i < this.playlist.length; i++) {
      if (this.playlist[i].page === activeWin.page) {
        const w = this.playlist[i].weight || 10;
        pageEntries.push({ idx: i, item: this.playlist[i], weight: w });
        totalWeight += w;
      }
    }
    if (!pageEntries.length || totalWeight <= 0) return;

    let acc = 0;
    let chosen = pageEntries[pageEntries.length - 1];
    let ayahProgress = 1;

    for (let k = 0; k < pageEntries.length; k++) {
      const entry = pageEntries[k];
      const startFrac = acc / totalWeight;
      const endFrac = (acc + entry.weight) / totalWeight;
      if (pageProgress <= endFrac || k === pageEntries.length - 1) {
        chosen = entry;
        ayahProgress = clamp((pageProgress - startFrac) / Math.max(0.0001, endFrac - startFrac), 0, 1);
        break;
      }
      acc += entry.weight;
    }

    if (this.currentIndex !== chosen.idx || this._lastHatimAyahEmitIdx !== chosen.idx) {
      this.currentIndex = chosen.idx;
      this._lastHatimAyahEmitIdx = chosen.idx;
      this.callbacks.onAyahChange?.(chosen.item, chosen.idx);
    }

    this.callbacks.onProgressFrame?.(ayahProgress, chosen.idx);
  }

  _getCurrentCdnVerseTiming() {
    if (!this.isCdnSurahMode || !this.cdnSurahData) return null;
    const item = this.playlist[this.currentIndex];
    if (!item || item.surahNumber !== this.cdnSurahData.surahNumber) return null;
    return this.cdnSurahData.timingsByKey.get(`${item.surahNumber}:${item.ayahInSurah}`) || null;
  }

  _tickCdnSurahProgress() {
    if (!this.isCdnSurahMode || !this.cdnSurahData || this._cdnAdvancingLock) return;
    if (this._pendingCdnSeekSec !== null) {
      this._applyPendingCdnSeek();
      if (this._pendingCdnSeekSec !== null) return;
    }
    const curItem = this.playlist[this.currentIndex];
    const vt = this._getCurrentCdnVerseTiming();
    if (!curItem || !vt) return;

    const rawMs = (this.audio.currentTime || 0) * 1000;
    const verseDurMs = Math.max(100, vt.timestampTo - vt.timestampFrom);
    const elapsedSec = clamp((rawMs - vt.timestampFrom) / 1000, 0, verseDurMs / 1000);
    this.callbacks.onTimeUpdate?.(elapsedSec, verseDurMs / 1000);

    // Besmele region before ayah 1 in the full-surah MP3
    if (needsBesmele(curItem) && vt.timestampFrom > 1200 && rawMs < vt.timestampFrom - 60) {
      this.callbacks.onProgressFrame?.(clamp(rawMs / vt.timestampFrom, 0, 1), `b${this.currentIndex}`, false);
      return;
    }

    // Per-verse HF Opus files start at 0.000s and advance cleanly on the native `ended` event.
    if (this.cdnSurahData.isPerVerseHf) {
      this._emitCdnWordForTime(rawMs);
      return;
    }

    // Check if we crossed the end of the active ayah
    if (rawMs >= vt.timestampTo - 25) {
      if (this._shouldRepeatCurrentAyah()) {
        this.audio.currentTime = vt.timestampFrom / 1000;
        return;
      }

      const advanceNow = () => {
        const nextIdx = this._getNextPlayableIndex(this.currentIndex);
        if (nextIdx >= 0) {
          const nextItem = this.playlist[nextIdx];
          const nextKey = `${nextItem.surahNumber}:${nextItem.ayahInSurah}`;
          if (
            !this.callbacks.shouldSpeakMealAfterAyah?.() &&
            nextItem.surahNumber === curItem.surahNumber &&
            nextIdx === this.currentIndex + 1 &&
            nextItem.ayahInSurah === curItem.ayahInSurah + 1 &&
            this.cdnSurahData.timingsByKey.has(nextKey)
          ) {
            // Gapless transition inside same Surah MP3!
            this.currentIndex = nextIdx;
            this.ayahRepeatDone = 0;
            this.currentJuz = nextItem.juz || this.currentJuz;
            this.callbacks.onAyahChange?.(nextItem, nextIdx);
            this._updateMediaSession(nextItem);
            this._emitState();
            this._emitCdnWordForTime(rawMs);
            return;
          }
          // Selected non-contiguous ayah, loop jump, after-meal resume, or multi-Surah page transition
          this._cdnAdvancingLock = true;
          this.loadIndex(nextIdx, true);
          return;
        }

        this._cdnAdvancingLock = true;
        this.audio.pause();
        this._stopProgressLoop();
        this.isPlaying = false;
        this._emitState();
        this.callbacks.onPlaylistEnded?.(curItem);
      };

      if (this.callbacks.shouldSpeakMealAfterAyah?.() && this.callbacks.onAfterAyahAudio) {
        this._cdnAdvancingLock = true;
        this.audio.pause();
        this._stopProgressLoop();
        const tok = this._loadToken;
        Promise.resolve(this.callbacks.onAfterAyahAudio(curItem)).then((ok) => {
          this._cdnAdvancingLock = false;
          if (!ok || tok !== this._loadToken || !this.isPlaying) return;
          advanceNow();
        });
        return;
      }

      advanceNow();
      return;
    }

    this._emitCdnWordForTime(rawMs);
  }

  _emitCdnWordForTime(rawMs) {
    const vt = this._getCurrentCdnVerseTiming();
    if (!vt) return;

    const queryMs = rawMs + (this.fineTuneMs || 0) + 35;
    const segs = vt.segments;

    if (segs && segs.length > 0) {
      // During opening Besmele or silence before the first spoken word of the ayah,
      // don't prematurely lock the pointer onto word 0.
      if (queryMs + 60 < segs[0].from) {
        return;
      }
      // Find the last segment whose start time <= queryMs (handles repeated phrases naturally too!)
      let activeSeg = segs[0];
      for (let i = 0; i < segs.length; i++) {
        if (segs[i].from <= queryMs) {
          activeSeg = segs[i];
        } else {
          break;
        }
      }
      this.callbacks.onExactWord?.(this.currentIndex, activeSeg.wordIndex, vt.maxWordPos);
    } else {
      const durMs = Math.max(100, vt.timestampTo - vt.timestampFrom);
      const progress = clamp((queryMs - vt.timestampFrom) / durMs, 0, 1);
      this.callbacks.onProgressFrame?.(progress, this.currentIndex);
    }
  }

  _populateEstimatedSurahTimings(durationMs) {
    const pending = this._pendingEstimatedSurah;
    if (!pending || !Number.isFinite(durationMs) || durationMs <= 0) return;
    this._pendingEstimatedSurah = null;

    const { surahNumber, ayahInSurah, targetKey, audioUrl, fullWeights } = pending;
    const meta = getSurahMeta(surahNumber);
    const totalAyahs = Math.max(1, fullWeights?.length || meta?.ayahs || 1);

    // Collect phonetic weights for any ayahs of this surah present in the current playlist
    const weightByAyah = new Map();
    let knownSum = 0;
    let knownCount = 0;
    for (const p of this.playlist) {
      if (p.surahNumber === surahNumber && p.ayahInSurah >= 1) {
        const w = computeAyahWeight(p.arabic || '');
        weightByAyah.set(p.ayahInSurah, w);
        knownSum += w;
        knownCount += 1;
      }
    }
    const defaultWeight = knownCount > 0 ? knownSum / knownCount : 24;

    const hasBesmeleLead = surahNumber !== 1 && surahNumber !== 9;
    const besmeleMs = hasBesmeleLead ? Math.min(4500, durationMs * 0.08) : 0;
    const usableMs = Math.max(1000, durationMs - besmeleMs);

    const weights = new Float64Array(totalAyahs);
    let totalWeight = 0;
    for (let a = 1; a <= totalAyahs; a++) {
      const w = (Array.isArray(fullWeights) && fullWeights[a - 1] > 0)
        ? fullWeights[a - 1]
        : (weightByAyah.get(a) || defaultWeight);
      weights[a - 1] = w;
      totalWeight += w;
    }

    const timingsByKey = new Map();
    let accMs = besmeleMs;
    for (let a = 1; a <= totalAyahs; a++) {
      const span = (weights[a - 1] / totalWeight) * usableMs;
      const from = Math.round(accMs);
      const to = a === totalAyahs ? Math.round(durationMs) : Math.round(accMs + span);
      timingsByKey.set(`${surahNumber}:${a}`, {
        verseKey: `${surahNumber}:${a}`,
        timestampFrom: from,
        timestampTo: Math.max(from + 100, to),
        segments: [],
        maxWordPos: 0
      });
      accMs += span;
    }

    const estData = {
      cdnReciterId: null,
      isEstimated: true,
      surahNumber,
      audioUrl,
      durationMs,
      timingsByKey
    };
    this._estimatedSurahCache.set(targetKey, estData);
    this.cdnSurahData = estData;
    this.cdnLoadedKey = targetKey;

    const vt = timingsByKey.get(`${surahNumber}:${ayahInSurah}`);
    if (vt) {
      const item = this.playlist[this.currentIndex];
      const startSec = needsBesmele(item) ? 0 : vt.timestampFrom / 1000;
      try {
        this.audio.currentTime = startSec;
      } catch {
        this._pendingCdnSeekSec = startSec;
      }
    }
  }

  _applyPendingCdnSeek() {
    if (!this.isCdnSurahMode || this._pendingCdnSeekSec === null) return false;
    const target = this._pendingCdnSeekSec;
    const cur = this.audio.currentTime || 0;
    if (target <= 0.5 || Math.abs(cur - target) < 1.5) {
      if (target <= 0.5) {
        try { this.audio.currentTime = target; } catch { /* ignore */ }
      }
      this._pendingCdnSeekSec = null;
      this._seekRetryCount = 0;
      return true;
    }
    try {
      this.audio.currentTime = target;
    } catch {
      // ignore seek errors before media is seekable
    }
    if (Math.abs((this.audio.currentTime || 0) - target) < 1.5) {
      this._pendingCdnSeekSec = null;
      this._seekRetryCount = 0;
      return true;
    }
    // Keep _pendingCdnSeekSec alive so canplay / playing / tick retries until browser honors the seek
    this._seekRetryCount = (this._seekRetryCount || 0) + 1;
    if (this._seekRetryCount > 12) {
      this._pendingCdnSeekSec = null;
      this._seekRetryCount = 0;
    }
    return false;
  }

  _bindAudioEvents() {
    this.audio.addEventListener('loadstart', () => {
      if (this._isYouTubeActive()) return;
      this.isLoading = true;
      this._emitState();
    });

    this.audio.addEventListener('loadedmetadata', () => {
      this._clearPerAyahTimer();
      if (this._isYouTubeActive()) return;
      if (this._pendingEstimatedSurah && this.audio.duration && Number.isFinite(this.audio.duration)) {
        this._populateEstimatedSurahTimings(this.audio.duration * 1000);
        return;
      }
      if (this.isCdnSurahMode && this._pendingCdnSeekSec !== null) {
        this._applyPendingCdnSeek();
        return;
      }
      if (!this.isCdnSurahMode) {
        this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, this.audio.duration || 0);
      }
    });

    this.audio.addEventListener('canplay', () => {
      if (this._isYouTubeActive()) return;
      if (this._pendingEstimatedSurah && this.audio.duration && Number.isFinite(this.audio.duration)) {
        this._populateEstimatedSurahTimings(this.audio.duration * 1000);
      }
      if (this.isCdnSurahMode && this._pendingCdnSeekSec !== null) {
        this._applyPendingCdnSeek();
      }
      this.isLoading = false;
      this._emitState();
    });

    this.audio.addEventListener('playing', () => {
      if (this._isYouTubeActive()) return;
      this._cdnAdvancingLock = false;
      if (this.isCdnSurahMode && this._pendingCdnSeekSec !== null) {
        this._applyPendingCdnSeek();
      }
      this.isPlaying = true;
      this.isLoading = false;
      this._startProgressLoop();
      this._emitState();
    });

    this.audio.addEventListener('pause', () => {
      if (this._isYouTubeActive()) return;
      this.isPlaying = false;
      this._stopProgressLoop();
      this._emitState();
    });

    this.audio.addEventListener('timeupdate', () => {
      if (this._isYouTubeActive() || this.isCdnSurahMode) return;
      this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, this.audio.duration || 0);
    });

    this.audio.addEventListener('ended', () => {
      if (this._isYouTubeActive()) return;
      this._stopProgressLoop();
      if (this.isCdnSurahMode) {
        this._handleCdnAudioEnded();
      } else {
        this._handleEnded();
      }
    });

    this.audio.addEventListener('error', () => {
      if (this._isYouTubeActive()) return;
      this._stopProgressLoop();
      if (this.isCdnSurahMode) {
        const wasPlaying = this.isPlaying || this.isLoading;
        const curSrc = this.audio.src || '';
        const item = this.playlist[this.currentIndex];
        // If QuranCDN/HF audio failed and reciter has no EveryAyah per-verse MP3, try full-surah MP3Quran fallback
        if (!this.reciter?.everyAyah && this.reciter?.surahMp3Base && item && !curSrc.startsWith(this.reciter.surahMp3Base)) {
          this._loadFullSurahFallback(item, this.currentIndex, wasPlaying);
          return;
        }
        // Transparently fall back to EveryAyah / IslamicNet per-ayah MP3s (0:00 start, zero seek)!
        this.isCdnSurahMode = false;
        this.cdnSurahData = null;
        this.cdnLoadedKey = null;
        this._pendingEstimatedSurah = null;
        this._loadPerAyahIndex(this.currentIndex, wasPlaying);
      } else {
        this._handleAudioError();
      }
    });
  }

  _handleCdnAudioEnded() {
    const curItem = this.playlist[this.currentIndex];
    if (this._shouldRepeatCurrentAyah()) {
      const vt = this._getCurrentCdnVerseTiming();
      if (vt) {
        this.audio.currentTime = vt.timestampFrom / 1000;
        this.audio.play().catch(() => {});
        return;
      }
    }
    const advanceNow = () => {
      const nextIdx = this._getNextPlayableIndex(this.currentIndex);
      if (nextIdx >= 0) {
        this.loadIndex(nextIdx, true);
        return;
      }
      this.isPlaying = false;
      this._emitState();
      this.callbacks.onPlaylistEnded?.(curItem);
    };
    if (this.callbacks.shouldSpeakMealAfterAyah?.() && this.callbacks.onAfterAyahAudio) {
      this._cdnAdvancingLock = true;
      const tok = this._loadToken;
      Promise.resolve(this.callbacks.onAfterAyahAudio(curItem)).then((ok) => {
        this._cdnAdvancingLock = false;
        if (!ok || tok !== this._loadToken || !this.isPlaying) return;
        advanceNow();
      });
      return;
    }
    advanceNow();
  }

  _startProgressLoop() {
    this._stopProgressLoop();
    const tick = () => {
      if (!this.isPlaying) return;

      if (this._isYouTubeActive()) {
        this._tickHatimProgress();
      } else if (this.isCdnSurahMode) {
        this._tickCdnSurahProgress();
      } else if (!this.isCustomMode) {
        const dur = this.audio.duration;
        if (dur && Number.isFinite(dur) && dur > 0) {
          const rawRatio = clamp((this.audio.currentTime || 0) / dur, 0, 1);
          const envProgress = speechEnvelope.sample(this.audio.src, rawRatio);
          const okKey = this.besmelePhase ? `b${this.currentIndex}` : this.currentIndex;
          if (envProgress !== null) {
            this.callbacks.onProgressFrame?.(envProgress, okKey, true);
          } else {
            this.callbacks.onProgressFrame?.(rawRatio, okKey, false);
          }
        }
      }
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopProgressLoop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _getSyncMeta() {
    if (this._isYouTubeActive()) {
      return { isExactWordSync: false, syncSource: 'estimated' };
    }
    if (this.isCdnSurahMode && this.cdnSurahData) {
      const vt = this._getCurrentCdnVerseTiming();
      if (vt?.segments?.length > 0) {
        return { isExactWordSync: true, syncSource: 'exact-segment' };
      }
      if (this.cdnSurahData.isEstimated) {
        return { isExactWordSync: false, syncSource: 'estimated' };
      }
      return { isExactWordSync: false, syncSource: 'ayah-timing' };
    }
    if (this.audio?.src && speechEnvelope.getCurve(this.audio.src)) {
      return { isExactWordSync: false, syncSource: 'envelope' };
    }
    return { isExactWordSync: false, syncSource: 'estimated' };
  }

  _emitState() {
    const syncMeta = this._getSyncMeta();
    this.callbacks.onStateChange?.({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      isCustomMode: this.isCustomMode,
      isYouTubeHatim: this._isYouTubeActive(),
      isExactWordSync: syncMeta.isExactWordSync,
      syncSource: syncMeta.syncSource,
      hatimSyncOffsetSec: this.hatimSyncOffsetSec,
      currentJuz: this.currentJuz,
      customFileLabel: this.customFileLabel,
      currentIndex: this.currentIndex,
      currentItem: this.playlist[this.currentIndex] || null,
      repeatMode: this.repeatMode,
      ayahRepeatCount: this.ayahRepeatCount,
      ayahRepeatDone: this.ayahRepeatDone,
      repeatScope: this.repeatScope,
      groupRepeatDone: this.groupRepeatDone,
      loopPlaylist: this.loopPlaylist,
      selectedIndices: this.selectedIndices,
      playbackRate: this.playbackRate,
      volume: this.volume,
      isMuted: this.isMuted
    });
  }

  _updateMediaSession(item) {
    if (!('mediaSession' in navigator) || !item || !this.reciter) return;
    const meta = getSurahMeta(item.surahNumber);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this._isYouTubeActive()
          ? `${this.currentJuz}. Cüz Hatim · Sayfa ${item.page || 1} · ${meta.tr}`
          : `${meta.tr} Suresi · ${item.ayahInSurah}. Ayet`,
        artist: this.reciter.name,
        album: "Ufuk · Kur'ân-ı Kerîm Tilaveti"
      });
      navigator.mediaSession.setActionHandler('play', () => this.play());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
      navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
    } catch {
      // Ignore MediaSession errors
    }
  }

  setReciter(reciter, keepPlayingIfActive = true) {
    const prevWasPlaying = this.isPlaying;
    this.reciter = reciter;
    this.isCdnSurahMode = false;
    this.cdnSurahData = null;
    this.cdnLoadedKey = null;
    this.hatimSyncOffsetSec = 0;
    this.useHatimFallback = false;
    this._clearPerAyahTimer();

    if (reciter.mode === 'youtube-hatim') {
      this._stopHtmlAudio();
      if (this.isCustomMode) {
        this._emitState();
        return;
      }
      const item = this.playlist[this.currentIndex];
      const targetPage = item?.page || 1;
      const ayahFrac = this._getAyahFracOnPage(this.currentIndex);
      this._ensureRealJuzWeights(this.currentJuz);

      if (prevWasPlaying && keepPlayingIfActive) {
        this.playYouTubeJuz(this.currentJuz, { page: targetPage, ayahFrac });
      } else {
        this.ytBridge.pause();
        this.isPlaying = false;
        this.isLoading = false;
        this._emitState();
      }
      return;
    }

    // Standard HTML5 reciter (QuranCDN segments or Per-Ayah)
    this._stopProgressLoop();
    this.ytBridge.pause();
    if (this.isCustomMode) {
      this.clearCustomFile();
    }

    if (this.playlist.length > 0 && (prevWasPlaying || this.audio.src)) {
      this.loadIndex(this.currentIndex, keepPlayingIfActive && prevWasPlaying);
    } else {
      this._emitState();
    }
  }

  playYouTubeJuz(juzNumber, seekTarget = null) {
    const juz = clamp(Number(juzNumber) || this.currentJuz || 1, 1, 30);
    this.currentJuz = juz;
    const rec = this._getActiveVideoRec(juz);
    if (!rec) return;

    this._stopHtmlAudio();
    this.isCustomMode = false;
    this.hatimPageTurnCooldownUntil = performance.now() + 1400;
    this._ensureRealJuzWeights(juz);

    let immediateStartSec = null;
    if (seekTarget && seekTarget.page) {
      this.hatimSyncOffsetSec = 0;
      this.callbacks.onHatimSyncChange?.(0);
      this.pendingHatimTarget = { page: Number(seekTarget.page), ayahFrac: seekTarget.ayahFrac || 0 };
      if (this.hatimTimelineVideoId === rec.id && this.hatimTimelineDur > 0) {
        this._ensureHatimTimeline(this.hatimTimelineDur);
        const win = this._getPageWindow(seekTarget.page);
        if (win) {
          immediateStartSec =
            win.startSec + clamp(seekTarget.ayahFrac || 0, 0, 0.96) * (win.endSec - win.startSec);
          this.pendingHatimTarget = null;
        }
      }
    } else {
      this.pendingHatimTarget = null;
    }

    this.callbacks.onHatimJuzChange?.(juz, rec.title);
    this._updateMediaSession(this.playlist[this.currentIndex]);
    this.ytBridge.playVideo(rec.id, this.volume, this.isMuted, this.playbackRate, immediateStartSec);
  }

  playCustomFile(fileUrl, label) {
    this.ytBridge.pause();
    this.isCdnSurahMode = false;
    this.cdnSurahData = null;
    this.cdnLoadedKey = null;
    if (this.customFileUrl && this.customFileUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.customFileUrl);
    }
    this.customFileUrl = fileUrl;
    this.customFileLabel = label || 'Özel Tilavet MP3';
    this.isCustomMode = true;
    this.currentCandidates = [fileUrl];
    this.candidateIndex = 0;
    this.audio.src = fileUrl;
    this.audio.playbackRate = this.playbackRate;
    this.audio.volume = this.isMuted ? 0 : this.volume;
    this.audio.play().catch(() => {});
    this._emitState();
  }

  clearCustomFile() {
    if (this.customFileUrl && this.customFileUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.customFileUrl);
    }
    this.customFileUrl = null;
    this.customFileLabel = '';
    this.isCustomMode = false;
  }

  setPlaylist(ayahs, initialIndex = 0, options = {}) {
    const keepHatimPosition = Boolean(options.keepHatimPosition);
    const preserveIfPlaying = Boolean(options.preserveIfPlaying);
    const wasPlayingYt = this._isYouTubeActive() && this.isPlaying;
    const prevJuz = this.currentJuz;

    // Kullanıcı sayfa çevirdiğinde kari okuyorsa sesi ve aktif çalma listesini kesinlikle durdurma
    if (preserveIfPlaying && (this.isPlaying || this.isLoading) && this.playlist.length > 0) {
      return;
    }

    if (!this.isCustomMode && !this._isYouTubeActive()) {
      this._stopHtmlAudio();
    }

    this.ayahRepeatDone = 0;
    this.selectedIndices = [];
    this.playlist = ayahs.map((a) => ({
      surahNumber: a.surahNumber,
      ayahInSurah: a.numberInSurah,
      globalNumber: a.number,
      page: a.page,
      juz: a.juz || 1,
      weight: computeAyahWeight(a.arabic)
    }));
    this.currentIndex = clamp(initialIndex, 0, Math.max(0, this.playlist.length - 1));
    this.currentJuz = this.playlist[this.currentIndex]?.juz || 1;
    this._lastHatimAyahEmitIdx = -1;

    if (this._isYouTubeActive()) {
      this._ensureRealJuzWeights(this.currentJuz);
    }

    if (wasPlayingYt) {
      if (keepHatimPosition && this.currentJuz === prevJuz) {
        this._emitState();
      } else {
        const targetItem = this.playlist[this.currentIndex];
        const ayahFrac = this._getAyahFracOnPage(this.currentIndex);
        this.playYouTubeJuz(this.currentJuz, { page: targetItem?.page || 1, ayahFrac });
      }
      return;
    }

    this._emitState();
  }

  async loadIndex(index, autoPlay = true) {
    if (!this.playlist.length || !this.reciter) return;
    if (autoPlay) {
      this.callbacks.onBeforePlay?.();
    }
    const bounded = clamp(index, 0, this.playlist.length - 1);
    this.currentIndex = bounded;
    this.ayahRepeatDone = 0;
    const item = this.playlist[bounded];
    this.currentJuz = item.juz || this.currentJuz;

    if (this._isYouTubeActive()) {
      this._lastHatimAyahEmitIdx = bounded;
      this.callbacks.onAyahChange?.(item, bounded);
      if (autoPlay) {
        const ayahFrac = this._getAyahFracOnPage(bounded);
        this.playYouTubeJuz(this.currentJuz, { page: item.page, ayahFrac });
      } else {
        this._emitState();
      }
      return;
    }

    this.isCustomMode = false;
    const token = ++this._loadToken;

    // Prefer QuranCDN gapless full-surah + REAL millisecond word segments when available!
    if (this.reciter.cdnId) {
      this.callbacks.onAyahChange?.(item, bounded);
      this._updateMediaSession(item);

      const targetKey = `${this.reciter.cdnId}:${item.surahNumber}`;
      if (this.cdnLoadedKey === targetKey && this.cdnSurahData && this.audio.src) {
        const vt = this.cdnSurahData.timingsByKey.get(`${item.surahNumber}:${item.ayahInSurah}`);
        if (vt) {
          this.isCdnSurahMode = true;
          this._cdnAdvancingLock = false;
          this.audio.playbackRate = this.playbackRate;
          this.audio.volume = this.isMuted ? 0 : this.volume;
          const startMs = needsBesmele(item) ? 0 : vt.timestampFrom;
          this.audio.currentTime = startMs / 1000;
          if (!startMs) this.callbacks.onProgressFrame?.(0, `b${bounded}`, false);
          else this._emitCdnWordForTime(vt.timestampFrom);
          if (autoPlay) {
            this.audio.play().catch(() => {});
          } else {
            this._emitState();
          }
          return;
        }
      }

      if (autoPlay) {
        this.isLoading = true;
        this._emitState();
      }

      const cdnData = await fetchQuranCdnSurahAudio(this.reciter.cdnId, item.surahNumber);
      if (token !== this._loadToken) return; // Superseded by newer user action

      const vt = cdnData?.timingsByKey?.get(`${item.surahNumber}:${item.ayahInSurah}`);
      if (cdnData && vt) {
        this.isCdnSurahMode = true;
        this.cdnSurahData = cdnData;
        this.cdnLoadedKey = targetKey;
        this._cdnAdvancingLock = false;
        this._pendingCdnSeekSec = needsBesmele(item) ? 0 : vt.timestampFrom / 1000;

        this.audio.src = cdnData.audioUrl;
        this.audio.playbackRate = this.playbackRate;
        this.audio.volume = this.isMuted ? 0 : this.volume;

        if (autoPlay) {
          this.isLoading = true;
          this._emitState();
          const playPromise = this.audio.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch((err) => {
              if (err.name === 'AbortError') return;
              this.isPlaying = false;
              this.isLoading = false;
              this._emitState();
            });
          }
        } else {
          this._emitState();
        }
        return;
      }
    }

    // Full-surah audio with real millisecond word timings (HF Apache 2.0) or MP3Quran ayah timings
    if (this.reciter.hfWordTimingFolder || this.reciter.surahMp3Base) {
      await this._loadFullSurahFallback(item, bounded, autoPlay, token);
      return;
    }

    // Fallback or non-CDN reciter: Per-Ayah MP3 engine
    this._loadPerAyahIndex(bounded, autoPlay);
  }

  async _loadFullSurahFallback(item, bounded, autoPlay = true, loadToken = this._loadToken) {
    if (!item || (!this.reciter?.hfWordTimingFolder && !this.reciter?.surahMp3Base)) return;
    const surahNumber = item.surahNumber;
    const targetKey = `mp3q:${this.reciter.id}:${surahNumber}`;
    let audioUrl = this.reciter.surahMp3Base ? `${this.reciter.surahMp3Base}/${pad3(surahNumber)}.mp3` : '';

    this.callbacks.onAyahChange?.(item, bounded);
    this._updateMediaSession(item);
    this.isCdnSurahMode = true;
    this._cdnAdvancingLock = false;
    this.audio.playbackRate = this.playbackRate;
    this.audio.volume = this.isMuted ? 0 : this.volume;

    // 1) Already loaded & timed for this surah (either real HF per-verse / MP3Quran timings or full-surah phonetic map)
    const cached = this._estimatedSurahCache.get(targetKey);
    if (this.cdnLoadedKey === targetKey && cached) {
      const vt = cached.timingsByKey.get(`${surahNumber}:${item.ayahInSurah}`);
      if (vt && cached.isPerVerseHf && vt.audioUrl) {
        this.cdnSurahData = cached;
        this._pendingCdnSeekSec = null;
        this._seekRetryCount = 0;
        this._pendingEstimatedSurah = null;
        if (this.audio.src !== vt.audioUrl) {
          this.audio.src = vt.audioUrl;
        } else {
          this.audio.currentTime = 0;
        }
        const nextVt = cached.timingsByKey.get(`${surahNumber}:${item.ayahInSurah + 1}`);
        if (nextVt?.audioUrl) {
          this.preloader.src = nextVt.audioUrl;
          this.preloader.load();
        }
        if (autoPlay) {
          this.isLoading = true;
          this._emitState();
          const playPromise = this.audio.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch((err) => {
              if (err.name === 'AbortError') return;
              this.isPlaying = false;
              this.isLoading = false;
              this._emitState();
            });
          }
        } else {
          this._emitState();
        }
        return;
      }
      if (vt && !cached.isPerVerseHf && this.audio.src === cached.audioUrl) {
        this.cdnSurahData = cached;
        const startMs = needsBesmele(item) ? 0 : vt.timestampFrom;
        this._pendingCdnSeekSec = startMs / 1000;
        this._seekRetryCount = 0;
        this._applyPendingCdnSeek();
        if (!startMs) this.callbacks.onProgressFrame?.(0, `b${bounded}`, false);
        else if (this._pendingCdnSeekSec === null) this._emitCdnWordForTime(vt.timestampFrom);
        if (autoPlay) {
          this.audio.play().catch(() => {});
        } else {
          this._emitState();
        }
        return;
      }
    }

    if (autoPlay) {
      this.isLoading = true;
      this._emitState();
    }

    let resolvedData = cached || null;
    let fullWeights = null;

    // 2) Prefer REAL millisecond word-level timings (HF Apache 2.0 per-verse Opus, or exact EveryAyah MP3 on iOS)
    if (!resolvedData && this.reciter.hfWordTimingFolder) {
      const hfData = await fetchHfSurahWordTimings(this.reciter, surahNumber);
      if (loadToken !== this._loadToken) return;
      if (hfData?.timingsByKey?.has(`${surahNumber}:${item.ayahInSurah}`)) {
        resolvedData = hfData;
        this._estimatedSurahCache.set(targetKey, resolvedData);
      } else if (this.reciter.everyAyah) {
        // Avoid seeking huge 52-211 MB full-surah MP3s on phones without Opus support;
        // play the guaranteed-exact per-verse MP3 from EveryAyah (0:00 start, zero seek).
        this.isCdnSurahMode = false;
        this._loadPerAyahIndex(bounded, autoPlay);
        return;
      }
    }

    // 3) Fallback to official MP3Quran API v3 real millisecond ayah timings (only for reciters with no EveryAyah mirror, e.g. Badr)
    if (!resolvedData) {
      const mp3Data = await fetchMp3QuranSurahTimings(this.reciter, surahNumber);
      if (loadToken !== this._loadToken) return;
      if (mp3Data?.timingsByKey?.has(`${surahNumber}:${item.ayahInSurah}`)) {
        resolvedData = mp3Data;
        this._estimatedSurahCache.set(targetKey, resolvedData);
      } else {
        // 4) If this surah isn't in MP3Quran timing DB, fetch real phonetic weights for ALL ayahs of the surah
        fullWeights = await fetchSurahAyahWeights(surahNumber);
        if (loadToken !== this._loadToken) return;
      }
    }

    if (resolvedData) {
      const vt = resolvedData.timingsByKey.get(`${surahNumber}:${item.ayahInSurah}`);
      this.cdnSurahData = resolvedData;
      this.cdnLoadedKey = targetKey;
      this._pendingEstimatedSurah = null;
      this._seekRetryCount = 0;
      if (resolvedData.isPerVerseHf && vt?.audioUrl) {
        audioUrl = vt.audioUrl;
        this._pendingCdnSeekSec = null;
        const nextVt = resolvedData.timingsByKey.get(`${surahNumber}:${item.ayahInSurah + 1}`);
        if (nextVt?.audioUrl) {
          this.preloader.src = nextVt.audioUrl;
          this.preloader.load();
        }
      } else {
        audioUrl = resolvedData.audioUrl || audioUrl;
        this._pendingCdnSeekSec = vt ? (needsBesmele(item) ? 0 : vt.timestampFrom / 1000) : 0;
      }
    } else if (audioUrl) {
      this.cdnSurahData = null;
      this.cdnLoadedKey = null;
      this._pendingCdnSeekSec = null;
      this._pendingEstimatedSurah = {
        surahNumber,
        ayahInSurah: item.ayahInSurah,
        targetKey,
        audioUrl,
        fullWeights
      };
    } else {
      this.isCdnSurahMode = false;
      this._loadPerAyahIndex(bounded, autoPlay);
      return;
    }

    this.audio.src = audioUrl;
    if (autoPlay) {
      this.isLoading = true;
      this._emitState();
      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err.name === 'AbortError') return;
          this.isPlaying = false;
          this.isLoading = false;
          this._emitState();
        });
      }
    } else {
      this._emitState();
    }
  }

  _loadPerAyahIndex(bounded, autoPlay = true, skipBesmele = false) {
    const item = this.playlist[bounded];
    if (!item || !this.reciter) return;

    this.isCdnSurahMode = false;
    this.cdnSurahData = null;
    this.cdnLoadedKey = null;
    this.besmelePhase = false;
    let candidates = buildAudioCandidates(this.reciter, item);
    if (!skipBesmele && autoPlay && needsBesmele(item)) {
      const bes = buildBesmeleCandidates(this.reciter, item);
      if (bes.length) {
        candidates = bes;
        this.besmelePhase = true;
      }
    }
    this.currentCandidates = candidates;
    this.candidateIndex = 0;

    if (!this.currentCandidates.length) {
      this.callbacks.onError?.('Bu kari için ses kaynağı bulunamadı.');
      return;
    }

    this.audio.src = this.currentCandidates[0];
    this.audio.playbackRate = this.playbackRate;
    this.audio.volume = this.isMuted ? 0 : this.volume;
    speechEnvelope.warm(this.currentCandidates[0]);
    if (autoPlay) this._armPerAyahTimer();

    this.callbacks.onAyahChange?.(item, bounded);
    this._updateMediaSession(item);
    this._preloadNext(bounded + 1);

    if (autoPlay) {
      this.isLoading = true;
      this._emitState();
      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (err.name === 'AbortError') return;
          this.isPlaying = false;
          this.isLoading = false;
          this._emitState();
        });
      }
    } else {
      this._emitState();
    }
  }

  _preloadNext(nextIdx) {
    if (this.besmelePhase) {
      const cur = buildAudioCandidates(this.reciter, this.playlist[this.currentIndex]);
      if (cur.length) {
        this.preloader.src = cur[0];
        this.preloader.load();
        speechEnvelope.warm(cur[0]);
      }
      return;
    }
    if (!this.reciter || this._isYouTubeActive() || this.isCdnSurahMode || nextIdx >= this.playlist.length) return;
    const nextItem = this.playlist[nextIdx];
    const nextUrls = buildAudioCandidates(this.reciter, nextItem);
    if (nextUrls.length > 0) {
      this.preloader.src = nextUrls[0];
      this.preloader.load();
      speechEnvelope.warm(nextUrls[0]);
    }
  }

  _clearPerAyahTimer() {
    if (this._perAyahLoadTimer) {
      clearTimeout(this._perAyahLoadTimer);
      this._perAyahLoadTimer = null;
    }
  }

  _armPerAyahTimer() {
    this._clearPerAyahTimer();
    if (!this.reciter?.hatimFallback) return;
    const src = this.audio.src;
    this._perAyahLoadTimer = setTimeout(() => {
      this._perAyahLoadTimer = null;
      if (this.audio.src === src && !(this.audio.readyState >= 1)) {
        this._handleAudioError();
      }
    }, 6000);
  }

  _handleAudioError() {
    this._clearPerAyahTimer();
    if (this.besmelePhase && this.candidateIndex + 1 >= this.currentCandidates.length) {
      // Besmele audio unavailable: go straight to the ayah itself
      this._loadPerAyahIndex(this.currentIndex, true, true);
      return;
    }
    if (this.candidateIndex + 1 < this.currentCandidates.length) {
      this.candidateIndex += 1;
      const shouldResume = this.isPlaying || this.isLoading;
      this.audio.src = this.currentCandidates[this.candidateIndex];
      this.audio.playbackRate = this.playbackRate;
      speechEnvelope.warm(this.currentCandidates[this.candidateIndex]);
      this._armPerAyahTimer();
      if (shouldResume) {
        this.audio.play().catch(() => {});
      }
      return;
    }

    // Diyanet unreachable on this connection: switch silently to Mehmet Çevik Hoca's 30-Cüz Hatim
    if (this.reciter?.hatimFallback && !this.useHatimFallback) {
      const item = this.playlist[this.currentIndex];
      const ayahFrac = this._getAyahFracOnPage(this.currentIndex);
      this.useHatimFallback = true;
      this._stopHtmlAudio();
      this.currentJuz = item?.juz || this.currentJuz || 1;
      this.playYouTubeJuz(this.currentJuz, { page: item?.page || 1, ayahFrac });
      this._emitState();
      return;
    }

    this.isPlaying = false;
    this.isLoading = false;
    this._emitState();
    this.callbacks.onError?.(
      'Ses dosyası yüklenemedi. İnternet bağlantınızı kontrol edin veya başka bir kari seçin.'
    );
  }

  _handleEnded() {
    if (this.isCustomMode) {
      this.isPlaying = false;
      this._emitState();
      return;
    }

    if (this.besmelePhase) {
      this._loadPerAyahIndex(this.currentIndex, true, true);
      return;
    }

    if (this._shouldRepeatCurrentAyah()) {
      this.audio.currentTime = 0;
      this.audio.play().catch(() => {});
      return;
    }

    const advancePerAyah = () => {
      const nextIdx = this._getNextPlayableIndex(this.currentIndex);
      if (nextIdx >= 0) {
        this.loadIndex(nextIdx, true);
        return;
      }

      this.isPlaying = false;
      this._emitState();
      this.callbacks.onPlaylistEnded?.(this.playlist[this.currentIndex]);
    };

    if (this.callbacks.shouldSpeakMealAfterAyah?.() && this.callbacks.onAfterAyahAudio) {
      const curItem = this.playlist[this.currentIndex];
      const tok = this._loadToken;
      Promise.resolve(this.callbacks.onAfterAyahAudio(curItem)).then((ok) => {
        if (!ok || tok !== this._loadToken || !this.isPlaying) return;
        advancePerAyah();
      });
      return;
    }

    advancePerAyah();
  }

  play() {
    this.callbacks.onBeforePlay?.();
    if (this.isCustomMode && this.audio.src) {
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch(() => {});
      return;
    }
    if (this._isYouTubeActive()) {
      const rec = this._getActiveVideoRec(this.currentJuz);
      const item = this.playlist[this.currentIndex];
      if (this.ytBridge.loadedVideoId === rec.id && this.ytBridge.lastTimeSec > 0) {
        this.ytBridge.playVideo(rec.id, this.volume, this.isMuted, this.playbackRate, null);
      } else {
        const ayahFrac = this._getAyahFracOnPage(this.currentIndex);
        this.playYouTubeJuz(this.currentJuz, { page: item?.page || 1, ayahFrac });
      }
      return;
    }
    if (!this.playlist.length) return;
    if (!this.audio.src) {
      this.loadIndex(this.currentIndex, true);
      return;
    }
    this.audio.playbackRate = this.playbackRate;
    this.audio.play().catch(() => {});
  }

  pause() {
    if (this._isYouTubeActive()) {
      this._stopProgressLoop();
      this.ytBridge.pause();
      this.isPlaying = false;
      this._emitState();
      return;
    }
    this.audio.pause();
  }

  togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  playAyahIndex(index) {
    this.callbacks.onBeforePlay?.();
    if (this._isYouTubeActive()) {
      const bounded = clamp(index, 0, Math.max(0, this.playlist.length - 1));
      this.currentIndex = bounded;
      this._lastHatimAyahEmitIdx = bounded;
      const item = this.playlist[bounded];
      this.currentJuz = item?.juz || this.currentJuz;
      this.callbacks.onAyahChange?.(item, bounded);
      const ayahFrac = this._getAyahFracOnPage(bounded);
      this.playYouTubeJuz(this.currentJuz, { page: item?.page || 1, ayahFrac });
      return;
    }

    if (!this.isCustomMode && this.currentIndex === index && this.audio.src) {
      this.togglePlayPause();
    } else {
      this.loadIndex(index, true);
    }
  }

  prev() {
    if (this._isYouTubeActive()) {
      if (this.playlist.length && this.currentIndex > 0) {
        this.playAyahIndex(this.currentIndex - 1);
      } else {
        this.ytBridge.seekRelative(-10);
      }
      return;
    }
    if (this.isCustomMode) {
      this.audio.currentTime = Math.max(0, (this.audio.currentTime || 0) - 10);
      return;
    }
    if (!this.playlist.length) return;
    if (this.isCdnSurahMode) {
      const vt = this._getCurrentCdnVerseTiming();
      if (vt && (this.audio.currentTime * 1000 - vt.timestampFrom) > 3000) {
        this.audio.currentTime = vt.timestampFrom / 1000;
        return;
      }
      if (this.currentIndex > 0) {
        this.loadIndex(this.currentIndex - 1, this.isPlaying);
      }
      return;
    }
    if (this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    const prevIdx = this._getPrevPlayableIndex(this.currentIndex);
    if (prevIdx >= 0) {
      this.loadIndex(prevIdx, this.isPlaying);
    }
  }

  next() {
    if (this._isYouTubeActive()) {
      if (this.playlist.length && this.currentIndex + 1 < this.playlist.length) {
        this.playAyahIndex(this.currentIndex + 1);
      } else {
        this.ytBridge.seekRelative(10);
      }
      return;
    }
    if (this.isCustomMode) {
      this.audio.currentTime = Math.min(this.audio.duration || 0, (this.audio.currentTime || 0) + 10);
      return;
    }
    if (!this.playlist.length) return;
    const nextIdx = this._getNextPlayableIndex(this.currentIndex);
    if (nextIdx >= 0) {
      this.loadIndex(nextIdx, this.isPlaying);
    }
  }

  seekToPercent(percent) {
    if (this._isYouTubeActive()) {
      this.hatimSyncOffsetSec = 0;
      this.callbacks.onHatimSyncChange?.(0);
      this.hatimPageTurnCooldownUntil = 0;
      this.ytBridge.seekPercent(percent);
      setTimeout(() => {
        if (this._isYouTubeActive()) this._tickHatimProgress();
      }, 120);
      return;
    }
    if (this.isCdnSurahMode) {
      const vt = this._getCurrentCdnVerseTiming();
      if (!vt) return;
      const targetMs = vt.timestampFrom + (clamp(percent, 0, 100) / 100) * Math.max(100, vt.timestampTo - vt.timestampFrom);
      this.audio.currentTime = targetMs / 1000;
      this._emitCdnWordForTime(targetMs);
      return;
    }
    const dur = this.audio.duration;
    if (!dur || !Number.isFinite(dur)) return;
    this.audio.currentTime = (clamp(percent, 0, 100) / 100) * dur;
    if (!this.isCustomMode) {
      this.callbacks.onProgressFrame?.(clamp(percent / 100, 0, 1), this.currentIndex);
    }
  }

  _shouldRepeatCurrentAyah() {
    if (this.repeatScope === 'group') {
      return false; // Grup tekrar modunda her ayet tur içinde bir kez okunur
    }
    if (this.ayahRepeatCount === 0 || this.repeatMode === 'ayah') {
      this.ayahRepeatDone += 1;
      this._emitState();
      return true;
    }
    if (this.ayahRepeatCount > 1 && this.ayahRepeatDone + 1 < this.ayahRepeatCount) {
      this.ayahRepeatDone += 1;
      this._emitState();
      return true;
    }
    this.ayahRepeatDone = 0;
    return false;
  }

  _getNextPlayableIndex(fromIdx) {
    if (this.selectedIndices.length > 0) {
      const nextSel = this.selectedIndices.find((idx) => idx > fromIdx);
      if (nextSel !== undefined) return nextSel;
      if (this.repeatScope === 'group') {
        if (this.ayahRepeatCount === 0) {
          this.groupRepeatDone += 1;
          this._emitState();
          return this.selectedIndices[0];
        }
        if (this.ayahRepeatCount > 1 && this.groupRepeatDone + 1 < this.ayahRepeatCount) {
          this.groupRepeatDone += 1;
          this._emitState();
          return this.selectedIndices[0];
        }
        this.groupRepeatDone = 0;
      }
      if (this.loopPlaylist || this.repeatMode === 'surah') return this.selectedIndices[0];
      return -1;
    }
    if (fromIdx + 1 < this.playlist.length) return fromIdx + 1;
    if (this.repeatScope === 'group') {
      if (this.ayahRepeatCount === 0) {
        this.groupRepeatDone += 1;
        this._emitState();
        return 0;
      }
      if (this.ayahRepeatCount > 1 && this.groupRepeatDone + 1 < this.ayahRepeatCount) {
        this.groupRepeatDone += 1;
        this._emitState();
        return 0;
      }
      this.groupRepeatDone = 0;
    }
    if (this.loopPlaylist || this.repeatMode === 'surah') return 0;
    return -1;
  }

  _getPrevPlayableIndex(fromIdx) {
    if (this.selectedIndices.length > 0) {
      for (let i = this.selectedIndices.length - 1; i >= 0; i--) {
        if (this.selectedIndices[i] < fromIdx) return this.selectedIndices[i];
      }
      return -1;
    }
    return fromIdx > 0 ? fromIdx - 1 : -1;
  }

  setRepeatScope(scope) {
    this.repeatScope = scope === 'group' ? 'group' : 'ayah';
    this.ayahRepeatDone = 0;
    this.groupRepeatDone = 0;
    this._emitState();
  }

  setAyahRepeatCount(count) {
    const n = Number(count);
    if (!Number.isFinite(n) || n < 0) return;
    this.ayahRepeatCount = n === 0 ? 0 : Math.max(1, Math.min(99, Math.round(n)));
    this.ayahRepeatDone = 0;
    this.groupRepeatDone = 0;
    this.repeatMode = this.ayahRepeatCount === 0 ? 'ayah' : (this.loopPlaylist ? 'surah' : 'none');
    this._emitState();
  }

  setLoopPlaylist(enabled) {
    this.loopPlaylist = Boolean(enabled);
    if (this.ayahRepeatCount !== 0) {
      this.repeatMode = this.loopPlaylist ? 'surah' : 'none';
    }
    this._emitState();
  }

  setSelectedIndices(indices, maxLength = null) {
    const limit = Number.isInteger(maxLength) && maxLength > 0 ? maxLength : this.playlist.length;
    const valid = [...new Set((indices || []).map(Number))]
      .filter((i) => Number.isInteger(i) && i >= 0 && (limit === 0 ? true : i < limit))
      .sort((a, b) => a - b);
    this.selectedIndices = valid;
    this.groupRepeatDone = 0;
    this._emitState();
  }

  playSelectedQueue() {
    if (!this.selectedIndices.length) return;
    this.ayahRepeatDone = 0;
    this.groupRepeatDone = 0;
    this.loadIndex(this.selectedIndices[0], true);
  }

  cycleRepeatMode() {
    const order = ['none', 'ayah', 'surah'];
    const nextIdx = (order.indexOf(this.repeatMode) + 1) % order.length;
    this.repeatMode = order[nextIdx];
    this.ayahRepeatCount = this.repeatMode === 'ayah' ? 0 : 1;
    this.loopPlaylist = this.repeatMode === 'surah';
    this.ayahRepeatDone = 0;
    this._emitState();
    return this.repeatMode;
  }

  cyclePlaybackRate() {
    const speeds = [0.75, 1, 1.25, 1.5];
    const nextIdx = (speeds.indexOf(this.playbackRate) + 1) % speeds.length;
    this.playbackRate = speeds[nextIdx];
    this.audio.playbackRate = this.playbackRate;
    if (this._isYouTubeActive()) {
      this.ytBridge.setRate(this.playbackRate);
    }
    this._emitState();
    return this.playbackRate;
  }

  setVolume(vol) {
    this.volume = clamp(Number(vol), 0, 1);
    this.isMuted = this.volume === 0;
    this.audio.volume = this.volume;
    this.ytBridge.setVolume(this.volume, this.isMuted);
    this._emitState();
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.audio.volume = this.isMuted ? 0 : (this.volume || 1);
    this.ytBridge.setVolume(this.volume || 1, this.isMuted);
    this._emitState();
  }

  _stopHtmlAudio() {
    this.besmelePhase = false;
    this._clearPerAyahTimer?.();
    this._stopProgressLoop();
    this._loadToken += 1;
    this.isCdnSurahMode = false;
    this.cdnSurahData = null;
    this.cdnLoadedKey = null;
    this._pendingCdnSeekSec = null;
    this._cdnAdvancingLock = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.isPlaying = false;
    this.isLoading = false;
    this.callbacks.onTimeUpdate?.(0, 0);
  }

  stop() {
    this._stopHtmlAudio();
    this.ytBridge.stop();
  }
}
