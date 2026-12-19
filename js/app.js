/**
 * Kur'ân-ı Kerîm — Main Application Controller
 * - Authentic 604-page Medine Mushaf default view + customizable layouts
 * - Default Meal: Prof. Dr. Suat Yıldırım (tr.yildirim)
 * - Word-by-word RTL Ok Takibi (Mukabele pointer) synced with audio & manual clicks
 * - Kurra Hafız Mehmet Çevik Hoca (30 Cüz Hatim & local MP3 support) + 13 renowned reciters
 */

import {
  SURAHS,
  JUZ_LIST,
  TRANSLATIONS,
  RECITERS,
  MEHMET_CEVIK_ARCHIVE,
  normalizeTurkish,
  toArabicDigits,
  getSurahMeta,
  getReciterById,
  getTranslationName
} from './data.js';
import { fetchSurah, fetchMushafPage, searchMealText } from './api.js';
import { RecitationPlayer } from './player.js';

const PREFS_KEY = 'kuran_prefs_v2';

const DEFAULT_PREFS = {
  theme: 'light', // 'light' | 'sepia' | 'dark'
  viewMode: 'mushaf', // 'mushaf' | 'mushaf-meal' | 'ayah' | 'arabic-only'
  mushafAlign: 'justify', // 'justify' | 'right' | 'center'
  mushafLines: true,
  mushafLineHeight: 2.45,
  okTakibi: true,
  okColor: 'red', // 'red' | 'gold' | 'emerald'
  reciterId: 'alafasy',
  translationId: 'tr.yildirim', // Default: Suat Yıldırım
  showTranslation: true,
  showTransliteration: true,
  autoScroll: true,
  arabicSize: 34,
  mealSize: 16,
  bookmarks: [],
  lastRead: { page: 1, surah: 1, ayah: 1 }
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : []
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

function formatTime(sec) {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isPageBasedMode(mode) {
  return mode === 'mushaf' || mode === 'mushaf-meal';
}

// ============================================================================
// Application State & DOM References
// ============================================================================
const state = {
  prefs: loadPrefs(),
  currentPageNumber: 1,
  currentSurahNumber: 1,
  currentJuzNumber: 1,
  currentData: null, // { pageNumber?, surahNumber, juz?, ayahs: [...] }
  wordWeightsByAyah: [], // Cumulative word timing thresholds per ayah index
  okPosition: { ayahIdx: 0, wordIdx: 0 },
  activeSidebarTab: 'surahs',
  surahFilterQuery: '',
  selectedMushafAyah: null,
  hatimEmbedVisible: true,
  hatimActiveJuz: 1,
  fetchController: null,
  searchController: null,
  searchTimer: null,
  pendingAutoPlay: false
};

const dom = {
  html: document.documentElement,
  sidebar: document.getElementById('sidebar'),
  sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  readerMain: document.getElementById('readerMain'),
  readerContainer: document.getElementById('readerContainer'),

  // Sidebar
  sidebarTabs: document.querySelectorAll('.sidebar-tab'),
  sidebarFilterWrap: document.getElementById('sidebarFilterWrap'),
  surahFilterInput: document.getElementById('surahFilterInput'),
  sidebarList: document.getElementById('sidebarList'),
  bookmarkCountBadge: document.getElementById('bookmarkCountBadge'),
  lastReadBar: document.getElementById('lastReadBar'),
  lastReadBtn: document.getElementById('lastReadBtn'),
  lastReadVal: document.getElementById('lastReadVal'),

  // Topbar controls
  globalSearchWrap: document.getElementById('globalSearchWrap'),
  globalSearchInput: document.getElementById('globalSearchInput'),
  globalSearchDropdown: document.getElementById('globalSearchDropdown'),
  viewMushafBtn: document.getElementById('viewMushafBtn'),
  viewMushafMealBtn: document.getElementById('viewMushafMealBtn'),
  viewAyahBtn: document.getElementById('viewAyahBtn'),
  okTakibiToggleBtn: document.getElementById('okTakibiToggleBtn'),
  themeCycleBtn: document.getElementById('themeCycleBtn'),
  themeIconSun: document.querySelector('.theme-icon-sun'),
  themeIconMoon: document.querySelector('.theme-icon-moon'),
  settingsToggleBtn: document.getElementById('settingsToggleBtn'),

  // Hero
  surahMetaLine: document.getElementById('surahMetaLine'),
  surahArabicName: document.getElementById('surahArabicName'),
  surahTurkishName: document.getElementById('surahTurkishName'),
  surahMeaning: document.getElementById('surahMeaning'),
  heroPlaySurahBtn: document.getElementById('heroPlaySurahBtn'),
  heroPlaySurahLabel: document.getElementById('heroPlaySurahLabel'),
  heroReciterBtn: document.getElementById('heroReciterBtn'),
  heroReciterName: document.getElementById('heroReciterName'),
  heroLayoutBtn: document.getElementById('heroLayoutBtn'),

  // Mehmet Çevik Hoca Hatim Panel
  hatimPanel: document.getElementById('hatimPanel'),
  hatimPanelSub: document.getElementById('hatimPanelSub'),
  hatimJuzSelect: document.getElementById('hatimJuzSelect'),
  customMp3Input: document.getElementById('customMp3Input'),
  toggleHatimEmbedBtn: document.getElementById('toggleHatimEmbedBtn'),
  hatimEmbedWrap: document.getElementById('hatimEmbedWrap'),
  hatimEmbedContainer: document.getElementById('hatimEmbedContainer'),

  // Surface & Ok Pointer
  bismillahBanner: document.getElementById('bismillahBanner'),
  statusBanner: document.getElementById('statusBanner'),
  versesSurface: document.getElementById('versesSurface'),
  versesContent: document.getElementById('versesContent'),
  okPointer: document.getElementById('okPointer'),

  // Bottom Page / Surah Nav
  prevNavBtn: document.getElementById('prevNavBtn'),
  prevNavDir: document.getElementById('prevNavDir'),
  prevNavName: document.getElementById('prevNavName'),
  nextNavBtn: document.getElementById('nextNavBtn'),
  nextNavDir: document.getElementById('nextNavDir'),
  nextNavName: document.getElementById('nextNavName'),
  pageJumpBox: document.getElementById('pageJumpBox'),
  pageJumpInput: document.getElementById('pageJumpInput'),

  // Settings Drawer
  settingsDrawer: document.getElementById('settingsDrawer'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  layoutChips: document.querySelectorAll('.layout-chip'),
  alignChips: document.querySelectorAll('.align-chip'),
  okColorChips: document.querySelectorAll('.ok-color-chip'),
  themeChips: document.querySelectorAll('.theme-chip'),
  toggleOkTakibi: document.getElementById('toggleOkTakibi'),
  toggleMushafLines: document.getElementById('toggleMushafLines'),
  toggleTranslation: document.getElementById('toggleTranslation'),
  toggleTransliteration: document.getElementById('toggleTransliteration'),
  toggleAutoScroll: document.getElementById('toggleAutoScroll'),
  translationSelect: document.getElementById('translationSelect'),
  arabicSizeRange: document.getElementById('arabicSizeRange'),
  arabicSizeValue: document.getElementById('arabicSizeValue'),
  lineHeightRange: document.getElementById('lineHeightRange'),
  lineHeightValue: document.getElementById('lineHeightValue'),
  mealSizeRange: document.getElementById('mealSizeRange'),
  mealSizeValue: document.getElementById('mealSizeValue'),
  settingsOpenRecitersBtn: document.getElementById('settingsOpenRecitersBtn'),
  settingsReciterLabel: document.getElementById('settingsReciterLabel'),

  // Reciter Modal
  reciterModal: document.getElementById('reciterModal'),
  closeReciterModalBtn: document.getElementById('closeReciterModalBtn'),
  reciterSearchInput: document.getElementById('reciterSearchInput'),
  reciterGrid: document.getElementById('reciterGrid'),

  // Mushaf Inspector
  mushafInspector: document.getElementById('mushafInspector'),
  inspectorRef: document.getElementById('inspectorRef'),
  inspectorPlayBtn: document.getElementById('inspectorPlayBtn'),
  inspectorBookmarkBtn: document.getElementById('inspectorBookmarkBtn'),
  inspectorCloseBtn: document.getElementById('inspectorCloseBtn'),
  inspectorTranslit: document.getElementById('inspectorTranslit'),
  inspectorMeal: document.getElementById('inspectorMeal'),
  inspectorMealSrc: document.getElementById('inspectorMealSrc'),

  // Audio Player
  playerSeekBar: document.getElementById('playerSeekBar'),
  playerReciterBtn: document.getElementById('playerReciterBtn'),
  playerReciterAvatar: document.getElementById('playerReciterAvatar'),
  playerReciterName: document.getElementById('playerReciterName'),
  playerAyahInfo: document.getElementById('playerAyahInfo'),
  playerRepeatBtn: document.getElementById('playerRepeatBtn'),
  repeatBadge: document.getElementById('repeatBadge'),
  playerPrevBtn: document.getElementById('playerPrevBtn'),
  playerPlayPauseBtn: document.getElementById('playerPlayPauseBtn'),
  playerSpinner: document.getElementById('playerSpinner'),
  playerNextBtn: document.getElementById('playerNextBtn'),
  playerSpeedBtn: document.getElementById('playerSpeedBtn'),
  playerTimeLabel: document.getElementById('playerTimeLabel'),
  playerMuteBtn: document.getElementById('playerMuteBtn'),
  playerVolumeBar: document.getElementById('playerVolumeBar'),

  toastContainer: document.getElementById('toastContainer')
};

// ============================================================================
// Toast Notifications
// ============================================================================
function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 2700);
}

// ============================================================================
// Ok Takibi (Word-by-Word RTL Reading Pointer)
// ============================================================================
function buildWordSpansHtml(arabicText, ayahIdx) {
  const words = (arabicText || '').trim().split(/\s+/).filter(Boolean);
  // Calculate letter-length weights for natural recitation timing across each word
  const rawWeights = words.map((w) => {
    const baseLetters = w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').length;
    return Math.max(2, baseLetters);
  });
  const totalWeight = rawWeights.reduce((acc, v) => acc + v, 0) || 1;
  let running = 0;
  const thresholds = rawWeights.map((w) => {
    running += w;
    return running / totalWeight;
  });
  state.wordWeightsByAyah[ayahIdx] = thresholds;

  return words
    .map(
      (word, wIdx) =>
        `<span class="q-word" data-ayah-idx="${ayahIdx}" data-word-idx="${wIdx}">${escapeHtml(word)}</span>`
    )
    .join(' ');
}

function getWordIndexForProgress(ayahIdx, progress) {
  const thresholds = state.wordWeightsByAyah[ayahIdx];
  if (!thresholds || !thresholds.length) return 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (progress <= thresholds[i]) return i;
  }
  return thresholds.length - 1;
}

function hideOkPointer() {
  dom.okPointer.classList.add('hidden');
  document.querySelectorAll('.q-word.ok-active').forEach((el) => el.classList.remove('ok-active'));
}

function positionOkPointer(ayahIdx, wordIdx = 0) {
  state.okPosition = { ayahIdx, wordIdx };

  if (!state.prefs.okTakibi) {
    hideOkPointer();
    return;
  }

  const wordEl = dom.versesContent.querySelector(
    `.q-word[data-ayah-idx="${ayahIdx}"][data-word-idx="${wordIdx}"]`
  );
  if (!wordEl) {
    dom.okPointer.classList.add('hidden');
    return;
  }

  document.querySelectorAll('.q-word.ok-active').forEach((el) => {
    if (el !== wordEl) el.classList.remove('ok-active');
  });
  wordEl.classList.add('ok-active');

  const surfaceRect = dom.versesSurface.getBoundingClientRect();
  const wordRect = wordEl.getBoundingClientRect();
  const x = wordRect.left - surfaceRect.left + wordRect.width / 2 - 12;
  const y = wordRect.bottom - surfaceRect.top - 4;

  dom.okPointer.classList.remove('hidden');
  dom.okPointer.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
}

function applyOkTakibiSettings() {
  const enabled = state.prefs.okTakibi;
  const color = state.prefs.okColor || 'red';

  dom.okTakibiToggleBtn.classList.toggle('active', enabled);
  dom.okTakibiToggleBtn.setAttribute('aria-pressed', String(enabled));
  dom.toggleOkTakibi.checked = enabled;

  dom.okPointer.dataset.color = color;
  dom.html.setAttribute('data-ok-color-theme', color);

  dom.okColorChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.okColor === color);
  });

  if (enabled) {
    requestAnimationFrame(() => positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx));
  } else {
    hideOkPointer();
  }
}

// ============================================================================
// Audio Player Instance
// ============================================================================
const player = new RecitationPlayer({
  onStateChange: (pState) => updatePlayerUI(pState),
  onAyahChange: (item, idx) => handleActiveAyahChange(item, idx),
  onProgressFrame: (progress, ayahIdx) => {
    if (!state.prefs.okTakibi) return;
    const wordIdx = getWordIndexForProgress(ayahIdx, progress);
    if (state.okPosition.ayahIdx !== ayahIdx || state.okPosition.wordIdx !== wordIdx) {
      positionOkPointer(ayahIdx, wordIdx);
    }
  },
  onTimeUpdate: (current, duration) => {
    dom.playerTimeLabel.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    const pct = duration > 0 ? (current / duration) * 100 : 0;
    dom.playerSeekBar.value = String(pct);
  },
  onError: (msg) => showToast(msg),
  onExternalReciterRequested: (reciter, item) => {
    const juz = item?.juz || state.currentJuzNumber || 1;
    openHatimPanelForJuz(juz, true);
    showToast(`${reciter.name} — ${juz}. Cüz Hatim çaları hazır.`);
  },
  onPlaylistEnded: () => {
    if (isPageBasedMode(state.prefs.viewMode)) {
      if (state.currentPageNumber < 604) {
        showToast(`Sayfa ${state.currentPageNumber + 1}'e geçiliyor...`);
        state.pendingAutoPlay = true;
        loadPage(state.currentPageNumber + 1);
      } else {
        showToast('Hatim tamamlandı. Sadakallahülazîm.');
      }
    } else if (state.currentSurahNumber < 114) {
      const nextMeta = getSurahMeta(state.currentSurahNumber + 1);
      showToast(`${nextMeta.tr} Suresi'ne geçiliyor...`);
      state.pendingAutoPlay = true;
      loadSurah(state.currentSurahNumber + 1, 1);
    } else {
      showToast('Tilavet tamamlandı.');
    }
  }
});

// ============================================================================
// Mehmet Çevik Hoca Hatim Panel
// ============================================================================
function populateHatimJuzSelect() {
  dom.hatimJuzSelect.innerHTML = JUZ_LIST.map(
    (j) => `<option value="${j.juz}">${j.juz}. Cüz (${escapeHtml(j.label.split('—')[0].trim())})</option>`
  ).join('');
}

function renderHatimEmbed(juzNumber) {
  const juz = Math.max(1, Math.min(30, Number(juzNumber) || 1));
  state.hatimActiveJuz = juz;
  dom.hatimJuzSelect.value = String(juz);

  const rec = MEHMET_CEVIK_ARCHIVE.juzVideos[juz];
  if (rec) {
    dom.hatimPanelSub.textContent = `${rec.title} · Alt çalarda dinlemek için kendi MP3 dosyanızı da bağlayabilirsiniz`;
    dom.hatimEmbedContainer.innerHTML = `
      <iframe
        src="https://www.youtube-nocookie.com/embed/${rec.id}?rel=0"
        title="${escapeHtml(rec.title)}"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen
      ></iframe>
    `;
  } else {
    dom.hatimPanelSub.textContent = `${juz}. Cüz için Akra Media 30 Cüz arşivini açabilir veya kendi MP3 dosyanızı bağlayabilirsiniz`;
    dom.hatimEmbedContainer.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;padding:20px;text-align:center;color:#e8e2d5;gap:10px;">
        <strong>Kurra Hafız Mehmet Çevik Hoca — ${juz}. Cüz</strong>
        <span style="font-size:0.84rem;opacity:0.82;">Bu cüzü Akra Media arşivinden dinleyebilir veya üstteki "MP3 Bağla" ile bilgisayarınızdaki ses kaydını açabilirsiniz.</span>
        <a href="${MEHMET_CEVIK_ARCHIVE.akraUrl}" target="_blank" rel="noopener noreferrer" class="btn-primary" style="text-decoration:none;">Akra Media 30 Cüz Hatim Arşivi ↗</a>
      </div>
    `;
  }
}

function openHatimPanelForJuz(juzNumber, expand = true) {
  dom.hatimPanel.classList.remove('hidden');
  if (expand) {
    state.hatimEmbedVisible = true;
    dom.hatimEmbedWrap.classList.remove('hidden');
    dom.toggleHatimEmbedBtn.textContent = '▾';
  }
  renderHatimEmbed(juzNumber);
  dom.hatimPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function syncHatimPanelVisibility() {
  const reciter = getReciterById(state.prefs.reciterId);
  if (reciter.mode === 'hatim') {
    dom.hatimPanel.classList.remove('hidden');
    if (state.hatimActiveJuz !== state.currentJuzNumber || !dom.hatimEmbedContainer.innerHTML.trim()) {
      renderHatimEmbed(state.currentJuzNumber);
    }
  } else {
    dom.hatimPanel.classList.add('hidden');
    dom.hatimEmbedContainer.innerHTML = '';
  }
}

// ============================================================================
// Preferences Application
// ============================================================================
function applyTheme(theme) {
  state.prefs.theme = theme;
  dom.html.setAttribute('data-theme', theme);
  savePrefs(state.prefs);

  dom.themeChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.setTheme === theme);
  });

  const isDark = theme === 'dark';
  dom.themeIconSun.classList.toggle('hidden', isDark);
  dom.themeIconMoon.classList.toggle('hidden', !isDark);
}

function applyTypography() {
  document.documentElement.style.setProperty('--arabic-size', `${state.prefs.arabicSize}px`);
  document.documentElement.style.setProperty('--mushaf-line-height', String(state.prefs.mushafLineHeight));
  document.documentElement.style.setProperty('--meal-size', `${state.prefs.mealSize}px`);
  document.documentElement.style.setProperty('--mushaf-align', state.prefs.mushafAlign);

  dom.arabicSizeRange.value = String(state.prefs.arabicSize);
  dom.arabicSizeValue.textContent = `${state.prefs.arabicSize}px`;
  dom.lineHeightRange.value = String(state.prefs.mushafLineHeight);
  dom.lineHeightValue.textContent = String(state.prefs.mushafLineHeight);
  dom.mealSizeRange.value = String(state.prefs.mealSize);
  dom.mealSizeValue.textContent = `${state.prefs.mealSize}px`;

  dom.alignChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.setAlign === state.prefs.mushafAlign);
  });

  if (state.prefs.okTakibi) {
    requestAnimationFrame(() => positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx));
  }
}

function applyReciter(reciterId, notify = false) {
  const reciter = getReciterById(reciterId);
  state.prefs.reciterId = reciter.id;
  savePrefs(state.prefs);

  dom.heroReciterName.textContent = reciter.name;
  dom.settingsReciterLabel.textContent = reciter.name;
  dom.playerReciterName.textContent = reciter.name;
  dom.playerReciterAvatar.textContent = reciter.initials;

  player.setReciter(reciter, true);
  syncHatimPanelVisibility();
  renderReciterGrid(dom.reciterSearchInput.value);

  if (notify) {
    showToast(`Kari seçildi: ${reciter.name}`);
  }
}

function applyViewMode(mode, reloadData = true) {
  const prevWasPage = isPageBasedMode(state.prefs.viewMode);
  const nextIsPage = isPageBasedMode(mode);

  state.prefs.viewMode = mode;
  savePrefs(state.prefs);

  dom.viewMushafBtn.classList.toggle('active', mode === 'mushaf');
  dom.viewMushafMealBtn.classList.toggle('active', mode === 'mushaf-meal');
  dom.viewAyahBtn.classList.toggle('active', mode === 'ayah');

  dom.layoutChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.setLayout === mode);
  });

  dom.readerContainer.classList.toggle('mushaf-width', nextIsPage);
  dom.pageJumpBox.classList.toggle('hidden', !nextIsPage);

  if (mode !== 'mushaf') {
    closeMushafInspector();
  }

  if (reloadData && prevWasPage !== nextIsPage) {
    if (nextIsPage) {
      loadPage(state.currentPageNumber);
    } else {
      loadSurah(state.currentSurahNumber);
    }
  } else {
    updateHeaderAndNav();
    renderVerses();
  }
}

function populateTranslationSelect() {
  dom.translationSelect.innerHTML = TRANSLATIONS.map(
    (t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`
  ).join('');
  dom.translationSelect.value = state.prefs.translationId;
}

// ============================================================================
// Sidebar Rendering (Surahs / Juz / Bookmarks)
// ============================================================================
function updateBookmarkBadge() {
  const count = state.prefs.bookmarks.length;
  dom.bookmarkCountBadge.textContent = String(count);
  dom.bookmarkCountBadge.classList.toggle('hidden', count === 0);
}

function updateLastReadBanner() {
  const lr = state.prefs.lastRead;
  if (!lr || !lr.surah) {
    dom.lastReadBar.classList.add('hidden');
    return;
  }
  const meta = getSurahMeta(lr.surah);
  dom.lastReadVal.textContent = `Sayfa ${lr.page || meta.page} · ${meta.tr} (${lr.ayah}. Ayet)`;
  dom.lastReadBar.classList.remove('hidden');
}

function saveLastRead(pageNumber, surahNumber, ayahInSurah) {
  state.prefs.lastRead = {
    page: Number(pageNumber) || 1,
    surah: Number(surahNumber) || 1,
    ayah: Number(ayahInSurah) || 1
  };
  savePrefs(state.prefs);
  updateLastReadBanner();
}

function renderSidebar() {
  const tab = state.activeSidebarTab;
  dom.sidebarTabs.forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  dom.sidebarFilterWrap.classList.toggle('hidden', tab !== 'surahs');

  if (tab === 'surahs') {
    const q = normalizeTurkish(state.surahFilterQuery);
    const filtered = SURAHS.filter((s) => {
      if (!q) return true;
      return (
        String(s.number) === q ||
        normalizeTurkish(s.tr).includes(q) ||
        normalizeTurkish(s.meaning).includes(q) ||
        s.ar.includes(state.surahFilterQuery.trim())
      );
    });

    if (!filtered.length) {
      dom.sidebarList.innerHTML = `<div class="sidebar-empty">Aramanızla eşleşen sure bulunamadı.</div>`;
      return;
    }

    dom.sidebarList.innerHTML = filtered
      .map((s) => {
        const activeClass = s.number === state.currentSurahNumber ? ' active' : '';
        return `
          <button type="button" class="surah-item${activeClass}" data-surah="${s.number}">
            <span class="surah-num-badge"><span>${s.number}</span></span>
            <span class="surah-item-info">
              <div class="surah-item-name">${escapeHtml(s.tr)}</div>
              <div class="surah-item-sub">Sayfa ${s.page} · ${s.ayahs} ayet</div>
            </span>
            <span class="surah-item-ar" dir="rtl" lang="ar">${escapeHtml(s.ar)}</span>
          </button>
        `;
      })
      .join('');
    return;
  }

  if (tab === 'juz') {
    dom.sidebarList.innerHTML = JUZ_LIST.map((j) => {
      const activeClass = j.juz === state.currentJuzNumber ? ' active' : '';
      return `
        <button type="button" class="surah-item${activeClass}" data-juz-page="${j.page}" data-juz-surah="${j.surah}" data-juz-ayah="${j.ayah}">
          <span class="surah-num-badge"><span>${j.juz}</span></span>
          <span class="surah-item-info">
            <div class="surah-item-name">${j.juz}. Cüz · Sayfa ${j.page}</div>
            <div class="surah-item-sub">${escapeHtml(j.label)}</div>
          </span>
        </button>
      `;
    }).join('');
    return;
  }

  const bms = state.prefs.bookmarks;
  if (!bms.length) {
    dom.sidebarList.innerHTML = `
      <div class="sidebar-empty">
        Henüz yer imi eklemediniz.<br />
        Bir ayete tıklayıp <strong>Yer İmi</strong> düğmesiyle kaydedebilirsiniz.
      </div>
    `;
    return;
  }

  dom.sidebarList.innerHTML = bms
    .map((bm) => {
      const meta = getSurahMeta(bm.surah);
      return `
        <div class="bookmark-row">
          <button type="button" class="surah-item" data-bm-page="${bm.page || meta.page}" data-bm-surah="${bm.surah}" data-bm-ayah="${bm.ayah}">
            <span class="surah-num-badge"><span>${bm.surah}</span></span>
            <span class="surah-item-info">
              <div class="surah-item-name">${escapeHtml(meta.tr)} · ${bm.ayah}. Ayet</div>
              <div class="surah-item-sub">Sayfa ${bm.page || meta.page} · ${meta.number}:${bm.ayah}</div>
            </span>
          </button>
          <button type="button" class="bookmark-del-btn" data-del-bm="${bm.key}" title="Yer imini kaldır" aria-label="Yer imini kaldır">✕</button>
        </div>
      `;
    })
    .join('');
}

// ============================================================================
// Bookmarks Management
// ============================================================================
function isBookmarked(surahNumber, ayahInSurah) {
  const key = `${surahNumber}:${ayahInSurah}`;
  return state.prefs.bookmarks.some((b) => b.key === key);
}

function toggleBookmark(surahNumber, ayahInSurah, pageNum = null) {
  const key = `${surahNumber}:${ayahInSurah}`;
  const existingIdx = state.prefs.bookmarks.findIndex((b) => b.key === key);
  const meta = getSurahMeta(surahNumber);

  if (existingIdx >= 0) {
    state.prefs.bookmarks.splice(existingIdx, 1);
    showToast(`Yer imi kaldırıldı: ${meta.tr} ${ayahInSurah}`);
  } else {
    state.prefs.bookmarks.unshift({
      key,
      surah: Number(surahNumber),
      ayah: Number(ayahInSurah),
      page: Number(pageNum) || state.currentPageNumber || meta.page,
      savedAt: Date.now()
    });
    showToast(`Yer imi kaydedildi: ${meta.tr} ${ayahInSurah}`);
  }

  savePrefs(state.prefs);
  updateBookmarkBadge();
  if (state.activeSidebarTab === 'bookmarks') {
    renderSidebar();
  }
  updateBookmarkButtonsInView();
}

function updateBookmarkButtonsInView() {
  document.querySelectorAll('[data-bookmark-surah]').forEach((btn) => {
    const s = Number(btn.dataset.bookmarkSurah);
    const a = Number(btn.dataset.bookmarkAyah);
    const saved = isBookmarked(s, a);
    btn.classList.toggle('bookmarked', saved);
    btn.setAttribute('aria-pressed', String(saved));
  });

  if (state.selectedMushafAyah) {
    const saved = isBookmarked(
      state.selectedMushafAyah.surahNumber,
      state.selectedMushafAyah.numberInSurah
    );
    dom.inspectorBookmarkBtn.textContent = saved ? '★ Kaydedildi' : '★ Yer İmi';
  }
}

// ============================================================================
// Header, Footer Nav & Loading Helpers
// ============================================================================
function updateHeaderAndNav() {
  const meta = getSurahMeta(state.currentSurahNumber);
  const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
  const inPageMode = isPageBasedMode(state.prefs.viewMode);

  if (inPageMode) {
    const surahsOnPage = state.currentData
      ? [...new Set(state.currentData.ayahs.map((a) => a.surahNumber))]
      : [meta.number];
    const surahNamesTitle = surahsOnPage.map((n) => getSurahMeta(n).tr).join(' · ');

    dom.surahMetaLine.textContent = `${state.currentJuzNumber}. Cüz · Sayfa ${state.currentPageNumber} / 604 · ${mealName} Meali`;
    dom.surahArabicName.textContent = `سُورَةُ ${meta.ar}`;
    dom.surahTurkishName.textContent =
      surahsOnPage.length > 1 ? `${surahNamesTitle} Sureleri` : `${meta.tr} Suresi`;
    dom.surahMeaning.textContent =
      surahsOnPage.length > 1
        ? `Kur'ân-ı Kerîm · Sayfa ${state.currentPageNumber}`
        : `${meta.meaning} · ${meta.revelation} · ${meta.ayahs} Ayet`;
    document.title = `Sayfa ${state.currentPageNumber} (${meta.tr}) — Kur'ân-ı Kerîm`;

    dom.bismillahBanner.classList.add('hidden');
    dom.pageJumpBox.classList.remove('hidden');
    dom.pageJumpInput.value = String(state.currentPageNumber);

    dom.prevNavDir.textContent = '← Önceki Sayfa';
    dom.nextNavDir.textContent = 'Sonraki Sayfa →';
    dom.prevNavBtn.disabled = state.currentPageNumber <= 1;
    dom.nextNavBtn.disabled = state.currentPageNumber >= 604;
    dom.prevNavName.textContent =
      state.currentPageNumber > 1 ? `Sayfa ${state.currentPageNumber - 1}` : 'İlk Sayfa';
    dom.nextNavName.textContent =
      state.currentPageNumber < 604 ? `Sayfa ${state.currentPageNumber + 1}` : 'Son Sayfa';
  } else {
    dom.surahMetaLine.textContent = `${meta.revelation} · ${meta.ayahs} Ayet · ${meta.juz}. Cüz · Sayfa ${meta.page} · ${mealName} Meali`;
    dom.surahArabicName.textContent = `سُورَةُ ${meta.ar}`;
    dom.surahTurkishName.textContent = `${meta.tr} Suresi`;
    dom.surahMeaning.textContent = meta.meaning;
    document.title = `${meta.tr} Suresi — Kur'ân-ı Kerîm`;

    const showBismillah = meta.number !== 1 && meta.number !== 9;
    dom.bismillahBanner.classList.toggle('hidden', !showBismillah);
    dom.pageJumpBox.classList.add('hidden');

    dom.prevNavDir.textContent = '← Önceki Sure';
    dom.nextNavDir.textContent = 'Sonraki Sure →';
    dom.prevNavBtn.disabled = meta.number <= 1;
    dom.nextNavBtn.disabled = meta.number >= 114;
    dom.prevNavName.textContent =
      meta.number > 1 ? `${meta.number - 1}. ${getSurahMeta(meta.number - 1).tr}` : 'İlk Sure';
    dom.nextNavName.textContent =
      meta.number < 114 ? `${meta.number + 1}. ${getSurahMeta(meta.number + 1).tr}` : 'Son Sure';
  }
}

function renderSkeleton() {
  hideOkPointer();
  dom.versesContent.innerHTML = `
    <div class="skeleton-list">
      <div class="skeleton-card"></div>
      <div class="skeleton-card"></div>
      <div class="skeleton-card"></div>
    </div>
  `;
}

function showStatusBanner(message, retryFn = null) {
  dom.statusBanner.classList.remove('hidden');
  dom.statusBanner.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${retryFn ? `<button type="button" class="mini-pill-btn" id="retryFetchBtn">Tekrar Dene</button>` : ''}
  `;
  const retryBtn = document.getElementById('retryFetchBtn');
  if (retryBtn && retryFn) {
    retryBtn.addEventListener('click', retryFn);
  }
}

function hideStatusBanner() {
  dom.statusBanner.classList.add('hidden');
  dom.statusBanner.innerHTML = '';
}

// ============================================================================
// Data Loading: Mushaf Page (1..604) & Full Surah (1..114)
// ============================================================================
async function loadPage(pageNumber, highlightSurah = null, highlightAyah = null, updateHash = true) {
  const page = Math.max(1, Math.min(604, Number(pageNumber) || 1));
  state.currentPageNumber = page;

  if (updateHash) {
    const nextHash = `#page/${page}`;
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }
  }

  closeMushafInspector();
  closeMobileSidebar();
  hideStatusBanner();
  renderSkeleton();

  if (state.fetchController) state.fetchController.abort();
  state.fetchController = new AbortController();

  try {
    const data = await fetchMushafPage(page, state.prefs.translationId, state.fetchController.signal);
    state.currentData = data;
    state.currentPageNumber = data.pageNumber;
    state.currentSurahNumber = highlightSurah || data.surahNumber;
    state.currentJuzNumber = data.juz || 1;

    if (data.offlineFallback) {
      showStatusBanner('Çevrimdışı yedek metin gösteriliyor. Tüm sayfalar için internet bağlantısı gerekir.', () =>
        loadPage(page)
      );
    }

    let startIdx = 0;
    if (highlightSurah && highlightAyah) {
      const found = data.ayahs.findIndex(
        (a) => a.surahNumber === Number(highlightSurah) && a.numberInSurah === Number(highlightAyah)
      );
      if (found >= 0) startIdx = found;
    }

    player.setPlaylist(data.ayahs, startIdx);
    const firstAyah = data.ayahs[startIdx] || data.ayahs[0];
    const firstMeta = getSurahMeta(firstAyah.surahNumber);
    if (!player.isCustomMode) {
      dom.playerAyahInfo.textContent = `Sayfa ${page} · ${firstMeta.tr} · Ayet ${firstAyah.numberInSurah}`;
    }

    updateHeaderAndNav();
    renderSidebar();
    syncHatimPanelVisibility();
    renderVerses();
    saveLastRead(page, firstAyah.surahNumber, firstAyah.numberInSurah);

    requestAnimationFrame(() => {
      positionOkPointer(startIdx, 0);
      if (highlightAyah) {
        scrollToAyahKey(firstAyah.surahNumber, firstAyah.numberInSurah, 'center');
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    if (state.pendingAutoPlay) {
      state.pendingAutoPlay = false;
      player.loadIndex(startIdx, true);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    state.pendingAutoPlay = false;
    dom.versesContent.innerHTML = '';
    showStatusBanner('Sayfa verisi yüklenirken bağlantı hatası oluştu.', () => loadPage(page));
  }
}

async function loadSurah(surahNumber, targetAyah = null, updateHash = true) {
  const num = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const meta = getSurahMeta(num);
  state.currentSurahNumber = num;
  state.currentPageNumber = meta.page;
  state.currentJuzNumber = meta.juz;

  // If user is in Mushaf page mode and clicked a Surah without specific ayah, jump straight to Surah's Mushaf page!
  if (isPageBasedMode(state.prefs.viewMode) && !targetAyah) {
    return loadPage(meta.page, num, 1, updateHash);
  }

  if (updateHash) {
    const nextHash = targetAyah ? `#surah/${num}/${targetAyah}` : `#surah/${num}`;
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }
  }

  closeMushafInspector();
  closeMobileSidebar();
  hideStatusBanner();
  renderSkeleton();

  if (state.fetchController) state.fetchController.abort();
  state.fetchController = new AbortController();

  try {
    const data = await fetchSurah(num, state.prefs.translationId, state.fetchController.signal);
    const targetObj = targetAyah ? data.ayahs[targetAyah - 1] : data.ayahs[0];

    // If we are in Mushaf Page mode and jumped to a specific Ayah (e.g., 2:255), load that Ayah's actual Mushaf page!
    if (isPageBasedMode(state.prefs.viewMode) && targetObj?.page) {
      return loadPage(targetObj.page, num, targetObj.numberInSurah, updateHash);
    }

    state.currentData = data;
    state.currentPageNumber = targetObj?.page || meta.page;
    state.currentJuzNumber = targetObj?.juz || meta.juz;

    if (data.offlineFallback) {
      showStatusBanner('Çevrimdışı yedek metin gösteriliyor.', () => loadSurah(num, targetAyah));
    }

    const startIdx = targetAyah ? Math.max(0, Math.min(data.ayahs.length - 1, targetAyah - 1)) : 0;
    player.setPlaylist(data.ayahs, startIdx);
    if (!player.isCustomMode) {
      dom.playerAyahInfo.textContent = `${meta.tr} · Ayet ${startIdx + 1} / ${data.ayahs.length}`;
    }

    updateHeaderAndNav();
    renderSidebar();
    syncHatimPanelVisibility();
    renderVerses();
    saveLastRead(state.currentPageNumber, num, startIdx + 1);

    requestAnimationFrame(() => {
      positionOkPointer(startIdx, 0);
      if (targetAyah) {
        scrollToAyahKey(num, targetAyah, 'center');
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    if (state.pendingAutoPlay) {
      state.pendingAutoPlay = false;
      player.loadIndex(startIdx, true);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    state.pendingAutoPlay = false;
    dom.versesContent.innerHTML = '';
    showStatusBanner('Sure verisi yüklenirken bağlantı hatası oluştu.', () => loadSurah(num, targetAyah));
  }
}

// ============================================================================
// Rendering Modes: Authentic Mushaf Page, Mushaf + Meal, Ayah List, Arabic Only
// ============================================================================
function renderVerses() {
  const data = state.currentData;
  if (!data || !Array.isArray(data.ayahs)) return;
  state.wordWeightsByAyah = [];

  const mode = state.prefs.viewMode;
  if (mode === 'mushaf' || mode === 'mushaf-meal') {
    renderAuthenticMushafPage(data, mode === 'mushaf-meal');
  } else if (mode === 'arabic-only') {
    renderArabicOnlySurah(data);
  } else {
    renderAyahListView(data);
  }

  highlightPlayingAyah();
  if (state.prefs.okTakibi) {
    requestAnimationFrame(() => positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx));
  }
}

function renderAuthenticMushafPage(data, includeMealSheet) {
  const pageNum = data.pageNumber || state.currentPageNumber;
  const juzNum = data.juz || state.currentJuzNumber;
  const firstMeta = getSurahMeta(data.ayahs[0]?.surahNumber || state.currentSurahNumber);
  const alignClass =
    state.prefs.mushafAlign === 'right'
      ? 'align-right'
      : state.prefs.mushafAlign === 'center'
        ? 'align-center'
        : '';
  const linesClass = state.prefs.mushafLines ? 'with-lines' : '';

  // Build segments so each Surah start on the page displays its illuminated Surah cartouche + Besmele
  const segments = [];
  let currentFlow = [];

  const flushFlow = () => {
    if (currentFlow.length) {
      segments.push(`<div class="mushaf-flow ${alignClass} ${linesClass}" dir="rtl" lang="ar">${currentFlow.join('')}</div>`);
      currentFlow = [];
    }
  };

  data.ayahs.forEach((ayah, idx) => {
    const sMeta = getSurahMeta(ayah.surahNumber);
    if (ayah.numberInSurah === 1) {
      flushFlow();
      segments.push(`
        <div class="mushaf-surah-band">
          <span class="mushaf-surah-band-side">${sMeta.revelation}</span>
          <div class="mushaf-surah-band-title" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(sMeta.ar)}</div>
          <span class="mushaf-surah-band-side">${sMeta.ayahs} Ayet</span>
        </div>
      `);
      if (ayah.surahNumber !== 1 && ayah.surahNumber !== 9) {
        segments.push(
          `<div class="mushaf-inline-bismillah" dir="rtl" lang="ar">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>`
        );
      }
    }

    const wordsHtml = buildWordSpansHtml(ayah.arabic, idx);
    const marker = `﴿${toArabicDigits(ayah.numberInSurah)}﴾`;
    currentFlow.push(
      `<span class="mushaf-ayah-span" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-mushaf-index="${idx}" title="${escapeHtml(sMeta.tr)} ${ayah.numberInSurah}. Ayet — Tıklayarak mealini gör, çift tıklayarak dinle">${wordsHtml} <span class="ayah-end-mark">${marker}</span> </span>`
    );
  });
  flushFlow();

  let html = `
    <article class="mushaf-book-page" aria-label="Kur'ân-ı Kerîm Sayfa ${pageNum}">
      <div class="mushaf-page-outer-border">
        <div class="mushaf-page-frame">
          <div class="mushaf-page-header">
            <span>${juzNum}. Cüz</span>
            <span class="mushaf-header-ar" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(firstMeta.ar)}</span>
            <span>Sayfa ${pageNum} / 604</span>
          </div>

          ${segments.join('')}

          <div class="mushaf-page-footer">
            <span>Ayete tıkla: Meal · Çift tıkla: Dinle</span>
            <span class="mushaf-page-num-medallion">${toArabicDigits(pageNum)} · ${pageNum}</span>
            <span>${escapeHtml(firstMeta.tr)}</span>
          </div>
        </div>
      </div>
    </article>
  `;

  if (includeMealSheet) {
    const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
    const showTranslit = state.prefs.showTransliteration;
    const rows = data.ayahs
      .map((ayah, idx) => {
        const sMeta = getSurahMeta(ayah.surahNumber);
        return `
          <div class="mushaf-meal-row" data-meal-row-index="${idx}" id="meal-row-${ayah.surahNumber}-${ayah.numberInSurah}">
            <div><span class="mushaf-meal-row-key">${escapeHtml(sMeta.tr)} ${ayah.surahNumber}:${ayah.numberInSurah}</span></div>
            ${showTranslit && ayah.transliteration ? `<p class="mushaf-meal-row-translit">${escapeHtml(ayah.transliteration)}</p>` : ''}
            <p class="mushaf-meal-row-text">${escapeHtml(ayah.translation)}</p>
          </div>
        `;
      })
      .join('');

    html += `
      <section class="mushaf-meal-sheet" aria-label="Sayfa ${pageNum} Türkçe Meali">
        <div class="mushaf-meal-sheet-head">
          <h2>Sayfa ${pageNum} Meali</h2>
          <span class="mushaf-meal-sheet-src">${escapeHtml(mealName)}</span>
        </div>
        ${rows}
      </section>
    `;
  }

  dom.versesContent.innerHTML = html;
}

function renderArabicOnlySurah(data) {
  const meta = getSurahMeta(data.surahNumber);
  const alignClass =
    state.prefs.mushafAlign === 'right'
      ? 'align-right'
      : state.prefs.mushafAlign === 'center'
        ? 'align-center'
        : '';
  const linesClass = state.prefs.mushafLines ? 'with-lines' : '';

  const spans = data.ayahs
    .map((ayah, idx) => {
      const wordsHtml = buildWordSpansHtml(ayah.arabic, idx);
      const marker = `﴿${toArabicDigits(ayah.numberInSurah)}﴾`;
      return `<span class="mushaf-ayah-span" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-mushaf-index="${idx}">${wordsHtml} <span class="ayah-end-mark">${marker}</span> </span>`;
    })
    .join('');

  dom.versesContent.innerHTML = `
    <article class="mushaf-book-page">
      <div class="mushaf-page-outer-border">
        <div class="mushaf-page-frame">
          <div class="mushaf-page-header">
            <span>${meta.juz}. Cüz</span>
            <span class="mushaf-header-ar" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(meta.ar)}</span>
            <span>${meta.ayahs} Ayet</span>
          </div>
          <div class="mushaf-flow ${alignClass} ${linesClass}" dir="rtl" lang="ar">${spans}</div>
        </div>
      </div>
    </article>
  `;
}

function renderAyahListView(data) {
  const showMeal = state.prefs.showTranslation;
  const showTranslit = state.prefs.showTransliteration;

  const html = data.ayahs
    .map((ayah, idx) => {
      const saved = isBookmarked(ayah.surahNumber, ayah.numberInSurah);
      const arabicMarker = `﴿${toArabicDigits(ayah.numberInSurah)}﴾`;
      const wordsHtml = buildWordSpansHtml(ayah.arabic, idx);

      return `
        <article class="ayah-card" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-ayah-index="${idx}">
          <div class="ayah-card-head">
            <div class="ayah-meta-group">
              <span class="ayah-key-pill">${ayah.surahNumber}:${ayah.numberInSurah}</span>
              <span class="ayah-sub-pill">Sayfa ${ayah.page} · ${ayah.juz}. Cüz</span>
              ${ayah.sajda ? `<span class="ayah-sajdah-pill">Secde Ayeti</span>` : ''}
            </div>
            <div class="ayah-actions">
              <button type="button" class="ayah-action-btn" data-play-index="${idx}" title="Bu ayetten itibaren dinle">
                <span class="play-btn-content">▶ Dinle</span>
              </button>
              <button type="button" class="ayah-action-btn${saved ? ' bookmarked' : ''}" data-bookmark-surah="${ayah.surahNumber}" data-bookmark-ayah="${ayah.numberInSurah}" data-bookmark-page="${ayah.page}" aria-pressed="${saved}" title="Yer imi ekle/kaldır">
                ★ Yer İmi
              </button>
              <button type="button" class="ayah-action-btn" data-copy-index="${idx}" title="Ayeti ve mealini kopyala">
                Kopyala
              </button>
            </div>
          </div>

          <p class="ayah-arabic" dir="rtl" lang="ar">
            ${wordsHtml}
            <span class="ayah-end-mark">${arabicMarker}</span>
          </p>

          ${showTranslit && ayah.transliteration ? `<p class="ayah-translit">${escapeHtml(ayah.transliteration)}</p>` : ''}
          ${showMeal && ayah.translation ? `<p class="ayah-meal">${escapeHtml(ayah.translation)}</p>` : ''}
        </article>
      `;
    })
    .join('');

  dom.versesContent.innerHTML = `<div class="ayah-list">${html}</div>`;
}

// ============================================================================
// Mushaf Inspector Popover
// ============================================================================
function openMushafInspector(index) {
  if (!state.currentData) return;
  const ayah = state.currentData.ayahs[index];
  if (!ayah) return;
  const meta = getSurahMeta(ayah.surahNumber);
  const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');

  state.selectedMushafAyah = { ...ayah, index };
  dom.inspectorRef.textContent = `${meta.tr} · ${ayah.numberInSurah}. Ayet (Sayfa ${ayah.page})`;

  if (ayah.transliteration && state.prefs.showTransliteration) {
    dom.inspectorTranslit.textContent = ayah.transliteration;
    dom.inspectorTranslit.classList.remove('hidden');
  } else {
    dom.inspectorTranslit.classList.add('hidden');
  }

  dom.inspectorMeal.textContent = ayah.translation || 'Meal bulunamadı.';
  dom.inspectorMealSrc.textContent = `${mealName} Meali`;

  const saved = isBookmarked(ayah.surahNumber, ayah.numberInSurah);
  dom.inspectorBookmarkBtn.textContent = saved ? '★ Kaydedildi' : '★ Yer İmi';
  dom.mushafInspector.classList.remove('hidden');

  document.querySelectorAll('.mushaf-ayah-span.selected').forEach((el) => el.classList.remove('selected'));
  const span = document.getElementById(`ayah-${ayah.surahNumber}-${ayah.numberInSurah}`);
  if (span) span.classList.add('selected');
}

function closeMushafInspector() {
  state.selectedMushafAyah = null;
  dom.mushafInspector.classList.add('hidden');
  document.querySelectorAll('.mushaf-ayah-span.selected').forEach((el) => el.classList.remove('selected'));
}

// ============================================================================
// Active Ayah Highlighting & Audio UI Sync
// ============================================================================
function scrollToAyahKey(surahNumber, ayahInSurah, block = 'center') {
  const el = document.getElementById(`ayah-${surahNumber}-${ayahInSurah}`);
  if (el) el.scrollIntoView({ behavior: 'smooth', block });
}

function handleActiveAyahChange(item, idx) {
  if (!item) return;
  const meta = getSurahMeta(item.surahNumber);
  if (!player.isCustomMode) {
    dom.playerAyahInfo.textContent = `Sayfa ${item.page || state.currentPageNumber} · ${meta.tr} · Ayet ${item.ayahInSurah}`;
  }
  saveLastRead(item.page || state.currentPageNumber, item.surahNumber, item.ayahInSurah);
  highlightPlayingAyah();
  positionOkPointer(idx, 0);

  if (state.prefs.autoScroll) {
    scrollToAyahKey(item.surahNumber, item.ayahInSurah, 'center');
  }
}

function highlightPlayingAyah() {
  document
    .querySelectorAll('.ayah-card.playing, .mushaf-ayah-span.playing, .mushaf-meal-row.playing')
    .forEach((el) => el.classList.remove('playing'));

  document.querySelectorAll('[data-play-index]').forEach((btn) => {
    btn.classList.remove('is-playing');
    const content = btn.querySelector('.play-btn-content');
    if (content) content.innerHTML = '▶ Dinle';
  });

  const activeItem = player.playlist[player.currentIndex];
  if (!activeItem || (!player.isPlaying && !player.audio.src)) return;

  const ayahEl = document.getElementById(`ayah-${activeItem.surahNumber}-${activeItem.ayahInSurah}`);
  if (ayahEl) ayahEl.classList.add('playing');

  const mealRow = document.getElementById(`meal-row-${activeItem.surahNumber}-${activeItem.ayahInSurah}`);
  if (mealRow) mealRow.classList.add('playing');

  const activeBtn = document.querySelector(`[data-play-index="${player.currentIndex}"]`);
  if (activeBtn && player.isPlaying) {
    activeBtn.classList.add('is-playing');
    const content = activeBtn.querySelector('.play-btn-content');
    if (content) {
      content.innerHTML = `<span class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></span> Duraklat`;
    }
  }
}

function updatePlayerUI(pState) {
  const playIcon = dom.playerPlayPauseBtn.querySelector('.icon-play');
  const pauseIcon = dom.playerPlayPauseBtn.querySelector('.icon-pause');
  playIcon.classList.toggle('hidden', pState.isPlaying || pState.isLoading);
  pauseIcon.classList.toggle('hidden', !pState.isPlaying || pState.isLoading);
  dom.playerSpinner.classList.toggle('hidden', !pState.isLoading);

  const heroPlayIcon = dom.heroPlaySurahBtn.querySelector('.btn-icon-play');
  const heroPauseIcon = dom.heroPlaySurahBtn.querySelector('.btn-icon-pause');
  heroPlayIcon.classList.toggle('hidden', pState.isPlaying);
  heroPauseIcon.classList.toggle('hidden', !pState.isPlaying);
  const defaultPlayText = isPageBasedMode(state.prefs.viewMode) ? 'Sayfayı Dinle' : 'Sureyi Dinle';
  dom.heroPlaySurahLabel.textContent = pState.isPlaying ? 'Tilaveti Duraklat' : defaultPlayText;

  if (pState.isCustomMode && pState.customFileLabel) {
    dom.playerAyahInfo.textContent = `MP3: ${pState.customFileLabel}`;
  }

  dom.playerRepeatBtn.classList.toggle('active', pState.repeatMode !== 'none');
  dom.repeatBadge.classList.toggle('hidden', pState.repeatMode !== 'ayah');
  const repeatLabels = {
    none: 'Tekrar: Kapalı',
    ayah: 'Tekrar: Ayeti Tekrarla',
    surah: 'Tekrar: Sayfayı / Sureyi Tekrarla'
  };
  dom.playerRepeatBtn.title = repeatLabels[pState.repeatMode];

  dom.playerSpeedBtn.textContent = `${pState.playbackRate}x`;

  const volOn = dom.playerMuteBtn.querySelector('.icon-vol-on');
  const volOff = dom.playerMuteBtn.querySelector('.icon-vol-off');
  volOn.classList.toggle('hidden', pState.isMuted);
  volOff.classList.toggle('hidden', !pState.isMuted);

  highlightPlayingAyah();
}

// ============================================================================
// Reciter Modal Rendering
// ============================================================================
function renderReciterGrid(filter = '') {
  const q = normalizeTurkish(filter);
  const filtered = RECITERS.filter((r) => {
    if (!q) return true;
    return (
      normalizeTurkish(r.name).includes(q) ||
      normalizeTurkish(r.style).includes(q) ||
      r.ar.includes(filter.trim())
    );
  });

  if (!filtered.length) {
    dom.reciterGrid.innerHTML = `<div class="search-empty">Eşleşen kari bulunamadı.</div>`;
    return;
  }

  dom.reciterGrid.innerHTML = filtered
    .map((r) => {
      const active = r.id === state.prefs.reciterId ? ' active' : '';
      const featured = r.id === 'mehmet_cevik' ? ' featured' : '';
      return `
        <button type="button" class="reciter-card${active}${featured}" data-reciter-id="${r.id}">
          <span class="reciter-card-avatar">${escapeHtml(r.initials)}</span>
          <span class="reciter-card-body">
            <div class="reciter-card-name">${escapeHtml(r.name)}</div>
            <div class="reciter-card-ar" dir="rtl" lang="ar">${escapeHtml(r.ar)}</div>
            <span class="reciter-card-tag">${escapeHtml(r.style)}</span>
          </span>
        </button>
      `;
    })
    .join('');
}

function openReciterModal() {
  renderReciterGrid('');
  dom.reciterSearchInput.value = '';
  dom.reciterModal.classList.remove('hidden');
  setTimeout(() => dom.reciterSearchInput.focus(), 40);
}

function closeReciterModal() {
  dom.reciterModal.classList.add('hidden');
}

// ============================================================================
// Unified Search (Page s.255 + Direct Ayah 2:255 + Surahs + Suat Yıldırım Meal)
// ============================================================================
function parseDirectJump(raw) {
  const trimmed = raw.trim();

  // Page jump: "s.255", "sayfa 255", "s 42"
  const pageMatch = trimmed.match(/^(?:s\.?|sayfa)\s*(\d{1,3})$/i);
  if (pageMatch) {
    const p = Number(pageMatch[1]);
    if (p >= 1 && p <= 604) return { type: 'page', page: p };
  }

  // Surah:Ayah jump: "2:255" or "2 255"
  const numMatch = trimmed.match(/^(\d{1,3})\s*[:.,\s]\s*(\d{1,3})$/);
  if (numMatch) {
    const s = Number(numMatch[1]);
    const a = Number(numMatch[2]);
    if (s >= 1 && s <= 114) {
      const meta = getSurahMeta(s);
      if (a >= 1 && a <= meta.ayahs) return { type: 'ayah', surah: s, ayah: a, meta };
    }
  }

  // Name + Ayah jump: "yasin 12"
  const nameNumMatch = trimmed.match(/^([a-zA-ZçğıöşüÇĞİÖŞÜâîûÂÎÛ'\-\s]+)\s+(\d{1,3})$/);
  if (nameNumMatch) {
    const qName = normalizeTurkish(nameNumMatch[1]);
    const a = Number(nameNumMatch[2]);
    const found = SURAHS.find((s) => normalizeTurkish(s.tr).startsWith(qName));
    if (found && a >= 1 && a <= found.ayahs) {
      return { type: 'ayah', surah: found.number, ayah: a, meta: found };
    }
  }

  return null;
}

function renderSearchDropdown(query, mealMatches = null, isSearchingApi = false) {
  const trimmed = query.trim();
  if (!trimmed) {
    dom.globalSearchDropdown.classList.add('hidden');
    return;
  }

  const parts = [];
  const direct = parseDirectJump(trimmed);

  if (direct?.type === 'page') {
    parts.push(`<div class="search-section-title">Doğrudan Mushaf Sayfasına Git</div>`);
    parts.push(`
      <button type="button" class="search-item" data-jump-page="${direct.page}">
        <div class="search-item-row">
          <span class="search-item-title">Mushaf Sayfa ${direct.page} / 604</span>
        </div>
      </button>
    `);
  } else if (direct?.type === 'ayah') {
    parts.push(`<div class="search-section-title">Doğrudan Ayete Git</div>`);
    parts.push(`
      <button type="button" class="search-item" data-jump-surah="${direct.surah}" data-jump-ayah="${direct.ayah}">
        <div class="search-item-row">
          <span class="search-item-title">${escapeHtml(direct.meta.tr)} Suresi · ${direct.ayah}. Ayet (${direct.surah}:${direct.ayah})</span>
          <span class="search-item-ar" dir="rtl">${escapeHtml(direct.meta.ar)}</span>
        </div>
      </button>
    `);
  }

  const qNorm = normalizeTurkish(trimmed);
  const matchingSurahs = SURAHS.filter(
    (s) =>
      String(s.number) === qNorm ||
      normalizeTurkish(s.tr).includes(qNorm) ||
      normalizeTurkish(s.meaning).includes(qNorm) ||
      s.ar.includes(trimmed)
  ).slice(0, 5);

  if (matchingSurahs.length) {
    parts.push(`<div class="search-section-title">Sureler</div>`);
    matchingSurahs.forEach((s) => {
      parts.push(`
        <button type="button" class="search-item" data-jump-surah="${s.number}">
          <div class="search-item-row">
            <span class="search-item-title">${s.number}. ${escapeHtml(s.tr)} — ${escapeHtml(s.meaning)}</span>
            <span class="search-item-ar" dir="rtl">${escapeHtml(s.ar)}</span>
          </div>
          <span class="search-item-snippet">Sayfa ${s.page} · ${s.revelation} · ${s.ayahs} ayet</span>
        </button>
      `);
    });
  }

  if (trimmed.length >= 3 && !direct) {
    const mealLabel = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
    parts.push(`<div class="search-section-title">${escapeHtml(mealLabel)} Mealinde Ara</div>`);
    if (isSearchingApi) {
      parts.push(`<div class="search-empty">Ayetler aranıyor...</div>`);
    } else if (mealMatches && mealMatches.length > 0) {
      mealMatches.forEach((m) => {
        const meta = getSurahMeta(m.surahNumber);
        parts.push(`
          <button type="button" class="search-item" data-jump-surah="${m.surahNumber}" data-jump-ayah="${m.ayahInSurah}">
            <div class="search-item-row">
              <span class="search-item-title">${escapeHtml(meta.tr)} · ${m.ayahInSurah}. Ayet (${m.surahNumber}:${m.ayahInSurah})</span>
            </div>
            <span class="search-item-snippet">${escapeHtml(m.text)}</span>
          </button>
        `);
      });
    } else if (mealMatches && mealMatches.length === 0) {
      parts.push(`<div class="search-empty">Mealde eşleşen ayet bulunamadı.</div>`);
    }
  }

  dom.globalSearchDropdown.innerHTML = parts.length
    ? parts.join('')
    : `<div class="search-empty">Sonuç bulunamadı. Örnek: "s.440", "Yasin", "2:255" veya "sabır"</div>`;
  dom.globalSearchDropdown.classList.remove('hidden');
}

function handleGlobalSearchInput() {
  const query = dom.globalSearchInput.value;
  clearTimeout(state.searchTimer);
  if (state.searchController) state.searchController.abort();

  const trimmed = query.trim();
  if (!trimmed) {
    dom.globalSearchDropdown.classList.add('hidden');
    return;
  }

  const direct = parseDirectJump(trimmed);
  const shouldSearchMeal = trimmed.length >= 3 && !direct;
  renderSearchDropdown(query, null, shouldSearchMeal);

  if (shouldSearchMeal) {
    state.searchTimer = setTimeout(async () => {
      state.searchController = new AbortController();
      try {
        const matches = await searchMealText(trimmed, state.prefs.translationId, state.searchController.signal);
        if (dom.globalSearchInput.value.trim() === trimmed) {
          renderSearchDropdown(query, matches, false);
        }
      } catch (err) {
        if (err.name !== 'AbortError') renderSearchDropdown(query, [], false);
      }
    }, 360);
  }
}

// ============================================================================
// Drawers, Responsive Sidebar & Routing
// ============================================================================
function isMobileViewport() {
  return window.innerWidth <= 960;
}

function toggleSidebar() {
  if (isMobileViewport()) {
    const opening = !dom.sidebar.classList.contains('mobile-open');
    dom.sidebar.classList.toggle('mobile-open', opening);
    dom.drawerBackdrop.classList.toggle('hidden', !opening);
  } else {
    const collapsed = dom.sidebar.classList.toggle('collapsed');
    dom.readerMain.classList.toggle('sidebar-collapsed', collapsed);
    setTimeout(() => {
      if (state.prefs.okTakibi) positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
    }, 260);
  }
}

function closeMobileSidebar() {
  dom.sidebar.classList.remove('mobile-open');
  if (dom.settingsDrawer.classList.contains('hidden')) {
    dom.drawerBackdrop.classList.add('hidden');
  }
}

function openSettingsDrawer() {
  dom.settingsDrawer.classList.remove('hidden');
  dom.drawerBackdrop.classList.remove('hidden');
  dom.settingsToggleBtn.setAttribute('aria-expanded', 'true');
  dom.settingsToggleBtn.classList.add('active');
}

function closeSettingsDrawer() {
  dom.settingsDrawer.classList.add('hidden');
  if (!dom.sidebar.classList.contains('mobile-open')) {
    dom.drawerBackdrop.classList.add('hidden');
  }
  dom.settingsToggleBtn.setAttribute('aria-expanded', 'false');
  dom.settingsToggleBtn.classList.remove('active');
}

function parseRouteFromHash() {
  const hash = window.location.hash || '';
  const pageMatch = hash.match(/^#page\/(\d{1,3})$/);
  if (pageMatch) {
    return { type: 'page', page: Number(pageMatch[1]) };
  }
  const surahMatch = hash.match(/^#surah\/(\d{1,3})(?:\/(\d{1,3}))?$/);
  if (surahMatch) {
    return {
      type: 'surah',
      surah: Number(surahMatch[1]),
      ayah: surahMatch[2] ? Number(surahMatch[2]) : null
    };
  }
  if (isPageBasedMode(state.prefs.viewMode)) {
    return { type: 'page', page: state.prefs.lastRead?.page || 1 };
  }
  return { type: 'surah', surah: state.prefs.lastRead?.surah || 1, ayah: null };
}

// ============================================================================
// Event Wiring
// ============================================================================
function bindEvents() {
  dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
  dom.drawerBackdrop.addEventListener('click', () => {
    closeMobileSidebar();
    closeSettingsDrawer();
  });

  dom.sidebarTabs.forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      state.activeSidebarTab = tabBtn.dataset.tab;
      renderSidebar();
    });
  });

  dom.surahFilterInput.addEventListener('input', (e) => {
    state.surahFilterQuery = e.target.value;
    renderSidebar();
  });

  dom.lastReadBtn.addEventListener('click', () => {
    const lr = state.prefs.lastRead;
    if (!lr) return;
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(lr.page || getSurahMeta(lr.surah).page, lr.surah, lr.ayah);
    } else {
      loadSurah(lr.surah, lr.ayah);
    }
  });

  dom.sidebarList.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-del-bm]');
    if (delBtn) {
      const [s, a] = delBtn.dataset.delBm.split(':').map(Number);
      toggleBookmark(s, a);
      return;
    }

    const surahBtn = e.target.closest('[data-surah]');
    if (surahBtn) {
      loadSurah(Number(surahBtn.dataset.surah));
      return;
    }

    const juzBtn = e.target.closest('[data-juz-page]');
    if (juzBtn) {
      if (isPageBasedMode(state.prefs.viewMode)) {
        loadPage(
          Number(juzBtn.dataset.juzPage),
          Number(juzBtn.dataset.juzSurah),
          Number(juzBtn.dataset.juzAyah)
        );
      } else {
        loadSurah(Number(juzBtn.dataset.juzSurah), Number(juzBtn.dataset.juzAyah));
      }
      return;
    }

    const bmBtn = e.target.closest('[data-bm-surah]');
    if (bmBtn) {
      if (isPageBasedMode(state.prefs.viewMode)) {
        loadPage(
          Number(bmBtn.dataset.bmPage),
          Number(bmBtn.dataset.bmSurah),
          Number(bmBtn.dataset.bmAyah)
        );
      } else {
        loadSurah(Number(bmBtn.dataset.bmSurah), Number(bmBtn.dataset.bmAyah));
      }
    }
  });

  // Topbar layout switcher
  dom.viewMushafBtn.addEventListener('click', () => applyViewMode('mushaf'));
  dom.viewMushafMealBtn.addEventListener('click', () => applyViewMode('mushaf-meal'));
  dom.viewAyahBtn.addEventListener('click', () => applyViewMode('ayah'));

  // Ok Takibi quick toggle
  dom.okTakibiToggleBtn.addEventListener('click', () => {
    state.prefs.okTakibi = !state.prefs.okTakibi;
    savePrefs(state.prefs);
    applyOkTakibiSettings();
    showToast(state.prefs.okTakibi ? 'Ok Takibi açıldı' : 'Ok Takibi kapatıldı');
  });

  // Theme cycle
  dom.themeCycleBtn.addEventListener('click', () => {
    const order = ['light', 'sepia', 'dark'];
    const labels = { light: 'Gündüz (Parşömen)', sepia: 'Klasik Mushaf', dark: 'Gece Modu' };
    const next = order[(order.indexOf(state.prefs.theme) + 1) % order.length];
    applyTheme(next);
    showToast(`Tema: ${labels[next]}`);
  });

  // Settings Drawer
  dom.settingsToggleBtn.addEventListener('click', () => {
    if (dom.settingsDrawer.classList.contains('hidden')) openSettingsDrawer();
    else closeSettingsDrawer();
  });
  dom.heroLayoutBtn.addEventListener('click', openSettingsDrawer);
  dom.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);

  dom.layoutChips.forEach((chip) => {
    chip.addEventListener('click', () => applyViewMode(chip.dataset.setLayout));
  });

  dom.alignChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.prefs.mushafAlign = chip.dataset.setAlign;
      savePrefs(state.prefs);
      applyTypography();
      renderVerses();
    });
  });

  dom.toggleOkTakibi.addEventListener('change', (e) => {
    state.prefs.okTakibi = e.target.checked;
    savePrefs(state.prefs);
    applyOkTakibiSettings();
  });

  dom.okColorChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.prefs.okColor = chip.dataset.okColor;
      savePrefs(state.prefs);
      applyOkTakibiSettings();
    });
  });

  dom.themeChips.forEach((chip) => {
    chip.addEventListener('click', () => applyTheme(chip.dataset.setTheme));
  });

  dom.toggleMushafLines.addEventListener('change', (e) => {
    state.prefs.mushafLines = e.target.checked;
    savePrefs(state.prefs);
    renderVerses();
  });

  dom.toggleTranslation.addEventListener('change', (e) => {
    state.prefs.showTranslation = e.target.checked;
    savePrefs(state.prefs);
    renderVerses();
  });

  dom.toggleTransliteration.addEventListener('change', (e) => {
    state.prefs.showTransliteration = e.target.checked;
    savePrefs(state.prefs);
    renderVerses();
  });

  dom.toggleAutoScroll.addEventListener('change', (e) => {
    state.prefs.autoScroll = e.target.checked;
    savePrefs(state.prefs);
  });

  dom.translationSelect.addEventListener('change', (e) => {
    state.prefs.translationId = e.target.value;
    savePrefs(state.prefs);
    if (isPageBasedMode(state.prefs.viewMode)) loadPage(state.currentPageNumber);
    else loadSurah(state.currentSurahNumber);
    showToast(`Meal değiştirildi: ${getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '')}`);
  });

  dom.arabicSizeRange.addEventListener('input', (e) => {
    state.prefs.arabicSize = Number(e.target.value);
    applyTypography();
    savePrefs(state.prefs);
  });

  dom.lineHeightRange.addEventListener('input', (e) => {
    state.prefs.mushafLineHeight = Number(e.target.value);
    applyTypography();
    savePrefs(state.prefs);
  });

  dom.mealSizeRange.addEventListener('input', (e) => {
    state.prefs.mealSize = Number(e.target.value);
    applyTypography();
    savePrefs(state.prefs);
  });

  // Reciter Modal
  dom.heroReciterBtn.addEventListener('click', openReciterModal);
  dom.playerReciterBtn.addEventListener('click', openReciterModal);
  dom.settingsOpenRecitersBtn.addEventListener('click', () => {
    closeSettingsDrawer();
    openReciterModal();
  });
  dom.closeReciterModalBtn.addEventListener('click', closeReciterModal);
  dom.reciterModal.addEventListener('click', (e) => {
    if (e.target === dom.reciterModal) closeReciterModal();
  });
  dom.reciterSearchInput.addEventListener('input', (e) => renderReciterGrid(e.target.value));
  dom.reciterGrid.addEventListener('click', (e) => {
    const card = e.target.closest('[data-reciter-id]');
    if (!card) return;
    applyReciter(card.dataset.reciterId, true);
    closeReciterModal();
  });

  // Mehmet Çevik Hoca Hatim Panel Controls
  dom.hatimJuzSelect.addEventListener('change', (e) => {
    const juz = Number(e.target.value);
    renderHatimEmbed(juz);
    const juzInfo = JUZ_LIST.find((j) => j.juz === juz);
    if (juzInfo && isPageBasedMode(state.prefs.viewMode)) {
      loadPage(juzInfo.page, juzInfo.surah, juzInfo.ayah);
    }
  });

  dom.toggleHatimEmbedBtn.addEventListener('click', () => {
    state.hatimEmbedVisible = !state.hatimEmbedVisible;
    dom.hatimEmbedWrap.classList.toggle('hidden', !state.hatimEmbedVisible);
    dom.toggleHatimEmbedBtn.textContent = state.hatimEmbedVisible ? '▾' : '▸';
  });

  dom.customMp3Input.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    player.playCustomFile(blobUrl, file.name);
    showToast(`Yerel ses kaydı oynatılıyor: ${file.name}`);
  });

  // Hero play button
  dom.heroPlaySurahBtn.addEventListener('click', () => player.togglePlayPause());

  // Footer Prev / Next & Page Jump
  dom.prevNavBtn.addEventListener('click', () => {
    if (isPageBasedMode(state.prefs.viewMode)) {
      if (state.currentPageNumber > 1) loadPage(state.currentPageNumber - 1);
    } else if (state.currentSurahNumber > 1) {
      loadSurah(state.currentSurahNumber - 1);
    }
  });

  dom.nextNavBtn.addEventListener('click', () => {
    if (isPageBasedMode(state.prefs.viewMode)) {
      if (state.currentPageNumber < 604) loadPage(state.currentPageNumber + 1);
    } else if (state.currentSurahNumber < 114) {
      loadSurah(state.currentSurahNumber + 1);
    }
  });

  dom.pageJumpInput.addEventListener('change', () => {
    const p = Math.max(1, Math.min(604, Number(dom.pageJumpInput.value) || 1));
    loadPage(p);
  });

  // Verses Surface Click & Double-Click Delegation
  dom.versesContent.addEventListener('click', (e) => {
    const playBtn = e.target.closest('[data-play-index]');
    if (playBtn) {
      player.playAyahIndex(Number(playBtn.dataset.playIndex));
      return;
    }

    const bmBtn = e.target.closest('[data-bookmark-surah]');
    if (bmBtn) {
      toggleBookmark(
        Number(bmBtn.dataset.bookmarkSurah),
        Number(bmBtn.dataset.bookmarkAyah),
        Number(bmBtn.dataset.bookmarkPage)
      );
      return;
    }

    const copyBtn = e.target.closest('[data-copy-index]');
    if (copyBtn && state.currentData) {
      const ayah = state.currentData.ayahs[Number(copyBtn.dataset.copyIndex)];
      if (ayah) {
        const meta = getSurahMeta(ayah.surahNumber);
        const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
        const text = `${ayah.arabic}\n\n${ayah.translation}\n— ${meta.tr} Suresi, ${ayah.numberInSurah}. Ayet (${mealName})`;
        navigator.clipboard
          ?.writeText(text)
          .then(() => showToast('Ayet ve meali panoya kopyalandı.'))
          .catch(() => showToast('Kopyalama desteklenmiyor.'));
      }
      return;
    }

    // Clicking a specific word moves the Ok Takibi arrow right to that word!
    const wordSpan = e.target.closest('.q-word');
    if (wordSpan && state.prefs.okTakibi) {
      positionOkPointer(Number(wordSpan.dataset.ayahIdx), Number(wordSpan.dataset.wordIdx));
    }

    const mushafSpan = e.target.closest('[data-mushaf-index]');
    if (mushafSpan) {
      const idx = Number(mushafSpan.dataset.mushafIndex);
      if (state.prefs.viewMode === 'mushaf' || state.prefs.viewMode === 'arabic-only') {
        openMushafInspector(idx);
      } else {
        player.playAyahIndex(idx);
      }
      return;
    }

    const mealRow = e.target.closest('[data-meal-row-index]');
    if (mealRow) {
      player.playAyahIndex(Number(mealRow.dataset.mealRowIndex));
    }
  });

  dom.versesContent.addEventListener('dblclick', (e) => {
    const mushafSpan = e.target.closest('[data-mushaf-index]');
    if (mushafSpan) {
      player.loadIndex(Number(mushafSpan.dataset.mushafIndex), true);
    }
  });

  // Mushaf Inspector buttons
  dom.inspectorCloseBtn.addEventListener('click', closeMushafInspector);
  dom.inspectorPlayBtn.addEventListener('click', () => {
    if (state.selectedMushafAyah) {
      player.loadIndex(state.selectedMushafAyah.index, true);
    }
  });
  dom.inspectorBookmarkBtn.addEventListener('click', () => {
    if (state.selectedMushafAyah) {
      toggleBookmark(
        state.selectedMushafAyah.surahNumber,
        state.selectedMushafAyah.numberInSurah,
        state.selectedMushafAyah.page
      );
    }
  });

  // Global search
  dom.globalSearchInput.addEventListener('input', handleGlobalSearchInput);
  dom.globalSearchInput.addEventListener('focus', () => {
    if (dom.globalSearchInput.value.trim()) handleGlobalSearchInput();
  });
  dom.globalSearchDropdown.addEventListener('click', (e) => {
    const pageItem = e.target.closest('[data-jump-page]');
    if (pageItem) {
      dom.globalSearchDropdown.classList.add('hidden');
      dom.globalSearchInput.value = '';
      if (!isPageBasedMode(state.prefs.viewMode)) applyViewMode('mushaf', false);
      loadPage(Number(pageItem.dataset.jumpPage));
      return;
    }

    const item = e.target.closest('[data-jump-surah]');
    if (!item) return;
    const surah = Number(item.dataset.jumpSurah);
    const ayah = item.dataset.jumpAyah ? Number(item.dataset.jumpAyah) : null;
    dom.globalSearchDropdown.classList.add('hidden');
    dom.globalSearchInput.value = '';
    loadSurah(surah, ayah);
  });

  document.addEventListener('click', (e) => {
    if (!dom.globalSearchWrap.contains(e.target)) {
      dom.globalSearchDropdown.classList.add('hidden');
    }
  });

  // Audio Player Controls
  dom.playerPlayPauseBtn.addEventListener('click', () => player.togglePlayPause());
  dom.playerPrevBtn.addEventListener('click', () => player.prev());
  dom.playerNextBtn.addEventListener('click', () => player.next());
  dom.playerSeekBar.addEventListener('input', (e) => player.seekToPercent(Number(e.target.value)));
  dom.playerRepeatBtn.addEventListener('click', () => {
    const mode = player.cycleRepeatMode();
    const names = { none: 'Tekrar kapalı', ayah: 'Ayet tekrarı açık', surah: 'Sayfa / Sure tekrarı açık' };
    showToast(names[mode]);
  });
  dom.playerSpeedBtn.addEventListener('click', () => {
    const rate = player.cyclePlaybackRate();
    showToast(`Tilavet hızı: ${rate}x`);
  });
  dom.playerMuteBtn.addEventListener('click', () => player.toggleMute());
  dom.playerVolumeBar.addEventListener('input', (e) => player.setVolume(Number(e.target.value)));

  // Re-align Ok Takibi pointer on resize
  window.addEventListener('resize', () => {
    if (state.prefs.okTakibi) {
      positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
    }
  });

  // Hash navigation
  window.addEventListener('hashchange', () => {
    const route = parseRouteFromHash();
    if (route.type === 'page' && route.page !== state.currentPageNumber) {
      if (!isPageBasedMode(state.prefs.viewMode)) applyViewMode('mushaf', false);
      loadPage(route.page, null, null, false);
    } else if (route.type === 'surah') {
      loadSurah(route.surah, route.ayah, false);
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      closeReciterModal();
      closeSettingsDrawer();
      closeMushafInspector();
      dom.globalSearchDropdown.classList.add('hidden');
      return;
    }

    if (e.key === '/' && !isTyping) {
      e.preventDefault();
      dom.globalSearchInput.focus();
      return;
    }

    if (isTyping) return;

    if (e.code === 'Space') {
      e.preventDefault();
      player.togglePlayPause();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      player.next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      player.prev();
    } else if (e.key === 'PageDown' && isPageBasedMode(state.prefs.viewMode)) {
      e.preventDefault();
      if (state.currentPageNumber < 604) loadPage(state.currentPageNumber + 1);
    } else if (e.key === 'PageUp' && isPageBasedMode(state.prefs.viewMode)) {
      e.preventDefault();
      if (state.currentPageNumber > 1) loadPage(state.currentPageNumber - 1);
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================
function init() {
  populateTranslationSelect();
  populateHatimJuzSelect();
  applyTheme(state.prefs.theme);
  applyTypography();
  applyOkTakibiSettings();

  dom.toggleMushafLines.checked = state.prefs.mushafLines;
  dom.toggleTranslation.checked = state.prefs.showTranslation;
  dom.toggleTransliteration.checked = state.prefs.showTransliteration;
  dom.toggleAutoScroll.checked = state.prefs.autoScroll;

  applyViewMode(state.prefs.viewMode, false);
  applyReciter(state.prefs.reciterId, false);
  updateBookmarkBadge();
  updateLastReadBanner();
  renderSidebar();
  bindEvents();

  const route = parseRouteFromHash();
  if (route.type === 'page') {
    loadPage(route.page, null, null, false);
  } else {
    loadSurah(route.surah, route.ayah, false);
  }
}

init();
