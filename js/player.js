/**
 * Unified Quran Recitation Audio Engine
 * - Verse-by-verse HTML5 Audio with dual-CDN failover (EveryAyah + Islamic Network CDN)
 * - Invisible YouTube IFrame Audio Bridge for Kurra Hafız Mehmet Çevik Hoca with:
 *   * Page-accurate seeking across all 604 Medine Mushaf pages
 *   * Automatic page turning when recitation crosses to the next page / Cüz
 *   * Smooth 60fps interpolated timeline driving live Ayah highlight + Ok Takibi word-by-word pointer
 * - Optional local MP3 playback support
 */

import {
  getSurahMeta,
  MEHMET_CEVIK_ARCHIVE,
  tokenizeArabicWords,
  computeArabicWordWeight,
  computeHatimPageTimeline
} from './data.js';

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

export function buildAudioCandidates(reciter, item) {
  const urls = [];
  if (!reciter || !item) return urls;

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
 * Lazy-loaded offscreen YouTube IFrame API audio engine.
 * Supports smooth interpolated timing and direct timestamp seeking so
 * Mehmet Çevik Hoca gets automatic page turns and Ok Takibi like every other reciter.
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
        // Some rates may not be supported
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
    this.preloader = new Audio();
    this.preloader.preload = 'auto';

    this.callbacks = callbacks;
    this.playlist = [];
    this.reciter = null;
    this.currentIndex = 0;
    this.currentJuz = 1;
    this.candidateIndex = 0;
    this.currentCandidates = [];

    // Hatim (Mehmet Çevik) page-turn & Ok Takibi timeline state
    this.hatimTimeline = [];
    this.hatimTimelineVideoId = null;
    this.hatimTimelineDur = 0;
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
        if (this.repeatMode === 'ayah' || this.repeatMode === 'surah') {
          this.ytBridge.seekPercent(0);
          this.play();
        } else if (this.currentJuz < 30) {
          const nextJuz = this.currentJuz + 1;
          this.currentJuz = nextJuz;
          const nextPage = computeHatimPageTimeline(nextJuz, 1000, this._getActiveVideoRec(nextJuz))[0]?.page;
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
    return this.reciter?.mode === 'youtube-hatim' && !this.isCustomMode;
  }

  _getActiveVideoRec(juzNumber = this.currentJuz) {
    return MEHMET_CEVIK_ARCHIVE.juzVideos[juzNumber] || MEHMET_CEVIK_ARCHIVE.juzVideos[1];
  }

  _ensureHatimTimeline(durationSec) {
    if (!durationSec || durationSec <= 0) return;
    const rec = this._getActiveVideoRec(this.currentJuz);
    if (
      this.hatimTimeline.length &&
      this.hatimTimelineVideoId === rec.id &&
      Math.abs(this.hatimTimelineDur - durationSec) < 2
    ) {
      return;
    }
    this.hatimTimeline = computeHatimPageTimeline(this.currentJuz, durationSec, rec);
    this.hatimTimelineVideoId = rec.id;
    this.hatimTimelineDur = durationSec;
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

  _applyPendingHatimSeek(durationSec) {
    if (!this.pendingHatimTarget || !durationSec || durationSec <= 0) return;
    this._ensureHatimTimeline(durationSec);
    const { page, ayahFrac } = this.pendingHatimTarget;
    const win = this._getPageWindow(page);
    this.pendingHatimTarget = null;
    if (!win) return;

    const targetSec = win.startSec + clamp(ayahFrac || 0, 0, 0.96) * (win.endSec - win.startSec);
    // Avoid needless seek if we're already at start of page 1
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

    // 1. Find which Mushaf page the current Hatim timestamp belongs to
    let activeWin = this.hatimTimeline[0];
    for (let i = 0; i < this.hatimTimeline.length; i++) {
      if (current >= this.hatimTimeline[i].startSec) {
        activeWin = this.hatimTimeline[i];
      } else {
        break;
      }
    }
    if (!activeWin) return;

    const loadedPages = new Set(this.playlist.map((it) => it.page));
    const now = performance.now();

    // 2. Automatic page turn when Mehmet Çevik moves to a page not currently displayed!
    if (!loadedPages.has(activeWin.page)) {
      if (now >= this.hatimPageTurnCooldownUntil && this.lastAutoTurnedPage !== activeWin.page) {
        this.lastAutoTurnedPage = activeWin.page;
        this.hatimPageTurnCooldownUntil = now + 1500;
        this._lastHatimAyahEmitIdx = -1;
        this.callbacks.onHatimPageChange?.(activeWin.page, this.currentJuz);
      }
      return;
    }

    // Reset auto-turn lock once target page is visible
    if (this.lastAutoTurnedPage === activeWin.page) {
      this.lastAutoTurnedPage = null;
    }

    // 3. Map time within activeWin to exact (ayahIdx, ayahProgress) for Ok Takibi!
    const segDur = Math.max(1, activeWin.endSec - activeWin.startSec);
    const pageProgress = clamp((current - activeWin.startSec) / segDur, 0, 1);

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

  _bindAudioEvents() {
    this.audio.addEventListener('loadstart', () => {
      if (this._isYouTubeActive()) return;
      this.isLoading = true;
      this._emitState();
    });

    this.audio.addEventListener('canplay', () => {
      if (this._isYouTubeActive()) return;
      this.isLoading = false;
      this._emitState();
    });

    this.audio.addEventListener('playing', () => {
      if (this._isYouTubeActive()) return;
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
      if (this._isYouTubeActive()) return;
      this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, this.audio.duration || 0);
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (this._isYouTubeActive()) return;
      this.callbacks.onTimeUpdate?.(this.audio.currentTime || 0, this.audio.duration || 0);
    });

    this.audio.addEventListener('ended', () => {
      if (this._isYouTubeActive()) return;
      this._stopProgressLoop();
      this._handleEnded();
    });

    this.audio.addEventListener('error', () => {
      if (this._isYouTubeActive()) return;
      this._stopProgressLoop();
      this._handleAudioError();
    });
  }

  _startProgressLoop() {
    this._stopProgressLoop();
    const tick = () => {
      if (!this.isPlaying) return;

      if (this._isYouTubeActive()) {
        this._tickHatimProgress();
      } else if (!this.isCustomMode) {
        const dur = this.audio.duration;
        if (dur && Number.isFinite(dur) && dur > 0) {
          const progress = clamp((this.audio.currentTime || 0) / dur, 0, 1);
          this.callbacks.onProgressFrame?.(progress, this.currentIndex);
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

  _emitState() {
    this.callbacks.onStateChange?.({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      isCustomMode: this.isCustomMode,
      isYouTubeHatim: this._isYouTubeActive(),
      currentJuz: this.currentJuz,
      customFileLabel: this.customFileLabel,
      currentIndex: this.currentIndex,
      currentItem: this.playlist[this.currentIndex] || null,
      repeatMode: this.repeatMode,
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
        album: 'Kur\'ân-ı Kerîm Tilaveti'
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

    if (reciter.mode === 'youtube-hatim') {
      this._stopHtmlAudio();
      if (this.isCustomMode) {
        this._emitState();
        return;
      }
      const item = this.playlist[this.currentIndex];
      const targetPage = item?.page || 1;
      const ayahFrac = this._getAyahFracOnPage(this.currentIndex);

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

    // Standard verse-by-verse HTML5 reciter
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

    let immediateStartSec = null;
    if (seekTarget && seekTarget.page) {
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
    const wasPlayingYt = this._isYouTubeActive() && this.isPlaying;
    const prevJuz = this.currentJuz;

    if (!this.isCustomMode && !this._isYouTubeActive()) {
      this._stopHtmlAudio();
    }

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

    if (wasPlayingYt) {
      if (keepHatimPosition && this.currentJuz === prevJuz) {
        // Auto page-turn within the same Cüz: keep continuous audio untouched!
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

  loadIndex(index, autoPlay = true) {
    if (!this.playlist.length || !this.reciter) return;
    const bounded = clamp(index, 0, this.playlist.length - 1);
    this.currentIndex = bounded;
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
    this.currentCandidates = buildAudioCandidates(this.reciter, item);
    this.candidateIndex = 0;

    if (!this.currentCandidates.length) {
      this.callbacks.onError?.('Bu kari için ses kaynağı bulunamadı.');
      return;
    }

    this.audio.src = this.currentCandidates[0];
    this.audio.playbackRate = this.playbackRate;
    this.audio.volume = this.isMuted ? 0 : this.volume;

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
    if (!this.reciter || this._isYouTubeActive() || nextIdx >= this.playlist.length) return;
    const nextItem = this.playlist[nextIdx];
    const nextUrls = buildAudioCandidates(this.reciter, nextItem);
    if (nextUrls.length > 0) {
      this.preloader.src = nextUrls[0];
      this.preloader.load();
    }
  }

  _handleAudioError() {
    if (this.candidateIndex + 1 < this.currentCandidates.length) {
      this.candidateIndex += 1;
      const shouldResume = this.isPlaying || this.isLoading;
      this.audio.src = this.currentCandidates[this.candidateIndex];
      this.audio.playbackRate = this.playbackRate;
      if (shouldResume) {
        this.audio.play().catch(() => {});
      }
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

    if (this.repeatMode === 'ayah') {
      this.audio.currentTime = 0;
      this.audio.play().catch(() => {});
      return;
    }

    if (this.currentIndex + 1 < this.playlist.length) {
      this.loadIndex(this.currentIndex + 1, true);
      return;
    }

    if (this.repeatMode === 'surah') {
      this.loadIndex(0, true);
      return;
    }

    this.isPlaying = false;
    this._emitState();
    this.callbacks.onPlaylistEnded?.(this.playlist[this.currentIndex]);
  }

  play() {
    if (this.isCustomMode && this.audio.src) {
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch(() => {});
      return;
    }
    if (this._isYouTubeActive()) {
      const rec = this._getActiveVideoRec(this.currentJuz);
      const item = this.playlist[this.currentIndex];
      // If resuming already-loaded video on the same page, simply resume without jumping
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
    if (this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    if (this.currentIndex > 0) {
      this.loadIndex(this.currentIndex - 1, this.isPlaying);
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
    if (this.currentIndex + 1 < this.playlist.length) {
      this.loadIndex(this.currentIndex + 1, this.isPlaying);
    }
  }

  seekToPercent(percent) {
    if (this._isYouTubeActive()) {
      this.hatimPageTurnCooldownUntil = 0;
      this.ytBridge.seekPercent(percent);
      setTimeout(() => {
        if (this._isYouTubeActive()) this._tickHatimProgress();
      }, 120);
      return;
    }
    const dur = this.audio.duration;
    if (!dur || !Number.isFinite(dur)) return;
    this.audio.currentTime = (clamp(percent, 0, 100) / 100) * dur;
    if (!this.isCustomMode) {
      this.callbacks.onProgressFrame?.(clamp(percent / 100, 0, 1), this.currentIndex);
    }
  }

  cycleRepeatMode() {
    const order = ['none', 'ayah', 'surah'];
    const nextIdx = (order.indexOf(this.repeatMode) + 1) % order.length;
    this.repeatMode = order[nextIdx];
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
    this._stopProgressLoop();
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
