/**
 * Hafızlık Modu & Ücretsiz Kıraat Kontrolü (100% Tarayıcı İçi — Sıfır Sunucu / Sıfır Ücret)
 *
 * Gelişmiş Özellikler:
 * 1) Ezber Maskeleme: Tam Gizle, İlk Kelime Açık (İpucu), veya Açık Metin Üzerinden Kıraat Kontrolü
 * 2) Canlı Arapça Kıraat Kontrolü (Web Speech API ar-SA):
 *    - Hurûf-ı Mukattaa (الم، يس، حم، كهيعص، طه...) özel çok-kelimeli ses eşleştirme
 *    - 3 Hassasiyet Seviyesi: Esnek / Dengeli / Sıkı (Hafızlık Sınavı)
 *    - "Doğru okuyana kadar bekle" modu (hata yapılan kelimede durup düzeltmeyi bekler)
 * 3) Canlı Tecvid İpuçları: Aktif kelimedeki Med, Kalkale, Ğunne, İklâb, İdğâm ve İhfâ kurallarını gösterir
 * 4) Kari → Sen Oku Döngüsü: Kari ayeti okur → mikrofon otomatik açılır → doğruysa sonraki ayete geçer
 * 5) Hatalı Ayetleri Çalış & Kalıcı Hafızlık Raporu (localStorage): Ezberlenen sayfalar ve en çok takılınan kelimeler
 * 6) Ses Kaydı & Kari Kıyaslama (MediaRecorder)
 */

import { tokenizeArabicWords, normalizeArabicForSpeech } from './data.js?v=20261226s';

const ISTIAZE_WORDS = new Set(['اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم']);
const BESMELE_SEQ = ['بسم', 'الله', 'الرحمن', 'الرحيم'];
const HISTORY_KEY = 'kuran_hafizlik_history_v1';

// Hurûf-ı Mukattaa: ASR bunları çoğunlukla harf adlarıyla (ör. "الف لام ميم", "ياسين", "حا ميم") yazar
const MUKATTAA_VARIANTS = {
  الم: ['الم', 'الف لام ميم', 'الف لم ميم', 'الام ميم'],
  المص: ['المص', 'الف لام ميم صاد', 'الف لام ميم ص'],
  الر: ['الر', 'الف لام را', 'الف لام راء', 'الف لام ر'],
  المر: ['المر', 'الف لام ميم را', 'الف لام ميم راء'],
  كهيعص: ['كهيعص', 'كاف ها يا عين صاد', 'كاف هاء ياء عين صاد', 'كهيعص صاد'],
  طه: ['طه', 'طا ها', 'طاها', 'طاء هاء'],
  طسم: ['طسم', 'طا سين ميم', 'طاء سين ميم', 'طاسين ميم'],
  طس: ['طس', 'طا سين', 'طاء سين', 'طاسين'],
  يس: ['يس', 'يا سين', 'ياسين', 'ياء سين'],
  ص: ['ص', 'صاد'],
  حم: ['حم', 'حا ميم', 'حاميم', 'حاء ميم'],
  عسق: ['عسق', 'عين سين قاف', 'عين سين ق'],
  ق: ['ق', 'قاف'],
  ن: ['ن', 'نون']
};

function consonantSkeleton(normWord) {
  if (!normWord || normWord.length <= 2) return normWord;
  return normWord[0] + normWord.slice(1).replace(/[اويء]/g, '');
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
 * Checks whether spoken tokens starting at wPos match a Huruf-u Mukattaa target word.
 * Returns number of spoken words consumed (1..5), or 0 if no match.
 */
function matchMukattaaTokens(spokenWords, wPos, targetNorm) {
  const variants = MUKATTAA_VARIANTS[targetNorm];
  if (!variants) return 0;
  for (let span = Math.min(5, spokenWords.length - wPos); span >= 1; span -= 1) {
    const phrase = spokenWords.slice(wPos, wPos + span).join(' ');
    for (const v of variants) {
      if (phrase === v || editDistance(phrase, v) <= (v.length >= 6 ? 2 : 1)) {
        return span;
      }
    }
  }
  return 0;
}

/**
 * Compares a spoken Arabic ASR word against a normalized Quranic word.
 * strictness: 'lenient' | 'balanced' | 'strict'
 * Monotonic thresholds: strict < balanced < lenient.
 */
export function isArabicWordMatch(spokenNorm, targetNorm, strictness = 'balanced') {
  if (!spokenNorm || !targetNorm) return false;
  if (spokenNorm === targetNorm) return true;

  // Strip isolated hamza differences (السماء vs السما, أولئك vs اولائك)
  const sClean = spokenNorm.replace(/ء/g, '');
  const tClean = targetNorm.replace(/ء/g, '');
  if (sClean && sClean === tClean) return true;

  // Mukattaa single-word variant check
  const mukVars = MUKATTAA_VARIANTS[targetNorm];
  if (mukVars && mukVars.includes(spokenNorm)) return true;

  const sSkel = consonantSkeleton(sClean);
  const tSkel = consonantSkeleton(tClean);
  const maxLen = Math.max(sClean.length, tClean.length);
  const dist = editDistance(sClean, tClean);

  // 1) STRICT (Sınav): No dropped/added leading prefixes (و/ف/ب/ل).
  // Only exact match or authentic Uthmani spelling (same consonant skeleton, editDistance <= 1, length >= 3).
  if (strictness === 'strict') {
    return sSkel.length >= 3 && sSkel === tSkel && dist <= 1;
  }

  // 2) BALANCED & LENIENT: Allow optional leading prefix و/ف/ب/ل when ASR splits/merges it
  const sNoPref = sClean.length > 3 && /^[وفبل]/.test(sClean) ? sClean.slice(1) : sClean;
  const tNoPref = tClean.length > 3 && /^[وفبل]/.test(tClean) ? tClean.slice(1) : tClean;
  if (sNoPref === tClean || sClean === tNoPref) return true;

  // Uthmani consonant skeleton match (السموات vs السماوات, الصلوة vs الصلاة, الرحمن vs الرحمان)
  if (sSkel.length >= 2 && sSkel === tSkel) return true;
  if (sNoPref.length >= 3 && consonantSkeleton(sNoPref) === tSkel) return true;
  if (tNoPref.length >= 3 && sSkel === consonantSkeleton(tNoPref)) return true;

  if (strictness === 'lenient') {
    if (maxLen >= 3 && dist <= 1) return true;
    if (maxLen >= 5 && dist <= 2) return true;
    if (maxLen >= 8 && dist <= 3 && editDistance(sSkel, tSkel) <= 1) return true;
    return false;
  }

  // Balanced (default): strictly tighter than lenient, looser than strict
  if (maxLen >= 4 && dist === 1) return true;
  if (maxLen >= 6 && dist <= 2 && editDistance(sSkel, tSkel) <= 1) return true;

  return false;
}

/**
 * Detects key classical Tajweed rules on an Arabic Quranic word (and its junction with the next word).
 * 100% client-side, instant, zero API.
 */
export function detectTajweedRules(rawWord, nextRawWord = '') {
  if (!rawWord) return [];
  const rules = [];
  const addRule = (id, label, desc, tone) => {
    if (!rules.some((r) => r.id === id)) {
      rules.push({ id, label, desc, tone });
    }
  };

  // 1) Med (Maddah ٓ veya uzun uzatma)
  if (/\u0653/.test(rawWord)) {
    addRule('med', 'Med · 4 elif uzat', 'Üstteki med işareti sebebiyle sesi 4 elif miktarı uzatın.', 'med');
  } else if (/\u0670/.test(rawWord)) {
    addRule('med-tabii', 'Asâr · 1 elif uzat', 'Çeker (dikey elif) harfini 1 elif miktarı uzatın.', 'med');
  }

  // 2) Ğunne (Şeddeli Nun نّ veya Mim مّ)
  if (/[نم]\u0651/.test(rawWord) || /\u0651[نم]/.test(rawWord)) {
    addRule('gunne', 'Ğunne · 2 hareke genizden tut', 'Şeddeli Nun/Mim harfini genizden 1,5–2 hareke tutarak okuyun.', 'gunne');
  }

  // 3) Kalkale (ق ط ب ج د cezimli)
  if (/[قطبجد]\u0652/.test(rawWord)) {
    addRule('kalkale', 'Kalkale · hafif sıçrat', 'Cezimli (ق ط ب ج د) harfini hafifçe sıçratarak/vurgulayarak okuyun.', 'kalkale');
  }

  // 4) Sakin Nun (نْ) veya Tenvin (ً ٍ ٌ) kuralları — kelime içi ve sonraki kelime başı
  const hasEndNunOrTanwin = /ن\u0652$/.test(rawWord) || /[\u064B\u064C\u064D]/.test(rawWord.slice(-3));
  const nextFirstLetter = (nextRawWord || '').replace(/^[\u064B-\u065F\u0670\s]+/, '')[0] || '';

  if (hasEndNunOrTanwin && nextFirstLetter) {
    if (nextFirstLetter === 'ب') {
      addRule('iklab', 'İklâb · Mim’e çevirip genizden tut', 'Sakin Nun/Tenvin ardından "ب" geldiği için Mim sesine çevirip genizden tutun.', 'iklab');
    } else if (/[ينمو]/.test(nextFirstLetter)) {
      addRule('idgam-gunne', 'İdğâm-ı Mealğunne · genizden kat', 'Sakin Nun/Tenvin sonraki harfe genizden (ğunne ile) katılır.', 'idgam');
    } else if (/[لر]/.test(nextFirstLetter)) {
      addRule('idgam-bila', 'İdğâm-ı Bilâğunne · ğunnesiz kat', 'Sakin Nun/Tenvin sonraki Lam/Ra harfine ğunnesiz katılır.', 'idgam');
    } else if (/[تثجدذزسشصضطظفقك]/.test(nextFirstLetter)) {
      addRule('ihfa', 'İhfâ · genizde gizleyerek tut', 'Sakin Nun/Tenvin gizlenerek genizden hafifçe tutulur.', 'ihfa');
    }
  } else if (/ن\u0652([بتثجدذزسشصضطظفقك])/.test(rawWord)) {
    const m = rawWord.match(/ن\u0652([بتثجدذزسشصضطظفقك])/);
    if (m && m[1] === 'ب') {
      addRule('iklab', 'İklâb · Mim’e çevirip tut', 'Kelime içinde sakin Nun ardından "ب" geldiği için Mim\'e çevirip tutun.', 'iklab');
    } else {
      addRule('ihfa', 'İhfâ · genizde gizle', 'Kelime içindeki sakin Nun gizlenerek genizden okunur.', 'ihfa');
    }
  }

  // 5) Hurûf-ı Mukattaa
  const norm = normalizeArabicForSpeech(rawWord);
  if (MUKATTAA_VARIANTS[norm]) {
    addRule('mukattaa', 'Hurûf-ı Mukattaa · harf adlarıyla uzat', 'Harfleri adlarıyla (Elif, Lâm, Mîm gibi) uzatarak okuyun.', 'med');
  }

  return rules;
}

function loadHafizHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return { sessions: [], masteredPages: [], weakWords: {} };
    const p = JSON.parse(raw);
    return {
      sessions: Array.isArray(p.sessions) ? p.sessions : [],
      masteredPages: Array.isArray(p.masteredPages) ? p.masteredPages : [],
      weakWords: p.weakWords && typeof p.weakWords === 'object' ? p.weakWords : {}
    };
  } catch {
    return { sessions: [], masteredPages: [], weakWords: {} };
  }
}

function saveHafizHistory(hist) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(hist));
  } catch {
    // yok say
  }
}

export class HafizlikController {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.enabled = false;
    this.maskMode = 'first-word'; // 'all-hidden' | 'first-word' | 'visible'
    this.strictness = 'balanced'; // 'lenient' | 'balanced' | 'strict'
    this.paceMode = 'tedvir'; // 'tahkik' (yavaş) | 'tedvir' (orta/akıcı) | 'hadr' (hızlı)
    this.waitUntilCorrect = false;
    this.callAndResponse = false; // Kari -> Sen Oku döngüsü
    this.callAndResponsePhase = 'idle'; // 'idle' | 'reciter' | 'user'
    this.callAndResponseAyahIdx = 0;

    this.hideMeal = true;
    this.soundAlert = true;
    this.autoPlayCorrectOnMistake = false;

    this.rangeStartIdx = 0;
    this.rangeEndIdx = 0;
    this.drillAyahIndices = null; // null = full range, or Set/Array of ayahIdx for "Hatalı Ayetleri Çalış"
    this.ayahs = [];
    this.flatWords = [];
    this.wordStates = new Map();
    this.hesitationWords = new Set(); // `${ayahIdx}:${wordIdx}` — ayet içinde kesik/duraksamalı okunan kelimeler
    this.mistakeLog = [];
    this.cursor = 0;
    this.fluentTransitions = 0;
    this.hesitationTransitions = 0;
    this._lastMatchTime = 0;
    this._lastMatchAyahIdx = -1;
    this._lastMatchHadWaqf = false;
    this._sessionStartAt = 0;
    this.history = loadHafizHistory();

    // Web Speech API state
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.SpeechRecognitionCtor = SpeechRec;
    this.isSpeechSupported = Boolean(SpeechRec);
    this.recognition = null;
    this.isListening = false;
    this._isStarting = false;
    this._shouldKeepListening = false;
    this._consecutiveErrors = 0;
    this._maxRetries = 5;
    this._lastStartedAt = 0;
    this._resultTokensProcessed = new Map();
    this._lastLoggedMistakeKey = '';
    this._processedFinalTokens = 0;
    this._currentUtteranceProcessed = 0;
    this.lastHeardText = '';
    this.lastSpeechPulseAt = 0;

    // MediaRecorder self-recording comparison state
    this.isRecordingAudio = false;
    this.mediaRecorder = null;
    this._activeStream = null;
    this.recordedAudioUrl = null;
    this.recordedAudioBlob = null;
    this.recordedAudioEl = new Audio();
    this._recordChunks = [];

    // Pluggable AI / Fem-i Muhsin evaluation state (zero embedded API keys)
    this.aiEndpoint = '';
    try {
      this.aiEndpoint =
        (typeof window !== 'undefined' && typeof window.AI_QIRAAT_ENDPOINT === 'string'
          ? window.AI_QIRAAT_ENDPOINT.trim()
          : '') || localStorage.getItem('kuran_ai_qiraat_endpoint') || '';
    } catch {
      this.aiEndpoint = '';
    }
    this.isEvaluatingAi = false;
    this.lastAiEvaluation = null;
    this.lastAiError = '';
  }

  setAyahs(ayahs = []) {
    this.ayahs = Array.isArray(ayahs) ? ayahs : [];
    this.rangeStartIdx = 0;
    this.rangeEndIdx = Math.max(0, this.ayahs.length - 1);
    this.drillAyahIndices = null;
    this.callAndResponsePhase = 'idle';
    this._rebuildFlatWords();
    this.resetProgress(false);
  }

  setRange(startIdx, endIdx) {
    if (!this.ayahs.length) return;
    const s = Math.max(0, Math.min(this.ayahs.length - 1, Number(startIdx) || 0));
    const e = Math.max(s, Math.min(this.ayahs.length - 1, Number(endIdx) || s));
    this.rangeStartIdx = s;
    this.rangeEndIdx = e;
    this.drillAyahIndices = null;
    this._rebuildFlatWords();
    this.resetProgress(true);
  }

  /**
   * Filters practice to ONLY the ayahs where mistakes occurred in the current pass.
   */
  startMistakeDrill() {
    if (!this.mistakeLog.length) return false;
    const uniqueAyahs = [...new Set(this.mistakeLog.map((m) => m.ayahIdx))].sort((a, b) => a - b);
    if (!uniqueAyahs.length) return false;
    this.drillAyahIndices = uniqueAyahs;
    this._rebuildFlatWords();
    this.resetProgress(true);
    return true;
  }

  clearMistakeDrill() {
    this.drillAyahIndices = null;
    this._rebuildFlatWords();
    this.resetProgress(true);
  }

  _rebuildFlatWords() {
    this.flatWords = [];
    const targetIndices = this.drillAyahIndices
      ? this.drillAyahIndices
      : Array.from({ length: Math.max(0, this.rangeEndIdx - this.rangeStartIdx + 1) }, (_, i) => this.rangeStartIdx + i);

    for (const aIdx of targetIndices) {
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
          numberInSurah: ayah.numberInSurah,
          page: ayah.page || 1
        });
      });
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.stopCallAndResponse();
      this.stopListening();
      this.stopVoiceRecording();
      this.drillAyahIndices = null;
      this._rebuildFlatWords();
      this.resetProgress(false);
    } else {
      this.resetProgress(false);
    }
    this._emitUpdate();
  }

  setMaskMode(mode) {
    if (['all-hidden', 'first-word', 'every-other', 'visible'].includes(mode)) {
      this.maskMode = mode;
      this._emitUpdate();
    }
  }

  setStrictness(level) {
    if (['lenient', 'balanced', 'strict'].includes(level)) {
      this.strictness = level;
      this._emitUpdate();
    }
  }

  setPaceMode(mode) {
    if (['tahkik', 'tedvir', 'hadr'].includes(mode)) {
      this.paceMode = mode;
      this._emitUpdate();
    }
  }

  _getMaxFluentGapMs() {
    if (this.paceMode === 'tahkik') return 1950;
    if (this.paceMode === 'hadr') return 900;
    return 1300; // tedvir (varsayılan akıcı tilavet)
  }

  _recordFluentTransition(wordObj) {
    const now = performance.now();
    if (!this._sessionStartAt) this._sessionStartAt = now;
    const prevSameAyah = this._lastMatchTime > 0 && this._lastMatchAyahIdx === wordObj.ayahIdx;
    if (prevSameAyah && !this._lastMatchHadWaqf) {
      const gap = now - this._lastMatchTime;
      if (gap > this._getMaxFluentGapMs()) {
        this.hesitationTransitions += 1;
        this.hesitationWords.add(`${wordObj.ayahIdx}:${wordObj.wordIdx}`);
      } else {
        this.fluentTransitions += 1;
      }
    }
    this._lastMatchTime = now;
    this._lastMatchAyahIdx = wordObj.ayahIdx;
    this._lastMatchHadWaqf = /[ۖۗۘۙۚۛ]/.test(wordObj.raw || '');
  }

  setWaitUntilCorrect(flag) {
    this.waitUntilCorrect = Boolean(flag);
    this._emitUpdate();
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

  // ==========================================================================
  // Kari -> Sen Oku (Call & Response) Döngüsü
  // ==========================================================================
  toggleCallAndResponse() {
    if (this.callAndResponse) {
      this.stopCallAndResponse();
    } else {
      this.startCallAndResponse();
    }
  }

  startCallAndResponse(startAyahIdx = null) {
    if (!this.ayahs.length) return;
    const firstIdx =
      startAyahIdx !== null
        ? startAyahIdx
        : this.drillAyahIndices
          ? this.drillAyahIndices[0]
          : this.rangeStartIdx;

    this.callAndResponse = true;
    this.callAndResponseAyahIdx = firstIdx;
    this._playReciterForCallAndResponse(firstIdx);
  }

  stopCallAndResponse() {
    if (!this.callAndResponse && this.callAndResponsePhase === 'idle') return;
    this.callAndResponse = false;
    this.callAndResponsePhase = 'idle';
    this.stopListening();
    this._emitUpdate();
  }

  _playReciterForCallAndResponse(ayahIdx) {
    if (!this.callAndResponse) return;
    this.callAndResponseAyahIdx = ayahIdx;
    this.callAndResponsePhase = 'reciter';
    this.stopListening();
    this.drillAyahIndices = [ayahIdx];
    this._rebuildFlatWords();
    this.resetProgress(false);
    this._emitUpdate();
    // Kari tek ayeti okusun; bitince app.js onReciterAyahFinishedForLoop() çağırır
    this.callbacks.onCallAndResponsePlayAyah?.(ayahIdx);
  }

  onReciterAyahFinishedForLoop() {
    if (!this.callAndResponse || this.callAndResponsePhase !== 'reciter') return;
    this.callAndResponsePhase = 'user';
    this.callbacks.onStatusMessage?.('Sıra sende! Şimdi bu ayeti ezberden oku...', 'info');
    this._emitUpdate();
    this.startListening();
  }

  _handleCallAndResponseAyahCompleted() {
    if (!this.callAndResponse) return;
    const curIdx = this.callAndResponseAyahIdx;
    const hadMistakes = this.mistakeLog.length > 0;
    this.stopListening();

    if (hadMistakes) {
      this.callbacks.onStatusMessage?.('Bu ayette hata oldu — kari tekrar dinletiyor...', 'warn');
      setTimeout(() => {
        if (this.callAndResponse) this._playReciterForCallAndResponse(curIdx);
      }, 650);
      return;
    }

    const nextIdx = curIdx + 1;
    if (nextIdx <= this.rangeEndIdx && nextIdx < this.ayahs.length) {
      this.callbacks.onStatusMessage?.('Harika! Sonraki ayeti kari okuyor...', 'info');
      setTimeout(() => {
        if (this.callAndResponse) this._playReciterForCallAndResponse(nextIdx);
      }, 650);
    } else {
      this.callAndResponse = false;
      this.callAndResponsePhase = 'idle';
      this.drillAyahIndices = null;
      this._rebuildFlatWords();
      this._recordSessionToHistory(this.getStats());
      this.callbacks.onComplete?.(this.getStats());
      this._emitUpdate();
    }
  }

  resetProgress(emit = true) {
    this.wordStates.clear();
    this.hesitationWords.clear();
    this.mistakeLog = [];
    this.cursor = 0;
    this.lastHeardText = '';
    this._currentUtteranceProcessed = 0;
    this._lastLoggedMistakeKey = '';
    if (this._resultTokensProcessed) {
      this._resultTokensProcessed.clear();
    } else {
      this._resultTokensProcessed = new Map();
    }
    this.fluentTransitions = 0;
    this.hesitationTransitions = 0;
    this._lastMatchTime = 0;
    this._lastMatchAyahIdx = -1;
    this._lastMatchHadWaqf = false;
    this._sessionStartAt = 0;
    if (emit) {
      this._syncCursorPointer();
      this._emitUpdate();
    }
  }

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

  _recordSessionToHistory(stats) {
    if (!stats || stats.total === 0) return;
    // Hiçbir kelime okunmadan (ör. tümü İpucu ile açılarak) oturum kaydedilmesin
    const attempted = (stats.correct || 0) + (stats.mistakes || 0);
    if (attempted <= 0 || stats.accuracy === null) return;

    const firstWord = this.flatWords[0];
    const page = firstWord?.page || 1;
    const surah = firstWord?.surahNumber || 1;

    this.history.sessions.unshift({
      page,
      surah,
      accuracy: stats.accuracy,
      fluency: typeof stats.fluency === 'number' ? stats.fluency : null,
      paceMode: stats.paceMode || this.paceMode,
      correct: stats.correct,
      mistakes: stats.mistakes,
      date: new Date().toISOString()
    });
    this.history.sessions = this.history.sessions.slice(0, 40);

    // Kelime kelime kesik okumada sayfa "ezberlendi" sayılmaz; doğruluk (%90+) ve varsa akıcılık (%70+) gerekir
    const fluencyOk = stats.fluency === null ? stats.total <= 1 : stats.fluency >= 70;
    if (stats.accuracy >= 90 && fluencyOk && !this.history.masteredPages.includes(page)) {
      this.history.masteredPages.push(page);
      this.history.masteredPages.sort((a, b) => a - b);
    }

    for (const m of this.mistakeLog) {
      const k = m.expected;
      if (k) {
        this.history.weakWords[k] = (this.history.weakWords[k] || 0) + 1;
      }
    }
    saveHafizHistory(this.history);
  }

  clearHistory() {
    this.history = { sessions: [], masteredPages: [], weakWords: {} };
    saveHafizHistory(this.history);
    this._emitUpdate();
  }

  getActiveTajweedRules() {
    const cur = this.flatWords[this.cursor];
    if (!cur) return [];
    const next = this.flatWords[this.cursor + 1];
    const sameAyahNext = next && next.ayahIdx === cur.ayahIdx ? next.raw : '';
    return detectTajweedRules(cur.raw, sameAyahNext);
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
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : null;
    const currentTarget = this.flatWords[this.cursor] || null;
    const completed = total > 0 && this.cursor >= total;

    const totalTransitions = this.fluentTransitions + this.hesitationTransitions;
    const fluency = totalTransitions > 0
      ? Math.round((this.fluentTransitions / totalTransitions) * 100)
      : null;
    let fluencyLabel = 'Veri yok';
    if (totalTransitions >= 2 && fluency !== null) {
      if (fluency >= 85) fluencyLabel = 'Çok Akıcı';
      else if (fluency >= 70) fluencyLabel = 'Akıcı';
      else if (fluency >= 50) fluencyLabel = 'Kesik Kesik';
      else fluencyLabel = 'Kelime Kelime';
    } else if (totalTransitions === 1 && fluency !== null) {
      fluencyLabel = 'Ölçülüyor';
    }
    const isChoppy = fluency !== null && this.hesitationTransitions >= 3 && fluency < 70;

    return {
      total,
      correct,
      mistakes,
      revealed,
      attempted,
      cursor: this.cursor,
      accuracy,
      fluency,
      fluencyLabel,
      hesitationTransitions: this.hesitationTransitions,
      hesitationWords: Array.from(this.hesitationWords),
      paceMode: this.paceMode,
      isChoppy,
      completed,
      currentTarget,
      tajweedRules: this.getActiveTajweedRules(),
      strictness: this.strictness,
      waitUntilCorrect: this.waitUntilCorrect,
      callAndResponse: this.callAndResponse,
      callAndResponsePhase: this.callAndResponsePhase,
      isDrillMode: Boolean(this.drillAyahIndices && !this.callAndResponse),
      history: this.history,
      lastHeardText: this.lastHeardText,
      lastSpeechPulseAt: this.lastSpeechPulseAt,
      mistakeLog: this.mistakeLog,
      isListening: this.isListening,
      isStarting: this._isStarting,
      isSpeechSupported: this.isSpeechSupported,
      isRecordingAudio: this.isRecordingAudio,
      hasRecordedAudio: Boolean(this.recordedAudioUrl),
      aiEndpointConfigured: Boolean(this.getAiEndpoint()),
      isEvaluatingAi: this.isEvaluatingAi,
      lastAiEvaluation: this.lastAiEvaluation,
      lastAiError: this.lastAiError
    };
  }

  // ==========================================================================
  // Free Browser Arabic SpeechRecognition (Kıraat Kontrolü)
  // ==========================================================================
  toggleListening() {
    if (this.isListening || this._isStarting || this._shouldKeepListening) {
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

    if (this.isListening || this._isStarting) return;
    if (this.cursor >= this.flatWords.length) {
      this.resetProgress(false);
    }

    this.callbacks.onBeforeListen?.();
    this._shouldKeepListening = true;
    this._consecutiveErrors = 0;
    setAudioSession('play-and-record');
    this._initAndStartRecognition();
  }

  _startWatchdog() {
    this._stopWatchdog();
    this._watchdogTimer = setInterval(() => {
      if (!this._shouldKeepListening || !this.enabled || !this.isListening) {
        this._stopWatchdog();
        return;
      }
      // Chrome / Android continuous SpeechRecognition bazen onend tetiklemeden sessizce donar.
      // 14 saniye boyunca hiç olay gelmezse motoru sessizce tazele.
      const idleMs = performance.now() - (this.lastSpeechPulseAt || 0);
      if (idleMs > 14000 && this.recognition) {
        this.lastSpeechPulseAt = performance.now();
        this._teardownRecognitionInstance(this.recognition);
        this.recognition = null;
        this._isStarting = false;
        this._initAndStartRecognition();
      }
    }, 4000);
  }

  _stopWatchdog() {
    if (this._watchdogTimer) {
      clearInterval(this._watchdogTimer);
      this._watchdogTimer = null;
    }
  }

  _teardownRecognitionInstance(rec) {
    if (!rec) return;
    try {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.abort();
    } catch {
      // Ignore abort errors
    }
  }

  _scheduleRecognitionRestart(delayMs = 250) {
    clearTimeout(this._restartTimer);
    if (!this._shouldKeepListening || !this.enabled || this.cursor >= this.flatWords.length) {
      this.isListening = false;
      this._isStarting = false;
      this._stopWatchdog();
      this._emitUpdate();
      return;
    }
    this._consecutiveErrors += 1;
    if (this._consecutiveErrors > this._maxRetries) {
      this._shouldKeepListening = false;
      this.isListening = false;
      this._isStarting = false;
      this._stopWatchdog();
      this.callbacks.onStatusMessage?.(
        'Ses tanıma art arda kesildi ve durduruldu. Bağlantınızı veya mikrofonunuzu kontrol edip tekrar başlatın.',
        'error'
      );
      this._emitUpdate();
      return;
    }
    const backoff = Math.min(2500, delayMs * Math.pow(1.4, this._consecutiveErrors - 1));
    this._restartTimer = setTimeout(() => {
      if (this._shouldKeepListening && this.enabled && this.cursor < this.flatWords.length) {
        this._initAndStartRecognition();
      }
    }, Math.round(backoff));
  }

  _initAndStartRecognition() {
    // Önceki instance hâlâ duruyorsa kesin olarak kapat (çift dinlemeyi önle)
    if (this.recognition) {
      this._teardownRecognitionInstance(this.recognition);
      this.recognition = null;
    }

    try {
      const rec = new this.SpeechRecognitionCtor();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      this._resultTokensProcessed = new Map();
      this._isStarting = true;
      let fatalErrorSeen = false;

      rec.onstart = () => {
        if (this.recognition !== rec) return;
        this._isStarting = false;
        this.isListening = true;
        this._lastStartedAt = performance.now();
        this.lastSpeechPulseAt = this._lastStartedAt;
        this._startWatchdog();
        this._syncCursorPointer();
        this._emitUpdate();
      };

      rec.onresult = (event) => {
        if (this.recognition !== rec) return;
        this.lastSpeechPulseAt = performance.now();
        this._consecutiveErrors = 0;
        this._handleSpeechResult(event);
      };

      rec.onerror = (event) => {
        if (this.recognition !== rec) return;
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          fatalErrorSeen = true;
          this._shouldKeepListening = false;
          this._isStarting = false;
          this.isListening = false;
          this._stopWatchdog();
          this.callbacks.onStatusMessage?.(
            'Mikrofon izni verilmedi. Lütfen tarayıcı ayarlarından mikrofona izin verin (Safari/iOS için HTTPS gerekir).',
            'error'
          );
          this._emitUpdate();
          return;
        }
        if (code === 'audio-capture') {
          fatalErrorSeen = true;
          this._shouldKeepListening = false;
          this._isStarting = false;
          this.isListening = false;
          this._stopWatchdog();
          this.callbacks.onStatusMessage?.(
            'Mikrofon bulunamadı veya başka bir uygulama tarafından kullanılıyor.',
            'error'
          );
          this._emitUpdate();
          return;
        }
        if (code === 'language-not-supported') {
          fatalErrorSeen = true;
          this._shouldKeepListening = false;
          this._isStarting = false;
          this.isListening = false;
          this._stopWatchdog();
          this.callbacks.onStatusMessage?.(
            'Bu tarayıcı Arapça (ar-SA) ses tanımayı desteklemiyor.',
            'error'
          );
          this._emitUpdate();
          return;
        }
        if (code === 'network') {
          if (this._consecutiveErrors < this._maxRetries) {
            this.callbacks.onStatusMessage?.('Ses tanıma ağı kesildi — yeniden bağlanılıyor...', 'warn');
          }
          return;
        }
        // 'no-speech' ve 'aborted' normal akış olaylarıdır; sessizce onend ile devam etsin
      };

      rec.onend = () => {
        // Eski/iptal edilmiş bir motorun gecikmeli onend olayı yeni motoru bozmasın
        if (this.recognition !== rec) return;
        this.recognition = null;
        this._isStarting = false;
        this.isListening = false;
        this._stopWatchdog();

        if (fatalErrorSeen) {
          this._shouldKeepListening = false;
          this._emitUpdate();
          return;
        }

        if (this._shouldKeepListening && this.enabled && this.cursor < this.flatWords.length) {
          // Eğer 2.5 saniyeden uzun sağlıklı çalıştıysa hata sayacını sıfırla (normal nefes arası/oturum yenileme)
          const aliveMs = this._lastStartedAt > 0 ? performance.now() - this._lastStartedAt : 0;
          if (aliveMs > 2500) {
            this._consecutiveErrors = 0;
            this._restartTimer = setTimeout(() => {
              if (this._shouldKeepListening && this.enabled && this.cursor < this.flatWords.length) {
                this._initAndStartRecognition();
              }
            }, 220);
          } else {
            this._scheduleRecognitionRestart(380);
          }
          return;
        }
        this._emitUpdate();
      };

      this.recognition = rec;
      rec.start();
      this._emitUpdate();
    } catch {
      this._isStarting = false;
      this._stopWatchdog();
      if (this._shouldKeepListening && this.enabled) {
        this._scheduleRecognitionRestart(450);
        return;
      }
      this._shouldKeepListening = false;
      this.isListening = false;
      this.callbacks.onStatusMessage?.('Ses tanıma başlatılamadı.', 'error');
      this._emitUpdate();
    }
  }

  stopListening() {
    clearTimeout(this._restartTimer);
    this._restartTimer = null;
    this._stopWatchdog();
    this._shouldKeepListening = false;
    this._isStarting = false;
    this._consecutiveErrors = 0;
    const wasListening = this.isListening || Boolean(this.recognition);
    this.isListening = false;
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      this._teardownRecognitionInstance(rec);
    }
    if (wasListening) {
      setAudioSession('playback');
      this._emitUpdate();
    }
    return wasListening;
  }

  releaseAllAudioInputs() {
    const hadMic =
      this.isListening ||
      this._isStarting ||
      this.isRecordingAudio ||
      Boolean(this.recognition) ||
      Boolean(this._activeStream);
    this.stopListening();
    this.stopVoiceRecording();
    if (this.recordedAudioEl && !this.recordedAudioEl.paused) {
      this.recordedAudioEl.pause();
      this.recordedAudioEl.currentTime = 0;
    }
    setAudioSession('playback');
    return hadMic;
  }

  _handleSpeechResult(event) {
    if (!this.enabled || !this.flatWords.length) return;
    if (!this._resultTokensProcessed) this._resultTokensProcessed = new Map();

    // Bellek sızıntısını ve eski indeks çakışmasını önlemek için eski resultIndex kayıtlarını temizle
    for (const key of this._resultTokensProcessed.keys()) {
      if (key < event.resultIndex) {
        this._resultTokensProcessed.delete(key);
      }
    }

    for (let rIdx = event.resultIndex; rIdx < event.results.length; rIdx++) {
      const result = event.results[rIdx];
      const isFinal = result.isFinal;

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

      let alreadyConsumed = this._resultTokensProcessed.get(rIdx) || 0;
      // Chrome interim sonucu revize edip kelime sayısını kısaltırsa imleç boşa düşmesin
      if (alreadyConsumed > spokenWords.length) {
        alreadyConsumed = Math.max(0, spokenWords.length - 1);
      }
      let newConsumed = alreadyConsumed;

      // İstiâze/Besmele sadece başta (cursor === 0 veya sure başı 1. ayette) atlanabilir;
      // sayfa ortasında "من / بالله / الله / الرحمن / الرحيم" kelimeleri ASLA yutulmaz!
      const allowIstiazeSkip = this.cursor === 0 && spokenWords[0] === 'اعوذ';
      const firstTarget = this.flatWords[0];
      const allowBesmeleSkip =
        this.cursor === 0 &&
        firstTarget &&
        firstTarget.numberInSurah === 1 &&
        firstTarget.surahNumber !== 1;

      for (let wPos = alreadyConsumed; wPos < spokenWords.length; wPos++) {
        if (this.cursor >= this.flatWords.length) break;

        const spoken = spokenWords[wPos];
        const candidatesAtPos = [spoken];
        for (const altArr of altWordsByPos) {
          for (const offset of [0, -1, 1]) {
            const altTok = altArr[wPos + offset];
            if (altTok && !candidatesAtPos.includes(altTok)) {
              candidatesAtPos.push(altTok);
            }
          }
        }

        const currentTarget = this.flatWords[this.cursor];

        // 0a) Bağlamsal İstiâze & ek Besmele atlama (yalnızca başlangıçta)
        if (
          allowIstiazeSkip &&
          wPos < 5 &&
          ISTIAZE_WORDS.has(spoken) &&
          !isArabicWordMatch(spoken, currentTarget.norm, this.strictness)
        ) {
          newConsumed = wPos + 1;
          continue;
        }
        if (
          allowBesmeleSkip &&
          wPos < 9 &&
          BESMELE_SEQ.includes(spoken) &&
          !isArabicWordMatch(spoken, currentTarget.norm, this.strictness)
        ) {
          newConsumed = wPos + 1;
          continue;
        }

        // 0b) Hurûf-ı Mukattaa multi-word matching (ör. "الف لام ميم" -> "الم", "ياسين" -> "يس")
        const mukSpan = matchMukattaaTokens(spokenWords, wPos, currentTarget.norm);
        if (mukSpan > 0) {
          this._markWord(currentTarget, 'correct', true);
          this._recordFluentTransition(currentTarget);
          this.cursor += 1;
          this._syncCursorPointer();
          wPos += mukSpan - 1;
          newConsumed = wPos + 1;
          continue;
        }

        // 1) Direct match on current expected word (or 2 spoken words joined == 1 Quran word)
        const matchedDirect = candidatesAtPos.some((cand) =>
          isArabicWordMatch(cand, currentTarget.norm, this.strictness)
        );
        const twoSpokenJoined =
          wPos + 1 < spokenWords.length ? `${spokenWords[wPos]}${spokenWords[wPos + 1]}` : '';
        const matchedJoined =
          twoSpokenJoined && isArabicWordMatch(twoSpokenJoined, currentTarget.norm, this.strictness);

        if (matchedDirect || matchedJoined) {
          this._markWord(currentTarget, 'correct', true);
          this._recordFluentTransition(currentTarget);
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
        if (nextTarget && isArabicWordMatch(spoken, `${currentTarget.norm}${nextTarget.norm}`, this.strictness)) {
          this._markWord(currentTarget, 'correct', true);
          this._recordFluentTransition(currentTarget);
          this._markWord(nextTarget, 'correct', true);
          this._recordFluentTransition(nextTarget);
          this.cursor += 2;
          this._syncCursorPointer();
          newConsumed = wPos + 1;
          continue;
        }

        // 2.1) Tekrar Okuma Koruması (Self-correction / Breath Repetition Guard):
        // Kullanıcı az önce doğru okuduğu 1-2 kelimeyi nefes/tekrar için yeniden söylerse hata sayma!
        const prev1 = this.flatWords[this.cursor - 1];
        const prev2 = this.flatWords[this.cursor - 2];
        const isHarmlessRepeat =
          (prev1 && candidatesAtPos.some((c) => isArabicWordMatch(c, prev1.norm, this.strictness))) ||
          (prev2 && candidatesAtPos.some((c) => isArabicWordMatch(c, prev2.norm, this.strictness)));
        if (isHarmlessRepeat) {
          newConsumed = wPos + 1;
          continue;
        }

        // 2.2) Fazla / Gürültü ASR Kelimesini Anında Atla (Stray Token Recovery — Sıkı modda kapalı)
        const nextSpoken = spokenWords[wPos + 1];
        if (this.strictness !== 'strict' && nextSpoken && isArabicWordMatch(nextSpoken, currentTarget.norm, this.strictness)) {
          newConsumed = wPos + 1;
          continue;
        }

        // 2.5) Geniş Çapalı Anlık İleri Bakış (Anti-Stall Anchor Lookahead, 1..6 kelime)
        if (!this.waitUntilCorrect) {
          let anchorSkip = -1;
          if (nextSpoken) {
            for (let look = 1; look <= 6 && this.cursor + look + 1 < this.flatWords.length; look++) {
              const t1 = this.flatWords[this.cursor + look];
              const t2 = this.flatWords[this.cursor + look + 1];
              if (
                candidatesAtPos.some((cand) => isArabicWordMatch(cand, t1.norm, this.strictness)) &&
                isArabicWordMatch(nextSpoken, t2.norm, this.strictness)
              ) {
                anchorSkip = look;
                break;
              }
            }
          }

          if (anchorSkip > 0) {
            for (let s = 0; s < anchorSkip; s++) {
              const skippedWord = this.flatWords[this.cursor + s];
              if (this.strictness !== 'strict' && skippedWord.norm.length <= 3) {
                this._markWord(skippedWord, 'correct', true);
                this._recordFluentTransition(skippedWord);
              } else {
                this._recordMistake(skippedWord, '(Atlandı)');
              }
            }
            const landedWord = this.flatWords[this.cursor + anchorSkip];
            this._markWord(landedWord, 'correct', true);
            this._recordFluentTransition(landedWord);
            this.cursor += anchorSkip + 1;
            this._syncCursorPointer();
            newConsumed = wPos + 1;
            continue;
          }

          // B) Kısa edat köprüsü: mevcut hedef <=3 harf ve tamponda bir sonraki kelime zaten geldiyse (Sıkı modda kapalı)
          if (
            this.strictness !== 'strict' &&
            wPos < spokenWords.length - 1 &&
            currentTarget.norm.length <= 3 &&
            nextTarget &&
            nextTarget.norm.length >= 4 &&
            candidatesAtPos.some((cand) => isArabicWordMatch(cand, nextTarget.norm, this.strictness))
          ) {
            this._markWord(currentTarget, 'correct', true);
            this._recordFluentTransition(currentTarget);
            this._markWord(nextTarget, 'correct', true);
            this._recordFluentTransition(nextTarget);
            this.cursor += 2;
            this._syncCursorPointer();
            newConsumed = wPos + 1;
            continue;
          }
        }

        // 2.8) Interim tamponunda bu kelimeden sonra 2+ yeni kelime gelmişse bayat/bozuk ASR kelimesidir:
        // tüm akışı kilitlememesi için tüketip devam et
        if (!isFinal) {
          if (wPos <= spokenWords.length - 3) {
            newConsumed = wPos + 1;
            continue;
          }
          break;
        }

        // "Doğru okuyana kadar bekle" modu açıksa kelimeyi atlama, aynı kelimede bekle (tekrarlı kayıt açmadan)
        if (this.waitUntilCorrect) {
          const dupKey = `${currentTarget.ayahIdx}:${currentTarget.wordIdx}:${spoken}`;
          if (this._lastLoggedMistakeKey !== dupKey) {
            this._lastLoggedMistakeKey = dupKey;
            this._recordMistake(currentTarget, spoken);
          }
          newConsumed = wPos + 1;
          continue;
        }

        // 3) Final Lookahead (1..5 words) to detect skipped word(s)
        let skipOffset = -1;
        for (let look = 1; look <= 5 && this.cursor + look < this.flatWords.length; look++) {
          const lookTarget = this.flatWords[this.cursor + look];
          if (candidatesAtPos.some((cand) => isArabicWordMatch(cand, lookTarget.norm, this.strictness))) {
            skipOffset = look;
            break;
          }
        }

        if (skipOffset > 0) {
          for (let s = 0; s < skipOffset; s++) {
            const skippedWord = this.flatWords[this.cursor + s];
            if (this.strictness !== 'strict' && skippedWord.norm.length <= 3) {
              this._markWord(skippedWord, 'correct', true);
              this._recordFluentTransition(skippedWord);
            } else {
              this._recordMistake(skippedWord, '(Atlandı)');
            }
          }
          const landedWord = this.flatWords[this.cursor + skipOffset];
          this._markWord(landedWord, 'correct', true);
          this._recordFluentTransition(landedWord);
          this.cursor += skipOffset + 1;
          this._syncCursorPointer();
          newConsumed = wPos + 1;
          continue;
        }

        // 4) Distinct wrong word at cursor
        this._recordMistake(currentTarget, spoken);
        this.cursor += 1;
        this._syncCursorPointer();
        newConsumed = wPos + 1;
      }

      this._resultTokensProcessed.set(rIdx, newConsumed);
    }

    if (this.cursor >= this.flatWords.length && this.flatWords.length > 0) {
      if (this.callAndResponse) {
        this._handleCallAndResponseAyahCompleted();
      } else {
        this.stopListening();
        const finalStats = this.getStats();
        this._recordSessionToHistory(finalStats);
        this.callbacks.onComplete?.(finalStats);
      }
    } else {
      this._emitUpdate();
    }
  }

  _markWord(wordObj, status, allowCorrectOverwrite = false) {
    const key = `${wordObj.ayahIdx}:${wordObj.wordIdx}`;
    if (!allowCorrectOverwrite && this.wordStates.get(key) === 'mistake' && status === 'correct') return;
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

  _pickSupportedAudioMimeType() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }

  _stopActiveStreamTracks(stream = this._activeStream) {
    if (stream) {
      try {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
    }
    if (stream === this._activeStream) {
      this._activeStream = null;
    }
  }

  async startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.callbacks.onStatusMessage?.(
        'Tarayıcınız ses kaydını desteklemiyor (güncel Chrome, Edge veya Safari gerekir).',
        'warn'
      );
      return;
    }
    if (this.isRecordingAudio) return;

    let stream = null;
    try {
      this.stopListening();
      this._stopActiveStreamTracks();
      this.callbacks.onBeforeListen?.();
      setAudioSession('play-and-record');

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });

      // Kullanıcı izin penceresi açıkken Hafızlık modunu kapattıysa mikrofonu derhal serbest bırak
      if (!this.enabled) {
        this._stopActiveStreamTracks(stream);
        setAudioSession('playback');
        return;
      }

      this._activeStream = stream;
      this._recordChunks = [];

      const mimeType = this._pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this._recordChunks.push(e.data);
      };

      recorder.onstop = () => {
        this._stopActiveStreamTracks(stream);
        setAudioSession('playback');
        if (this.mediaRecorder === recorder) {
          this.mediaRecorder = null;
        }
        if (this._recordChunks.length > 0) {
          if (this.recordedAudioUrl) {
            URL.revokeObjectURL(this.recordedAudioUrl);
          }
          const blob = new Blob(this._recordChunks, {
            type: recorder.mimeType || mimeType || 'audio/webm'
          });
          this.recordedAudioBlob = blob;
          this.recordedAudioUrl = URL.createObjectURL(blob);
          this.recordedAudioEl.src = this.recordedAudioUrl;
          this.lastAiEvaluation = null;
          this.lastAiError = '';
        }
        this.isRecordingAudio = false;
        this._emitUpdate();
      };

      recorder.onerror = () => {
        this._stopActiveStreamTracks(stream);
        setAudioSession('playback');
        if (this.mediaRecorder === recorder) {
          this.mediaRecorder = null;
        }
        this.isRecordingAudio = false;
        this.callbacks.onStatusMessage?.('Ses kaydı sırasında bir hata oluştu.', 'error');
        this._emitUpdate();
      };

      this.mediaRecorder = recorder;
      recorder.start();
      this.isRecordingAudio = true;
      this._emitUpdate();
    } catch (err) {
      if (stream) this._stopActiveStreamTracks(stream);
      setAudioSession('playback');
      this.isRecordingAudio = false;
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        this.callbacks.onStatusMessage?.(
          'Mikrofon izni reddedildi. Tarayıcı ayarlarından mikrofona izin verin.',
          'error'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        this.callbacks.onStatusMessage?.('Cihazda kullanılabilir bir mikrofon bulunamadı.', 'error');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        this.callbacks.onStatusMessage?.('Mikrofon başka bir uygulama tarafından kullanılıyor.', 'error');
      } else if (errName === 'SecurityError') {
        this.callbacks.onStatusMessage?.('Mikrofon erişimi için güvenli bağlantı (HTTPS) gerekiyor.', 'error');
      } else {
        this.callbacks.onStatusMessage?.('Mikrofon erişimi başlatılamadı.', 'error');
      }
      this._emitUpdate();
    }
  }

  stopVoiceRecording() {
    const recorder = this.mediaRecorder;
    const stream = this._activeStream;
    this.isRecordingAudio = false;

    if (recorder && recorder.state !== 'inactive') {
      try {
        // Önce recorder.stop() çağrılmalı ki son ses parçası kesilmeden ondataavailable ile gelsin;
        // stream track'leri onstop içinde (ve gerekirse güvenlik zamanlayıcısıyla) kapatılır.
        recorder.stop();
        if (stream) {
          setTimeout(() => this._stopActiveStreamTracks(stream), 800);
        }
        return;
      } catch {
        this.mediaRecorder = null;
      }
    }
    this._stopActiveStreamTracks(stream);
    setAudioSession('playback');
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

  // ==========================================================================
  // Pluggable AI / Fem-i Muhsin Evaluation Layer (Zero Embedded API Keys)
  // ==========================================================================
  getAiEndpoint() {
    const winEp =
      typeof window !== 'undefined' && typeof window.AI_QIRAAT_ENDPOINT === 'string'
        ? window.AI_QIRAAT_ENDPOINT.trim()
        : '';
    return (winEp || this.aiEndpoint || '').trim();
  }

  setAiEndpoint(url) {
    const clean = String(url || '').trim();
    this.aiEndpoint = clean;
    try {
      if (clean) localStorage.setItem('kuran_ai_qiraat_endpoint', clean);
      else localStorage.removeItem('kuran_ai_qiraat_endpoint');
    } catch {
      // ignore storage errors
    }
    this._emitUpdate();
  }

  clearAiEvaluation() {
    this.lastAiEvaluation = null;
    this.lastAiError = '';
    this._emitUpdate();
  }

  /**
   * Sends the recorded audio Blob + ayah metadata to an optional user-provided
   * Fem-i Muhsin backend endpoint (AI_QIRAAT_ENDPOINT). Zero API keys in client code.
   */
  async evaluateRecordingWithAI(customAyah = null) {
    const endpoint = this.getAiEndpoint();
    if (!endpoint) {
      this.lastAiError =
        'İsteğe bağlı Fem-i Muhsin analiz servisi (AI_QIRAAT_ENDPOINT) tanımlı değil. Mevcut ücretsiz yerel mod çalışmaya devam ediyor.';
      this.lastAiEvaluation = null;
      this._emitUpdate();
      return null;
    }

    if (!this.recordedAudioBlob || this.recordedAudioBlob.size === 0) {
      this.lastAiError = 'Analiz için önce "Kaydet" ile kendi sesinizi kaydedin.';
      this._emitUpdate();
      return null;
    }

    const activeTarget = customAyah || this.ayahs[this.flatWords[this.cursor]?.ayahIdx ?? this.rangeStartIdx];
    const form = new FormData();
    const ext = this.recordedAudioBlob.type.includes('mp4') ? 'm4a' : 'webm';
    form.append('audio', this.recordedAudioBlob, `qiraat.${ext}`);
    form.append('surah', String(activeTarget?.surahNumber || 1));
    form.append('ayah', String(activeTarget?.numberInSurah || 1));
    form.append('expectedArabic', String(activeTarget?.arabic || ''));
    form.append('strictness', this.strictness);
    form.append('paceMode', this.paceMode);

    this.isEvaluatingAi = true;
    this.lastAiError = '';
    this._emitUpdate();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body: form,
        signal: controller.signal
      });
      if (!res.ok) {
        throw new Error(`Sunucu yanıt hatası (HTTP ${res.status}).`);
      }
      const data = await res.json();
      const rawIssues = Array.isArray(data?.issues) ? data.issues : [];
      const normalized = {
        overallScore: typeof data?.overallScore === 'number' ? data.overallScore : null,
        summary: typeof data?.summary === 'string' ? data.summary : '',
        surah: data?.surah ?? activeTarget?.surahNumber ?? 1,
        ayah: data?.ayah ?? activeTarget?.numberInSurah ?? 1,
        issues: rawIssues.map((it) => ({
          word: String(it?.word || ''),
          type: String(it?.type || 'kelime').toLowerCase(),
          severity: String(it?.severity || 'warn'),
          startSec: Number.isFinite(Number(it?.startSec)) ? Number(it.startSec) : null,
          endSec: Number.isFinite(Number(it?.endSec)) ? Number(it.endSec) : null,
          suggestion: String(it?.suggestion || '')
        }))
      };
      this.lastAiEvaluation = normalized;
      this.lastAiError = '';
      return normalized;
    } catch (err) {
      this.lastAiEvaluation = null;
      this.lastAiError =
        err?.name === 'AbortError'
          ? 'Fem-i Muhsin analizi zaman aşımına uğradı (25 sn).'
          : err?.message || 'Analiz servisine bağlanılamadı (CORS veya ağ hatası).';
      return null;
    } finally {
      clearTimeout(timer);
      this.isEvaluatingAi = false;
      this._emitUpdate();
    }
  }

  _emitUpdate() {
    this.callbacks.onUpdate?.(this.getStats());
  }
}

export function setAudioSession(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    // desteklenmiyor
  }
}

setAudioSession('playback');
