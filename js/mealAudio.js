/**
 * Ücretsiz Sesli Meal Kontrolcüsü (Sıfır Repo Boyutu, %100 Ücretsiz)
 *
 * 1) Gerçek İnsan Seslendirmesi: Prof. Dr. Suat Yıldırım Meali (Seslendiren: Hayri Küçükdeniz)
 *    30 Cüz MP3 doğrudan Internet Archive üzerinden akış (01cuz.mp3 .. 30cuz.mp3).
 * 2) Ayet Ayet Anlık Sesli Meal (Web Speech API / speechSynthesis):
 *    Suat Yıldırım, Diyanet, Elmalılı (Türkçe) ve Ali Ünal (English) — 4 mealin tamamı.
 * 3) Arapça → Ardından Meal Modu:
 *    Kari bir ayeti bitirdiğinde o ayetin mealini sesli okuyup sonraki ayete otomatik geçer.
 */

const HAYRI_ARCHIVE_BASE = 'https://archive.org/download/KuraniKerimTurkceMeali-SuatYildirim-30Cuz';

export function buildHayriJuzUrl(juz) {
  const j = Math.max(1, Math.min(30, Number(juz) || 1));
  return `${HAYRI_ARCHIVE_BASE}/${String(j).padStart(2, '0')}cuz.mp3`;
}

function cleanMealTextForSpeech(text) {
  return String(text || '')
    .replace(/\[[^\]]{1,40}\]/g, '') // [59,22-24] gibi dipnot referanslarını okumadan atla
    .replace(/\s+/g, ' ')
    .trim();
}

function formatSec(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class MealAudioController {
  constructor({ getContext, onBeforeHumanPlay, onBeforeTtsPlay, onAyahHighlight, onStatusChange, onToast }) {
    this.getContext = getContext;
    this.onBeforeHumanPlay = onBeforeHumanPlay;
    this.onBeforeTtsPlay = onBeforeTtsPlay;
    this.onAyahHighlight = onAyahHighlight;
    this.onStatusChange = onStatusChange;
    this.onToast = onToast;

    // 1) Hayri Küçükdeniz (Suat Yıldırım · 30 Cüz MP3) HTML5 Audio
    this.humanAudio = new Audio();
    this.humanAudio.preload = 'none';
    this.humanJuz = 1;
    this.isHumanPlaying = false;
    this.isHumanLoading = false;

    // 2) Web Speech API (Ayet Ayet & Arapça -> Meal)
    this.isTtsPagePlaying = false;
    this.afterArabicEnabled = false;
    this.ttsRate = 1.0;
    this._ttsToken = 0;
    this._activeResolve = null;
    this._currentUtterance = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Chrome'da ses listesini önceden ısıt
      try {
        window.speechSynthesis.getVoices();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          window.speechSynthesis.getVoices();
        });
      } catch {
        // yok say
      }
    }

    this._bindHumanAudio();
  }

  _bindHumanAudio() {
    this.humanAudio.addEventListener('loadstart', () => {
      if (this.humanAudio.src) {
        this.isHumanLoading = true;
        this._emit();
      }
    });
    this.humanAudio.addEventListener('waiting', () => {
      this.isHumanLoading = true;
      this._emit();
    });
    this.humanAudio.addEventListener('canplay', () => {
      this.isHumanLoading = false;
      this._emit();
    });
    this.humanAudio.addEventListener('playing', () => {
      this.isHumanLoading = false;
      this.isHumanPlaying = true;
      this._emit();
    });
    this.humanAudio.addEventListener('play', () => {
      this.isHumanPlaying = true;
      this._emit();
    });
    this.humanAudio.addEventListener('pause', () => {
      this.isHumanLoading = false;
      this.isHumanPlaying = false;
      this._emit();
    });
    this.humanAudio.addEventListener('timeupdate', () => {
      this._emitTime();
    });
    this.humanAudio.addEventListener('ended', () => {
      if (this.humanJuz < 30) {
        this.playHumanJuz(this.humanJuz + 1);
      } else {
        this.isHumanPlaying = false;
        this.isHumanLoading = false;
        this._emit();
        this.onToast?.('30. Cüz sesli meali tamamlandı.');
      }
    });
    this.humanAudio.addEventListener('error', () => {
      this.isHumanPlaying = false;
      this.isHumanLoading = false;
      this._emit();
      this.onToast?.('Hayri Küçükdeniz sesli meal akışı yüklenemedi. İnternet bağlantınızı kontrol edin.');
    });
  }

  isAnyActive() {
    return this.isHumanPlaying || this.isHumanLoading || this.isTtsPagePlaying || this.afterArabicEnabled;
  }

  setVolume(vol) {
    this.humanAudio.volume = Math.max(0, Math.min(1, Number(vol) || 1));
  }

  setTtsRate(rate) {
    this.ttsRate = Math.max(0.7, Math.min(1.5, Number(rate) || 1));
  }

  setAfterArabicEnabled(enabled) {
    this.afterArabicEnabled = Boolean(enabled);
    if (!this.afterArabicEnabled) {
      this._cancelSpeech();
    }
    this._emit();
  }

  playHumanJuz(juz) {
    const targetJuz = Math.max(1, Math.min(30, Number(juz) || 1));
    this.stopTts();
    this.onBeforeHumanPlay?.();

    const url = buildHayriJuzUrl(targetJuz);
    const sameSrc = this.humanJuz === targetJuz && this.humanAudio.src === url;
    this.humanJuz = targetJuz;
    this.isHumanLoading = true;
    if (!sameSrc) {
      this.humanAudio.src = url;
      this.humanAudio.load();
    }
    this._emit();
    this.humanAudio.play().catch(() => {
      this.isHumanLoading = false;
      this.isHumanPlaying = false;
      this._emit();
      this.onToast?.('Tarayıcı ses oynatmayı engelledi; tekrar dokunun.');
    });
  }

  toggleHumanJuz(juz) {
    const targetJuz = Math.max(1, Math.min(30, Number(juz) || this.humanJuz || 1));
    if ((this.isHumanPlaying || this.isHumanLoading) && this.humanJuz === targetJuz) {
      this.humanAudio.pause();
    } else {
      this.playHumanJuz(targetJuz);
    }
  }

  pauseHuman() {
    if (!this.humanAudio.paused) {
      this.humanAudio.pause();
    }
    this.isHumanPlaying = false;
    this.isHumanLoading = false;
    this._emit();
  }

  seekHumanPercent(pct) {
    if (!this.humanAudio.duration || !Number.isFinite(this.humanAudio.duration)) return;
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    this.humanAudio.currentTime = (p / 100) * this.humanAudio.duration;
  }

  _pickVoice(isEnglish) {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const targetPrefix = isEnglish ? 'en' : 'tr';
    const matching = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith(targetPrefix));
    if (!matching.length) return null;
    return (
      matching.find((v) => /natural|neural|google|yelda|cem|samantha|daniel|aria/i.test(v.name)) ||
      matching[0]
    );
  }

  _cancelSpeech() {
    this._ttsToken += 1;
    this._currentUtterance = null;
    try {
      if ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // yok say
    }
    if (this._activeResolve) {
      const r = this._activeResolve;
      this._activeResolve = null;
      r(false);
    }
    this.onAyahHighlight?.(null);
  }

  stopTts() {
    this.isTtsPagePlaying = false;
    this._cancelSpeech();
    this._emit();
  }

  stopAll() {
    this.pauseHuman();
    this.stopTts();
  }

  speakSingleText(text, translationId = 'tr.yildirim', ayahRef = null) {
    if (!('speechSynthesis' in window)) {
      this.onToast?.('Tarayıcınız sesli okumayı (Web Speech) desteklemiyor.');
      return Promise.resolve(false);
    }
    const cleaned = cleanMealTextForSpeech(text);
    if (!cleaned) return Promise.resolve(true);

    // Sadece halihazırda konuşuyorsa cancel çağır (boşken cancel() Chrome'da yeni speak()'i iptal eder!)
    const wasSpeaking = Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
    if (wasSpeaking) {
      this._cancelSpeech();
    }
    const token = ++this._ttsToken;
    const isEnglish = translationId === 'en.aliunal';

    return new Promise((resolve) => {
      this._activeResolve = resolve;

      const startSpeak = () => {
        if (token !== this._ttsToken) {
          resolve(false);
          return;
        }
        const utt = new SpeechSynthesisUtterance(cleaned);
        utt.lang = isEnglish ? 'en-US' : 'tr-TR';
        utt.rate = this.ttsRate;
        const voice = this._pickVoice(isEnglish);
        if (voice) utt.voice = voice;

        // GC'ye kurban gitmemesi için referansı sakla
        this._currentUtterance = utt;
        if (ayahRef) this.onAyahHighlight?.(ayahRef);

        const finish = (completed) => {
          if (this._currentUtterance === utt) this._currentUtterance = null;
          if (this._activeResolve === resolve) this._activeResolve = null;
          if (token === this._ttsToken) {
            this.onAyahHighlight?.(null);
          }
          resolve(completed);
        };

        utt.onend = () => finish(token === this._ttsToken);
        utt.onerror = (ev) => {
          const errCode = ev?.error || '';
          if (errCode && errCode !== 'canceled' && errCode !== 'interrupted') {
            this.onToast?.('Cihazınızda Türkçe/İngilizce ses paketi bulunamadı; Hayri Küçükdeniz 30 Cüz sesli mealini dinleyebilirsiniz.');
          }
          finish(false);
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utt);
        } catch {
          finish(false);
        }
      };

      // Eğer önceki konuşma yeni iptal edildiyse Chrome/Safari için 60ms bekle; değilse kullanıcı tıklaması içinde ANINDA başlat!
      if (wasSpeaking) {
        setTimeout(startSpeak, 60);
      } else {
        startSpeak();
      }
    });
  }

  async togglePageTts() {
    if (this.isTtsPagePlaying) {
      this.stopTts();
      return;
    }
    if (!('speechSynthesis' in window)) {
      this.onToast?.('Tarayıcınız sesli okumayı (Web Speech) desteklemiyor.');
      return;
    }

    this.pauseHuman();
    this.onBeforeTtsPlay?.();
    const ctx = this.getContext();
    const ayahs = ctx?.ayahs || [];
    if (!ayahs.length) return;

    this.isTtsPagePlaying = true;
    this._emit();

    for (let i = 0; i < ayahs.length; i += 1) {
      if (!this.isTtsPagePlaying) break;
      const a = ayahs[i];
      const ok = await this.speakSingleText(a.translation, ctx.translationId, {
        surahNumber: a.surahNumber,
        ayahInSurah: a.numberInSurah
      });
      if (!this.isTtsPagePlaying || !ok) break;
    }

    this.isTtsPagePlaying = false;
    this.onAyahHighlight?.(null);
    this._emit();
  }

  /**
   * "Arapça -> Ardından Meal" modu açıkken kari bir ayeti bitirdiğinde çağrılır.
   */
  async speakAfterArabicAyah(item) {
    if (!this.afterArabicEnabled || !item) return true;
    const ctx = this.getContext();
    const ayahs = ctx?.ayahs || [];
    const match = ayahs.find(
      (a) => a.surahNumber === Number(item.surahNumber) && a.numberInSurah === Number(item.ayahInSurah)
    );
    if (!match || !match.translation) return true;
    return this.speakSingleText(match.translation, ctx.translationId, {
      surahNumber: match.surahNumber,
      ayahInSurah: match.numberInSurah
    });
  }

  _emitTime() {
    const cur = this.humanAudio.currentTime || 0;
    const dur = this.humanAudio.duration || 0;
    const pct = dur > 0 ? (cur / dur) * 100 : 0;
    this.onStatusChange?.({
      isHumanPlaying: this.isHumanPlaying,
      isHumanLoading: this.isHumanLoading,
      humanJuz: this.humanJuz,
      humanTimeLabel: this.isHumanLoading ? 'Yükleniyor...' : `${formatSec(cur)} / ${formatSec(dur)}`,
      humanPct: pct,
      isTtsPagePlaying: this.isTtsPagePlaying,
      afterArabicEnabled: this.afterArabicEnabled,
      anyActive: this.isAnyActive()
    });
  }

  _emit() {
    this._emitTime();
  }
}
