/**
 * AlQuran Cloud API client supporting both:
 * 1) Full Surah loading (/v1/surah/{1..114}/editions/...)
 * 2) Official 604-Page Medine Mushaf loading (/v1/page/{1..604}/{edition})
 * 3) Full-text Turkish meal search
 * Default Turkish translation: Prof. Dr. Suat Yıldırım (tr.yildirim)
 */

import {
  FALLBACK_FATIHA,
  tokenizeArabicWords,
  computeArabicWordWeight,
  normalizeTurkishMushafArabic
} from './data.js?v=20261229n';

const API_BASE = 'https://api.alquran.cloud/v1';
const QURANCDN_AUDIO_API = 'https://api.qurancdn.com/api/qdc/audio/reciters';
const CACHE_PREFIX = 'kuran_cache_v4_';
const memoryCache = new Map();
const surahTimingCache = new Map();
const juzWeightCache = new Map();

export function isPageCached(pageNumber, translationId = 'tr.yildirim') {
  const page = Math.max(1, Math.min(604, Number(pageNumber) || 1));
  const cacheKey = `page_d1_${page}_${translationId}`;
  if (memoryCache.has(cacheKey)) return true;
  try {
    return Boolean(localStorage.getItem(CACHE_PREFIX + cacheKey));
  } catch {
    return false;
  }
}

function stripPrependedBismillah(arabicText, surahNumber, ayahInSurah) {
  const cleanText = String(arabicText || '').replace(/\uFEFF/g, '').trim();
  if (surahNumber === 1 || surahNumber === 9 || ayahInSurah !== 1) {
    return cleanText;
  }
  const text = cleanText;
  const bismillahPatterns = [
    /^بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\s*/u,
    /^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/u,
    /^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/u,
    /^بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيمِ\s*/u,
    /^بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ\s*/u,
    /^بسم الله الرحمن الرحيم\s*/u
  ];

  for (const regex of bismillahPatterns) {
    if (regex.test(text)) {
      const stripped = text.replace(regex, '').trim();
      if (stripped.length > 0) return stripped;
    }
  }

  const words = text.split(/\s+/);
  if (words.length > 4) {
    const firstFourPlain = words
      .slice(0, 4)
      .join(' ')
      .replace(/[\u034F\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/ٱ/g, 'ا');
    if (firstFourPlain === 'بسم الله الرحمن الرحيم') {
      return words.slice(4).join(' ').trim();
    }
  }

  return text;
}

function readLocalCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLocalCache(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX));
      for (let i = 0; i < Math.min(keys.length, 8); i++) {
        localStorage.removeItem(keys[i]);
      }
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
    } catch {
      // Ignore storage failures
    }
  }
}

async function fetchJson(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (payload.code !== 200 || !payload.data) {
    throw new Error('API beklenen veriyi döndürmedi');
  }
  return payload.data;
}

const diyanetSurahTextCache = new Map();

/**
 * Fetch authentic Turkish Diyanet İşleri Başkanlığı print orthography (text_unicode)
 * from alperenugus/Kuran (CC BY 4.0, jsDelivr CDN + GitHub raw fallback).
 * Includes full Turkish hareke, med (~), dagger alif, esre-i memdude, silent-letter circles,
 * and secâvend waqf marks across all 114 surahs / 6,236 ayahs.
 */
async function fetchDiyanetSurahTextMap(surahNumber, signal) {
  const sNum = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  if (diyanetSurahTextCache.has(sNum)) return diyanetSurahTextCache.get(sNum);

  const s3 = String(sNum).padStart(3, '0');
  const urls = [
    `https://cdn.jsdelivr.net/gh/alperenugus/Kuran@main/by_surah/${s3}.json`,
    `https://raw.githubusercontent.com/alperenugus/Kuran/main/by_surah/${s3}.json`
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) continue;
      const json = await res.json();
      const ayahs = Array.isArray(json?.ayahs) ? json.ayahs : [];
      if (!ayahs.length) continue;
      const map = new Map();
      for (const a of ayahs) {
        const txt = String(a.text_unicode || '').replace(/\uFEFF/g, '').trim();
        if (txt) map.set(Number(a.ayah), txt);
      }
      if (map.size > 0) {
        diyanetSurahTextCache.set(sNum, map);
        return map;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }
  return null;
}

/**
 * Fetch an entire Surah (Authentic Turkish/Diyanet Mushaf Arabic + Turkish Meal + Transliteration).
 */
export async function fetchSurah(surahNumber, translationId = 'tr.yildirim', signal) {
  const num = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const cacheKey = `surah_d1_${num}_${translationId}`;
  if (memoryCache.has(cacheKey)) {
    return { ...memoryCache.get(cacheKey), fromCache: true };
  }

  const stored = readLocalCache(cacheKey);
  if (stored && Array.isArray(stored.ayahs) && stored.ayahs.length > 0) {
    memoryCache.set(cacheKey, stored);
    return { ...stored, fromCache: true };
  }

  let editionsData;
  let aliUnalMap = null;
  let diyanetMap = null;
  const isAliUnal = translationId === 'en.aliunal';
  const diyanetPromise = fetchDiyanetSurahTextMap(num, signal).catch(() => null);

  try {
    if (isAliUnal) {
      const [edRes, unalRes, diyRes] = await Promise.all([
        fetchJson(`${API_BASE}/surah/${num}/editions/quran-simple,tr.transliteration`, signal).catch(() =>
          fetchJson(`${API_BASE}/surah/${num}/editions/quran-simple`, signal)
        ),
        fetchAliUnalChapter(num, signal),
        diyanetPromise
      ]);
      editionsData = edRes;
      aliUnalMap = unalRes;
      diyanetMap = diyRes;
    } else {
      const [edRes, diyRes] = await Promise.all([
        fetchJson(
          `${API_BASE}/surah/${num}/editions/quran-simple,${encodeURIComponent(translationId)},tr.transliteration`,
          signal
        ),
        diyanetPromise
      ]);
      editionsData = edRes;
      diyanetMap = diyRes;
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    try {
      const [edRes, diyRes] = await Promise.all([
        fetchJson(
          `${API_BASE}/surah/${num}/editions/quran-simple,${encodeURIComponent(isAliUnal ? 'tr.yildirim' : translationId)}`,
          signal
        ),
        diyanetPromise
      ]);
      editionsData = edRes;
      diyanetMap = diyRes;
    } catch (err2) {
      if (err2.name === 'AbortError') throw err2;
      if (num === 1) {
        return { ...FALLBACK_FATIHA, offlineFallback: true };
      }
      throw err2;
    }
  }

  const arabicEd = editionsData[0];
  const mealEd = isAliUnal ? null : editionsData[1];
  const translitEd = isAliUnal ? (editionsData[1] || null) : (editionsData[2] || null);

  const ayahs = arabicEd.ayahs.map((a, idx) => {
    const mealText = isAliUnal
      ? (aliUnalMap?.get(a.numberInSurah) || '')
      : (mealEd?.ayahs?.[idx]?.text || '');
    const translitAyah = translitEd?.ayahs?.[idx];
    const isSajda = Boolean(
      a.sajda && (a.sajda === true || a.sajda.recommended || a.sajda.obligatory)
    );
    const diyanetTxt = diyanetMap?.get(a.numberInSurah) || '';
    const stripped = stripPrependedBismillah(a.text, num, a.numberInSurah);

    return {
      number: a.number,
      surahNumber: num,
      numberInSurah: a.numberInSurah,
      page: a.page,
      juz: a.juz,
      hizbQuarter: a.hizbQuarter || null,
      sajda: isSajda,
      arabic: diyanetTxt || normalizeTurkishMushafArabic(stripped, num, a.numberInSurah),
      transliteration: translitAyah?.text || '',
      translation: mealText
    };
  });

  const result = {
    surahNumber: num,
    pageNumber: ayahs[0]?.page || 1,
    translationId,
    ayahs
  };

  memoryCache.set(cacheKey, result);
  writeLocalCache(cacheKey, result);
  return result;
}

const aliUnalChapterCache = new Map();
let aliUnalFullCache = null;

async function fetchAliUnalChapter(surahNumber, signal) {
  const sNum = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  if (aliUnalChapterCache.has(sNum)) return aliUnalChapterCache.get(sNum);

  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/eng-aliunal/${sNum}.min.json`,
    `https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/eng-aliunal/${sNum}.min.json`
  ];
  let data = null;
  for (const u of urls) {
    try {
      const res = await fetch(u, { signal });
      if (!res.ok) continue;
      data = await res.json();
      if (data?.chapter?.length) break;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }
  const map = new Map();
  (data?.chapter || []).forEach((v) => {
    map.set(Number(v.verse), String(v.text || '').trim());
  });
  if (map.size > 0) aliUnalChapterCache.set(sNum, map);
  return map;
}

const singleAyahMealCache = new Map();

export async function fetchSingleAyahTranslation(surahNumber, ayahInSurah, translationId = 'tr.yildirim', signal) {
  const sNum = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const aNum = Math.max(1, Number(ayahInSurah) || 1);
  const tid = String(translationId || 'tr.yildirim');
  const cacheKey = `${tid}:${sNum}:${aNum}`;
  if (singleAyahMealCache.has(cacheKey)) {
    return singleAyahMealCache.get(cacheKey);
  }

  if (tid === 'en.aliunal') {
    const chMap = await fetchAliUnalChapter(sNum, signal);
    const txt = chMap.get(aNum) || '';
    if (txt) singleAyahMealCache.set(cacheKey, txt);
    return txt;
  }

  const res = await fetch(`${API_BASE}/ayah/${sNum}:${aNum}/${encodeURIComponent(tid)}`, { signal });
  if (!res.ok) throw new Error(`Meal yüklenemedi (HTTP ${res.status})`);
  const json = await res.json();
  const txt = String(json?.data?.text || '').trim();
  if (txt) singleAyahMealCache.set(cacheKey, txt);
  return txt;
}

/**
 * Fetch an official 604-Page Mushaf Page (1..604) with clean Turkish Mushaf harakat,
 * Turkish/English Meal (Suat Yıldırım default, plus Diyanet, Elmalılı, Ali Ünal EN), and Transliteration.
 */
export async function fetchMushafPage(pageNumber, translationId = 'tr.yildirim', signal) {
  const page = Math.max(1, Math.min(604, Number(pageNumber) || 1));
  const cacheKey = `page_d1_${page}_${translationId}`;
  if (memoryCache.has(cacheKey)) {
    return { ...memoryCache.get(cacheKey), fromCache: true };
  }

  const stored = readLocalCache(cacheKey);
  if (stored && Array.isArray(stored.ayahs) && stored.ayahs.length > 0) {
    memoryCache.set(cacheKey, stored);
    return { ...stored, fromCache: true };
  }

  const isAliUnal = translationId === 'en.aliunal';

  try {
    const [arabicPage, mealPage, translitPage] = await Promise.all([
      fetchJson(`${API_BASE}/page/${page}/quran-simple`, signal),
      isAliUnal
        ? Promise.resolve(null)
        : fetchJson(`${API_BASE}/page/${page}/${encodeURIComponent(translationId)}`, signal),
      fetchJson(`${API_BASE}/page/${page}/tr.transliteration`, signal).catch(() => null)
    ]);

    const uniqueSurahs = [...new Set(arabicPage.ayahs.map((a) => a.surah?.number || 1))];
    const diyanetBySurah = new Map();
    const unalBySurah = new Map();
    const [diyMaps, unalMaps] = await Promise.all([
      Promise.all(uniqueSurahs.map((s) => fetchDiyanetSurahTextMap(s, signal).catch(() => null))),
      isAliUnal
        ? Promise.all(uniqueSurahs.map((s) => fetchAliUnalChapter(s, signal)))
        : Promise.resolve([])
    ]);
    uniqueSurahs.forEach((s, i) => {
      if (diyMaps[i]) diyanetBySurah.set(s, diyMaps[i]);
      if (isAliUnal) unalBySurah.set(s, unalMaps[i]);
    });

    const ayahs = arabicPage.ayahs.map((a, idx) => {
      const sNum = a.surah?.number || 1;
      const mealText = isAliUnal
        ? (unalBySurah.get(sNum)?.get(a.numberInSurah) || '')
        : (mealPage?.ayahs?.[idx]?.text || '');
      const translitAyah = translitPage?.ayahs?.[idx];
      const isSajda = Boolean(
        a.sajda && (a.sajda === true || a.sajda.recommended || a.sajda.obligatory)
      );
      const diyanetTxt = diyanetBySurah.get(sNum)?.get(a.numberInSurah) || '';
      const stripped = stripPrependedBismillah(a.text, sNum, a.numberInSurah);

      return {
        number: a.number,
        surahNumber: sNum,
        numberInSurah: a.numberInSurah,
        page: a.page || page,
        juz: a.juz || 1,
        hizbQuarter: a.hizbQuarter || null,
        sajda: isSajda,
        arabic: diyanetTxt || normalizeTurkishMushafArabic(stripped, sNum, a.numberInSurah),
        transliteration: translitAyah?.text || '',
        translation: mealText
      };
    });

    const result = {
      pageNumber: page,
      surahNumber: ayahs[0]?.surahNumber || 1,
      juz: ayahs[0]?.juz || 1,
      translationId,
      ayahs
    };

    memoryCache.set(cacheKey, result);
    writeLocalCache(cacheKey, result);
    return result;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    if (page === 1) {
      return { ...FALLBACK_FATIHA, juz: 1, offlineFallback: true };
    }
    throw err;
  }
}

/**
 * Search Turkish or English (Ali Ünal) meal text across the entire Quran.
 */
export async function searchMealText(query, translationId = 'tr.yildirim', signal) {
  const clean = (query || '').trim();
  if (clean.length < 3) return [];

  if (translationId === 'en.aliunal') {
    try {
      if (!aliUnalFullCache) {
        const res = await fetch(
          'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/eng-aliunal.min.json',
          { signal }
        );
        if (res.ok) {
          const json = await res.json();
          aliUnalFullCache = Array.isArray(json?.quran) ? json.quran : [];
        }
      }
      const needle = clean.toLowerCase();
      const out = [];
      for (const v of aliUnalFullCache || []) {
        if (String(v.text || '').toLowerCase().includes(needle)) {
          out.push({
            surahNumber: Number(v.chapter),
            surahNameAr: '',
            ayahInSurah: Number(v.verse),
            text: v.text
          });
          if (out.length >= 12) break;
        }
      }
      return out;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      return [];
    }
  }

  const url = `${API_BASE}/search/${encodeURIComponent(clean)}/all/${encodeURIComponent(translationId)}`;
  try {
    const data = await fetchJson(url, signal);
    const matches = Array.isArray(data.matches) ? data.matches : [];
    return matches.slice(0, 12).map((m) => ({
      surahNumber: m.surah?.number,
      surahNameAr: m.surah?.name || '',
      ayahInSurah: m.numberInSurah,
      text: m.text || ''
    }));
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return [];
  }
}

function isFiniteMs(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/**
 * Fetches full-surah gapless MP3 URL + real millisecond word-by-word timing segments
 * from QuranCDN (api.qurancdn.com) for reciters with a `cdnId`.
 * Returns null gracefully if unavailable so caller can fall back to per-ayah MP3s.
 */
export async function fetchQuranCdnSurahAudio(cdnReciterId, surahNumber, signal) {
  if (!cdnReciterId || !surahNumber) return null;
  const ch = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const cacheKey = `${cdnReciterId}:${ch}`;

  if (surahTimingCache.has(cacheKey)) {
    return surahTimingCache.get(cacheKey);
  }

  const url = `${QURANCDN_AUDIO_API}/${encodeURIComponent(cdnReciterId)}/audio_files?chapter=${ch}&segments=true`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const payload = await res.json();
    const file = payload?.audio_files?.[0];
    if (!file || !file.audio_url || !Array.isArray(file.verse_timings) || !file.verse_timings.length) {
      return null;
    }

    let audioUrl = String(file.audio_url).trim();
    if (audioUrl.startsWith('//')) audioUrl = `https:${audioUrl}`;
    if (!audioUrl.startsWith('https://')) return null;

    const rawList = file.verse_timings;
    const durationMs = isFiniteMs(file.duration) && file.duration > 0 ? file.duration : null;
    const timingsByKey = new Map();
    const ordered = [];

    for (let i = 0; i < rawList.length; i++) {
      const vt = rawList[i];
      if (!vt || !vt.verse_key || !isFiniteMs(vt.timestamp_from)) continue;

      const rawSegs = Array.isArray(vt.segments) ? vt.segments : [];
      const segments = [];
      let maxWordPos = 0;
      for (const seg of rawSegs) {
        if (
          Array.isArray(seg) &&
          Number.isInteger(seg[0]) &&
          seg[0] >= 1 &&
          seg[0] <= 200 &&
          isFiniteMs(seg[1]) &&
          isFiniteMs(seg[2]) &&
          seg[2] >= seg[1]
        ) {
          segments.push({ wordIndex: seg[0] - 1, from: seg[1], to: seg[2] });
          if (seg[0] > maxWordPos) maxWordPos = seg[0];
        }
      }
      segments.sort((a, b) => a.from - b.from);

      const entry = {
        verseKey: vt.verse_key,
        timestampFrom: vt.timestamp_from,
        timestampTo: isFiniteMs(vt.timestamp_to) ? vt.timestamp_to : null,
        segments,
        maxWordPos
      };
      ordered.push(entry);
    }

    // Repair missing or overlapping timestampTo values using next verse's timestampFrom
    for (let i = 0; i < ordered.length; i++) {
      const cur = ordered[i];
      const next = ordered[i + 1];
      let end = cur.timestampTo;
      if (next && (end === null || end > next.timestampFrom || end <= cur.timestampFrom)) {
        end = next.timestampFrom;
      }
      if (end === null || end <= cur.timestampFrom) {
        const lastSegEnd = cur.segments.length ? cur.segments[cur.segments.length - 1].to : null;
        end = lastSegEnd && lastSegEnd > cur.timestampFrom ? lastSegEnd : durationMs;
      }
      if (!end || end <= cur.timestampFrom) {
        end = cur.timestampFrom + 1000;
      }
      cur.timestampTo = end;
      timingsByKey.set(cur.verseKey, cur);
    }

    const result = {
      cdnReciterId,
      surahNumber: ch,
      audioUrl,
      durationMs: durationMs || ordered[ordered.length - 1]?.timestampTo || 0,
      timingsByKey
    };

    surahTimingCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Fetches exact phonetic recitation weights per Mushaf page for an entire Cüz (1..30)
 * from AlQuran Cloud (/v1/juz/{j}/quran-uthmani), cached permanently in localStorage.
 * Used to give Kurra Hafız Mehmet Çevik Hoca true spoken-density page boundaries!
 */
export async function fetchJuzPageWeights(juzNumber, signal) {
  const juz = Math.max(1, Math.min(30, Number(juzNumber) || 1));
  const cacheKey = `juz_weights_v1_${juz}`;

  if (juzWeightCache.has(juz)) {
    return juzWeightCache.get(juz);
  }

  const stored = readLocalCache(cacheKey);
  if (stored && typeof stored === 'object' && Object.keys(stored).length > 0) {
    juzWeightCache.set(juz, stored);
    return stored;
  }

  try {
    const data = await fetchJson(`${API_BASE}/juz/${juz}/quran-uthmani`, signal);
    const ayahs = Array.isArray(data?.ayahs) ? data.ayahs : [];
    if (!ayahs.length) return null;

    const weightsByPage = {};
    for (const a of ayahs) {
      const p = Number(a.page);
      if (!p) continue;
      const sNum = a.surah?.number || 1;
      const cleanArabic = stripPrependedBismillah(a.text, sNum, a.numberInSurah);
      const words = tokenizeArabicWords(cleanArabic);

      let w = 0;
      for (let i = 0; i < words.length; i++) {
        w += computeArabicWordWeight(words[i], i === words.length - 1);
      }

      // Account for Surah-opening Besmele & transition pause recited in continuous Hatim
      if (a.numberInSurah === 1 && sNum !== 1 && sNum !== 9) {
        w += 18;
      }
      // Account for Eûzü-Besmele at the very opening of Cüz 1 (Fâtiha)
      if (juz === 1 && sNum === 1 && a.numberInSurah === 1) {
        w += 16;
      }

      weightsByPage[p] = (weightsByPage[p] || 0) + Math.max(4, w);
    }

    juzWeightCache.set(juz, weightsByPage);
    writeLocalCache(cacheKey, weightsByPage);
    return weightsByPage;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return null;
  }
}

let mp3QuranReadsCache = null;
const mp3QuranTimingCache = new Map();
const surahAyahWeightCache = new Map();

function pad3Local(n) {
  return String(n).padStart(3, '0');
}

/**
 * Fetches official millisecond ayah timings from MP3Quran API v3
 * (`ayat_timing/reads` + `ayat_timing?surah={s}&read={id}`) for full-surah reciters
 * such as Badr Al-Turki (`server10.mp3quran.net/bader/Rewayat-Hafs-A-n-Assem`).
 */
export async function fetchMp3QuranSurahTimings(reciter, surahNumber, signal) {
  if (!reciter?.surahMp3Base || !surahNumber) return null;
  const ch = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const cacheKey = `${reciter.id}:${ch}`;
  if (mp3QuranTimingCache.has(cacheKey)) {
    return mp3QuranTimingCache.get(cacheKey);
  }

  try {
    let readId = reciter.mp3QuranReadId || null;
    let folderBase = String(reciter.surahMp3Base || '').replace(/\/+$/, '');

    if (!readId) {
      if (!mp3QuranReadsCache) {
        const readsRes = await fetch('https://www.mp3quran.net/api/v3/ayat_timing/reads', { signal });
        if (readsRes.ok) {
          const list = await readsRes.json();
          mp3QuranReadsCache = Array.isArray(list) ? list : [];
        } else {
          mp3QuranReadsCache = [];
        }
      }

      const baseNorm = folderBase.toLowerCase();
      const keyHint = (reciter.mp3QuranKey || '').toLowerCase();
      const matchedRead = mp3QuranReadsCache.find((r) => {
        const folder = String(r.folder_url || '').replace(/\/+$/, '').toLowerCase();
        const name = String(r.name || '').toLowerCase();
        if (folder && (folder === baseNorm || folder.includes(baseNorm.replace(/^https?:\/\//, '')))) return true;
        if (keyHint && (folder.includes(`/${keyHint}/`) || name.includes(keyHint))) return true;
        return false;
      });
      readId = matchedRead?.id || null;
      if (matchedRead?.folder_url) {
        folderBase = String(matchedRead.folder_url).replace(/\/+$/, '');
      }
    }

    if (!readId) {
      mp3QuranTimingCache.set(cacheKey, null);
      return null;
    }

    const timingUrl = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${ch}&read=${encodeURIComponent(readId)}`;
    const tRes = await fetch(timingUrl, { signal });
    if (!tRes.ok) {
      mp3QuranTimingCache.set(cacheKey, null);
      return null;
    }
    const rawItems = await tRes.json();
    if (!Array.isArray(rawItems) || !rawItems.length) {
      mp3QuranTimingCache.set(cacheKey, null);
      return null;
    }

    const timingsByKey = new Map();
    const ordered = [];
    for (const row of rawItems) {
      const ayahNum = Number(row.ayah);
      const startMs = Number(row.start_time);
      const endMs = Number(row.end_time);
      if (!Number.isInteger(ayahNum) || ayahNum < 1 || !Number.isFinite(startMs) || startMs < 0) continue;
      const entry = {
        verseKey: `${ch}:${ayahNum}`,
        timestampFrom: startMs,
        timestampTo: Number.isFinite(endMs) && endMs > startMs ? endMs : startMs + 2000,
        segments: [],
        maxWordPos: 0
      };
      ordered.push(entry);
    }

    if (!ordered.length) {
      mp3QuranTimingCache.set(cacheKey, null);
      return null;
    }

    ordered.sort((a, b) => a.timestampFrom - b.timestampFrom);
    for (let i = 0; i < ordered.length; i++) {
      const cur = ordered[i];
      const next = ordered[i + 1];
      if (next && (!cur.timestampTo || cur.timestampTo <= cur.timestampFrom)) {
        cur.timestampTo = Math.max(cur.timestampFrom + 120, next.timestampFrom);
      }
      timingsByKey.set(cur.verseKey, cur);
    }

    const result = {
      cdnReciterId: null,
      surahNumber: ch,
      audioUrl: `${folderBase}/${pad3Local(ch)}.mp3`,
      durationMs: ordered[ordered.length - 1]?.timestampTo || 0,
      timingsByKey
    };
    mp3QuranTimingCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Fetches exact phonetic recitation weights for every ayah (1..N) of a surah
 * so full-surah fallback seeking is accurate across the entire surah even in Mushaf page mode.
 */
export async function fetchSurahAyahWeights(surahNumber, signal) {
  const ch = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  if (surahAyahWeightCache.has(ch)) {
    return surahAyahWeightCache.get(ch);
  }
  const cacheKey = `surah_ayah_weights_v1_${ch}`;
  const stored = readLocalCache(cacheKey);
  if (Array.isArray(stored) && stored.length > 0) {
    surahAyahWeightCache.set(ch, stored);
    return stored;
  }
  try {
    const data = await fetchJson(`${API_BASE}/surah/${ch}/quran-uthmani`, signal);
    const ayahs = Array.isArray(data?.ayahs) ? data.ayahs : [];
    if (!ayahs.length) return null;
    const weights = ayahs.map((a) => {
      const clean = stripPrependedBismillah(a.text, ch, a.numberInSurah);
      const words = tokenizeArabicWords(clean);
      let w = 0;
      for (let i = 0; i < words.length; i++) {
        w += computeArabicWordWeight(words[i], i === words.length - 1);
      }
      return Math.max(4, Math.round(w * 10) / 10);
    });
    surahAyahWeightCache.set(ch, weights);
    writeLocalCache(cacheKey, weights);
    return weights;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return null;
  }
}

const hfWordTimingCache = new Map();
const HF_RECITATION_BASE = 'https://huggingface.co/datasets/zaibihsn/Quranic-Recitation-Data/resolve/main';

/**
 * Fetches real millisecond word-level timings & CORS-enabled Opus full-surah audio
 * from the Apache 2.0 Hugging Face Quranic-Recitation-Data dataset.
 */
function canPlayOpusOgg() {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return true;
  try {
    const ua = navigator.userAgent || '';
    const isIos = /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIos) return false;
    const a = document.createElement('audio');
    if (!a.canPlayType) return false;
    const res = a.canPlayType('audio/ogg; codecs="opus"');
    return res === 'probably';
  } catch {
    return false;
  }
}

export async function fetchHfSurahWordTimings(reciter, surahNumber, signal) {
  if (!reciter?.hfWordTimingFolder || !surahNumber) return null;
  const opusOk = canPlayOpusOgg();
  const useEveryAyahMp3 = Boolean(reciter.hfEveryAyahExact && reciter.everyAyah && !opusOk);
  if (!opusOk && !useEveryAyahMp3) return null;
  const ch = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const cacheKey = `${reciter.id}:${ch}:${useEveryAyahMp3 ? 'mp3' : 'opus'}`;
  if (hfWordTimingCache.has(cacheKey)) {
    return hfWordTimingCache.get(cacheKey);
  }

  const s3 = pad3Local(ch);
  const encFolder = encodeURIComponent(reciter.hfWordTimingFolder);
  const versesBase = `${HF_RECITATION_BASE}/${encFolder}/Verses/${s3}`;
  const versesJsonUrl = `${versesBase}/${s3}.json`;

  try {
    const res = await fetch(versesJsonUrl, { signal });
    if (!res.ok) {
      hfWordTimingCache.set(cacheKey, null);
      return null;
    }
    const data = await res.json();
    const verses = Array.isArray(data?.verses) ? data.verses : [];
    if (!verses.length) {
      hfWordTimingCache.set(cacheKey, null);
      return null;
    }

    const timingsByKey = new Map();
    const ordered = [];
    for (const v of verses) {
      const ayahNum = Number(v.verseId);
      const rawWords = Array.isArray(v.words) ? v.words : [];
      if (!Number.isInteger(ayahNum) || ayahNum < 1 || !rawWords.length) continue;

      const segments = [];
      let maxWordPos = 0;
      let minStart = Infinity;
      let maxEnd = 0;
      for (const w of rawWords) {
        const wPos = Number(w.wordIndex);
        const sMs = Number(w.startTime);
        const eMs = Number(w.endTime);
        if (!Number.isInteger(wPos) || wPos < 1 || !Number.isFinite(sMs) || !Number.isFinite(eMs)) continue;
        const safeStart = Math.max(0, sMs);
        const safeEnd = Math.max(safeStart + 20, eMs);
        segments.push({ wordIndex: wPos - 1, from: safeStart, to: safeEnd });
        if (wPos > maxWordPos) maxWordPos = wPos;
        if (safeStart < minStart) minStart = safeStart;
        if (safeEnd > maxEnd) maxEnd = safeEnd;
      }

      if (!segments.length || !Number.isFinite(minStart)) continue;
      segments.sort((a, b) => a.from - b.from);
      const a3 = pad3Local(ayahNum);
      const verseFile = v.audioFile || `${s3}${a3}.opus`;
      const verseDur = Number(v.duration_ms) || (maxEnd > 0 ? maxEnd : 1000);
      const verseAudioUrl = useEveryAyahMp3
        ? `https://everyayah.com/data/${reciter.everyAyah}/${s3}${a3}.mp3`
        : `${versesBase}/${verseFile}`;
      ordered.push({
        verseKey: `${ch}:${ayahNum}`,
        ayahNum,
        audioUrl: verseAudioUrl,
        timestampFrom: 0,
        timestampTo: Math.max(verseDur, maxEnd),
        segments,
        maxWordPos
      });
    }

    if (!ordered.length) {
      hfWordTimingCache.set(cacheKey, null);
      return null;
    }

    ordered.sort((a, b) => a.ayahNum - b.ayahNum);
    for (const cur of ordered) {
      timingsByKey.set(cur.verseKey, cur);
    }

    const result = {
      cdnReciterId: null,
      surahNumber: ch,
      audioUrl: null,
      durationMs: 0,
      timingsByKey,
      isHfWordSync: true,
      isPerVerseHf: true
    };
    hfWordTimingCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    hfWordTimingCache.set(cacheKey, null);
    return null;
  }
}

const COUNTRY_CACHE_KEY = 'kuran_country_code_v1';
const COUNTRY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function getCachedCountryCode() {
  try {
    const raw = sessionStorage.getItem(COUNTRY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.code !== 'string' || !parsed.ts) return null;
    if (Date.now() - parsed.ts > COUNTRY_CACHE_TTL_MS) return null;
    return parsed.code.toUpperCase();
  } catch {
    return null;
  }
}

/**
 * IP-based ISO 3166-1 alpha-2 country code detection (no API key, CORS-open).
 * Primary: api.country.is · Fallback: ipwho.is.
 * Cached in sessionStorage for 6 hours.
 */
export async function detectCountryCode() {
  const cached = getCachedCountryCode();
  if (cached) return cached;

  const endpoints = [
    { url: 'https://api.country.is/', field: 'country' },
    { url: 'https://ipwho.is/?fields=country_code', field: 'country_code' }
  ];

  for (const ep of endpoints) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3000);
    try {
      const res = await fetch(ep.url, { signal: ac.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const rawCode = String(data?.[ep.field] || '').trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(rawCode)) {
        try {
          sessionStorage.setItem(COUNTRY_CACHE_KEY, JSON.stringify({ code: rawCode, ts: Date.now() }));
        } catch {}
        return rawCode;
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

