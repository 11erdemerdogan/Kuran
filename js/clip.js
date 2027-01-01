/**
 * Kur'ân-ı Kerîm — İstemci Tarafı Video Klip Oluşturucu (Sıfır Sunucu / Sıfır Repo Boyutu)
 *
 * Seçilen ayet aralığını seçili karinin sesiyle, Ok Takipli (kelime vurgulu + oklu) ve
 * isteğe bağlı Türkçe mealiyle tarayıcı içinde <canvas> + MediaRecorder kullanarak
 * video klip (MP4/WebM) olarak kaydeder ve indirir.
 */

import {
  SURAHS,
  RECITERS,
  getSurahMeta,
  getReciterById,
  getTranslationName,
  getAvailableTranslations,
  tokenizeArabicWords,
  computeArabicWordWeight,
  toArabicDigits
} from './data.js?v=20270101b';
import { fetchSurah, fetchMp3QuranSurahTimings } from './api.js?v=20270101b';
import { buildAudioCandidates } from './player.js?v=20270101b';

const THEMES = {
  krem: {
    bgTop: '#fbf6e9',
    bgBot: '#efe4c8',
    frame: '#b89448',
    header: '#1f5e43',
    arabic: '#1b1a17',
    activeBg: 'rgba(196, 146, 38, 0.28)',
    activeText: '#0f4c36',
    pointer: '#c92a2a',
    meal: '#3d372c',
    sub: '#756a54',
    barBg: 'rgba(0,0,0,0.08)',
    barFill: '#1f5e43'
  },
  sepia: {
    bgTop: '#f9f1df',
    bgBot: '#eadbc0',
    frame: '#9e7228',
    header: '#2f2318',
    arabic: '#1b140c',
    activeBg: 'rgba(158, 114, 40, 0.26)',
    activeText: '#3a2715',
    pointer: '#a63428',
    meal: '#4b3b2b',
    sub: '#7f6c56',
    barBg: 'rgba(47,35,24,0.10)',
    barFill: '#2f2318'
  },
  emerald: {
    bgTop: '#f6faf7',
    bgBot: '#dfece5',
    frame: '#a98133',
    header: '#0e3d2e',
    arabic: '#0b221a',
    activeBg: 'rgba(14, 61, 46, 0.16)',
    activeText: '#0a3326',
    pointer: '#b92b27',
    meal: '#2e473c',
    sub: '#5f786d',
    barBg: 'rgba(14,61,46,0.10)',
    barFill: '#0e3d2e'
  },
  pearl: {
    bgTop: '#f9fbfd',
    bgBot: '#e3ebf3',
    frame: '#b08b3e',
    header: '#17324d',
    arabic: '#0f1f30',
    activeBg: 'rgba(23, 50, 77, 0.14)',
    activeText: '#102438',
    pointer: '#b83227',
    meal: '#35495e',
    sub: '#64798e',
    barBg: 'rgba(23,50,77,0.10)',
    barFill: '#17324d'
  },
  bordo: {
    bgTop: '#fcf7f7',
    bgBot: '#eedfe1',
    frame: '#b88e3f',
    header: '#5c1d2e',
    arabic: '#231015',
    activeBg: 'rgba(92, 29, 46, 0.14)',
    activeText: '#4a1422',
    pointer: '#9e2a2b',
    meal: '#4d2f38',
    sub: '#82606a',
    barBg: 'rgba(92,29,46,0.10)',
    barFill: '#5c1d2e'
  },
  olive: {
    bgTop: '#f9faf4',
    bgBot: '#e4e8d8',
    frame: '#ae8a3d',
    header: '#3b4b2a',
    arabic: '#1b2214',
    activeBg: 'rgba(59, 75, 42, 0.16)',
    activeText: '#2c3a1f',
    pointer: '#b23a2c',
    meal: '#3f4a33',
    sub: '#6c7760',
    barBg: 'rgba(59,75,42,0.10)',
    barFill: '#3b4b2a'
  },
  sand: {
    bgTop: '#fcf6ec',
    bgBot: '#ebdcc5',
    frame: '#c49a45',
    header: '#7a3f28',
    arabic: '#261810',
    activeBg: 'rgba(122, 63, 40, 0.15)',
    activeText: '#5c2d1b',
    pointer: '#a33223',
    meal: '#4d372a',
    sub: '#826a59',
    barBg: 'rgba(122,63,40,0.10)',
    barFill: '#7a3f28'
  },
  sage: {
    bgTop: '#f7faf9',
    bgBot: '#dfe8e6',
    frame: '#b6924a',
    header: '#255459',
    arabic: '#122629',
    activeBg: 'rgba(37, 84, 89, 0.14)',
    activeText: '#1b4044',
    pointer: '#b83b2a',
    meal: '#324a4d',
    sub: '#62797c',
    barBg: 'rgba(37,84,89,0.10)',
    barFill: '#255459'
  },
  zumrut: {
    bgTop: '#0d2b22',
    bgBot: '#071913',
    frame: '#d4af5a',
    header: '#e6c87a',
    arabic: '#f9f5eb',
    activeBg: 'rgba(212, 175, 90, 0.30)',
    activeText: '#ffe599',
    pointer: '#f59e0b',
    meal: '#d7e5df',
    sub: '#8fb2a4',
    barBg: 'rgba(255,255,255,0.12)',
    barFill: '#d4af5a'
  },
  gece: {
    bgTop: '#14171f',
    bgBot: '#090b10',
    frame: '#c9a353',
    header: '#e2c275',
    arabic: '#f5f2ea',
    activeBg: 'rgba(201, 163, 83, 0.28)',
    activeText: '#ffd97d',
    pointer: '#ef4444',
    meal: '#cfd6e2',
    sub: '#8c96a8',
    barBg: 'rgba(255,255,255,0.12)',
    barFill: '#c9a353'
  },
  obsidian: {
    bgTop: '#221a14',
    bgBot: '#120d0a',
    frame: '#d9a84e',
    header: '#f0cf88',
    arabic: '#f8efe0',
    activeBg: 'rgba(217, 168, 78, 0.28)',
    activeText: '#ffe3a3',
    pointer: '#f07962',
    meal: '#dfd0ba',
    sub: '#a38f75',
    barBg: 'rgba(255,245,225,0.12)',
    barFill: '#d9a84e'
  },
  midnight: {
    bgTop: '#152236',
    bgBot: '#0a1019',
    frame: '#d6b267',
    header: '#ecd08d',
    arabic: '#f2f6fb',
    activeBg: 'rgba(214, 178, 103, 0.28)',
    activeText: '#ffe49e',
    pointer: '#f07668',
    meal: '#d0dced',
    sub: '#8da1bd',
    barBg: 'rgba(255,255,255,0.12)',
    barFill: '#d6b267'
  },
  plum: {
    bgTop: '#23182b',
    bgBot: '#120d16',
    frame: '#d8b46c',
    header: '#eed292',
    arabic: '#f5eef9',
    activeBg: 'rgba(216, 180, 108, 0.28)',
    activeText: '#ffe5a3',
    pointer: '#ee7b86',
    meal: '#dfd3e6',
    sub: '#a493b0',
    barBg: 'rgba(255,255,255,0.12)',
    barFill: '#d8b46c'
  },
  slate: {
    bgTop: '#f1f4f7',
    bgBot: '#e3e9ef',
    frame: '#5b7288',
    header: '#2c4156',
    arabic: '#172330',
    activeBg: 'rgba(59, 89, 118, 0.14)',
    activeText: '#1a3652',
    pointer: '#b94a3e',
    meal: '#314252',
    sub: '#647688',
    barBg: 'rgba(23,35,48,0.12)',
    barFill: '#3b5976'
  },
  terracotta: {
    bgTop: '#faf1e8',
    bgBot: '#f0dfd0',
    frame: '#b8764c',
    header: '#7e3f22',
    arabic: '#2b1810',
    activeBg: 'rgba(184, 118, 76, 0.18)',
    activeText: '#6f3318',
    pointer: '#a33224',
    meal: '#4a2e20',
    sub: '#805c49',
    barBg: 'rgba(43,24,16,0.12)',
    barFill: '#9e5330'
  },
  indigo: {
    bgTop: '#161b3a',
    bgBot: '#0c1026',
    frame: '#dfc07a',
    header: '#f3daa0',
    arabic: '#f1f3fc',
    activeBg: 'rgba(223, 192, 122, 0.25)',
    activeText: '#ffe7aa',
    pointer: '#f27874',
    meal: '#d0d7ee',
    sub: '#8d98bd',
    barBg: 'rgba(255,255,255,0.12)',
    barFill: '#dfc07a'
  }
};

const FORMATS = {
  '9:16': { w: 720, h: 1280, label: 'Dikey (Reels / Shorts)' },
  '1:1': { w: 720, h: 720, label: 'Kare (Instagram)' },
  '16:9': { w: 1280, h: 720, label: 'Yatay (YouTube)' }
};

function wrapLtrLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Arapça kelimeleri RTL satırlara böler ve her kelimenin (x, y, w, h) kutusunu döndürür.
 */
function layoutRtlWords(ctx, words, centerX, startY, maxWidth, lineHeight, spaceWidth) {
  const rows = [];
  let cur = [];
  let curW = 0;

  for (let i = 0; i < words.length; i++) {
    const w = ctx.measureText(words[i]).width;
    const addW = cur.length ? w + spaceWidth : w;
    if (cur.length && curW + addW > maxWidth) {
      rows.push({ items: cur, totalW: curW });
      cur = [{ idx: i, text: words[i], w }];
      curW = w;
    } else {
      cur.push({ idx: i, text: words[i], w });
      curW += addW;
    }
  }
  if (cur.length) rows.push({ items: cur, totalW: curW });

  const positioned = [];
  rows.forEach((row, rIdx) => {
    // RTL: ilk kelime satırın sağında başlar
    let rightEdge = centerX + row.totalW / 2;
    const y = startY + rIdx * lineHeight;
    for (const item of row.items) {
      const xLeft = rightEdge - item.w;
      positioned.push({
        idx: item.idx,
        text: item.text,
        xLeft,
        xCenter: xLeft + item.w / 2,
        y,
        w: item.w
      });
      rightEdge = xLeft - spaceWidth;
    }
  });

  return { positioned, totalHeight: rows.length * lineHeight };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function pickSupportedMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

function sliceAudioBuffer(audioCtx, fullBuf, startSec, endSec) {
  const sr = fullBuf.sampleRate;
  const safeStartSec = Math.max(0, Math.min(fullBuf.duration, startSec));
  const safeEndSec = Math.max(safeStartSec + 0.1, Math.min(fullBuf.duration, endSec));
  const startSample = Math.floor(safeStartSec * sr);
  const endSample = Math.min(fullBuf.length, Math.ceil(safeEndSec * sr));
  const frameCount = Math.max(1, endSample - startSample);
  const out = audioCtx.createBuffer(fullBuf.numberOfChannels, frameCount, sr);
  for (let ch = 0; ch < fullBuf.numberOfChannels; ch++) {
    const src = fullBuf.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(startSample, startSample + frameCount));
  }
  return out;
}

async function fetchAyahAudioBuffer(audioCtx, reciter, ayah, surahBufferCache, onProgress) {
  const surahNumber = ayah.surahNumber;
  const ayahInSurah = ayah.ayahInSurah ?? ayah.numberInSurah;
  const normalizedItem = {
    surahNumber,
    ayahInSurah,
    globalNumber: ayah.globalNumber ?? ayah.number
  };
  const candidates = buildAudioCandidates(reciter, normalizedItem);
  let lastErr = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) continue;
      const arr = await res.arrayBuffer();
      const buf = await audioCtx.decodeAudioData(arr);
      if (buf && buf.duration > 0.1) return buf;
    } catch (e) {
      lastErr = e;
    }
  }

  // Fallback for full-surah CORS-open reciters (e.g. Badr Al-Turki via MP3Quran)
  if (reciter?.surahMp3Base) {
    try {
      const cacheKey = `${reciter.id}:${surahNumber}`;
      let cached = surahBufferCache?.get(cacheKey);
      if (!cached) {
        if (onProgress) onProgress(`${reciter.name} sure sesi ve zamanlaması alınıyor...`);
        const timingData = await fetchMp3QuranSurahTimings(reciter, surahNumber);
        if (!timingData?.audioUrl || !timingData?.timingsByKey?.size) {
          throw new Error('Bu kari için ayet zamanlaması alınamadı.');
        }
        const res = await fetch(timingData.audioUrl, { mode: 'cors' });
        if (!res.ok) throw new Error(`Ses dosyası indirilemedi (HTTP ${res.status}).`);
        const arr = await res.arrayBuffer();
        const fullBuf = await audioCtx.decodeAudioData(arr);
        cached = { timingData, fullBuf };
        if (surahBufferCache) surahBufferCache.set(cacheKey, cached);
      }

      const entry = cached.timingData.timingsByKey.get(`${surahNumber}:${ayahInSurah}`);
      if (!entry) {
        throw new Error(`${surahNumber}:${ayahInSurah} ayeti için zaman damgası bulunamadı.`);
      }
      const startSec = Math.max(0, entry.timestampFrom / 1000);
      const endSec = Math.min(cached.fullBuf.duration, entry.timestampTo / 1000 + 0.08);
      return sliceAudioBuffer(audioCtx, cached.fullBuf, startSec, endSec);
    } catch (e) {
      lastErr = e;
    }
  }

  throw lastErr || new Error('Ayet sesi indirilemedi (CORS veya bağlantı hatası).');
}

export class ClipStudio {
  constructor({ getContext, onBeforeRecord, onToast }) {
    this.getContext = getContext;
    this.onBeforeRecord = onBeforeRecord;
    this.onToast = onToast;

    this.modal = document.getElementById('clipModal');
    this.closeBtn = document.getElementById('closeClipModalBtn');
    this.searchInput = document.getElementById('clipSurahSearchInput');
    this.searchApplyBtn = document.getElementById('clipSurahSearchApplyBtn');
    this.searchSuggestions = document.getElementById('clipSearchSuggestions');
    this.surahSel = document.getElementById('clipSurahSelect');
    this.startSel = document.getElementById('clipStartAyah');
    this.endSel = document.getElementById('clipEndAyah');
    this.formatSel = document.getElementById('clipFormat');
    this.themeSel = document.getElementById('clipTheme');
    this.layoutModeSel = document.getElementById('clipLayoutMode');
    this.okCheck = document.getElementById('clipShowOk');
    this.mealCheck = document.getElementById('clipShowMeal');
    this.reciterSel = document.getElementById('clipReciterSelect');
    this.mealSel = document.getElementById('clipMealSelect');
    this.reciterLabel = document.getElementById('clipReciterInfo');
    this.watermarkInput = document.getElementById('clipWatermarkInput');
    this.canvas = document.getElementById('clipPreviewCanvas');
    this.statusEl = document.getElementById('clipStatusText');
    this.progressWrap = document.getElementById('clipProgressWrap');
    this.progressFill = document.getElementById('clipProgressFill');
    this.recordBtn = document.getElementById('clipRecordBtn');
    this.cancelBtn = document.getElementById('clipCancelBtn');
    this.resultWrap = document.getElementById('clipResultWrap');
    this.resultVideo = document.getElementById('clipResultVideo');
    this.downloadLink = document.getElementById('clipDownloadLink');

    this.ayahs = [];
    this.isRecording = false;
    this.abortFlag = false;
    this.activeRecorder = null;
    this.activeAudioCtx = null;
    this.lastBlobUrl = null;

    this._populateSurahSelect();
    this._populateReciterSelect();
    this._bind();
  }

  _populateReciterSelect() {
    if (!this.reciterSel) return;
    this.reciterSel.innerHTML = RECITERS
      .map((r) => `<option value="${r.id}">${r.name}</option>`)
      .join('');
  }

  _getActiveReciterId() {
    return this.reciterSel?.value || this.getContext().reciterId || RECITERS[0]?.id;
  }

  _populateMealSelect(ctx = this.getContext()) {
    if (!this.mealSel) return;
    const meals = getAvailableTranslations(Boolean(ctx?.isTurkeyRestricted));
    const currentVal = this.mealSel.value;
    this.mealSel.innerHTML = meals
      .map((t) => `<option value="${t.id}">${t.name.replace(' (Varsayılan)', '')}</option>`)
      .join('');
    const desired = meals.some((m) => m.id === currentVal)
      ? currentVal
      : (meals.some((m) => m.id === ctx?.translationId) ? ctx.translationId : meals[0]?.id);
    if (desired) this.mealSel.value = desired;
  }

  _getActiveMealId(ctx = this.getContext()) {
    const meals = getAvailableTranslations(Boolean(ctx?.isTurkeyRestricted));
    const sel = this.mealSel?.value;
    if (sel && meals.some((m) => m.id === sel)) return sel;
    if (ctx?.translationId && meals.some((m) => m.id === ctx.translationId)) return ctx.translationId;
    return meals[0]?.id || 'tr.diyanet';
  }

  _syncReciterLabel() {
    const ctx = this.getContext();
    const reciter = getReciterById(this._getActiveReciterId());
    const mealName = getTranslationName(this._getActiveMealId(ctx)).replace(' (Varsayılan)', '');
    if (this.reciterLabel) {
      this.reciterLabel.textContent = `Kari: ${reciter?.name || 'Seçili Kari'} · Meal: ${mealName}`;
    }
  }

  _drawWatermark(ctx, W, H, pad, th) {
    const custom = (this.watermarkInput?.value || '').trim();
    const text = custom || 'Ufuk · 11erdemerdogan.github.io/Kuran';
    const fontPx = Math.max(10, Math.round(Math.min(W, H) * 0.017));
    ctx.save();
    ctx.font = `600 ${fontPx}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = th.sub;
    ctx.globalAlpha = 0.72;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(text, W / 2, H - pad - 4);
    ctx.restore();
  }

  _normalizeTr(str) {
    return String(str || '')
      .toLocaleLowerCase('tr')
      .replace(/[âàá]/g, 'a')
      .replace(/[îìíı]/g, 'i')
      .replace(/[ûùúü]/g, 'u')
      .replace(/[ö]/g, 'o')
      .replace(/[ş]/g, 's')
      .replace(/[ğ]/g, 'g')
      .replace(/[ç]/g, 'c')
      .replace(/['’`-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  _findSurahByToken(token) {
    const clean = this._normalizeTr(token.replace(/\bsuresi\b/gi, '').replace(/\bayet(leri|i)?\b/gi, '').trim());
    if (!clean) return null;
    if (/^\d{1,3}$/.test(clean)) {
      return SURAHS.find((s) => s.number === Number(clean)) || null;
    }
    return (
      SURAHS.find((s) => this._normalizeTr(s.tr) === clean) ||
      SURAHS.find((s) => this._normalizeTr(s.tr).startsWith(clean)) ||
      SURAHS.find((s) => this._normalizeTr(s.tr).includes(clean) || this._normalizeTr(s.meaning).includes(clean)) ||
      null
    );
  }

  _parseQuickQuery(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    // 1) "2:255-257", "36 1-12", "18:10..15", "2/285-286", "36 1 12"
    const numRange = text.match(/^(\d{1,3})\s*[:/.\s]+\s*(\d{1,3})\s*(?:[-–—]|\.\.|\s+)\s*(\d{1,3})$/);
    if (numRange) {
      const surah = SURAHS.find((s) => s.number === Number(numRange[1]));
      if (surah) {
        const a1 = Math.max(1, Math.min(surah.ayahs, Number(numRange[2])));
        const a2 = Math.max(a1, Math.min(surah.ayahs, Number(numRange[3])));
        return { surah, startAyah: a1, endAyah: a2, hasAyah: true };
      }
    }

    // 2) "Yasin 1-12", "Bakara 255-257", "Kehf 10..20", "Al-i Imran 190 194"
    const textRange = text.match(/^(.+?)\s*[:/.\s]+\s*(\d{1,3})\s*(?:[-–—]|\.\.|\s+)\s*(\d{1,3})$/);
    if (textRange) {
      const surah = this._findSurahByToken(textRange[1]);
      if (surah) {
        const a1 = Math.max(1, Math.min(surah.ayahs, Number(textRange[2])));
        const a2 = Math.max(a1, Math.min(surah.ayahs, Number(textRange[3])));
        return { surah, startAyah: a1, endAyah: a2, hasAyah: true };
      }
    }

    // 3) "2:255", "36 58", "2/255"
    const numSingle = text.match(/^(\d{1,3})\s*[:/.\s]+\s*(\d{1,3})$/);
    if (numSingle) {
      const surah = SURAHS.find((s) => s.number === Number(numSingle[1]));
      if (surah) {
        const a = Math.max(1, Math.min(surah.ayahs, Number(numSingle[2])));
        return { surah, startAyah: a, endAyah: a, hasAyah: true };
      }
    }

    // 4) "Bakara 255", "Yasin 58", "Fatiha 5"
    const textSingle = text.match(/^(.+?)\s*[:/.\s]+\s*(\d{1,3})$/);
    if (textSingle) {
      const surah = this._findSurahByToken(textSingle[1]);
      if (surah) {
        const a = Math.max(1, Math.min(surah.ayahs, Number(textSingle[2])));
        return { surah, startAyah: a, endAyah: a, hasAyah: true };
      }
    }

    // 5) Yalnızca sure adı veya numarası
    const surahOnly = this._findSurahByToken(text);
    if (surahOnly) {
      return { surah: surahOnly, startAyah: 1, endAyah: null, hasAyah: false };
    }
    return null;
  }

  _renderSearchSuggestions() {
    if (!this.searchSuggestions || !this.searchInput) return;
    const raw = this.searchInput.value.trim();
    if (!raw) {
      this.searchSuggestions.innerHTML = '';
      this.searchSuggestions.classList.add('hidden');
      return;
    }

    const parsed = this._parseQuickQuery(raw);
    const items = [];

    if (parsed && parsed.hasAyah) {
      const rangeText =
        parsed.startAyah === parsed.endAyah
          ? `${parsed.startAyah}. Ayet`
          : `${parsed.startAyah}–${parsed.endAyah}. Ayetler (${parsed.endAyah - parsed.startAyah + 1} ayet)`;
      items.push(`
        <button type="button" class="clip-suggest-item is-range" data-clip-surah="${parsed.surah.number}" data-clip-start="${parsed.startAyah}" data-clip-end="${parsed.endAyah}">
          <strong>✓ ${parsed.surah.number}. ${parsed.surah.tr} · ${rangeText}</strong>
          <span>Seçmek için tıklayın veya Enter'a basın</span>
        </button>
      `);
    } else {
      const q = this._normalizeTr(raw);
      const matches = SURAHS.filter(
        (s) =>
          String(s.number) === q ||
          this._normalizeTr(s.tr).includes(q) ||
          this._normalizeTr(s.meaning).includes(q)
      ).slice(0, 6);

      matches.forEach((s) => {
        items.push(`
          <button type="button" class="clip-suggest-item" data-clip-surah="${s.number}" data-clip-start="1" data-clip-end="1">
            <strong>${s.number}. ${s.tr}</strong>
            <span>${s.ayahs} Ayet</span>
          </button>
        `);
      });
    }

    if (!items.length) {
      this.searchSuggestions.innerHTML = `<div class="clip-suggest-empty">Eşleşen sure bulunamadı. Örnek: Yasin 1-12 veya Bakara 255</div>`;
    } else {
      this.searchSuggestions.innerHTML = items.join('');
    }
    this.searchSuggestions.classList.remove('hidden');
  }

  async _applyQuickSelection(surahNumber, startAyah = 1, endAyah = null) {
    if (!surahNumber) return;
    const meta = getSurahMeta(surahNumber);
    const sAyah = Math.max(1, Math.min(meta.ayahs, Number(startAyah) || 1));
    const eAyah = endAyah ? Math.max(sAyah, Math.min(meta.ayahs, Number(endAyah))) : sAyah;

    if (this.searchSuggestions) this.searchSuggestions.classList.add('hidden');
    if (this.surahSel) this.surahSel.value = String(surahNumber);

    const alreadyLoaded = this.ayahs.length > 0 && Number(this.ayahs[0]?.surahNumber) === Number(surahNumber);
    if (alreadyLoaded) {
      this._populateAyahSelects(sAyah, eAyah);
      const count = eAyah - sAyah + 1;
      if (this.statusEl) {
        this.statusEl.textContent = `${meta.tr} ${sAyah === eAyah ? `${sAyah}. ayet` : `${sAyah}–${eAyah}. ayetler (${count} ayet)`} seçildi.`;
      }
      this.renderPreviewFrame();
    } else {
      await this._loadSurahForClip(surahNumber, sAyah, eAyah);
    }
  }

  _populateSurahSelect() {
    if (!this.surahSel) return;
    this.surahSel.innerHTML = SURAHS.map(
      (s) => `<option value="${s.number}">${s.number}. ${s.tr} (${s.ayahs} Ayet)</option>`
    ).join('');
  }

  _bind() {
    if (!this.modal) return;
    this.closeBtn?.addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal && !this.isRecording) this.close();
    });

    const runQuickApply = () => {
      const parsed = this._parseQuickQuery(this.searchInput?.value);
      if (parsed) {
        this._applyQuickSelection(parsed.surah.number, parsed.startAyah, parsed.endAyah || parsed.startAyah);
      } else if (this.searchInput?.value.trim()) {
        this.onToast?.('Sure bulunamadı. Örnek: Yasin 1-12 veya Bakara 255');
      }
    };

    this.searchInput?.addEventListener('input', () => this._renderSearchSuggestions());
    this.searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runQuickApply();
      } else if (e.key === 'Escape') {
        this.searchSuggestions?.classList.add('hidden');
      }
    });
    this.searchApplyBtn?.addEventListener('click', () => runQuickApply());
    this.searchSuggestions?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-clip-surah]');
      if (!btn) return;
      const sNum = Number(btn.dataset.clipSurah);
      const sAyah = Number(btn.dataset.clipStart) || 1;
      const eAyah = Number(btn.dataset.clipEnd) || sAyah;
      const meta = getSurahMeta(sNum);
      if (this.searchInput) {
        this.searchInput.value = sAyah === eAyah && eAyah === 1 && !btn.classList.contains('is-range')
          ? meta.tr
          : `${meta.tr} ${sAyah === eAyah ? sAyah : `${sAyah}-${eAyah}`}`;
      }
      this._applyQuickSelection(sNum, sAyah, eAyah);
    });

    this.surahSel?.addEventListener('change', () => {
      const sNum = Number(this.surahSel.value) || 1;
      this._loadSurahForClip(sNum, 1, 1);
    });

    const onOptChange = () => {
      const sIdx = Number(this.startSel.value) || 0;
      let eIdx = Number(this.endSel.value) || sIdx;
      if (eIdx < sIdx) {
        eIdx = sIdx;
        this.endSel.value = String(eIdx);
      }
      this._syncReciterLabel();
      const count = eIdx - sIdx + 1;
      if (!this.isRecording && this.statusEl) {
        this.statusEl.textContent = `${count} ayet seçili. Klibi oluşturmak için aşağıdaki düğmeye basın.`;
      }
      this.renderPreviewFrame();
    };

    this.mealSel?.addEventListener('change', () => {
      this._syncReciterLabel();
      const sNum = Number(this.surahSel?.value) || 1;
      const curStartAyah = this.ayahs?.[Number(this.startSel?.value) || 0]?.numberInSurah || 1;
      const curEndAyah = this.ayahs?.[Number(this.endSel?.value) || 0]?.numberInSurah || curStartAyah;
      this._loadSurahForClip(sNum, curStartAyah, curEndAyah);
    });

    [this.reciterSel, this.startSel, this.endSel, this.formatSel, this.themeSel, this.layoutModeSel, this.okCheck, this.mealCheck].forEach((el) => {
      el?.addEventListener('change', onOptChange);
    });
    this.watermarkInput?.addEventListener('input', () => this.renderPreviewFrame());

    this.recordBtn?.addEventListener('click', () => this.startExport());
    this.cancelBtn?.addEventListener('click', () => this.cancelExport());
  }

  async _loadSurahForClip(surahNumber, targetStartAyah = 1, targetEndAyah = null) {
    const ctx = this.getContext();
    const meta = getSurahMeta(surahNumber);
    const mealId = this._getActiveMealId(ctx);
    this.statusEl.textContent = `${meta.tr} Suresi ayetleri yükleniyor...`;
    try {
      const data = await fetchSurah(surahNumber, mealId);
      if (Number(this.surahSel?.value) !== Number(surahNumber)) return;
      this.ayahs = data.ayahs || [];
      const endTarget = targetEndAyah || targetStartAyah;
      this._populateAyahSelects(targetStartAyah, endTarget);
      const count = Math.max(1, Number(this.endSel.value) - Number(this.startSel.value) + 1);
      this.statusEl.textContent = `${meta.tr} Suresi (${count} ayet seçili · toplam ${this.ayahs.length} ayet) hazır.`;
      this.renderPreviewFrame();
    } catch {
      this.statusEl.textContent = 'Sure ayetleri yüklenirken hata oluştu; mevcut sayfa ayetleri gösteriliyor.';
    }
  }

  _populateAyahSelects(targetStartAyah = 1, targetEndAyah = null) {
    const optsHtml = this.ayahs
      .map((a, idx) => {
        const meta = getSurahMeta(a.surahNumber);
        return `<option value="${idx}">${meta.tr} ${a.numberInSurah}. Ayet</option>`;
      })
      .join('');
    this.startSel.innerHTML = optsHtml;
    this.endSel.innerHTML = optsHtml;

    const foundStart = this.ayahs.findIndex((a) => a.numberInSurah === Number(targetStartAyah));
    const sIdx = foundStart >= 0 ? foundStart : 0;
    const foundEnd = targetEndAyah
      ? this.ayahs.findIndex((a) => a.numberInSurah === Number(targetEndAyah))
      : sIdx;
    const eIdx = foundEnd >= sIdx ? foundEnd : sIdx;
    this.startSel.value = String(sIdx);
    this.endSel.value = String(eIdx);
  }

  open(initialIndex = 0) {
    const ctx = this.getContext();
    const list = ctx.ayahs || [];
    const targetAyahObj = list[Math.max(0, Math.min(list.length - 1, Number(initialIndex) || 0))];
    const surahNum = targetAyahObj?.surahNumber || 1;
    const ayahNum = targetAyahObj?.numberInSurah || 1;

    this.ayahs = list;
    if (this.reciterSel && ctx.reciterId) {
      this.reciterSel.value = ctx.reciterId;
    }
    this._populateMealSelect(ctx);
    this._syncReciterLabel();

    if (this.surahSel) this.surahSel.value = String(surahNum);
    if (list.length) {
      this._populateAyahSelects(ayahNum);
    }

    this.resultWrap?.classList.add('hidden');
    this.progressWrap?.classList.add('hidden');
    this.modal.classList.remove('hidden');
    if (list.length) this.renderPreviewFrame();

    // Tüm surenin ayetlerini (ör. Bakara 1-286) yükle ki sayfadaki 5 ayetle sınırlı kalmasın
    this._loadSurahForClip(surahNum, ayahNum);
  }

  close() {
    if (this.isRecording) {
      this.cancelExport();
    }
    this.modal?.classList.add('hidden');
  }

  _getSelectedAyahs() {
    const s = Math.max(0, Number(this.startSel?.value) || 0);
    const e = Math.max(s, Math.min(this.ayahs.length - 1, Number(this.endSel?.value) || s));
    return this.ayahs.slice(s, e + 1);
  }

  _drawFrame(ayah, activeWordIdx, overallProgress) {
    const fmt = FORMATS[this.formatSel?.value] || FORMATS['9:16'];
    const th = THEMES[this.themeSel?.value] || THEMES.krem;
    const showOk = Boolean(this.okCheck?.checked);
    const showMeal = Boolean(this.mealCheck?.checked);
    const ctxInfo = this.getContext();
    const mealName = getTranslationName(this._getActiveMealId(ctxInfo)).replace(' (Varsayılan)', '');
    const reciter = getReciterById(this._getActiveReciterId());

    const canvas = this.canvas;
    if (canvas.width !== fmt.w || canvas.height !== fmt.h) {
      canvas.width = fmt.w;
      canvas.height = fmt.h;
    }
    const ctx = canvas.getContext('2d');
    const W = fmt.w;
    const H = fmt.h;

    // Arka plan gradyanı
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, th.bgTop);
    grad.addColorStop(1, th.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Çift tezhip çerçevesi
    const pad = Math.round(Math.min(W, H) * 0.045);
    ctx.strokeStyle = th.frame;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 22);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    drawRoundedRect(ctx, pad + 10, pad + 10, W - (pad + 10) * 2, H - (pad + 10) * 2, 16);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const meta = getSurahMeta(ayah.surahNumber);

    // Üst başlık: Sure adı & Ayet numarası
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = th.header;
    const headerFontPx = Math.round(Math.min(W, H) * 0.036);
    ctx.font = `700 ${headerFontPx}px "Inter", system-ui, sans-serif`;
    ctx.fillText(
      `${meta.tr} Suresi · ${ayah.numberInSurah}. Ayet`,
      W / 2,
      pad + 46
    );

    ctx.fillStyle = th.sub;
    ctx.font = `500 ${Math.round(headerFontPx * 0.68)}px "Inter", system-ui, sans-serif`;
    ctx.fillText(reciter?.name || '', W / 2, pad + 46 + Math.round(headerFontPx * 1.15));

    // Arapça kelimeleri hazırla ve sığdır
    const words = tokenizeArabicWords(ayah.arabic);
    const wordsWithEnd = [...words, `﴿${toArabicDigits(ayah.numberInSurah)}﴾`];
    const maxArWidth = W - pad * 2 - 72;
    const arAreaTop = pad + 108;
    const arAreaHeight = showMeal ? H * 0.44 : H * 0.64;

    let arFontPx = Math.round(Math.min(W, H) * (H > W ? 0.068 : 0.064));
    let layout = null;
    while (arFontPx >= 14) {
      ctx.font = `600 ${arFontPx}px "Scheherazade New", "Amiri", serif`;
      const lh = Math.round(arFontPx * (arFontPx < 24 ? 2.02 : 2.18));
      const sp = Math.round(arFontPx * 0.34);
      layout = layoutRtlWords(ctx, wordsWithEnd, W / 2, arAreaTop, maxArWidth, lh, sp);
      if (layout.totalHeight <= arAreaHeight) break;
      arFontPx -= 2;
    }

    const arBlockOffsetY = Math.max(0, (arAreaHeight - layout.totalHeight) / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad + 10, arAreaTop - 24, W - (pad + 10) * 2, arAreaHeight + 48);
    ctx.clip();

    ctx.font = `600 ${arFontPx}px "Scheherazade New", "Amiri", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Kelimeleri çiz
    for (const item of layout.positioned) {
      const yPos = item.y + arBlockOffsetY + arFontPx * 0.72;
      const isCurrent = showOk && item.idx === activeWordIdx && item.idx < words.length;
      if (isCurrent) {
        // Hafif kelime vurgusu (harf ve harekeleri kapatmaz)
        ctx.fillStyle = th.activeBg;
        drawRoundedRect(ctx, item.xLeft - 6, yPos - arFontPx * 0.70, item.w + 12, arFontPx * 1.42, 8);
        ctx.fill();

        // Alt çizgi + Ok Takibi yukarı bakan üçgen ok (harekelerin TAM ALTINDA)
        const underlineY = yPos + arFontPx * 0.74;
        ctx.fillStyle = th.pointer;
        ctx.fillRect(item.xLeft - 3, underlineY, item.w + 6, Math.max(2, Math.round(arFontPx * 0.055)));

        const ax = item.xCenter;
        const arrowS = Math.max(5, Math.min(9, Math.round(arFontPx * 0.18)));
        const tipY = underlineY + Math.max(4, Math.round(arFontPx * 0.10));
        ctx.beginPath();
        ctx.moveTo(ax, tipY);
        ctx.lineTo(ax - arrowS, tipY + arrowS + 2);
        ctx.lineTo(ax + arrowS, tipY + arrowS + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = isCurrent ? th.activeText : th.arabic;
      ctx.fillText(item.text, item.xCenter, yPos);
    }
    ctx.restore();

    // Türkçe Meal (isteğe bağlı)
    if (showMeal && ayah.translation) {
      const mealTop = arAreaTop + arAreaHeight + 18;
      const maxMealW = W - pad * 2 - 76;
      const mealAvailH = H - pad - 82 - mealTop;

      // İnce ayırıcı çizgi
      ctx.strokeStyle = th.frame;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W * 0.25, mealTop - 9);
      ctx.lineTo(W * 0.75, mealTop - 9);
      ctx.stroke();
      ctx.globalAlpha = 1;

      let mealFontPx = Math.round(Math.min(W, H) * 0.031);
      let mealLines = [];
      while (mealFontPx >= 11) {
        ctx.font = `400 ${mealFontPx}px "Inter", system-ui, sans-serif`;
        mealLines = wrapLtrLines(ctx, `"${ayah.translation}"`, maxMealW);
        if (mealLines.length * mealFontPx * 1.42 <= mealAvailH - 22) break;
        mealFontPx -= 1;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(pad + 18, mealTop, W - (pad + 18) * 2, Math.max(24, mealAvailH));
      ctx.clip();

      ctx.fillStyle = th.meal;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const mealLH = Math.round(mealFontPx * 1.42);
      mealLines.forEach((ln, i) => {
        ctx.fillText(ln, W / 2, mealTop + 6 + i * mealLH);
      });

      ctx.fillStyle = th.sub;
      ctx.font = `600 ${Math.max(11, Math.round(mealFontPx * 0.74))}px "Inter", system-ui, sans-serif`;
      ctx.fillText(`— ${mealName}`, W / 2, Math.min(mealTop + mealAvailH - 18, mealTop + 12 + mealLines.length * mealLH));
      ctx.restore();
    }

    // Alt ilerleme çubuğu
    const barW = W - pad * 2 - 80;
    const barX = (W - barW) / 2;
    const barY = H - pad - 28;
    ctx.fillStyle = th.barBg;
    drawRoundedRect(ctx, barX, barY, barW, 6, 3);
    ctx.fill();
    ctx.fillStyle = th.barFill;
    drawRoundedRect(ctx, barX, barY, Math.max(6, barW * Math.max(0, Math.min(1, overallProgress))), 6, 3);
    ctx.fill();
    this._drawWatermark(ctx, W, H, pad, th);
  }

  /**
   * Tüm seçili ayetleri tek ekranda Mushaf akışıyla birlikte çizer;
   * Ok Takibi ilk ayetten son ayete kadar tüm kelimeler üzerinde kesintisiz akar.
   */
  _drawAllAyahsFrame(selectedAyahs, activeAyahIdx, activeWordIdx, overallProgress) {
    const fmt = FORMATS[this.formatSel?.value] || FORMATS['9:16'];
    const th = THEMES[this.themeSel?.value] || THEMES.krem;
    const showOk = Boolean(this.okCheck?.checked);
    const showMeal = Boolean(this.mealCheck?.checked);
    const ctxInfo = this.getContext();
    const mealName = getTranslationName(this._getActiveMealId(ctxInfo)).replace(' (Varsayılan)', '');
    const reciter = getReciterById(this._getActiveReciterId());

    const canvas = this.canvas;
    if (canvas.width !== fmt.w || canvas.height !== fmt.h) {
      canvas.width = fmt.w;
      canvas.height = fmt.h;
    }
    const ctx = canvas.getContext('2d');
    const W = fmt.w;
    const H = fmt.h;

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, th.bgTop);
    grad.addColorStop(1, th.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const pad = Math.round(Math.min(W, H) * 0.045);
    ctx.strokeStyle = th.frame;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 22);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    drawRoundedRect(ctx, pad + 10, pad + 10, W - (pad + 10) * 2, H - (pad + 10) * 2, 16);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const firstAyah = selectedAyahs[0];
    const lastAyah = selectedAyahs[selectedAyahs.length - 1];
    const activeAyah = selectedAyahs[Math.max(0, Math.min(selectedAyahs.length - 1, activeAyahIdx))] || firstAyah;
    const meta = getSurahMeta(firstAyah.surahNumber);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = th.header;
    const headerFontPx = Math.round(Math.min(W, H) * 0.035);
    ctx.font = `700 ${headerFontPx}px "Inter", system-ui, sans-serif`;
    const rangeTxt =
      selectedAyahs.length > 1
        ? `${meta.tr} Suresi · ${firstAyah.numberInSurah}–${lastAyah.numberInSurah}. Ayetler`
        : `${meta.tr} Suresi · ${firstAyah.numberInSurah}. Ayet`;
    ctx.fillText(rangeTxt, W / 2, pad + 44);

    ctx.fillStyle = th.sub;
    ctx.font = `500 ${Math.round(headerFontPx * 0.66)}px "Inter", system-ui, sans-serif`;
    ctx.fillText(reciter?.name || '', W / 2, pad + 44 + Math.round(headerFontPx * 1.12));

    // Tüm seçili ayetlerin kelimelerini + ayet sonu gül işaretlerini tek akışta topla
    const tokens = [];
    selectedAyahs.forEach((ay, aIdx) => {
      const ws = tokenizeArabicWords(ay.arabic);
      ws.forEach((w, wIdx) => {
        tokens.push({ text: w, ayahIdx: aIdx, wordIdx: wIdx, isEndMark: false });
      });
      tokens.push({
        text: `﴿${toArabicDigits(ay.numberInSurah)}﴾`,
        ayahIdx: aIdx,
        wordIdx: -1,
        isEndMark: true
      });
    });

    const maxArWidth = W - pad * 2 - 68;
    const arAreaTop = pad + 104;
    const arAreaHeight = showMeal ? H * 0.50 : H * 0.68;

    let arFontPx = Math.round(Math.min(W, H) * (H > W ? 0.060 : 0.056));
    let layout = null;
    while (arFontPx >= 14) {
      ctx.font = `600 ${arFontPx}px "Scheherazade New", "Amiri", serif`;
      const lh = Math.round(arFontPx * (arFontPx < 22 ? 1.96 : 2.10));
      const sp = Math.round(arFontPx * 0.32);
      layout = layoutRtlWords(
        ctx,
        tokens.map((t) => t.text),
        W / 2,
        arAreaTop,
        maxArWidth,
        lh,
        sp
      );
      if (layout.totalHeight <= arAreaHeight) break;
      arFontPx -= 2;
    }

    // Çok fazla ayet seçilip yine de yüksekliği aşarsa aktif kelimeyi dikeyde ortala (akıcı takip)
    let scrollOffsetY = Math.max(0, (arAreaHeight - layout.totalHeight) / 2);
    if (layout.totalHeight > arAreaHeight) {
      const activeTokIdx = tokens.findIndex((t) => t.ayahIdx === activeAyahIdx && t.wordIdx === activeWordIdx);
      const activePos = layout.positioned[Math.max(0, activeTokIdx)];
      if (activePos) {
        const relY = activePos.y - arAreaTop;
        const desired = arAreaHeight * 0.42 - relY;
        const minOff = arAreaHeight - layout.totalHeight - 16;
        scrollOffsetY = Math.max(minOff, Math.min(0, desired));
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad + 10, arAreaTop - 24, W - (pad + 10) * 2, arAreaHeight + 48);
    ctx.clip();

    ctx.font = `600 ${arFontPx}px "Scheherazade New", "Amiri", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const item of layout.positioned) {
      const tok = tokens[item.idx];
      const yPos = item.y + scrollOffsetY + arFontPx * 0.70;
      const isCurrentWord = showOk && !tok.isEndMark && tok.ayahIdx === activeAyahIdx && tok.wordIdx === activeWordIdx;
      const isCurrentAyah = tok.ayahIdx === activeAyahIdx;

      if (isCurrentWord) {
        ctx.fillStyle = th.activeBg;
        drawRoundedRect(ctx, item.xLeft - 5, yPos - arFontPx * 0.68, item.w + 10, arFontPx * 1.38, 8);
        ctx.fill();

        const underlineY = yPos + arFontPx * 0.72;
        ctx.fillStyle = th.pointer;
        ctx.fillRect(item.xLeft - 2, underlineY, item.w + 4, Math.max(2, Math.round(arFontPx * 0.055)));

        const ax = item.xCenter;
        const arrowS = Math.max(4, Math.min(8, Math.round(arFontPx * 0.18)));
        const tipY = underlineY + Math.max(4, Math.round(arFontPx * 0.09));
        ctx.beginPath();
        ctx.moveTo(ax, tipY);
        ctx.lineTo(ax - arrowS, tipY + arrowS + 2);
        ctx.lineTo(ax + arrowS, tipY + arrowS + 2);
        ctx.closePath();
        ctx.fill();
      }

      if (tok.isEndMark) {
        ctx.fillStyle = th.frame;
        ctx.globalAlpha = isCurrentAyah ? 1 : 0.72;
      } else if (isCurrentWord) {
        ctx.fillStyle = th.activeText;
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = th.arabic;
        ctx.globalAlpha = isCurrentAyah ? 1 : 0.76;
      }
      ctx.fillText(item.text, item.xCenter, yPos);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Alt Meal Alanı (okunan ayetin mealini net ve okunaklı gösterir)
    if (showMeal && activeAyah?.translation) {
      const mealTop = arAreaTop + arAreaHeight + 16;
      const maxMealW = W - pad * 2 - 76;
      const mealAvailH = H - pad - 80 - mealTop;

      ctx.strokeStyle = th.frame;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W * 0.25, mealTop - 8);
      ctx.lineTo(W * 0.75, mealTop - 8);
      ctx.stroke();
      ctx.globalAlpha = 1;

      const mealString =
        selectedAyahs.length > 1
          ? `(${activeAyah.numberInSurah}. Ayet) "${activeAyah.translation}"`
          : `"${activeAyah.translation}"`;

      let mealFontPx = Math.round(Math.min(W, H) * 0.029);
      let mealLines = [];
      while (mealFontPx >= 11) {
        ctx.font = `400 ${mealFontPx}px "Inter", system-ui, sans-serif`;
        mealLines = wrapLtrLines(ctx, mealString, maxMealW);
        if (mealLines.length * mealFontPx * 1.42 <= mealAvailH - 22) break;
        mealFontPx -= 1;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(pad + 18, mealTop, W - (pad + 18) * 2, Math.max(24, mealAvailH));
      ctx.clip();

      ctx.fillStyle = th.meal;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const mealLH = Math.round(mealFontPx * 1.42);
      mealLines.forEach((ln, i) => {
        ctx.fillText(ln, W / 2, mealTop + 6 + i * mealLH);
      });

      ctx.fillStyle = th.sub;
      ctx.font = `600 ${Math.max(11, Math.round(mealFontPx * 0.74))}px "Inter", system-ui, sans-serif`;
      ctx.fillText(`— ${mealName}`, W / 2, Math.min(mealTop + mealAvailH - 18, mealTop + 12 + mealLines.length * mealLH));
      ctx.restore();
    }

    // Alt ilerleme çubuğu
    const barW = W - pad * 2 - 80;
    const barX = (W - barW) / 2;
    const barY = H - pad - 28;
    ctx.fillStyle = th.barBg;
    drawRoundedRect(ctx, barX, barY, barW, 6, 3);
    ctx.fill();
    ctx.fillStyle = th.barFill;
    drawRoundedRect(ctx, barX, barY, Math.max(6, barW * Math.max(0, Math.min(1, overallProgress))), 6, 3);
    ctx.fill();
    this._drawWatermark(ctx, W, H, pad, th);
  }

  renderPreviewFrame() {
    const selected = this._getSelectedAyahs();
    if (!selected.length) return;
    if (this.layoutModeSel?.value === 'all') {
      this._drawAllAyahsFrame(selected, 0, 0, 0.35);
    } else {
      this._drawFrame(selected[0], 0, 0.35);
    }
  }

  cancelExport() {
    this.abortFlag = true;
    try {
      if (this.activeRecorder && this.activeRecorder.state !== 'inactive') {
        this.activeRecorder.stop();
      }
    } catch {
      // yok say
    }
    try {
      this.activeAudioCtx?.close();
    } catch {
      // yok say
    }
    this.activeAudioCtx = null;
    this.activeRecorder = null;
    this.isRecording = false;
    this.recordBtn.disabled = false;
    this.cancelBtn.classList.add('hidden');
    this.statusEl.textContent = 'Klip oluşturma iptal edildi.';
  }

  async startExport() {
    if (this.isRecording) return;
    const selected = this._getSelectedAyahs();
    if (!selected.length) return;

    const mimeType = pickSupportedMime();
    if (!mimeType || !this.canvas.captureStream) {
      this.statusEl.textContent = 'Tarayıcınız video klip kaydını (MediaRecorder) desteklemiyor.';
      return;
    }

    this.onBeforeRecord?.();
    this.isRecording = true;
    this.abortFlag = false;
    this.recordBtn.disabled = true;
    this.cancelBtn.classList.remove('hidden');
    this.resultWrap.classList.add('hidden');
    this.progressWrap.classList.remove('hidden');
    this.progressFill.style.width = '5%';

    const ctxInfo = this.getContext();
    const reciter = getReciterById(this._getActiveReciterId());

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    this.activeAudioCtx = audioCtx;

    try {
      this.statusEl.textContent = `Ses dosyaları indiriliyor (${selected.length} ayet)...`;
      const surahBufferCache = new Map();
      const segments = [];
      let totalDur = 0;

      for (let i = 0; i < selected.length; i++) {
        if (this.abortFlag) return;
        const ayah = selected[i];
        const buf = await fetchAyahAudioBuffer(audioCtx, reciter, ayah, surahBufferCache, (msg) => {
          this.statusEl.textContent = msg;
        });
        const words = tokenizeArabicWords(ayah.arabic);
        const weights = words.map((w, idx) => computeArabicWordWeight(w, idx === words.length - 1));
        const sumW = weights.reduce((a, b) => a + b, 0) || 1;
        let acc = 0;
        const thresholds = weights.map((w) => {
          acc += w;
          return acc / sumW;
        });
        segments.push({
          ayah,
          buf,
          startSec: totalDur,
          endSec: totalDur + buf.duration,
          thresholds
        });
        totalDur += buf.duration;
        this.progressFill.style.width = `${Math.round(((i + 1) / selected.length) * 20)}%`;
      }

      if (this.abortFlag) return;

      this.statusEl.textContent = `Video kaydediliyor (${Math.ceil(totalDur)} sn)...`;
      const dest = audioCtx.createMediaStreamDestination();
      const videoStream = this.canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...dest.stream.getAudioTracks()
      ]);

      const chunks = [];
      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 2_800_000
      });
      this.activeRecorder = recorder;

      const donePromise = new Promise((resolve) => {
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = () => resolve();
      });

      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      // Sürekli duyulmayan sessiz PCM taşıyıcısı: Chrome/Safari MediaRecorder'ın son ayetin
      // son hecelerini tamponda bırakıp kesmesini %100 engeller
      const keepAliveBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
      const keepAliveSrc = audioCtx.createBufferSource();
      keepAliveSrc.buffer = keepAliveBuf;
      keepAliveSrc.loop = true;
      const keepAliveGain = audioCtx.createGain();
      keepAliveGain.gain.value = 0.0001;
      keepAliveSrc.connect(keepAliveGain);
      keepAliveGain.connect(dest);
      keepAliveSrc.start();

      const isAllMode = this.layoutModeSel?.value === 'all';
      // İlk kareyi kayıttan hemen önce çiz ve MediaRecorder'ı seslerden ÖNCE başlat
      if (isAllMode) {
        this._drawAllAyahsFrame(selected, 0, 0, 0);
      } else {
        this._drawFrame(segments[0].ayah, 0, 0);
      }
      recorder.start(250);
      await new Promise((r) => setTimeout(r, 180));
      if (this.abortFlag) {
        try { keepAliveSrc.stop(); } catch { /* yok say */ }
        return;
      }

      const startAt = audioCtx.currentTime + 0.08;
      const sources = [];
      let lastSourceEndedAt = null;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const src = audioCtx.createBufferSource();
        src.buffer = seg.buf;
        src.connect(dest);
        if (i === segments.length - 1) {
          src.onended = () => {
            lastSourceEndedAt = audioCtx.currentTime;
          };
        }
        src.start(startAt + seg.startSec);
        sources.push(src);
      }

      // 30fps senkron çizim döngüsü + son ayetten sonra 1.35sn sessiz tampon boşaltma kuyruğu
      const tailSec = 1.35;
      const firstNum = selected[0].numberInSurah;
      const lastNum = selected[selected.length - 1].numberInSurah;
      await new Promise((resolve) => {
        let finished = false;
        const finishLoop = () => {
          if (finished) return;
          finished = true;
          clearInterval(timerId);
          resolve();
        };

        const tick = () => {
          if (finished) return;
          if (this.abortFlag) {
            finishLoop();
            return;
          }
          const nowCtx = audioCtx.currentTime;
          const elapsed = Math.max(0, nowCtx - startAt);
          const pct = Math.min(1, elapsed / Math.max(0.1, totalDur));
          let segIdx = segments.findIndex((s) => elapsed >= s.startSec && elapsed < s.endSec);
          if (segIdx < 0) segIdx = segments.length - 1;
          const seg = segments[segIdx];
          const localP = Math.max(
            0,
            Math.min(1, (elapsed - seg.startSec) / Math.max(0.05, seg.endSec - seg.startSec))
          );
          let wIdx = seg.thresholds.findIndex((th) => localP <= th);
          if (wIdx < 0) wIdx = Math.max(0, seg.thresholds.length - 1);

          if (isAllMode) {
            this._drawAllAyahsFrame(selected, segIdx, wIdx, pct);
          } else {
            this._drawFrame(seg.ayah, wIdx, pct);
          }
          const pctNum = Math.round(pct * 100);
          this.progressFill.style.width = `${Math.round(20 + pct * 80)}%`;
          this.statusEl.textContent =
            elapsed >= totalDur
              ? 'Son ses kareleri videoya işleniyor...'
              : `Kaydediliyor: Ayet ${seg.ayah.numberInSurah} (${firstNum}–${lastNum}) · %${pctNum} — Lütfen sekmede kalın`;

          const endedTailDone = lastSourceEndedAt !== null && nowCtx - lastSourceEndedAt >= tailSec;
          const hardDone = elapsed >= totalDur + tailSec + 1.2;
          if (endedTailDone || hardDone) {
            finishLoop();
          }
        };

        const timerId = setInterval(tick, 33);
        tick();
      });

      sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          // yok say
        }
      });

      if (recorder.state !== 'inactive') {
        try {
          recorder.requestData();
        } catch {
          // yok say
        }
        await new Promise((r) => setTimeout(r, 240));
        recorder.stop();
      }
      await donePromise;
      try {
        keepAliveSrc.stop();
      } catch {
        // yok say
      }

      if (this.abortFlag) return;

      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mimeType });
      if (this.lastBlobUrl) URL.revokeObjectURL(this.lastBlobUrl);
      this.lastBlobUrl = URL.createObjectURL(blob);

      const firstMeta = getSurahMeta(selected[0].surahNumber);
      const lastAyah = selected[selected.length - 1];
      const fileName = `kuran_${firstMeta.tr.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${selected[0].numberInSurah}${selected.length > 1 ? '-' + lastAyah.numberInSurah : ''}.${ext}`;

      this.resultVideo.src = this.lastBlobUrl;
      this.downloadLink.href = this.lastBlobUrl;
      this.downloadLink.download = fileName;
      this.resultWrap.classList.remove('hidden');
      this.statusEl.textContent = 'Klip hazır! Aşağıdan izleyebilir veya indirebilirsiniz.';
      this.downloadLink.click();
      this.onToast?.('Video klip oluşturuldu ve indirildi.');
    } catch (err) {
      if (!this.abortFlag) {
        this.statusEl.textContent = `Klip oluşturulamadı: ${err?.message || 'Bilinmeyen hata'}`;
      }
    } finally {
      try {
        await audioCtx.close();
      } catch {
        // yok say
      }
      this.activeAudioCtx = null;
      this.activeRecorder = null;
      this.isRecording = false;
      this.recordBtn.disabled = false;
      this.cancelBtn.classList.add('hidden');
    }
  }
}
