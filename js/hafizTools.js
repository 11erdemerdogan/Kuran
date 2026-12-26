/**
 * Hafızlık Yardımcı Araçları (Tamamen Ücretsiz · Sunucusuz · localStorage)
 * - Aralıklı Tekrar (SRS / Hamş-Ders): Zor (1g) / Orta (3g+) / Sağlam (7g+)
 * - Günlük Küçük Hedef & Seri Takibi (Streak)
 * - Uzun Ayetleri Parçalama (Waqf işaretlerine göre nefes parçaları)
 * - Müteşâbihât (Benzer Ayetler) İpucu Dizini
 * - Kademeli Ayet Bağlama (Zincir Usulü: 1 -> 2 -> 1+2 -> 3 -> 1+2+3)
 * - Silinerek Ezberleme (Kademeli Gizleme)
 */

const SRS_KEY = 'kuran_hafiz_srs_v1';
const GOAL_KEY = 'kuran_hafiz_goal_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export const FADE_STEPS = [
  { id: 'visible', label: '1/4 Tam Metin', short: '1/4 Tam' },
  { id: 'every-other', label: '2/4 Her 2. Kelime Gizli', short: '2/4 Yarı' },
  { id: 'first-word', label: '3/4 Sadece İlk Kelime', short: '3/4 İlk' },
  { id: 'all-hidden', label: '4/4 Tamamı Gizli', short: '4/4 Kapalı' }
];

function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // depolama kapalıysa yok say
  }
}

// ============================================================================
// 1. Aralıklı Tekrar (SRS / Spaced Repetition)
// ============================================================================
export function loadSrsStore() {
  const data = safeReadJson(SRS_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

export function getSrsEntry(ayahKey) {
  if (!ayahKey) return null;
  const store = loadSrsStore();
  return store[ayahKey] || null;
}

export function recordSrsRating(ayahKey, { surahNumber, ayahInSurah, page, surahName } = {}, rating = 'medium') {
  if (!ayahKey) return null;
  const store = loadSrsStore();
  const prev = store[ayahKey] || { intervalDays: 0, reps: 0, lapses: 0 };
  const now = Date.now();

  let intervalDays = 1;
  let reps = prev.reps || 0;
  let lapses = prev.lapses || 0;

  if (rating === 'hard') {
    intervalDays = 1;
    reps = 0;
    lapses += 1;
  } else if (rating === 'medium') {
    reps += 1;
    intervalDays = prev.intervalDays >= 3 ? Math.min(30, Math.round(prev.intervalDays * 1.8)) : 3;
  } else {
    // easy / sağlam
    reps += 1;
    intervalDays = prev.intervalDays >= 7 ? Math.min(60, Math.round(prev.intervalDays * 2.2)) : 7;
  }

  const entry = {
    key: ayahKey,
    surahNumber: Number(surahNumber) || 1,
    ayahInSurah: Number(ayahInSurah) || 1,
    page: Number(page) || 1,
    surahName: surahName || '',
    rating,
    intervalDays,
    reps,
    lapses,
    lastReviewedAt: now,
    dueAt: now + intervalDays * DAY_MS
  };

  store[ayahKey] = entry;
  safeWriteJson(SRS_KEY, store);
  return entry;
}

export function getDueSrsItems(now = Date.now()) {
  const store = loadSrsStore();
  return Object.values(store)
    .filter((item) => item && typeof item.dueAt === 'number' && item.dueAt <= now + 1000)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function getAllSrsItems() {
  const store = loadSrsStore();
  return Object.values(store)
    .filter((item) => item && item.key)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function clearSrsStore() {
  safeWriteJson(SRS_KEY, {});
}

// ============================================================================
// 2. Günlük Küçük Hedef & Seri Takibi (Streak)
// ============================================================================
export function getGoalState() {
  const todayKey = getTodayKey();
  const raw = safeReadJson(GOAL_KEY, null) || {
    dailyTarget: 5,
    streak: 0,
    lastGoalDate: '',
    todayDate: todayKey,
    completedKeys: []
  };

  if (raw.todayDate !== todayKey) {
    // Dün hedef tamamlandıysa seriyi koru, yoksa sıfırla
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestKey = getTodayKey(yest);
    const streak = raw.lastGoalDate === yestKey || raw.lastGoalDate === todayKey ? (raw.streak || 0) : 0;
    const next = {
      dailyTarget: Number(raw.dailyTarget) || 5,
      streak,
      lastGoalDate: raw.lastGoalDate || '',
      todayDate: todayKey,
      completedKeys: []
    };
    safeWriteJson(GOAL_KEY, next);
    return { ...next, completedToday: 0, pct: 0 };
  }

  const completedToday = Array.isArray(raw.completedKeys) ? raw.completedKeys.length : 0;
  const target = Math.max(1, Number(raw.dailyTarget) || 5);
  return {
    ...raw,
    dailyTarget: target,
    completedToday,
    pct: Math.min(100, Math.round((completedToday / target) * 100))
  };
}

export function setDailyTarget(n) {
  const target = Math.max(1, Math.min(100, Number(n) || 5));
  const cur = getGoalState();
  const next = {
    dailyTarget: target,
    streak: cur.streak || 0,
    lastGoalDate: cur.lastGoalDate || '',
    todayDate: cur.todayDate,
    completedKeys: Array.isArray(cur.completedKeys) ? cur.completedKeys : []
  };
  if (next.completedKeys.length >= target && next.lastGoalDate !== next.todayDate) {
    next.streak = (next.streak || 0) + 1;
    next.lastGoalDate = next.todayDate;
  }
  safeWriteJson(GOAL_KEY, next);
  return getGoalState();
}

export function recordGoalProgress(ayahKey) {
  if (!ayahKey) return getGoalState();
  const cur = getGoalState();
  const keys = Array.isArray(cur.completedKeys) ? [...cur.completedKeys] : [];
  if (!keys.includes(ayahKey)) {
    keys.push(ayahKey);
  }
  let streak = cur.streak || 0;
  let lastGoalDate = cur.lastGoalDate || '';
  if (keys.length >= cur.dailyTarget && lastGoalDate !== cur.todayDate) {
    streak += 1;
    lastGoalDate = cur.todayDate;
  }
  safeWriteJson(GOAL_KEY, {
    dailyTarget: cur.dailyTarget,
    streak,
    lastGoalDate,
    todayDate: cur.todayDate,
    completedKeys: keys
  });
  return getGoalState();
}

// ============================================================================
// 3. Uzun Ayetleri Parçalama (Waqf Chunking)
// ============================================================================
const WAQF_CHAR_RE = /[\u06D6-\u06DC]/;

export function splitAyahIntoChunks(words, minTotalWords = 18, maxChunkWords = 10) {
  const list = Array.isArray(words) ? words : [];
  if (list.length < minTotalWords) return [];

  const chunks = [];
  let start = 0;

  for (let i = 0; i < list.length; i++) {
    const w = String(list[i] || '');
    const count = i - start + 1;
    const isLast = i === list.length - 1;
    const hasWaqf = WAQF_CHAR_RE.test(w);

    if (isLast || (hasWaqf && count >= 4) || count >= maxChunkWords) {
      chunks.push({
        index: chunks.length,
        startWord: start,
        endWord: i,
        text: list.slice(start, i + 1).join(' '),
        label: `${chunks.length + 1}`
      });
      start = i + 1;
    }
  }

  return chunks.length >= 2 ? chunks : [];
}

// ============================================================================
// 4. Kademeli Ayet Bağlama (Zincir Usulü)
//    Örn: 0 -> 1 -> (0,1) -> 2 -> (0,1,2) -> ...
// ============================================================================
export function buildChainSequence(startIdx, endIdx) {
  const s = Math.max(0, Number(startIdx) || 0);
  const e = Math.max(s, Math.min(s + 5, Number(endIdx) || s)); // En fazla 6 ayetlik akıcı zincir
  const steps = [];

  for (let cur = s; cur <= e; cur++) {
    steps.push({ indices: [cur], label: `${cur - s + 1}. ayet (tek)` });
    if (cur > s) {
      const combined = [];
      for (let k = s; k <= cur; k++) combined.push(k);
      steps.push({ indices: combined, label: `Bağla: 1–${cur - s + 1}` });
    }
  }
  return steps;
}

// ============================================================================
// 5. Müteşâbihât (Benzer Ayetler) Küratörlü İpucu Dizini
// ============================================================================
function normSimpleArabic(str) {
  return String(str || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const MUTASHABIHAT_PATTERNS = [
  {
    id: 'alim-hakim',
    label: 'عَلِيمٌ حَكِيمٌ',
    note: 'Sık karıştırılan ayet sonu (Alîm Hakîm / Hakîm Alîm).',
    match: 'عليم حكيم',
    refs: [
      { surah: 2, ayah: 32, tr: 'Bakara 32' },
      { surah: 4, ayah: 11, tr: 'Nisâ 11' },
      { surah: 9, ayah: 15, tr: 'Tevbe 15' },
      { surah: 24, ayah: 18, tr: 'Nûr 18' }
    ]
  },
  {
    id: 'semi-alim',
    label: 'سَمِيعٌ عَلِيمٌ',
    note: 'Sık karıştırılan ayet sonu (Semî‘ Alîm).',
    match: 'سميع عليم',
    refs: [
      { surah: 2, ayah: 127, tr: 'Bakara 127' },
      { surah: 2, ayah: 137, tr: 'Bakara 137' },
      { surah: 3, ayah: 35, tr: 'Âl-i İmrân 35' },
      { surah: 8, ayah: 61, tr: 'Enfâl 61' }
    ]
  },
  {
    id: 'gafur-rahim',
    label: 'غَفُورٌ رَحِيمٌ',
    note: 'Müteşâbih fâsıla (Gafûr Rahîm).',
    match: 'غفور رحيم',
    refs: [
      { surah: 2, ayah: 173, tr: 'Bakara 173' },
      { surah: 2, ayah: 199, tr: 'Bakara 199' },
      { surah: 5, ayah: 3, tr: 'Mâide 3' },
      { surah: 16, ayah: 115, tr: 'Nahl 115' }
    ]
  },
  {
    id: 'kadir',
    label: 'عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
    note: 'Müteşâbih kapanış kalıbı.',
    match: 'علي كل شيء قدير',
    refs: [
      { surah: 2, ayah: 20, tr: 'Bakara 20' },
      { surah: 2, ayah: 106, tr: 'Bakara 106' },
      { surah: 2, ayah: 148, tr: 'Bakara 148' },
      { surah: 3, ayah: 29, tr: 'Âl-i İmrân 29' }
    ]
  },
  {
    id: 'la-ilahe',
    label: 'لَا إِلَٰهَ إِلَّا هُوَ',
    note: 'Tevhid vurgulu müteşâbih kalıp.',
    match: 'لا اله الا هو',
    refs: [
      { surah: 2, ayah: 163, tr: 'Bakara 163' },
      { surah: 2, ayah: 255, tr: 'Bakara 255' },
      { surah: 3, ayah: 2, tr: 'Âl-i İmrân 2' },
      { surah: 59, ayah: 22, tr: 'Haşr 22' }
    ]
  },
  {
    id: 'bima-tamelun',
    label: 'بِمَا تَعْمَلُونَ',
    note: 'Dikkat: bazı ayetlerde "تعملون", bazılarında "يعملون" geçer.',
    match: 'بما تعملون',
    refs: [
      { surah: 2, ayah: 74, tr: 'Bakara 74' },
      { surah: 2, ayah: 149, tr: 'Bakara 149' },
      { surah: 3, ayah: 153, tr: 'Âl-i İmrân 153' },
      { surah: 57, ayah: 4, tr: 'Hadîd 4' }
    ]
  },
  {
    id: 'bima-yamelun',
    label: 'بِمَا يَعْمَلُونَ',
    note: 'Dikkat: 3. şahıs "يَعْمَلُونَ" — benzer yerlerde "تَعْمَلُونَ" olabilir.',
    match: 'بما يعملون',
    refs: [
      { surah: 2, ayah: 96, tr: 'Bakara 96' },
      { surah: 2, ayah: 144, tr: 'Bakara 144' },
      { surah: 8, ayah: 47, tr: 'Enfâl 47' }
    ]
  },
  {
    id: 'aziz-hakim',
    label: 'عَزِيزٌ حَكِيمٌ',
    note: 'Müteşâbih kapanış kalıbı (Azîz Hakîm).',
    match: 'عزيز حكيم',
    refs: [
      { surah: 2, ayah: 209, tr: 'Bakara 209' },
      { surah: 2, ayah: 220, tr: 'Bakara 220' },
      { surah: 2, ayah: 228, tr: 'Bakara 228' },
      { surah: 3, ayah: 6, tr: 'Âl-i İmrân 6' }
    ]
  },
  {
    id: 'basir-aliym',
    label: 'خَبِيرٌ بَصِيرٌ',
    note: 'Sık karıştırılan ayet sonu (Habîr Basîr).',
    match: 'خبير بصير',
    refs: [
      { surah: 17, ayah: 30, tr: 'İsrâ 30' },
      { surah: 35, ayah: 31, tr: 'Fâtır 31' },
      { surah: 42, ayah: 27, tr: 'Şûrâ 27' }
    ]
  },
  {
    id: 'la-yarhamun',
    label: 'وَهُوَ الْغَفُورُ الرَّحِيمُ',
    note: 'Başında "وَهُوَ" geçen müteşâbih kalıp.',
    match: 'وهو الغفور الرحيم',
    refs: [
      { surah: 10, ayah: 107, tr: 'Yûnus 107' },
      { surah: 12, ayah: 98, tr: 'Yûsuf 98' },
      { surah: 28, ayah: 16, tr: 'Kasas 16' },
      { surah: 46, ayah: 8, tr: 'Ahkâf 8' }
    ]
  }
];

export function findMutashabihat(surah, ayah, rawArabic) {
  const norm = normSimpleArabic(rawArabic);
  if (!norm) return [];
  const results = [];
  for (const pat of MUTASHABIHAT_PATTERNS) {
    if (norm.includes(pat.match)) {
      const sisters = pat.refs.filter((r) => !(r.surah === Number(surah) && r.ayah === Number(ayah)));
      if (sisters.length) {
        results.push({ id: pat.id, label: pat.label, note: pat.note, sisters });
      }
    }
  }
  return results;
}
