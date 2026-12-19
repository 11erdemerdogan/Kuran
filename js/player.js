/**
 * Unified Quran Recitation Audio Engine
 * - Verse-by-verse HTML5 Audio with dual-CDN failover (EveryAyah + Islamic Network CDN)
 * - Invisible YouTube IFrame Audio Bridge so Kurra Hafız Mehmet Çevik Hoca plays
 *   directly from the exact same minimal bottom player bar as every other reciter!
 * - Smooth 60fps progress ticks for Ok Takibi word-by-word tracking
 * - Optional local MP3 playback support
 */

import { getSurahMeta, MEHMET_CEVIK_ARCHIVE } from './data.js';

function pad3(num) {
  return String(num).padStart(3, '0');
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
 * Lets Mehmet Çevik Hoca play seamlessly through the exact same bottom bar controls.
 */
class YouTubeAudioBridge {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.player = null;
    this.readyPromise = null;
    this.isReady = false;
    this.loadedVideoId = null;
    this.pollTimer = null;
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
                this.callbacks.onError?.();
              }
            }
          });
        })
    );

    return this.readyPromise;
  }

  _handleStateChange(ytState) {
    const YTState = window.YT?.PlayerState;
    if (!YTState) return;

    if (ytState === YTState.BUFFERING) {
      this.callbacks.onLoading?.(true);
    } else if (ytState === YTState.PLAYING) {
      this.callbacks.onLoading?.(false);
      this.callbacks.onPlaying?.(true);
      this._startPolling();
    } else if (ytState === YTState.PAUSED) {
      this.callbacks.onLoading?.(false);
      this.callbacks.onPlaying?.(false);
      this._stopPolling();
    } else if (ytState === YTState.ENDED) {
      this.callbacks.onPlaying?.(false);
      this._stopPolling();
      this.callbacks.onEnded?.();
    }
  }

  _startPolling() {
    this._stopPolling();
    this.pollTimer = setInterval(() => {
      if (!this.player || !this.isReady) return;
      try {
        const cur = this.player.getCurrentTime() || 0;
        const dur = this.player.getDuration() || 0;
        this.callbacks.onTimeUpdate?.(cur, dur);
      } catch {
        // Ignore transient YT state errors
      }
    }, 350);
  }

  _stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async playVideo(videoId, volume = 1, muted = false, rate = 1) {
    this.callbacks.onLoading?.(true);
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
        p.playVideo();
      } else {
        this.loadedVideoId = videoId;
        p.loadVideoById(videoId);
      }
    } catch {
      this.callbacks.onLoading?.(false);
      this.callbacks.onError?.();
    }
  }

  pause() {
    this._stopPolling();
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
    if (this.player && this.isReady) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore
      }
    }
    this.loadedVideoId = null;
  }

  seekPercent(pct) {
    if (!this.player || !this.isReady) return;
    try {
      const dur = this.player.getDuration();
      if (dur && Number.isFinite(dur)) {
        this.player.seekTo((Math.max(0, Math.min(100, pct)) / 100) * dur, true);
      }
    } catch {
      // Ignore
    }
  }

  seekRelative(deltaSec) {
    if (!this.player || !this.isReady) return;
    try {
      const cur = this.player.getCurrentTime() || 0;
      const dur = this.player.getDuration() || 0;
      const target = Math.max(0, Math.min(dur || cur + deltaSec, cur + deltaSec));
      this.player.seekTo(target, true);
    } catch {
      // Ignore
    }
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
        this._emitState();
      },
      onTimeUpdate: (cur, dur) => {
        if (!this._isYouTubeActive()) return;
        this.callbacks.onTimeUpdate?.(cur, dur);
      },
      onEnded: () => {
        if (!this._isYouTubeActive()) return;
        if (this.repeatMode === 'ayah' || this.repeatMode === 'surah') {
          this.ytBridge.seekPercent(0);
          this.play();
        } else if (this.currentJuz < 30) {
          this.currentJuz += 1;
          this.playYouTubeJuz(this.currentJuz);
        } else {
          this.isPlaying = false;
          this._emitState();
        }
      },
      onError: () => {
        if (!this._isYouTubeActive()) return;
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
      if (!this.isPlaying || this._isYouTubeActive()) return;
      const dur = this.audio.duration;
      if (dur && Number.isFinite(dur) && dur > 0 && !this.isCustomMode) {
        const progress = Math.max(0, Math.min(1, (this.audio.currentTime || 0) / dur));
        this.callbacks.onProgressFrame?.(progress, this.currentIndex);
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
          ? `${this.currentJuz}. Cüz Hatim · ${meta.tr}`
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

    // Stop whichever engine is not active
    if (reciter.mode === 'youtube-hatim') {
      this._stopHtmlAudio();
      if (this.isCustomMode) {
        this._emitState();
        return;
      }
      if (prevWasPlaying && keepPlayingIfActive) {
        this.playYouTubeJuz(this.currentJuz);
      } else {
        this.ytBridge.pause();
        this.isPlaying = false;
        this.isLoading = false;
        this._emitState();
      }
      return;
    }

    // Standard verse-by-verse HTML5 reciter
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

  playYouTubeJuz(juzNumber) {
    const juz = Math.max(1, Math.min(30, Number(juzNumber) || this.currentJuz || 1));
    this.currentJuz = juz;
    const rec = MEHMET_CEVIK_ARCHIVE.juzVideos[juz] || MEHMET_CEVIK_ARCHIVE.juzVideos[1];
    if (!rec) return;

    this._stopHtmlAudio();
    this.isCustomMode = false;
    this.callbacks.onHatimJuzChange?.(juz, rec.title);
    this._updateMediaSession(this.playlist[this.currentIndex]);
    this.ytBridge.playVideo(rec.id, this.volume, this.isMuted, this.playbackRate);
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

  setPlaylist(ayahs, initialIndex = 0) {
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
      juz: a.juz || 1
    }));
    this.currentIndex = Math.max(0, Math.min(initialIndex, Math.max(0, this.playlist.length - 1)));
    this.currentJuz = this.playlist[this.currentIndex]?.juz || 1;

    // If Mehmet Çevik Hoca is playing and user moved to a different Cüz, switch smoothly!
    if (wasPlayingYt && this.currentJuz !== prevJuz) {
      this.playYouTubeJuz(this.currentJuz);
    } else {
      this._emitState();
    }
  }

  loadIndex(index, autoPlay = true) {
    if (!this.playlist.length || !this.reciter) return;
    const bounded = Math.max(0, Math.min(index, this.playlist.length - 1));
    this.currentIndex = bounded;
    const item = this.playlist[bounded];
    this.currentJuz = item.juz || this.currentJuz;

    if (this._isYouTubeActive()) {
      this.callbacks.onAyahChange?.(item, bounded);
      if (autoPlay) {
        this.playYouTubeJuz(this.currentJuz);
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
      this.playYouTubeJuz(this.currentJuz);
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
      this.currentIndex = Math.max(0, Math.min(index, this.playlist.length - 1));
      const item = this.playlist[this.currentIndex];
      this.currentJuz = item?.juz || this.currentJuz;
      this.callbacks.onAyahChange?.(item, this.currentIndex);
      this.playYouTubeJuz(this.currentJuz);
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
      this.ytBridge.seekRelative(-15);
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
      this.ytBridge.seekRelative(15);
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
      this.ytBridge.seekPercent(percent);
      return;
    }
    const dur = this.audio.duration;
    if (!dur || !Number.isFinite(dur)) return;
    this.audio.currentTime = (Math.max(0, Math.min(100, percent)) / 100) * dur;
    if (!this.isCustomMode) {
      this.callbacks.onProgressFrame?.(Math.max(0, Math.min(1, percent / 100)), this.currentIndex);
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
    this.volume = Math.max(0, Math.min(1, Number(vol)));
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
