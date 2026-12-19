/**
 * Verse-by-verse & Custom Audio Recitation Engine
 * - Dual-CDN failover (EveryAyah + Islamic Network CDN)
 * - Multi-surah page playlists (for authentic 604-page Mushaf view)
 * - Smooth requestAnimationFrame progress ticks for Ok Takibi word tracking
 * - Support for local/custom MP3 files (e.g., Mehmet Çevik Hoca MP3s)
 */

import { getSurahMeta } from './data.js';

function pad3(num) {
  return String(num).padStart(3, '0');
}

export function buildAudioCandidates(reciter, item) {
  const urls = [];
  if (!reciter || !item) return urls;

  if (reciter.localBase) {
    urls.push(`${reciter.localBase}/${pad3(item.surahNumber)}${pad3(item.ayahInSurah)}.mp3`);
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

    this._bindAudioEvents();
  }

  _bindAudioEvents() {
    this.audio.addEventListener('loadstart', () => {
      this.isLoading = true;
      this._emitState();
    });

    this.audio.addEventListener('canplay', () => {
      this.isLoading = false;
      this._emitState();
    });

    this.audio.addEventListener('playing', () => {
      this.isPlaying = true;
      this.isLoading = false;
      this._startProgressLoop();
      this._emitState();
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this._stopProgressLoop();
      this._emitState();
    });

    this.audio.addEventListener('timeupdate', () => {
      if (this.callbacks.onTimeUpdate) {
        this.callbacks.onTimeUpdate(this.audio.currentTime || 0, this.audio.duration || 0);
      }
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (this.callbacks.onTimeUpdate) {
        this.callbacks.onTimeUpdate(this.audio.currentTime || 0, this.audio.duration || 0);
      }
    });

    this.audio.addEventListener('ended', () => {
      this._stopProgressLoop();
      this._handleEnded();
    });

    this.audio.addEventListener('error', () => {
      this._stopProgressLoop();
      this._handleAudioError();
    });
  }

  _startProgressLoop() {
    this._stopProgressLoop();
    const tick = () => {
      if (!this.isPlaying) return;
      const dur = this.audio.duration;
      if (dur && Number.isFinite(dur) && dur > 0 && !this.isCustomMode) {
        const progress = Math.max(0, Math.min(1, (this.audio.currentTime || 0) / dur));
        if (this.callbacks.onProgressFrame) {
          this.callbacks.onProgressFrame(progress, this.currentIndex);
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
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange({
        isPlaying: this.isPlaying,
        isLoading: this.isLoading,
        isCustomMode: this.isCustomMode,
        customFileLabel: this.customFileLabel,
        currentIndex: this.currentIndex,
        currentItem: this.playlist[this.currentIndex] || null,
        repeatMode: this.repeatMode,
        playbackRate: this.playbackRate,
        volume: this.volume,
        isMuted: this.isMuted
      });
    }
  }

  _updateMediaSession(item) {
    if (!('mediaSession' in navigator) || !item || !this.reciter) return;
    const meta = getSurahMeta(item.surahNumber);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${meta.tr} Suresi · ${item.ayahInSurah}. Ayet`,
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

    if (reciter.mode === 'hatim' && !this.isCustomMode) {
      this.stop();
      this._emitState();
      return;
    }

    if (this.isCustomMode && reciter.mode !== 'hatim') {
      this.clearCustomFile();
    }

    if (this.playlist.length > 0 && (prevWasPlaying || this.audio.src)) {
      this.loadIndex(this.currentIndex, keepPlayingIfActive && prevWasPlaying);
    }
  }

  playCustomFile(fileUrl, label) {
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
    if (!this.isCustomMode) {
      this.stop();
    }
    this.playlist = ayahs.map((a) => ({
      surahNumber: a.surahNumber,
      ayahInSurah: a.numberInSurah,
      globalNumber: a.number,
      page: a.page,
      juz: a.juz
    }));
    this.currentIndex = Math.max(0, Math.min(initialIndex, Math.max(0, this.playlist.length - 1)));
    this._emitState();
  }

  loadIndex(index, autoPlay = true) {
    if (!this.playlist.length || !this.reciter) return;
    const bounded = Math.max(0, Math.min(index, this.playlist.length - 1));
    this.currentIndex = bounded;
    const item = this.playlist[bounded];

    if (this.reciter.mode === 'hatim' && !this.isCustomMode) {
      if (this.callbacks.onAyahChange) {
        this.callbacks.onAyahChange(item, bounded);
      }
      if (autoPlay && this.callbacks.onExternalReciterRequested) {
        this.callbacks.onExternalReciterRequested(this.reciter, item);
      }
      this._emitState();
      return;
    }

    this.isCustomMode = false;
    this.currentCandidates = buildAudioCandidates(this.reciter, item);
    this.candidateIndex = 0;

    if (!this.currentCandidates.length) {
      if (this.callbacks.onError) {
        this.callbacks.onError('Bu kari için ayet bazlı ses kaynağı bulunamadı.');
      }
      return;
    }

    this.audio.src = this.currentCandidates[0];
    this.audio.playbackRate = this.playbackRate;
    this.audio.volume = this.isMuted ? 0 : this.volume;

    if (this.callbacks.onAyahChange) {
      this.callbacks.onAyahChange(item, bounded);
    }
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
    if (!this.reciter || this.reciter.mode === 'hatim' || nextIdx >= this.playlist.length) return;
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

    if (this.reciter?.mode === 'hatim' && this.callbacks.onExternalReciterRequested) {
      this.callbacks.onExternalReciterRequested(this.reciter, this.playlist[this.currentIndex]);
      return;
    }

    if (this.callbacks.onError) {
      this.callbacks.onError('Ses dosyası yüklenemedi. İnternet bağlantınızı kontrol edin veya başka bir kari seçin.');
    }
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
    if (this.callbacks.onPlaylistEnded) {
      this.callbacks.onPlaylistEnded(this.playlist[this.currentIndex]);
    }
  }

  play() {
    if (this.isCustomMode && this.audio.src) {
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch(() => {});
      return;
    }
    if (this.reciter?.mode === 'hatim') {
      if (this.callbacks.onExternalReciterRequested) {
        this.callbacks.onExternalReciterRequested(this.reciter, this.playlist[this.currentIndex]);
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
    if (this.reciter?.mode === 'hatim' && !this.isCustomMode) {
      this.currentIndex = Math.max(0, Math.min(index, this.playlist.length - 1));
      if (this.callbacks.onAyahChange) {
        this.callbacks.onAyahChange(this.playlist[this.currentIndex], this.currentIndex);
      }
      if (this.callbacks.onExternalReciterRequested) {
        this.callbacks.onExternalReciterRequested(this.reciter, this.playlist[this.currentIndex]);
      }
      return;
    }

    if (!this.isCustomMode && this.currentIndex === index && this.audio.src) {
      this.togglePlayPause();
    } else {
      this.loadIndex(index, true);
    }
  }

  prev() {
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
    const dur = this.audio.duration;
    if (!dur || !Number.isFinite(dur)) return;
    this.audio.currentTime = (Math.max(0, Math.min(100, percent)) / 100) * dur;
    if (!this.isCustomMode && this.callbacks.onProgressFrame) {
      this.callbacks.onProgressFrame(Math.max(0, Math.min(1, percent / 100)), this.currentIndex);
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
    this._emitState();
    return this.playbackRate;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol)));
    this.isMuted = this.volume === 0;
    this.audio.volume = this.volume;
    this._emitState();
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.audio.volume = this.isMuted ? 0 : (this.volume || 1);
    this._emitState();
  }

  stop() {
    this._stopProgressLoop();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.isPlaying = false;
    this.isLoading = false;
    if (this.callbacks.onTimeUpdate) {
      this.callbacks.onTimeUpdate(0, 0);
    }
  }
}
