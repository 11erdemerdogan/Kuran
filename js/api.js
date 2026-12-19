/**
 * AlQuran Cloud API client supporting both:
 * 1) Full Surah loading (/v1/surah/{1..114}/editions/...)
 * 2) Official 604-Page Medine Mushaf loading (/v1/page/{1..604}/{edition})
 * 3) Full-text Turkish meal search
 * Default Turkish translation: Prof. Dr. Suat Yıldırım (tr.yildirim)
 */

import { FALLBACK_FATIHA } from './data.js';

const API_BASE = 'https://api.alquran.cloud/v1';
const CACHE_PREFIX = 'kuran_cache_v2_';
const memoryCache = new Map();

function stripPrependedBismillah(arabicText, surahNumber, ayahInSurah) {
  if (surahNumber === 1 || surahNumber === 9 || ayahInSurah !== 1) {
    return arabicText;
  }
  const text = (arabicText || '').trim();
  const bismillahPatterns = [
    /^بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\s*/u,
    /^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/u,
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
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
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

/**
 * Fetch an entire Surah (Arabic Uthmani + Turkish Meal + Transliteration).
 */
export async function fetchSurah(surahNumber, translationId = 'tr.yildirim', signal) {
  const num = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const cacheKey = `surah_${num}_${translationId}`;
  if (memoryCache.has(cacheKey)) {
    return { ...memoryCache.get(cacheKey), fromCache: true };
  }

  const stored = readLocalCache(cacheKey);
  if (stored && Array.isArray(stored.ayahs) && stored.ayahs.length > 0) {
    memoryCache.set(cacheKey, stored);
    return { ...stored, fromCache: true };
  }

  let editionsData;
  try {
    editionsData = await fetchJson(
      `${API_BASE}/surah/${num}/editions/quran-uthmani,${encodeURIComponent(translationId)},tr.transliteration`,
      signal
    );
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    try {
      editionsData = await fetchJson(
        `${API_BASE}/surah/${num}/editions/quran-uthmani,${encodeURIComponent(translationId)}`,
        signal
      );
    } catch (err2) {
      if (err2.name === 'AbortError') throw err2;
      if (num === 1) {
        return { ...FALLBACK_FATIHA, offlineFallback: true };
      }
      throw err2;
    }
  }

  const arabicEd = editionsData[0];
  const mealEd = editionsData[1];
  const translitEd = editionsData[2] || null;

  const ayahs = arabicEd.ayahs.map((a, idx) => {
    const mealAyah = mealEd?.ayahs?.[idx];
    const translitAyah = translitEd?.ayahs?.[idx];
    const isSajda = Boolean(
      a.sajda && (a.sajda === true || a.sajda.recommended || a.sajda.obligatory)
    );

    return {
      number: a.number,
      surahNumber: num,
      numberInSurah: a.numberInSurah,
      page: a.page,
      juz: a.juz,
      sajda: isSajda,
      arabic: stripPrependedBismillah(a.text, num, a.numberInSurah),
      transliteration: translitAyah?.text || '',
      translation: mealAyah?.text || ''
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

/**
 * Fetch an official Medine Mushaf Page (1..604) with Arabic Uthmani,
 * Turkish Meal (Suat Yıldırım default), and Turkish Transliteration.
 */
export async function fetchMushafPage(pageNumber, translationId = 'tr.yildirim', signal) {
  const page = Math.max(1, Math.min(604, Number(pageNumber) || 1));
  const cacheKey = `page_${page}_${translationId}`;
  if (memoryCache.has(cacheKey)) {
    return { ...memoryCache.get(cacheKey), fromCache: true };
  }

  const stored = readLocalCache(cacheKey);
  if (stored && Array.isArray(stored.ayahs) && stored.ayahs.length > 0) {
    memoryCache.set(cacheKey, stored);
    return { ...stored, fromCache: true };
  }

  try {
    const [arabicPage, mealPage, translitPage] = await Promise.all([
      fetchJson(`${API_BASE}/page/${page}/quran-uthmani`, signal),
      fetchJson(`${API_BASE}/page/${page}/${encodeURIComponent(translationId)}`, signal),
      fetchJson(`${API_BASE}/page/${page}/tr.transliteration`, signal).catch(() => null)
    ]);

    const ayahs = arabicPage.ayahs.map((a, idx) => {
      const sNum = a.surah?.number || 1;
      const mealAyah = mealPage?.ayahs?.[idx];
      const translitAyah = translitPage?.ayahs?.[idx];
      const isSajda = Boolean(
        a.sajda && (a.sajda === true || a.sajda.recommended || a.sajda.obligatory)
      );

      return {
        number: a.number,
        surahNumber: sNum,
        numberInSurah: a.numberInSurah,
        page: a.page || page,
        juz: a.juz || 1,
        sajda: isSajda,
        arabic: stripPrependedBismillah(a.text, sNum, a.numberInSurah),
        transliteration: translitAyah?.text || '',
        translation: mealAyah?.text || ''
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
 * Search Turkish meal text across the entire Quran.
 */
export async function searchMealText(query, translationId = 'tr.yildirim', signal) {
  const clean = (query || '').trim();
  if (clean.length < 3) return [];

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
