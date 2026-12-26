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
  { id: 'alim-hakim', label: 'عَلِيمٌ حَكِيمٌ', note: 'Sık karıştırılan ayet sonu (Alîm Hakîm / Hakîm Alîm).', match: 'عليم حكيم', refs: [{ surah: 2, ayah: 32, tr: 'Bakara 32' }, { surah: 4, ayah: 11, tr: 'Nisâ 11' }, { surah: 9, ayah: 15, tr: 'Tevbe 15' }, { surah: 24, ayah: 18, tr: 'Nûr 18' }] },
  { id: 'hakim-alim', label: 'حَكِيمٌ عَلِيمٌ', note: 'Dikkat: bazı yerlerde "عَلِيمٌ حَكِيمٌ", burada önce "حَكِيمٌ" gelir.', match: 'حكيم عليم', refs: [{ surah: 6, ayah: 18, tr: 'En‘âm 18' }, { surah: 6, ayah: 83, tr: 'En‘âm 83' }, { surah: 15, ayah: 25, tr: 'Hicr 25' }, { surah: 43, ayah: 84, tr: 'Zuhruf 84' }] },
  { id: 'semi-alim', label: 'سَمِيعٌ عَلِيمٌ', note: 'Sık karıştırılan ayet sonu (Semî‘ Alîm).', match: 'سميع عليم', refs: [{ surah: 2, ayah: 127, tr: 'Bakara 127' }, { surah: 2, ayah: 137, tr: 'Bakara 137' }, { surah: 3, ayah: 35, tr: 'Âl-i İmrân 35' }, { surah: 8, ayah: 61, tr: 'Enfâl 61' }] },
  { id: 'semi-basir', label: 'سَمِيعٌ بَصِيرٌ', note: 'Dikkat: "سَمِيعٌ عَلِيمٌ" ile karıştırılabilir.', match: 'سميع بصير', refs: [{ surah: 4, ayah: 58, tr: 'Nisâ 58' }, { surah: 17, ayah: 1, tr: 'İsrâ 1' }, { surah: 22, ayah: 75, tr: 'Hac 75' }, { surah: 40, ayah: 20, tr: 'Mü’min 20' }] },
  { id: 'gafur-rahim', label: 'غَفُورٌ رَحِيمٌ', note: 'Müteşâbih fâsıla (Gafûr Rahîm).', match: 'غفور رحيم', refs: [{ surah: 2, ayah: 173, tr: 'Bakara 173' }, { surah: 2, ayah: 199, tr: 'Bakara 199' }, { surah: 5, ayah: 3, tr: 'Mâide 3' }, { surah: 16, ayah: 115, tr: 'Nahl 115' }] },
  { id: 've-huve-gafur', label: 'وَهُوَ الْغَفُورُ الرَّحِيمُ', note: 'Başında "وَهُوَ" geçen müteşâbih kalıp.', match: 'وهو غفور رحيم', refs: [{ surah: 10, ayah: 107, tr: 'Yûnus 107' }, { surah: 12, ayah: 98, tr: 'Yûsuf 98' }, { surah: 28, ayah: 16, tr: 'Kasas 16' }, { surah: 46, ayah: 8, tr: 'Ahkâf 8' }] },
  { id: 'aziz-hakim', label: 'عَزِيزٌ حَكِيمٌ', note: 'Müteşâbih kapanış kalıbı (Azîz Hakîm).', match: 'عزيز حكيم', refs: [{ surah: 2, ayah: 209, tr: 'Bakara 209' }, { surah: 2, ayah: 220, tr: 'Bakara 220' }, { surah: 2, ayah: 228, tr: 'Bakara 228' }, { surah: 3, ayah: 6, tr: 'Âl-i İmrân 6' }] },
  { id: 'aziz-rahim', label: 'الْعَزِيزُ الرَّحِيمُ', note: 'Özellikle Şuarâ suresinde sık tekrarlanır.', match: 'عزيز رحيم', refs: [{ surah: 26, ayah: 9, tr: 'Şuarâ 9' }, { surah: 26, ayah: 68, tr: 'Şuarâ 68' }, { surah: 26, ayah: 104, tr: 'Şuarâ 104' }, { surah: 36, ayah: 5, tr: 'Yâsîn 5' }] },
  { id: 'aziz-alim', label: 'الْعَزِيزُ الْعَلِيمُ', note: 'Müteşâbih kapanış (Azîz Alîm).', match: 'عزيز عليم', refs: [{ surah: 6, ayah: 96, tr: 'En‘âm 96' }, { surah: 36, ayah: 38, tr: 'Yâsîn 38' }, { surah: 41, ayah: 12, tr: 'Fussilet 12' }] },
  { id: 'gafur-halim', label: 'غَفُورٌ حَلِيمٌ', note: 'Dikkat: "غَفُورٌ رَحِيمٌ" yerine burada "حَلِيمٌ" gelir.', match: 'غفور حليم', refs: [{ surah: 2, ayah: 225, tr: 'Bakara 225' }, { surah: 2, ayah: 235, tr: 'Bakara 235' }, { surah: 3, ayah: 155, tr: 'Âl-i İmrân 155' }] },
  { id: 'gafur-sekur', label: 'غَفُورٌ شَكُورٌ', note: 'Müteşâbih kapanış (Gafûr Şekûr).', match: 'غفور شكور', refs: [{ surah: 35, ayah: 30, tr: 'Fâtır 30' }, { surah: 35, ayah: 34, tr: 'Fâtır 34' }, { surah: 42, ayah: 23, tr: 'Şûrâ 23' }] },
  { id: 'alim-habir', label: 'عَلِيمٌ خَبِيرٌ', note: 'Sık karıştırılan kapanış (Alîm Habîr).', match: 'عليم خبير', refs: [{ surah: 4, ayah: 35, tr: 'Nisâ 35' }, { surah: 31, ayah: 34, tr: 'Lokmân 34' }, { surah: 49, ayah: 13, tr: 'Hucurât 13' }] },
  { id: 'basir-aliym', label: 'خَبِيرٌ بَصِيرٌ', note: 'Sık karıştırılan ayet sonu (Habîr Basîr).', match: 'خبير بصير', refs: [{ surah: 17, ayah: 30, tr: 'İsrâ 30' }, { surah: 35, ayah: 31, tr: 'Fâtır 31' }, { surah: 42, ayah: 27, tr: 'Şûrâ 27' }] },
  { id: 'kadir', label: 'عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ', note: 'Müteşâbih kapanış kalıbı.', match: 'علي كل شيء قدير', refs: [{ surah: 2, ayah: 20, tr: 'Bakara 20' }, { surah: 2, ayah: 106, tr: 'Bakara 106' }, { surah: 2, ayah: 148, tr: 'Bakara 148' }, { surah: 3, ayah: 29, tr: 'Âl-i İmrân 29' }] },
  { id: 'bikulli-sey', label: 'بِكُلِّ شَيْءٍ عَلِيمٌ', note: 'Müteşâbih kapanış (her şeyi bilen).', match: 'بكل شيء عليم', refs: [{ surah: 2, ayah: 29, tr: 'Bakara 29' }, { surah: 2, ayah: 231, tr: 'Bakara 231' }, { surah: 4, ayah: 32, tr: 'Nisâ 32' }, { surah: 6, ayah: 101, tr: 'En‘âm 101' }] },
  { id: 'la-ilahe', label: 'لَا إِلَٰهَ إِلَّا هُوَ', note: 'Tevhid vurgulu müteşâbih kalıp.', match: 'لا اله الا هو', refs: [{ surah: 2, ayah: 163, tr: 'Bakara 163' }, { surah: 2, ayah: 255, tr: 'Bakara 255' }, { surah: 3, ayah: 2, tr: 'Âl-i İmrân 2' }, { surah: 59, ayah: 22, tr: 'Haşr 22' }] },
  { id: 'bima-tamelun', label: 'بِمَا تَعْمَلُونَ', note: 'Dikkat: bazı ayetlerde "تعملون", bazılarında "يعملون" geçer.', match: 'بما تعملون', refs: [{ surah: 2, ayah: 74, tr: 'Bakara 74' }, { surah: 2, ayah: 149, tr: 'Bakara 149' }, { surah: 3, ayah: 153, tr: 'Âl-i İmrân 153' }, { surah: 57, ayah: 4, tr: 'Hadîd 4' }] },
  { id: 'bima-yamelun', label: 'بِمَا يَعْمَلُونَ', note: 'Dikkat: 3. şahıs "يَعْمَلُونَ" — benzer yerlerde "تَعْمَلُونَ" olabilir.', match: 'بما يعملون', refs: [{ surah: 2, ayah: 96, tr: 'Bakara 96' }, { surah: 2, ayah: 144, tr: 'Bakara 144' }, { surah: 8, ayah: 47, tr: 'Enfâl 47' }] },
  { id: 'sedidul-ikab', label: 'شَدِيدُ الْعِقَابِ', note: 'Azabı şiddetli vurgulu müteşâbih.', match: 'شديد عقاب', refs: [{ surah: 2, ayah: 196, tr: 'Bakara 196' }, { surah: 2, ayah: 211, tr: 'Bakara 211' }, { surah: 3, ayah: 11, tr: 'Âl-i İmrân 11' }, { surah: 8, ayah: 13, tr: 'Enfâl 13' }] },
  { id: 'seriul-hisab', label: 'سَرِيعُ الْحِسَابِ', note: 'Hesabı pek çabuk gören vurgulu müteşâbih.', match: 'سريع حساب', refs: [{ surah: 2, ayah: 202, tr: 'Bakara 202' }, { surah: 3, ayah: 19, tr: 'Âl-i İmrân 19' }, { surah: 3, ayah: 199, tr: 'Âl-i İmrân 199' }, { surah: 24, ayah: 39, tr: 'Nûr 39' }] },
  { id: 'la-yuhibbu-zalimin', label: 'لَا يُحِبُّ الظَّالِمِينَ', note: 'Dikkat: "الظَّالِمِينَ" / "الْكَافِرِينَ" / "الْمُسْرِفِينَ" ayrımları.', match: 'لا يحب ظالمين', refs: [{ surah: 3, ayah: 57, tr: 'Âl-i İmrân 57' }, { surah: 3, ayah: 140, tr: 'Âl-i İmrân 140' }, { surah: 42, ayah: 40, tr: 'Şûrâ 40' }] },
  { id: 'vasia-alim', label: 'وَاسِعٌ عَلِيمٌ', note: 'Lütfu geniş, her şeyi bilen kapanış.', match: 'واسع عليم', refs: [{ surah: 2, ayah: 115, tr: 'Bakara 115' }, { surah: 2, ayah: 247, tr: 'Bakara 247' }, { surah: 2, ayah: 261, tr: 'Bakara 261' }, { surah: 5, ayah: 54, tr: 'Mâide 54' }] },
  { id: 'halidune-fiha', label: 'خَالِدِينَ فِيهَا أَبَدًا', note: 'Cennet/ebedîlik ayetlerinde sık geçer.', match: 'خالدين فيها ابدا', refs: [{ surah: 4, ayah: 57, tr: 'Nisâ 57' }, { surah: 4, ayah: 122, tr: 'Nisâ 122' }, { surah: 9, ayah: 100, tr: 'Tevbe 100' }, { surah: 64, ayah: 9, tr: 'Teğâbün 9' }] },
  { id: 'fevzul-azim', label: 'الْفَوْزُ الْعَظِيمُ', note: 'Büyük kurtuluş vurgulu müteşâbih son.', match: 'فوز عظيم', refs: [{ surah: 4, ayah: 13, tr: 'Nisâ 13' }, { surah: 5, ayah: 119, tr: 'Mâide 119' }, { surah: 9, ayah: 72, tr: 'Tevbe 72' }, { surah: 57, ayah: 12, tr: 'Hadîd 12' }] },
  { id: 'ebda-yebda', label: 'تَجْرِي مِنْ تَحْتِهَا الْأَنْهَارُ', note: 'Altından ırmaklar akan cennet tasviri.', match: 'تجري من تحتها انهار', refs: [{ surah: 2, ayah: 25, tr: 'Bakara 25' }, { surah: 3, ayah: 15, tr: 'Âl-i İmrân 15' }, { surah: 4, ayah: 57, tr: 'Nisâ 57' }, { surah: 98, ayah: 8, tr: 'Beyyine 8' }] },
  { id: 'ya-eyyuha-amenu', label: 'يَا أَيُّهَا الَّذِينَ آمَنُوا', note: 'Medenî surelerde sık geçen hitap.', match: 'يا ايها الذين امنوا', refs: [{ surah: 2, ayah: 104, tr: 'Bakara 104' }, { surah: 2, ayah: 153, tr: 'Bakara 153' }, { surah: 3, ayah: 130, tr: 'Âl-i İmrân 130' }, { surah: 49, ayah: 1, tr: 'Hucurât 1' }] },
  { id: 'efela-takilun', label: 'أَفَلَا تَعْقِلُونَ', note: 'Dikkat: "تَعْقِلُونَ" / "تَتَفَكَّرُونَ" / "تَذَكَّرُونَ".', match: 'افلا تعقلون', refs: [{ surah: 2, ayah: 44, tr: 'Bakara 44' }, { surah: 2, ayah: 76, tr: 'Bakara 76' }, { surah: 3, ayah: 65, tr: 'Âl-i İmrân 65' }, { surah: 6, ayah: 32, tr: 'En‘âm 32' }] },
  { id: 'raufur-rahim', label: 'رَءُوفٌ رَحِيمٌ', note: 'Çok şefkatli ve merhametli kapanış.', match: 'رءوف رحيم', refs: [{ surah: 2, ayah: 143, tr: 'Bakara 143' }, { surah: 9, ayah: 117, tr: 'Tevbe 117' }, { surah: 16, ayah: 7, tr: 'Nahl 7' }, { surah: 57, ayah: 9, tr: 'Hadîd 9' }] },
  { id: 'tevvabur-rahim', label: 'تَوَّابٌ رَحِيمٌ', note: 'Tövbeleri kabul eden kapanış.', match: 'تواب رحيم', refs: [{ surah: 2, ayah: 37, tr: 'Bakara 37' }, { surah: 2, ayah: 54, tr: 'Bakara 54' }, { surah: 2, ayah: 128, tr: 'Bakara 128' }, { surah: 49, ayah: 12, tr: 'Hucurât 12' }] },
  { id: 'ganiyyun-hamid', label: 'غَنِيٌّ حَمِيدٌ', note: 'Müstağni ve övülmeye layık kapanış.', match: 'غني حميد', refs: [{ surah: 2, ayah: 267, tr: 'Bakara 267' }, { surah: 14, ayah: 8, tr: 'İbrâhîm 8' }, { surah: 31, ayah: 12, tr: 'Lokmân 12' }, { surah: 57, ayah: 24, tr: 'Hadîd 24' }] },
  { id: 'kavi-aziz', label: 'قَوِيٌّ عَزِيزٌ', note: 'Güçlü ve üstün kapanış.', match: 'قوي عزيز', refs: [{ surah: 11, ayah: 66, tr: 'Hûd 66' }, { surah: 22, ayah: 40, tr: 'Hac 40' }, { surah: 42, ayah: 19, tr: 'Şûrâ 19' }, { surah: 57, ayah: 25, tr: 'Hadîd 25' }] },
  { id: 'latiyf-habir', label: 'لَطِيفٌ خَبِيرٌ', note: 'Her şeye nüfuz eden, haberdar olan kapanış.', match: 'لطيف خبير', refs: [{ surah: 6, ayah: 103, tr: 'En‘âm 103' }, { surah: 22, ayah: 63, tr: 'Hac 63' }, { surah: 31, ayah: 16, tr: 'Lokmân 16' }, { surah: 67, ayah: 14, tr: 'Mülk 14' }] }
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

// ============================================================================
// 6. Klasik Hafızlık Ders Planı (Yeni + Dün + Eski — localStorage)
// ============================================================================
const PLAN_KEY = 'kuran_hafiz_plan_v1';

export function getLessonPlan() {
  const todayKey = getTodayKey();
  const plan = safeReadJson(PLAN_KEY, {
    enabled: false,
    pacePages: 1, // 0.5 (yarım sayfa) | 1 (tam sayfa)
    currentPage: 1,
    completedDays: 0,
    lastCompletedDate: ''
  });
  const curPage = Math.max(1, Math.min(604, Number(plan.currentPage) || 1));
  const pace = Number(plan.pacePages) === 0.5 ? 0.5 : 1;
  const doneToday = plan.lastCompletedDate === todayKey;

  return {
    ...plan,
    currentPage: curPage,
    pacePages: pace,
    doneToday,
    newLesson: { page: curPage, label: pace === 0.5 ? `Sayfa ${curPage} (Yarım)` : `Sayfa ${curPage}` },
    yesterdayLesson: curPage > 1 ? { page: curPage - 1, label: `Sayfa ${curPage - 1}` } : null,
    oldLesson: curPage > 3 ? { page: Math.max(1, curPage - 5), label: `Sayfa ${Math.max(1, curPage - 5)}–${curPage - 2}` } : null
  };
}

export function configureLessonPlan({ currentPage, pacePages, enabled = true } = {}) {
  const prev = getLessonPlan();
  const next = {
    enabled: Boolean(enabled),
    pacePages: Number(pacePages) === 0.5 ? 0.5 : 1,
    currentPage: Math.max(1, Math.min(604, Number(currentPage) || prev.currentPage || 1)),
    completedDays: prev.completedDays || 0,
    lastCompletedDate: prev.lastCompletedDate || ''
  };
  safeWriteJson(PLAN_KEY, next);
  return getLessonPlan();
}

export function completeTodayLesson() {
  const prev = getLessonPlan();
  const todayKey = getTodayKey();
  const nextPage = Math.min(604, prev.currentPage + 1);
  const next = {
    enabled: true,
    pacePages: prev.pacePages,
    currentPage: prev.doneToday ? prev.currentPage : nextPage,
    completedDays: prev.doneToday ? prev.completedDays : (prev.completedDays || 0) + 1,
    lastCompletedDate: todayKey
  };
  safeWriteJson(PLAN_KEY, next);
  return getLessonPlan();
}

// ============================================================================
// 7. İsteğe Bağlı Haftalık Hoca Paylaşım Raporu (Metin Özeti)
// ============================================================================
export function buildWeeklyReportText({ history, goal, plan, dueCount, currentAyahKey } = {}) {
  const now = Date.now();
  const weekAgo = now - 7 * DAY_MS;
  const sessions = Array.isArray(history?.sessions) ? history.sessions : [];
  const weekSessions = sessions.filter((s) => (s.date || s.timestamp || 0) >= weekAgo);
  const weakObj = history?.weakWords && typeof history.weakWords === 'object' ? history.weakWords : {};
  const topWeak = Object.entries(weakObj)
    .sort((a, b) => (b[1]?.count || b[1] || 0) - (a[1]?.count || a[1] || 0))
    .slice(0, 5)
    .map(([w, v]) => `${w} (${typeof v === 'object' ? v.count : v}x)`)
    .join(', ');

  const lines = [
    'Hafızlık Haftalık Çalışma Özeti',
    '──────────────────────────────',
    `Tarih: ${new Date().toLocaleDateString('tr-TR')}`,
    goal ? `Günlük Hedef: ${goal.completedToday}/${goal.dailyTarget} ayet · Seri: ${goal.streak} gün` : null,
    plan?.currentPage ? `Ders Planı: Yeni Ders Sayfa ${plan.currentPage}${plan.yesterdayLesson ? ` · Dün: Sayfa ${plan.yesterdayLesson.page}` : ''}` : null,
    `Son 7 Gün Oturum: ${weekSessions.length}`,
    `Bekleyen Tekrar: ${dueCount || 0} ayet`,
    currentAyahKey ? `Son Çalışılan Ayet: ${currentAyahKey}` : null,
    topWeak ? `En Çok Takılınan Kelimeler: ${topWeak}` : null,
    '',
    'Not: Kesin mahreç/hareke kontrolü için isterseniz ses kaydınızı indirip ekleyebilirsiniz.'
  ].filter(Boolean);

  return lines.join('\n');
}

