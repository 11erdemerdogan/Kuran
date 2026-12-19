/**
 * Hafızlık Modu & Ücretsiz Kıraat Kontrolü (100% Tarayıcı İçi — Sıfır Sunucu / Sıfır Ücret)
 *
 * Özellikler:
 * 1) Ezber Maskeleme: Tam Gizle, İlk Kelime Açık (İpucu), veya Açık Metin Üzerinden Kıraat Kontrolü
 * 2) Canlı Arapça Kıraat Kontrolü: Web Speech API (SpeechRecognition ar-SA) ile okunan kelimeleri
 *    gerçek zamanlı takip eder; doğru okunan kelimeleri yeşil açar ve Ok Takibini ilerletir,
 *    atlanan veya yanlış okunan kelimeleri kırmızı işaretleyip duyulan kelimeyi gösterir.
 * 3) Ses Kaydı & Kari Kıyaslama (MediaRecorder): Tüm tarayıcılarda kendi okuyuşunu kaydedip
 *    Kurra Hafız Mehmet Çevik Hoca veya seçili kari ile yan yana dinleyerek mahreç/tecvid kontrolü.
 */

import { tokenizeArabicWords, normalizeArabicForSpeech } from './data.js';

const ISTIAZE_WORDS = new Set(['اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم']);
const BESMELE_SEQ = ['بسم', 'الله', 'الرحمن', 'الرحيم'];

function consonantSkeleton(normWord) {
  // Keep initial letter, strip internal weak long-vowel letters (ا و ي) for orthographic tolerance
  if (!normWord || normWord.length <= 2) return normWord;
  return normWord[0] + normWord.slice(1).replace(/[اوي]/g, '');
}

function editDistance(a, b) {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (!al) return bl;
  if (!bl) return al;

  const dp = Array.from({ length: al + 1 }, (_, i) => i);
  for (let j = 1; j <= bl; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= al; i++) {
      const temp = dp[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[al];
}

/**
 * Compares a spoken Arabic ASR word against a normalized Quranic word.
 * Strict enough to catch wrong words / skipped words, tolerant of ASR orthographic spelling differences
 * (such as السماوات vs السموات, الصلاة vs الصلوه, الرحمن, ذلك).
 */
export function isArabicWordMatch(spokenNorm, targetNorm) {
  if (!spokenNorm || !targetNorm) return false;
  if (spokenNorm === targetNorm) return true;

  // Strip optional leading conjunction و / ف only if ASR detached/attached it
  const sNoWaw = spokenNorm.length > 3 && spokenNorm.startsWith('و') ? spokenNorm.slice(1) : spokenNorm;
  const tNoWaw = targetNorm.length > 3 && targetNorm.startsWith('و') ? targetNorm.slice(1) : targetNorm;
  if (sNoWaw === targetNorm || spokenNorm === tNoWaw) return true;

  // Compare consonant skeletons (handles dagger-alef / Uthmani vs modern ASR spelling)
  const sSkel = consonantSkeleton(spokenNorm);
  const tSkel = consonantSkeleton(targetNorm);
  if (sSkel.length >= 2 && sSkel === tSkel) return true;

  // Minor 1-letter ASR variation on medium/long words (length >= 4)
  const maxLen = Math.max(spokenNorm.length, targetNorm.length);
  if (maxLen >= 4) {
    const dist = editDistance(spokenNorm, targetNorm);
    if (dist === 1) return true;
    if (maxLen >= 7 && dist <= 2 && editDistance(sSkel, tSkel) <= 1) return true;
  }

  return false;
}

export class HafizlikController {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.enabled = false;
    this.maskMode = 'first-word'; // 'all-hidden' | 'first-word' | 'visible'
    this.hideMeal = true;
    this.soundAlert = true;
    this.autoPlayCorrectOnMistake = false;

    this.rangeStartIdx = 0;
    this.rangeEndIdx = 0;
    this.ayahs = [];
    this.flatWords = []; // [{ index, ayahIdx, wordIdx, raw, norm, surahNumber, numberInSurah }]
    this.wordStates = new Map(); // `${ayahIdx}:${wordIdx}` -> 'correct' | 'mistake' | 'revealed'
    this.mistakeLog = []; // [{ ayahIdx, wordIdx, expected, heard, ref }]
    this.cursor = 0;

    // Web Speech API state
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.SpeechRecognitionCtor = SpeechRec;
    this.isSpeechSupported = Boolean(SpeechRec);
    this.recognition = null;
    this.isListening = false;
    this._shouldKeepListening = false;
    this._processedFinalTokens = 0;
    this._currentUtteranceProcessed = 0;
    this.lastHeardText = '';

    // MediaRecorder self-recording comparison state
    this.isRecordingAudio = false;
    this.mediaRecorder = null;
    this.recordedAudioUrl = null;
    this.recordedAudioEl = new Audio();
    this._recordChunks = [];

    this._audioCtx = null;
  }

  setAyahs(ayahs = []) {
    this.ayahs = Array.isArray(ayahs) ? ayahs : [];
    this.rangeStartIdx = 0;
    this.rangeEndIdx = Math.max(0, this.ayahs.length - 1);
    this._rebuildFlatWords();
    this.resetProgress(false);
  }

  setRange(startIdx, endIdx) {
    if (!this.ayahs.length) return;
    const s = Math.max(0, Math.min(this.ayahs.length - 1, Number(startIdx) || 0));
    const e = Math.max(s, Math.min(this.ayahs.length - 1, Number(endIdx) || s));
    this.rangeStartIdx = s;
    this.rangeEndIdx = e;
    this._rebuildFlatWords();
    this.resetProgress(true);
  }

  _rebuildFlatWords() {
    this.flatWords = [];
    for (let aIdx = this.rangeStartIdx; aIdx <= this.rangeEndIdx; aIdx++) {
      const ayah = this.ayahs[aIdx];
      if (!ayah) continue;
      const words = tokenizeArabicWords(ayah.arabic);
      words.forEach((raw, wIdx) => {
        const norm = normalizeArabicForSpeech(raw);
        if (!norm) return;
        this.flatWords.push({
          index: this.flatWords.length,
          ayahIdx: aIdx,
          wordIdx: wIdx,
          raw,
          norm,
          surahNumber: ayah.surahNumber,
          numberInSurah: ayah.numberInSurah
        });
      });
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.stopListening();
      this.stopVoiceRecording();
    } else {
      this.resetProgress(false);
    }
    this._emitUpdate();
  }

  setMaskMode(mode) {
    if (['all-hidden', 'first-word', 'visible'].includes(mode)) {
      this.maskMode = mode;
      this._emitUpdate();
    }
  }

  setHideMeal(flag) {
    this.hideMeal = Boolean(flag);
    this._emitUpdate();
  }

  setSoundAlert(flag) {
    this.soundAlert = Boolean(flag);
  }

  setAutoPlayCorrectOnMistake(flag) {
    this.autoPlayCorrectOnMistake = Boolean(flag);
  }

  resetProgress(emit = true) {
    this.wordStates.clear();
    this.mistakeLog = [];
    this.cursor = 0;
    this.lastHeardText = '';
    this._currentUtteranceProcessed = 0;
    if (emit) {
      this._syncCursorPointer();
      this._emitUpdate();
    }
  }

  /**
   * Gives a 1-word hint at the current cursor when memorizing.
   */
  revealNextHint() {
    if (!this.flatWords.length || this.cursor >= this.flatWords.length) return null;
    const target = this.flatWords[this.cursor];
    const key = `${target.ayahIdx}:${target.wordIdx}`;
    this.wordStates.set(key, 'revealed');
    this.cursor += 1;
    this._syncCursorPointer();
    this._emitUpdate();
    return target;
  }

  /**
   * Allows manual click on a masked word to toggle/peek or advance cursor.
   */
  handleWordClick(ayahIdx, wordIdx) {
    if (!this.enabled) return false;
    const idx = this.flatWords.findIndex((w) => w.ayahIdx === ayahIdx && w.wordIdx === wordIdx);
    if (idx === -1) return false;

    const key = `${ayahIdx}:${wordIdx}`;
    if (!this.wordStates.has(key)) {
      this.wordStates.set(key, 'revealed');
      if (idx === this.cursor) {
        this.cursor += 1;
      }
    } else {
      this.cursor = idx;
    }
    this._syncCursorPointer();
    this._emitUpdate();
    return true;
  }

  getStats() {
    const total = this.flatWords.length;
    let correct = 0;
    let mistakes = 0;
    let revealed = 0;
    for (const val of this.wordStates.values()) {
      if (val === 'correct') correct++;
      else if (val === 'mistake') mistakes++;
      else if (val === 'revealed') revealed++;
    }
    const attempted = correct + mistakes;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 100;
    const currentTarget = this.flatWords[this.cursor] || null;
    const completed = total > 0 && this.cursor >= total;

    return {
      total,
      correct,
      mistakes,
      revealed,
      cursor: this.cursor,
      accuracy,
      completed,
      currentTarget,
      lastHeardText: this.lastHeardText,
      mistakeLog: this.mistakeLog,
      isListening: this.isListening,
      isSpeechSupported: this.isSpeechSupported,
      isRecordingAudio: this.isRecordingAudio,
      hasRecordedAudio: Boolean(this.recordedAudioUrl)
    };
  }

  // ==========================================================================
  // Free Browser Arabic SpeechRecognition (Kıraat Kontrolü)
  // ==========================================================================
  toggleListening() {
    if (this.isListening) {
      this.stopListening();
    } else {
      this.startListening();
    }
  }

  startListening() {
    if (!this.isSpeechSupported) {
      this.callbacks.onStatusMessage?.(
        'Tarayıcınız canlı ses tanımayı desteklemiyor (Chrome, Edge veya Safari önerilir). "Sesimi Kaydet" ile kıyaslama yapabilirsiniz.',
        'warn'
      );
      return;
    }

    if (this.isListening) return;
    if (this.cursor >= this.flatWords.length) {
      this.resetProgress(false);
    }

    this.callbacks.onBeforeListen?.();
    this._shouldKeepListening = true;
    this._initAndStartRecognition();
  }

  _initAndStartRecognition() {
    try {
      const rec = new this.SpeechRecognitionCtor();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      this._resultTokensProcessed = new Map(); // resultIndex -> count of words already consumed

      rec.onstart = () => {
        this.isListening = true;
        this._syncCursorPointer();
        this._emitUpdate();
      };

      rec.onresult = (event) => {
        this._handleSpeechResult(event);
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          this._shouldKeepListening = false;
          this.isListening = false;
          this.callbacks.onStatusMessage?.(
            'Mikrofon izni verilmedi. Lütfen tarayıcı adres çubuğundan mikrofona izin verin.',
            'error'
          );
          this._emitUpdate();
          return;
        }
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
      };

      rec.onend = () => {
        if (this._shouldKeepListening && this.enabled && this.cursor < this.flatWords.length) {
          // Seamlessly restart continuous session on browser silence timeout
          clearTimeout(this._restartTimer);
          this._restartTimer = setTimeout(() => {
            if (this._shouldKeepListening && this.enabled) {
              this._initAndStartRecognition();
            }
          }, 140);
          return;
        }
        this.isListening = false;
        this._emitUpdate();
      };

      this.recognition = rec;
      rec.start();
    } catch {
      this._shouldKeepListening = false;
      this.isListening = false;
      this.callbacks.onStatusMessage?.('Ses tanıma başlatılamadı.', 'error');
      this._emitUpdate();
    }
  }

  stopListening() {
    clearTimeout(this._restartTimer);
    this._restartTimer = null;
    this._shouldKeepListening = false;
    const wasListening = this.isListening || Boolean(this.recognition);
    this.isListening = false;
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        // abort() releases OS microphone hardware immediately (preventing Hands-Free / AEC muffled speaker audio!)
        rec.abort();
      } catch {
        // Ignore abort errors
      }
    }
    if (wasListening) {
      this._emitUpdate();
    }
    return wasListening;
  }

  /**
   * Releases any active microphone session (SpeechRecognition or MediaRecorder) and pauses self-recording playback
   * so reciter audio always plays on full-quality stereo media output without OS echo-cancellation muffling.
   */
  releaseAllAudioInputs() {
    const hadMic = this.isListening || this.isRecordingAudio || Boolean(this.recognition) || Boolean(this._activeStream);
    this.stopListening();
    this.stopVoiceRecording();
    if (this.recordedAudioEl && !this.recordedAudioEl.paused) {
      this.recordedAudioEl.pause();
      this.recordedAudioEl.currentTime = 0;
    }
    return hadMic;
  }

  _handleSpeechResult(event) {
    if (!this.enabled || !this.flatWords.length) return;

    for (let rIdx = event.resultIndex; rIdx < event.results.length; rIdx++) {
      const result = event.results[rIdx];
      const isFinal = result.isFinal;

      // Collect primary transcript & alternatives for better Quranic matching
      const primaryTranscript = result[0]?.transcript || '';
      const altTranscripts = [];
      for (let a = 1; a < result.length; a++) {
        if (result[a]?.transcript) altTranscripts.push(result[a].transcript);
      }

      const normPrimary = normalizeArabicForSpeech(primaryTranscript);
      if (!normPrimary) continue;
      this.lastHeardText = primaryTranscript.trim();

      const spokenWords = normPrimary.split(' ').filter(Boolean);
      const altWordsByPos = altTranscripts.map((t) => normalizeArabicForSpeech(t).split(' ').filter(Boolean));

      const alreadyConsumed = this._resultTokensProcessed.get(rIdx) || 0;

      // In interim results, we only greedily advance on POSITIVE matches (never penalize half-spoken syllables!).
      // In final results, we also detect skipped or wrong words and mark mistakes accurately.
      let newConsumed = alreadyConsumed;

      for (let wPos = alreadyConsumed; wPos < spokenWords.length; wPos++) {
        if (this.cursor >= this.flatWords.length) break;

        const spoken = spokenWords[wPos];
        const candidatesAtPos = [spoken];
        for (const altArr of altWordsByPos) {
          if (altArr[wPos] && !candidatesAtPos.includes(altArr[wPos])) {
            candidatesAtPos.push(altArr[wPos]);
          }
        }

        const currentTarget = this.flatWords[this.cursor];

        // Ignore İstiâze ("Eûzü billâhi mineşşeytânirracîm") & extra Besmele before ayah 1
        if (
          ISTIAZE_WORDS.has(spoken) &&
          !isArabicWordMatch(spoken, currentTarget.norm)
        ) {
          newConsumed = wPos + 1;
          continue;
        }
        if (
          BESMELE_SEQ.includes(spoken) &&
          !(currentTarget.surahNumber === 1 && currentTarget.numberInSurah === 1) &&
          !isArabicWordMatch(spoken, currentTarget.norm)
        ) {
          newConsumed = wPos + 1;
          continue;
        }

        // 1) Direct match on current expected word (or 2 spoken words joined == 1 Quran word, e.g. يا + ايها -> ياايها)
        const matchedDirect = candidatesAtPos.some((cand) => isArabicWordMatch(cand, currentTarget.norm));
        const twoSpokenJoined =
          wPos + 1 < spokenWords.length ? `${spokenWords[wPos]}${spokenWords[wPos + 1]}` : '';
        const matchedJoined = twoSpokenJoined && isArabicWordMatch(twoSpokenJoined, currentTarget.norm);

        if (matchedDirect || matchedJoined) {
          this._markWord(currentTarget, 'correct');
          this.cursor += 1;
          this._syncCursorPointer();
          if (matchedJoined) {
            wPos += 1;
          }
          newConsumed = wPos + 1;
          continue;
        }

        // 2) Check if 1 spoken word equals 2 consecutive short Quran words joined together
        const nextTarget = this.flatWords[this.cursor + 1];
        if (nextTarget && isArabicWordMatch(spoken, `${currentTarget.norm}${nextTarget.norm}`)) {
          this._markWord(currentTarget, 'correct');
          this._markWord(nextTarget, 'correct');
          this.cursor += 2;
          this._syncCursorPointer();
          newConsumed = wPos + 1;
          continue;
        }

        // If still interim, wait for the user to finish articulating the word before declaring an error
        if (!isFinal) {
          break;
        }

        // 3) Finalized result mismatch: Check lookahead (1..3 words) to see if user SKIPPED a word
        let skipOffset = -1;
        for (let look = 1; look <= 3 && this.cursor + look < this.flatWords.length; look++) {
          const lookTarget = this.flatWords[this.cursor + look];
          if (candidatesAtPos.some((cand) => isArabicWordMatch(cand, lookTarget.norm))) {
            skipOffset = look;
            break;
          }
        }

        if (skipOffset > 0) {
          // Mark skipped word(s) as mistake, then mark the matched lookahead word as correct!
          for (let s = 0; s < skipOffset; s++) {
            const skippedWord = this.flatWords[this.cursor + s];
            this._recordMistake(skippedWord, '(Atlandı)');
          }
          const landedWord = this.flatWords[this.cursor + skipOffset];
          this._markWord(landedWord, 'correct');
          this.cursor += skipOffset + 1;
          this._syncCursorPointer();
          newConsumed = wPos + 1;
          continue;
        }

        // 4) User pronounced a clearly different word at cursor
        this._recordMistake(currentTarget, spoken);
        this.cursor += 1;
        this._syncCursorPointer();
        newConsumed = wPos + 1;
      }

      this._resultTokensProcessed.set(rIdx, newConsumed);
    }

    if (this.cursor >= this.flatWords.length && this.flatWords.length > 0) {
      this.stopListening();
      this._playTone(660, 0.14, 'sine');
      this.callbacks.onComplete?.(this.getStats());
    } else {
      this._emitUpdate();
    }
  }

  _markWord(wordObj, status) {
    const key = `${wordObj.ayahIdx}:${wordObj.wordIdx}`;
    // Don't overwrite an earlier mistake on the same pass unless reset
    if (this.wordStates.get(key) === 'mistake' && status === 'correct') return;
    this.wordStates.set(key, status);
  }

  _recordMistake(wordObj, heardText) {
    const key = `${wordObj.ayahIdx}:${wordObj.wordIdx}`;
    this.wordStates.set(key, 'mistake');
    const entry = {
      ayahIdx: wordObj.ayahIdx,
      wordIdx: wordObj.wordIdx,
      expected: wordObj.raw,
      heard: heardText,
      surahNumber: wordObj.surahNumber,
      numberInSurah: wordObj.numberInSurah
    };
    this.mistakeLog.push(entry);

    if (this.soundAlert) {
      this._playTone(240, 0.16, 'triangle');
    }

    if (this.autoPlayCorrectOnMistake) {
      this.stopListening();
      this.callbacks.onRequestPlayAyah?.(wordObj.ayahIdx, entry);
    } else {
      this.callbacks.onMistake?.(entry);
    }
  }

  _syncCursorPointer() {
    const target = this.flatWords[Math.min(this.cursor, Math.max(0, this.flatWords.length - 1))];
    if (target) {
      this.callbacks.onCursorMove?.(target.ayahIdx, target.wordIdx);
    }
  }

  _playTone(freq = 260, durationSec = 0.15, type = 'sine') {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        ctx.close().catch(() => {});
      };
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch {
      // Ignore audio alert errors
    }
  }

  // ==========================================================================
  // Local Voice Recorder (MediaRecorder — Zero Upload, Compare with Reciter)
  // ==========================================================================
  async toggleVoiceRecording() {
    if (this.isRecordingAudio) {
      this.stopVoiceRecording();
    } else {
      await this.startVoiceRecording();
    }
  }

  async startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.callbacks.onStatusMessage?.('Tarayıcınız ses kaydını desteklemiyor.', 'warn');
      return;
    }
    try {
      this.stopListening();
      this.callbacks.onBeforeListen?.();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this._activeStream = stream;
      this._recordChunks = [];
      const recorder = new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this._recordChunks.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (this._activeStream === stream) {
          this._activeStream = null;
        }
        if (this._recordChunks.length > 0) {
          if (this.recordedAudioUrl) {
            URL.revokeObjectURL(this.recordedAudioUrl);
          }
          const blob = new Blob(this._recordChunks, { type: recorder.mimeType || 'audio/webm' });
          this.recordedAudioUrl = URL.createObjectURL(blob);
          this.recordedAudioEl.src = this.recordedAudioUrl;
        }
        this.isRecordingAudio = false;
        this._emitUpdate();
      };

      this.mediaRecorder = recorder;
      recorder.start();
      this.isRecordingAudio = true;
      this._emitUpdate();
    } catch {
      this.isRecordingAudio = false;
      this.callbacks.onStatusMessage?.('Mikrofon erişimi reddedildi veya bulunamadı.', 'error');
      this._emitUpdate();
    }
  }

  stopVoiceRecording() {
    if (this._activeStream) {
      this._activeStream.getTracks().forEach((t) => t.stop());
      this._activeStream = null;
    }
    if (this.mediaRecorder && this.isRecordingAudio) {
      try {
        if (this.mediaRecorder.state !== 'inactive') {
          this.mediaRecorder.stop();
        }
      } catch {
        this.isRecordingAudio = false;
      }
    }
    this.isRecordingAudio = false;
  }

  playRecordedVoice() {
    if (!this.recordedAudioUrl) return;
    if (!this.recordedAudioEl.paused) {
      this.recordedAudioEl.pause();
      this.recordedAudioEl.currentTime = 0;
      return;
    }
    this.callbacks.onBeforeListen?.();
    this.recordedAudioEl.currentTime = 0;
    this.recordedAudioEl.play().catch(() => {});
  }

  _emitUpdate() {
    this.callbacks.onUpdate?.(this.getStats());
  }
}
