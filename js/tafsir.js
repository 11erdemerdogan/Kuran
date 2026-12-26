/**
 * Kur'ân-ı Kerîm — Tefsir Modülü
 * İlk kaynak: Elmalılı M. Hamdi Yazır — Hak Dini Kur'an Dili (Azim Yayınları Sadeleştirmesi)
 * Sure bazlı çevrimiçi CDN/GitHub kaynağından anlık çekilir (sıfır repo boyutu, ücretsiz, önbellekli).
 */

export const TAFSIR_SOURCES = [
  {
    id: 'elmalili-azim',
    name: 'Elmalılı Hamdi Yazır (Azim Yayınları)',
    shortName: 'Elmalılı (Azim)',
    bookTitle: 'Hak Dini Kur\'an Dili — Sadeleştirilmiş',
    publisher: 'Azim Yayınları',
    urls: (surah) => [
      `https://cdn.jsdelivr.net/gh/kurancilar/json@main/tafseer/elmalili/${surah}.md`,
      `https://raw.githubusercontent.com/kurancilar/json/main/tafseer/elmalili/${surah}.md`
    ]
  }
];

const tafsirCache = new Map();

export function getTafsirSource(id = 'elmalili-azim') {
  return TAFSIR_SOURCES.find((t) => t.id === id) || TAFSIR_SOURCES[0];
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Pandoc/Markdown kaçışlarını temizler ve satır sonlarını akıcı paragraflara dönüştürür.
 */
function parseTafsirMarkdown(rawText) {
  const cleaned = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\\(['"<>[\]*_`-])/g, '$1')
    .replace(/^[ \t]*-{4,}[ \t]*$/gm, '')
    .trim();

  const rawBlocks = cleaned.split(/\n{2,}/);
  const paragraphs = [];

  for (let i = 0; i < rawBlocks.length; i++) {
    const joined = rawBlocks[i]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!joined) continue;
    // İlk blok genellikle "1-FATİHA:" gibi sure başlığıdır
    if (i === 0 && /^\d{1,3}\s*[-–.]\s*[A-ZÇĞİÖŞÜ\s']+[:]?$/u.test(joined)) {
      continue;
    }

    // Ayet / bölüm numarası ile başlayan paragrafları işaretle:
    // Ör: "1- ...", "9-Gerçeği...", "1-2-3- Allah'a...", "1 42- ..."
    // Not: "1. / 2. / 3." biçimindeki alt madde listelerini ayet başlığı sanma!
    const dashMatch = joined.match(/^(\d(?:\s*\d){0,2}(?:\s*[-–]\s*\d(?:\s*\d){0,2})*)\s*[-–]\s*(.+)$/u);
    if (dashMatch) {
      const nums = dashMatch[1]
        .split(/[-–]/)
        .map((part) => parseInt(part.replace(/\s+/g, ''), 10))
        .filter((n) => Number.isFinite(n) && n > 0 && n <= 286);
      const first = nums[0] || null;
      const last = nums[nums.length - 1] || first;
      const cleanBadge = nums.length > 1 ? `${first}–${last}` : String(first || '');
      if (first) {
        paragraphs.push({
          type: 'numbered',
          badge: cleanBadge,
          rangeStart: first,
          rangeEnd: last >= first ? last : first,
          text: dashMatch[2]
        });
        continue;
      }
    }

    if (joined.length < 95 && !/[.!?]$/.test(joined) && !joined.includes(',')) {
      paragraphs.push({ type: 'heading', text: joined });
    } else {
      paragraphs.push({ type: 'body', text: joined });
    }
  }

  return paragraphs;
}

/**
 * Verilen ayet numarasına (veya ayet aralığına) ait tefsir bölümünü döndürür.
 * Örn: Bakara 146 seçildiğinde bütün sureyi değil, yalnızca 146'nın bulunduğu bölümü gösterir.
 */
export function filterTafsirByAyahRange(paragraphs, startAyah, endAyah = startAyah) {
  const s = Math.max(1, Number(startAyah) || 1);
  const e = Math.max(s, Number(endAyah) || s);
  if (!Array.isArray(paragraphs) || !paragraphs.length) {
    return { paragraphs: [], matchedLabel: '' };
  }

  const sections = [];
  let current = { start: 1, end: 1, label: '', items: [], explicit: false };
  for (const p of paragraphs) {
    if (p.type === 'numbered' && p.rangeStart) {
      if (current.items.length) sections.push(current);
      current = {
        start: p.rangeStart,
        end: p.rangeEnd || p.rangeStart,
        label: p.badge,
        items: [p],
        explicit: true
      };
    } else {
      current.items.push(p);
    }
  }
  if (current.items.length) sections.push(current);

  const explicitSections = sections.filter((sec) => sec.explicit);
  if (!explicitSections.length) {
    return { paragraphs, matchedLabel: '' };
  }

  let matched = explicitSections.filter((sec) => sec.start <= e && sec.end >= s);
  if (!matched.length) {
    let fallback = null;
    for (const sec of explicitSections) {
      if (sec.start <= s) fallback = sec;
      else break;
    }
    if (!fallback) fallback = explicitSections[0];
    matched = [fallback];
  }

  const targetStart = matched[0].start;
  const targetEnd = matched[matched.length - 1].end;
  const collected = [];
  for (const sec of matched) {
    collected.push(...sec.items);
  }
  const label = targetStart === targetEnd ? `${targetStart}. Ayet` : `${targetStart}–${targetEnd}. Ayetler`;
  return { paragraphs: collected, matchedLabel: label };
}

export function filterTafsirByAyah(paragraphs, ayahNumber) {
  return filterTafsirByAyahRange(paragraphs, ayahNumber, ayahNumber);
}

export async function fetchSurahTafsir(surahNumber, tafsirId = 'elmalili-azim', signal) {
  const num = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const source = getTafsirSource(tafsirId);
  const key = `${source.id}_${num}`;
  if (tafsirCache.has(key)) {
    return tafsirCache.get(key);
  }

  let lastErr = null;
  for (const url of source.urls(num)) {
    try {
      const res = await fetch(url, { signal, mode: 'cors' });
      if (!res.ok) continue;
      const text = await res.text();
      if (text && text.trim().length > 40) {
        const parsed = {
          surahNumber: num,
          source,
          paragraphs: parseTafsirMarkdown(text)
        };
        tafsirCache.set(key, parsed);
        return parsed;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
    }
  }

  throw lastErr || new Error('Tefsir metni yüklenemedi.');
}

export function renderTafsirParagraphsHtml(paragraphs, searchQuery = '') {
  const q = String(searchQuery || '').trim().toLowerCase();
  const filtered = q
    ? paragraphs.filter((p) => p.text.toLowerCase().includes(q) || (p.badge && p.badge.includes(q)))
    : paragraphs;

  if (!filtered.length) {
    return `<p class="tafsir-empty">Bu sure tefsirinde "${escapeHtml(searchQuery)}" ile eşleşen bölüm bulunamadı.</p>`;
  }

  const highlight = (txt) => {
    const safe = escapeHtml(txt);
    if (!q) return safe;
    const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(`(${escQ})`, 'gi'), '<mark class="tafsir-mark">$1</mark>');
  };

  return filtered
    .map((p) => {
      if (p.type === 'heading') {
        return `<h3 class="tafsir-subheading">${highlight(p.text)}</h3>`;
      }
      if (p.type === 'numbered') {
        return `<p class="tafsir-para tafsir-para-numbered"><span class="tafsir-num-badge">${escapeHtml(p.badge)}</span> ${highlight(p.text)}</p>`;
      }
      return `<p class="tafsir-para">${highlight(p.text)}</p>`;
    })
    .join('');
}
