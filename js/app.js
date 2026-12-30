/**
 * Kur'ân-ı Kerîm — Main Application Controller
 * - Minimal Collapsible Topbar Surah/Juz/Bookmarks Dropdown (zero permanent sidebar)
 * - Herkülnağme-Inspired Split Mushaf + Suat Yıldırım Meal View, plus Single Mushaf,
 *   2-Page Open Mushaf Spread, Ayah List, and Arabic-Only layouts
 * - 30-Juz Quick Jump & Hatim Position Bar beneath Mushaf
 * - Word-by-word RTL Ok Takibi & Minimal Collapsible Bottom Player
 */

import { createCurl, playPageTurnSound } from './pageflip.js?v=20261230b';
import {
  SURAHS,
  JUZ_LIST,
  TRANSLATIONS,
  TR_RESTRICTED_TRANSLATIONS,
  TR_DEFAULT_TRANSLATION,
  getAvailableTranslations,
  RECITERS,
  BESMELE_ARABIC,
  normalizeTurkish,
  toArabicDigits,
  getSurahMeta,
  getReciterById,
  getTranslationName,
  tokenizeArabicWords,
  computeArabicWordWeight,
  getSajdaInfo,
  getSekteInfo,
  getJuzStartAt,
  WAQF_MARKS
} from './data.js?v=20261230b';
import {
  fetchSurah,
  fetchMushafPage,
  searchMealText,
  isPageCached,
  fetchSingleAyahTranslation
} from './api.js?v=20261230b';
import { RecitationPlayer, buildAudioCandidates } from './player.js?v=20261230b';
import { HafizlikController } from './hafizlik.js?v=20261230b';
import { ClipStudio } from './clip.js?v=20261230b';
import { MealAudioController } from './mealAudio.js?v=20261230b';
import { PrayerTimesController } from './prayerTimes.js?v=20261230b';
import { TvCastController, renderQrSvg } from './tvCast.js?v=20261230b';
import { initUfukExtras } from './ufukExtras.js?v=20261230b';
import {
  TAFSIR_SOURCES,
  fetchSurahTafsir,
  renderTafsirParagraphsHtml,
  getTafsirSource,
  filterTafsirByAyah,
  filterTafsirByAyahRange
} from './tafsir.js?v=20261230b';
import {
  analyzeAudioBlob,
  analyzeReciterUrls,
  compareAcousticMetrics,
  drawWaveformCanvas
} from './audioCompare.js?v=20261230b';
import {
  FADE_STEPS,
  getSrsEntry,
  recordSrsRating,
  getDueSrsItems,
  getGoalState,
  setDailyTarget,
  recordGoalProgress,
  splitAyahIntoChunks,
  buildChainSequence,
  findMutashabihat
} from './hafizTools.js?v=20261230b';

const PREFS_KEY = 'kuran_prefs_v3';

const DEFAULT_PREFS = {
  theme: 'light', // 'light' | 'sepia' | 'dark'
  viewMode: 'mushaf-meal', // Herkülnağme default: Mushaf + Suat Yıldırım Meal side-by-side
  mushafAlign: 'justify',
  mushafLines: false, // Clean Herkülnağme editorial parchment by default (toggleable!)
  mushafLineHeight: 2.35,
  arabicFont: 'scheherazade', // Tek Mushaf hattı: Medine Mushaf Hattı (Scheherazade New)
  okTakibi: true,
  okColor: 'red',
  okSyncFineTune: 0, // Balanced center (-20..+20%) fine-tuning around natural active-speech window
  playerCollapsed: false,
  reciterId: 'abdulbasit_murattal',
  translationId: 'tr.yildirim', // Default: Prof. Dr. Suat Yıldırım
  showTranslation: true,
  showTransliteration: false,
  autoScroll: true,
  pageTurnSound: true,
  resumeBehavior: 'ask', // 'ask' | 'auto' | 'start'
  hasSavedReading: false,
  volume: 1,
  layers: { arabic: true, meal: true, tafsir: false },
  arabicSize: 32,
  mealSize: 15,
  bookmarks: [],
  lastRead: { page: 1, surah: 1, ayah: 1 }
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    const validMeal = TRANSLATIONS.some((t) => t.id === parsed.translationId)
      ? parsed.translationId
      : DEFAULT_PREFS.translationId;
    const validViewMode = parsed.viewMode === 'arabic-only' ? 'mushaf-meal' : (parsed.viewMode || DEFAULT_PREFS.viewMode);
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      viewMode: validViewMode,
      translationId: validMeal,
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
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const VIEW_MODE_LABELS = {
  'mushaf-meal': 'Mushaf + Meal',
  mushaf: 'Tek Sayfa',
  'mushaf-double': '2 Sayfa',
  'arabic-only': 'Sure Akışı',
  'meal-only': 'Sadece Meal',
  'tafsir-only': 'Sadece Tefsir',
  'combined-layers': 'Arapça + Meal + Tefsir',
  ayah: 'Ayetler'
};

function getDynamicModeLabel(mode) {
  if (mode === 'combined-layers') {
    const l = state.prefs.layers || { arabic: true, meal: true, tafsir: true };
    const parts = [];
    if (l.arabic) parts.push('Arapça');
    if (l.meal) parts.push('Meal');
    if (l.tafsir) parts.push('Tefsir');
    return parts.join(' + ') || 'Mushaf + Meal';
  }
  return VIEW_MODE_LABELS[mode] || 'Görünüm';
}

function isPageBasedMode(mode) {
  return mode !== 'tafsir-only';
}

function isDoublePageMode(mode) {
  return mode === 'mushaf-double';
}

function normalizeSpreadStart(page) {
  const p = Math.max(1, Math.min(604, Number(page) || 1));
  if (p === 604) return 603;
  return p % 2 === 0 ? p - 1 : p;
}

// ============================================================================
// State & DOM
// ============================================================================
const state = {
  prefs: loadPrefs(),
  currentPageNumber: 1,
  currentPages: [],
  currentSurahNumber: 1,
  currentJuzNumber: 1,
  currentData: null,
  wordWeightsByAyah: [],
  okPosition: { ayahIdx: 0, wordIdx: 0 },
  activeSidebarTab: 'surahs',
  surahFilterQuery: '',
  selectedMushafAyah: null,
  fetchController: null,
  searchController: null,
  searchTimer: null,
  pendingAutoPlay: false
};

const dom = {
  html: document.documentElement,
  body: document.body,
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  readerContainer: document.getElementById('readerContainer'),

  // Topbar Surah Dropdown & Page Stepper
  surahMenuWrap: document.getElementById('surahMenuWrap'),
  surahMenuBtn: document.getElementById('surahMenuBtn'),
  surahTriggerName: document.getElementById('surahTriggerName'),
  surahTriggerMeta: document.getElementById('surahTriggerMeta'),
  surahPopover: document.getElementById('surahPopover'),
  sidebarTabs: document.querySelectorAll('.sidebar-tab'),
  sidebarFilterWrap: document.getElementById('sidebarFilterWrap'),
  surahFilterInput: document.getElementById('surahFilterInput'),
  surahFilterAyahInput: document.getElementById('surahFilterAyahInput'),
  surahFilterGoBtn: document.getElementById('surahFilterGoBtn'),
  sidebarList: document.getElementById('sidebarList'),
  bookmarkCountBadge: document.getElementById('bookmarkCountBadge'),
  lastReadBar: document.getElementById('lastReadBar'),
  lastReadBtn: document.getElementById('lastReadBtn'),
  lastReadVal: document.getElementById('lastReadVal'),

  topPageStepper: document.getElementById('topPageStepper'),
  topNextPageBtn: document.getElementById('topNextPageBtn'),
  topPrevPageBtn: document.getElementById('topPrevPageBtn'),
  topPageInput: document.getElementById('topPageInput'),

  // Topbar Search & Actions
  globalSearchWrap: document.getElementById('globalSearchWrap'),
  globalSearchInput: document.getElementById('globalSearchInput'),
  globalSearchDropdown: document.getElementById('globalSearchDropdown'),
  viewModeDropdown: document.getElementById('viewModeDropdown'),
  viewModeTriggerBtn: document.getElementById('viewModeTriggerBtn'),
  viewModeTriggerLabel: document.getElementById('viewModeTriggerLabel'),
  viewModePopover: document.getElementById('viewModePopover'),
  viewModeItems: document.querySelectorAll('.view-mode-item'),
  layerArabicCheck: document.getElementById('layerArabicCheck'),
  layerMealCheck: document.getElementById('layerMealCheck'),
  layerTafsirCheck: document.getElementById('layerTafsirCheck'),
  topPlayBtn: document.getElementById('topPlayBtn'),
  topPlayLabel: document.getElementById('topPlayLabel'),
  okTakibiToggleBtn: document.getElementById('okTakibiToggleBtn'),
  hafizlikToggleBtn: document.getElementById('hafizlikToggleBtn'),
  mobileSearchToggleBtn: document.getElementById('mobileSearchToggleBtn'),
  themeCycleBtn: document.getElementById('themeCycleBtn'),
  themeIconSun: document.querySelector('.theme-icon-sun'),
  themeIconMoon: document.querySelector('.theme-icon-moon'),
  settingsToggleBtn: document.getElementById('settingsToggleBtn'),

  // Hafızlık Modu & Kıraat Kontrolü Panel
  hafizlikPanel: document.getElementById('hafizlikPanel'),
  hafizMicBtn: document.getElementById('hafizMicBtn'),
  hafizMicLabel: document.getElementById('hafizMicLabel'),
  hafizMaskGroup: document.getElementById('hafizMaskGroup'),
  hafizStartSelect: document.getElementById('hafizStartSelect'),
  hafizEndSelect: document.getElementById('hafizEndSelect'),
  hafizHintBtn: document.getElementById('hafizHintBtn'),
  hafizListenReciterBtn: document.getElementById('hafizListenReciterBtn'),
  hafizResetBtn: document.getElementById('hafizResetBtn'),
  hafizCloseBtn: document.getElementById('hafizCloseBtn'),
  hafizTargetBadge: document.getElementById('hafizTargetBadge'),
  hafizScoreText: document.getElementById('hafizScoreText'),
  hafizHeardText: document.getElementById('hafizHeardText'),
  hafizHideMealCheck: document.getElementById('hafizHideMealCheck'),
  hafizAutoPlayCheck: document.getElementById('hafizAutoPlayCheck'),
  hafizRecordVoiceBtn: document.getElementById('hafizRecordVoiceBtn'),
  hafizPlayVoiceBtn: document.getElementById('hafizPlayVoiceBtn'),
  hafizMistakeStrip: document.getElementById('hafizMistakeStrip'),

  // Reader Surface & Slim Header
  surahSlimHeader: document.getElementById('surahSlimHeader'),
  surahSlimTitle: document.getElementById('surahSlimTitle'),
  surahSlimMeta: document.getElementById('surahSlimMeta'),
  surahSlimAr: document.getElementById('surahSlimAr'),
  bismillahBanner: document.getElementById('bismillahBanner'),
  statusBanner: document.getElementById('statusBanner'),
  versesSurface: document.getElementById('versesSurface'),
  versesContent: document.getElementById('versesContent'),
  okPointer: document.getElementById('okPointer'),

  // Herkülnağme Bottom Position & 30-Juz Card
  mushafPositionCard: document.getElementById('mushafPositionCard'),
  positionPageVal: document.getElementById('positionPageVal'),
  positionPctVal: document.getElementById('positionPctVal'),
  positionProgressFill: document.getElementById('positionProgressFill'),
  prevNavBtn: document.getElementById('prevNavBtn'),
  prevNavName: document.getElementById('prevNavName'),
  nextNavBtn: document.getElementById('nextNavBtn'),
  nextNavName: document.getElementById('nextNavName'),
  juzStrip: document.getElementById('juzStrip'),

  // Settings Drawer
  settingsDrawer: document.getElementById('settingsDrawer'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  layoutChips: document.querySelectorAll('.layout-chip'),
  alignChips: document.querySelectorAll('.align-chip'),
  okColorChips: document.querySelectorAll('.ok-color-chip'),
  themeChips: document.querySelectorAll('.theme-chip'),
  toggleOkTakibi: document.getElementById('toggleOkTakibi'),
  okSpeedRange: document.getElementById('okSpeedRange'),
  okSpeedValue: document.getElementById('okSpeedValue'),
  togglePageTurnSound: document.getElementById('togglePageTurnSound'),
  togglePauseOnLanding: document.getElementById('togglePauseOnLanding'),
  toggleMushafLines: document.getElementById('toggleMushafLines'),
  toggleTranslation: document.getElementById('toggleTranslation'),
  toggleTransliteration: document.getElementById('toggleTransliteration'),
  toggleAutoScroll: document.getElementById('toggleAutoScroll'),
  translationSelect: document.getElementById('translationSelect'),
  arabicFontSelect: document.getElementById('arabicFontSelect'),
  arabicSizeRange: document.getElementById('arabicSizeRange'),
  arabicSizeValue: document.getElementById('arabicSizeValue'),
  lineHeightRange: document.getElementById('lineHeightRange'),
  lineHeightValue: document.getElementById('lineHeightValue'),
  mealSizeRange: document.getElementById('mealSizeRange'),
  mealSizeValue: document.getElementById('mealSizeValue'),
  settingsOpenRecitersBtn: document.getElementById('settingsOpenRecitersBtn'),
  settingsReciterLabel: document.getElementById('settingsReciterLabel'),
  customMp3Input: document.getElementById('customMp3Input'),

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
  inspectorModeMealBtn: document.getElementById('inspectorModeMealBtn'),
  inspectorModeTafsirBtn: document.getElementById('inspectorModeTafsirBtn'),
  inspectorSourceSelect: document.getElementById('inspectorSourceSelect'),

  // Minimal Collapsible Audio Player
  audioPlayer: document.getElementById('audioPlayer'),
  playerReciterPopover: document.getElementById('playerReciterPopover'),
  playerReciterCount: document.getElementById('playerReciterCount'),
  playerReciterSearch: document.getElementById('playerReciterSearch'),
  playerReciterList: document.getElementById('playerReciterList'),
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
  hatimSyncWrap: document.getElementById('hatimSyncWrap'),
  hatimSyncBackBtn: document.getElementById('hatimSyncBackBtn'),
  hatimSyncFwdBtn: document.getElementById('hatimSyncFwdBtn'),
  playerTimeLabel: document.getElementById('playerTimeLabel'),
  playerMuteBtn: document.getElementById('playerMuteBtn'),
  playerVolumeSlider: document.getElementById('playerVolumeSlider'),
  playerVolumePct: document.getElementById('playerVolumePct'),
  playerCollapseBtn: document.getElementById('playerCollapseBtn'),

  playerMiniPill: document.getElementById('playerMiniPill'),
  miniPlayPauseBtn: document.getElementById('miniPlayPauseBtn'),
  miniReciterAvatar: document.getElementById('miniReciterAvatar'),
  playerExpandBtn: document.getElementById('playerExpandBtn'),
  miniPlayerLabel: document.getElementById('miniPlayerLabel'),

  toastContainer: document.getElementById('toastContainer')
};

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

// ============================================================================
// Ok Takibi (Word-by-Word RTL Reading Pointer)
// ============================================================================
function buildWordSpansHtml(arabicText, ayahIdx) {
  const words = tokenizeArabicWords(arabicText);
  const rawWeights = words.map((w, idx) => computeArabicWordWeight(w, idx === words.length - 1));
  const totalWeight = rawWeights.reduce((acc, v) => acc + v, 0) || 1;
  let running = 0;
  const thresholds = rawWeights.map((w) => {
    running += w;
    return running / totalWeight;
  });
  state.wordWeightsByAyah[ayahIdx] = thresholds;

  const formatWaqfInWord = (w) => {
    const escaped = escapeHtml(w);
    return escaped.replace(/([\u06D6-\u06DC])/g, (ch) => {
      const info = WAQF_MARKS[ch];
      const tip = info ? `${info.name}: ${info.desc}` : 'Vakıf işareti';
      return `<span class="waqf-sign" title="${escapeHtml(tip)}">${ch}</span>`;
    });
  };

  return words
    .map(
      (word, wIdx) =>
        `<span class="q-word" data-ayah-idx="${ayahIdx}" data-word-idx="${wIdx}">${formatWaqfInWord(word)}</span>`
    )
    .join(' ');
}

/** Besmele as Ok Takibi word spans, keyed "b{ayahIdx}" for the following ayah 1. */
function buildBesmeleSpansHtml(ayahIdx) {
  return buildWordSpansHtml(BESMELE_ARABIC, `b${ayahIdx}`);
}

function getWordIndexForProgress(ayahIdx, rawProgress, fromEnvelope = false) {
  const thresholds = state.wordWeightsByAyah[ayahIdx];
  if (!thresholds || !thresholds.length) return 0;

  const lead = (Number(state.prefs.okSyncFineTune) || 0) / 100;
  let adjusted;

  if (fromEnvelope) {
    // Vocal speech-envelope already excludes leading silence, mid-ayah breath pauses, and trailing silence
    adjusted = Math.max(0, Math.min(1, rawProgress + lead));
  } else {
    const reciter = getReciterById(state.prefs.reciterId);
    const profile = reciter?.syncProfile || { activeStart: 0.02, activeEnd: 0.92 };
    const normalized = (rawProgress - profile.activeStart) / Math.max(0.1, profile.activeEnd - profile.activeStart);
    adjusted = Math.max(0, Math.min(1, normalized + lead));
  }

  for (let i = 0; i < thresholds.length; i++) {
    if (adjusted <= thresholds[i]) return i;
  }
  return thresholds.length - 1;
}

function hideOkPointer() {
  dom.okPointer.classList.add('hidden');
  document.querySelectorAll('.q-word.ok-active').forEach((el) => el.classList.remove('ok-active'));
}

function getVisibleAyahIndexForItem(item) {
  if (!item || !state.currentData?.ayahs?.length) return -1;
  return state.currentData.ayahs.findIndex(
    (a) => a.surahNumber === Number(item.surahNumber) && a.numberInSurah === Number(item.ayahInSurah)
  );
}

function getVisibleAyahIndexForPlayerIndex(playerIdx) {
  const item = player.playlist?.[playerIdx];
  if (!item) return -1;
  return getVisibleAyahIndexForItem(item);
}

function playVisibleAyahIndex(domIdx) {
  const visibleAyahs = state.currentData?.ayahs || [];
  if (!visibleAyahs.length) return;
  const bounded = Math.max(0, Math.min(visibleAyahs.length - 1, Number(domIdx) || 0));
  const target = visibleAyahs[bounded];
  const samePlaylist =
    player.playlist?.length === visibleAyahs.length &&
    target &&
    player.playlist[bounded]?.surahNumber === target.surahNumber &&
    player.playlist[bounded]?.ayahInSurah === target.numberInSurah;
  if (!samePlaylist) {
    player.setPlaylist(visibleAyahs, bounded, { preserveIfPlaying: false });
    player.loadIndex(bounded, true);
  } else {
    player.playAyahIndex(bounded);
  }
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

  // Mobilde dahili kaydırmalı Mushaf alanında kelime dışarıda kaldıysa görünür alana yumuşak kaydır
  const scrollBox = wordEl.closest('.mushaf-flow');
  if (scrollBox && scrollBox.scrollHeight > scrollBox.clientHeight + 4) {
    const boxRect = scrollBox.getBoundingClientRect();
    const wRect0 = wordEl.getBoundingClientRect();
    if (wRect0.top < boxRect.top + 8 || wRect0.bottom > boxRect.bottom - 14) {
      const targetTop = scrollBox.scrollTop + (wRect0.top - boxRect.top) - scrollBox.clientHeight * 0.35;
      scrollBox.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }
  }

  const surfaceRect = dom.versesSurface.getBoundingClientRect();
  const wordRect = wordEl.getBoundingClientRect();

  // Kaydırılabilir Mushaf kutusu dışına taşan okun görünmemesini sağla
  if (scrollBox && scrollBox.scrollHeight > scrollBox.clientHeight + 4) {
    const boxRect = scrollBox.getBoundingClientRect();
    if (wordRect.bottom < boxRect.top + 2 || wordRect.top > boxRect.bottom - 2) {
      dom.okPointer.classList.add('hidden');
      return;
    }
  }

  dom.okPointer.classList.remove('hidden');
  const ptrW = dom.okPointer.offsetWidth || 22;
  const x = wordRect.left - surfaceRect.left + wordRect.width / 2 - ptrW / 2;
  const y = wordRect.bottom - surfaceRect.top + 1;
  dom.okPointer.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
}

function formatOkSpeedLabel(val) {
  const n = Number(val) || 0;
  if (n === 0) return 'Dengeli';
  return n > 0 ? `Hızlı (+%${n})` : `Yavaş (%${n})`;
}

function applyOkTakibiSettings() {
  const enabled = state.prefs.okTakibi;
  const color = state.prefs.okColor || 'red';
  const offset = Number.isFinite(Number(state.prefs.okSyncFineTune)) ? Number(state.prefs.okSyncFineTune) : 0;

  player.setFineTunePercent(offset);

  dom.okTakibiToggleBtn.classList.toggle('active', enabled);
  dom.okTakibiToggleBtn.setAttribute('aria-pressed', String(enabled));
  dom.toggleOkTakibi.checked = enabled;

  if (dom.okSpeedRange) {
    dom.okSpeedRange.value = String(offset);
  }
  if (dom.okSpeedValue) {
    dom.okSpeedValue.textContent = formatOkSpeedLabel(offset);
  }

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

function applyPlayerCollapsed(collapsed) {
  state.prefs.playerCollapsed = Boolean(collapsed);
  savePrefs(state.prefs);

  if (state.prefs.playerCollapsed) {
    closePlayerReciterPopover();
  }

  dom.audioPlayer.classList.toggle('collapsed', state.prefs.playerCollapsed);
  dom.playerMiniPill.classList.toggle('hidden', !state.prefs.playerCollapsed);
  dom.body.classList.toggle('player-collapsed', state.prefs.playerCollapsed);
}

// ============================================================================
// Audio Player Instance
// ============================================================================
let hafizlik = null;
let mealAudio = null;
let _afterReciterAyah = null; // One-shot hook fired when a single ayah finishes (works for full-surah & per-ayah!)

const player = new RecitationPlayer({
  onBeforePlay: () => {
    hafizlik?.releaseAllAudioInputs();
    mealAudio?.pauseHuman();
    if (!mealAudio?.afterArabicEnabled) {
      mealAudio?.stopTts();
    }
  },
  shouldSpeakMealAfterAyah: () =>
    Boolean(_afterReciterAyah) ||
    Boolean(mealAudio?.afterArabicEnabled) ||
    Boolean(hafizlik?.callAndResponse && hafizlik.callAndResponsePhase === 'reciter'),
  onAfterAyahAudio: (item) => {
    if (_afterReciterAyah) {
      const fn = _afterReciterAyah;
      _afterReciterAyah = null;
      player.pause();
      fn(item);
      return false;
    }
    if (hafizlik?.callAndResponse && hafizlik.callAndResponsePhase === 'reciter') {
      player.pause();
      hafizlik.onReciterAyahFinishedForLoop();
      return false;
    }
    return mealAudio?.speakAfterArabicAyah(item);
  },
  onStateChange: (pState) => {
    if (pState.isPlaying || pState.isLoading) {
      hafizlik?.releaseAllAudioInputs();
    }
    updatePlayerUI(pState);
  },
  onAyahChange: (item, idx) => handleActiveAyahChange(item, idx),
  onHatimJuzChange: () => {
    updateTrackSummaryLabel();
  },
  onHatimPageChange: (targetPage) => {
    const p = Math.max(1, Math.min(604, Number(targetPage) || 1));
    if (!isPageBasedMode(state.prefs.viewMode)) {
      applyViewMode('mushaf-meal', false);
    }
    const visiblePages = state.currentPages.map((pg) => pg.pageNumber);
    if (!visiblePages.includes(p)) {
      loadPage(p, null, null, true, { keepHatimPosition: true });
    }
  },
  onExactWord: (ayahIdx, rawWordIdx, segMaxWord) => {
    if (!state.prefs.okTakibi) return;
    const visibleIdx = getVisibleAyahIndexForPlayerIndex(ayahIdx);
    if (visibleIdx < 0) {
      state.lastPlayingWordIdx = rawWordIdx;
      hideOkPointer();
      return;
    }
    const thresholds = state.wordWeightsByAyah[visibleIdx];
    const domCount = thresholds ? thresholds.length : 0;
    if (!domCount) return;

    let mappedIdx = rawWordIdx;
    if (
      segMaxWord &&
      segMaxWord !== domCount &&
      segMaxWord > 1 &&
      segMaxWord <= domCount * 2
    ) {
      mappedIdx = Math.round((rawWordIdx / (segMaxWord - 1)) * (domCount - 1));
    }
    mappedIdx = Math.max(0, Math.min(domCount - 1, mappedIdx));
    state.lastPlayingWordIdx = mappedIdx;

    if (state.okPosition.ayahIdx !== visibleIdx || state.okPosition.wordIdx !== mappedIdx) {
      positionOkPointer(visibleIdx, mappedIdx);
    }
  },
  onProgressFrame: (progress, ayahIdx, fromEnvelope = false) => {
    if (!state.prefs.okTakibi) return;
    const visibleIdx = getVisibleAyahIndexForPlayerIndex(ayahIdx);
    if (visibleIdx < 0) {
      hideOkPointer();
      return;
    }
    const wordIdx = getWordIndexForProgress(visibleIdx, progress, fromEnvelope);
    state.lastPlayingWordIdx = wordIdx;
    if (state.okPosition.ayahIdx !== visibleIdx || state.okPosition.wordIdx !== wordIdx) {
      positionOkPointer(visibleIdx, wordIdx);
    }
  },
  onTimeUpdate: (current, duration) => {
    dom.playerTimeLabel.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    const pct = duration > 0 ? (current / duration) * 100 : 0;
    dom.playerSeekBar.value = String(pct);
  },
  onError: (msg) => showToast(msg),
  onPlaylistEnded: async () => {
    const hasSelectedAyahs = Array.isArray(player.selectedIndices) && player.selectedIndices.length > 0;
    const isFiniteRepeatSession = !player.loopPlaylist && player.repeatMode !== 'surah' && (
      hasSelectedAyahs || player.ayahRepeatCount > 1 || player.repeatScope === 'group'
    );
    if (isFiniteRepeatSession) {
      state.pendingAutoPlay = false;
      const repLabel = player.ayahRepeatCount > 1
        ? (player.repeatScope === 'group' ? ` (${player.ayahRepeatCount} tur)` : ` (${player.ayahRepeatCount}x)`)
        : '';
      if (hasSelectedAyahs) {
        showToast(`Seçili ${player.selectedIndices.length} ayetin tekrarı tamamlandı${repLabel}.`);
      } else {
        showToast(`Sayfa tekrarı tamamlandı${repLabel}.`);
      }
      return;
    }

    const lastPlayed = player.playlist?.[player.playlist.length - 1];
    const lastPlayedPage = lastPlayed?.page || state.currentPageNumber;
    const visiblePages = state.currentPages.map((pg) => pg.pageNumber);
    const viewingPlayingPage = !isPageBasedMode(state.prefs.viewMode) || visiblePages.includes(lastPlayedPage);

    if (!viewingPlayingPage && lastPlayedPage < 604) {
      // Kullanıcı başka bir sayfaya bakarken kari arka planda sonraki sayfadan kesintisiz devam etsin
      try {
        const nextBgPage = await fetchMushafPage(lastPlayedPage + 1, state.prefs.translationId);
        if (nextBgPage?.ayahs?.length) {
          player.setPlaylist(nextBgPage.ayahs, 0, { preserveIfPlaying: false });
          player.loadIndex(0, true);
          return;
        }
      } catch {
        // fallback aşağıya
      }
    }

    if (isDoublePageMode(state.prefs.viewMode)) {
      const nextStart = state.currentPageNumber + 2;
      if (nextStart <= 604) {
        state.pendingAutoPlay = true;
        loadPage(nextStart);
      } else {
        showToast('Hatim tamamlandı. Sadakallahülazîm.');
      }
    } else if (isPageBasedMode(state.prefs.viewMode)) {
      if (state.currentPageNumber < 604) {
        state.pendingAutoPlay = true;
        loadPage(state.currentPageNumber + 1);
      } else {
        showToast('Hatim tamamlandı. Sadakallahülazîm.');
      }
    } else if (state.currentSurahNumber < 114) {
      state.pendingAutoPlay = true;
      loadSurah(state.currentSurahNumber + 1, 1);
    } else {
      showToast('Tilavet tamamlandı.');
    }
  }
});

// ============================================================================
// Hafızlık Modu & Ücretsiz Kıraat Kontrolü
// ============================================================================
hafizlik = new HafizlikController({
  onBeforeListen: () => {
    if (player.isPlaying) {
      player.pause();
    }
  },
  onCursorMove: (ayahIdx, wordIdx) => {
    positionOkPointer(ayahIdx, wordIdx);
    if (state.prefs.autoScroll && state.currentData?.ayahs?.[ayahIdx]) {
      const a = state.currentData.ayahs[ayahIdx];
      scrollToAyahKey(a.surahNumber, a.numberInSurah, 'nearest');
    }
  },
  onMistake: (entry) => {
    const sMeta = getSurahMeta(entry.surahNumber);
    if (dom.hafizHeardText) {
      dom.hafizHeardText.textContent = `Hata (${sMeta.tr} ${entry.numberInSurah}. ayet) — Beklenen: ${entry.expected} · Duyulan: ${entry.heard}`;
    }
  },
  onRequestPlayAyah: (ayahIdx, entry) => {
    const sMeta = getSurahMeta(entry.surahNumber);
    showToast(`Hata: ${sMeta.tr} ${entry.numberInSurah}. ayetin doğru okunuşu çalınıyor`);
    playVisibleAyahIndex(ayahIdx);
  },
  onCallAndResponsePlayAyah: (ayahIdx) => {
    playVisibleAyahIndex(ayahIdx);
  },
  onComplete: (stats) => {
    const accLabel = typeof stats.accuracy === 'number' ? `%${stats.accuracy}` : '—';
    const fluLabel = typeof stats.fluency === 'number' ? `%${stats.fluency} (${stats.fluencyLabel})` : '—';
    if ((stats.attempted || 0) === 0) {
      showToast('Aralıktaki kelimeler açıldı. Kıraat puanı için mikrofonla okuyun.');
    } else if (stats.isChoppy) {
      showToast(
        `Bölüm bitti (Doğruluk: ${accLabel}) ancak kelime kelime kesik okudunuz (Akıcılık: ${fluLabel}). Ayetleri bağlayarak akıcı okuyun!`
      );
    } else {
      showToast(
        `Tebrikler! Bölüm tamamlandı — Doğruluk: ${accLabel} · Akıcılık: ${fluLabel}`
      );
    }
    syncHafizlikDomState(stats);
  },
  onStatusMessage: (msg) => {
    showToast(msg);
  },
  onUpdate: (stats) => {
    syncHafizlikDomState(stats);
  }
});

function populateHafizRangeSelects() {
  if (!dom.hafizStartSelect || !dom.hafizEndSelect || !state.currentData?.ayahs) return;
  const ayahs = state.currentData.ayahs;
  const optionsHtml = ayahs
    .map((a, idx) => {
      const meta = getSurahMeta(a.surahNumber);
      return `<option value="${idx}">${escapeHtml(meta.tr)} ${a.numberInSurah}. Ayet</option>`;
    })
    .join('');

  dom.hafizStartSelect.innerHTML = optionsHtml;
  dom.hafizEndSelect.innerHTML = optionsHtml;
  dom.hafizStartSelect.value = '0';
  dom.hafizEndSelect.value = String(Math.max(0, ayahs.length - 1));
}

function clearHafizlikVisualState() {
  dom.versesContent?.querySelectorAll('.q-word').forEach((el) => {
    el.classList.remove(
      'hafiz-masked',
      'hafiz-correct',
      'hafiz-mistake',
      'hafiz-revealed',
      'hafiz-target',
      'hafiz-hesitation',
      'hafiz-out-of-range'
    );
  });
  stopTalimLoop();
  hafizExtrasState.chainActive = false;
  hafizExtrasState.activeChunkIdx = null;
  hafizExtrasState.srsOpen = false;
  document.getElementById('hafizReportBox')?.classList.add('hidden');
  document.getElementById('hafizAcousticBox')?.classList.add('hidden');
  document.getElementById('hafizAiResultBox')?.classList.add('hidden');
  document.getElementById('hafizTalimBar')?.classList.add('hidden');
  document.getElementById('hafizChunkStrip')?.classList.add('hidden');
  document.getElementById('hafizMutashabihStrip')?.classList.add('hidden');
  document.getElementById('hafizSrsBox')?.classList.add('hidden');
  const tajweedStrip = document.getElementById('hafizTajweedStrip');
  if (tajweedStrip) {
    tajweedStrip.classList.add('hidden');
    tajweedStrip.innerHTML = '';
  }
  if (dom.hafizMistakeStrip) {
    dom.hafizMistakeStrip.classList.add('hidden');
    dom.hafizMistakeStrip.innerHTML = '';
  }
  // Kari sesi çalmıyorsa Hafızlık sırasında hareket ettirilen Ok Takibini ve geçici kelime vurgularını temizle
  if (!player.isPlaying) {
    hideOkPointer();
    state.okPosition = { ayahIdx: -1, wordIdx: -1 };
    dom.versesContent
      ?.querySelectorAll('.q-word.ok-current-word, .q-word.active-word')
      .forEach((el) => el.classList.remove('ok-current-word', 'active-word'));
  }
}

function toggleHafizlikMode(forceFlag = null) {
  const next = forceFlag !== null ? Boolean(forceFlag) : !hafizlik.enabled;
  if (next && !state.prefs.okTakibi) {
    state.prefs.okTakibi = true;
    applyOkTakibiSettings();
  }
  hafizlik.setEnabled(next);
  dom.hafizlikToggleBtn?.classList.toggle('active', next);
  dom.hafizlikToggleBtn?.setAttribute('aria-pressed', String(next));
  dom.hafizlikPanel?.classList.toggle('hidden', !next);

  if (next) {
    showToast('Hafızlık Modu açıldı — Mikrofonla ücretsiz kıraat kontrolü yapabilirsiniz.');
  } else {
    clearHafizlikVisualState();
  }
}

function renderHafizlikReport(hist) {
  const box = document.getElementById('hafizReportBox');
  if (!box) return;
  const sessions = hist?.sessions || [];
  const mastered = hist?.masteredPages || [];
  const weakEntries = Object.entries(hist?.weakWords || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const accValues = sessions
    .map((s) => (typeof s.accuracy === 'number' && Number.isFinite(s.accuracy) ? s.accuracy : null))
    .filter((v) => v !== null);
  const fluValues = sessions
    .map((s) => (typeof s.fluency === 'number' && Number.isFinite(s.fluency) ? s.fluency : null))
    .filter((v) => v !== null);
  const avgAccText = accValues.length
    ? `%${Math.round(accValues.reduce((acc, v) => acc + v, 0) / accValues.length)}`
    : '—';
  const avgFluencyText = fluValues.length
    ? `%${Math.round(fluValues.reduce((acc, v) => acc + v, 0) / fluValues.length)}`
    : 'Veri yok';

  const masteredHtml = mastered.length
    ? mastered
        .map((p) => `<button type="button" class="hafiz-page-badge" data-report-page="${p}">Sayfa ${p}</button>`)
        .join('')
    : '<span style="color:var(--ink-secondary)">Henüz %90+ doğruluk ve %70+ akıcılıkla tamamlanan sayfa yok.</span>';

  const weakHtml = weakEntries.length
    ? weakEntries
        .map(
          ([word, cnt]) =>
            `<span class="hafiz-weak-pill"><span class="hafiz-mistake-ar" dir="rtl" lang="ar">${escapeHtml(word)}</span><span>×${cnt}</span></span>`
        )
        .join('')
    : '<span style="color:var(--ink-secondary)">Takılınan kelime kaydı yok.</span>';

  box.innerHTML = `
    <div class="hafiz-report-head">
      <strong>📊 Hafızlık Raporum · ${sessions.length} Tamamlanan Oturum · Ort. Doğruluk: ${avgAccText} · Ort. Akıcılık: ${avgFluencyText}</strong>
      ${sessions.length || weakEntries.length ? '<button type="button" class="hafiz-action-btn" data-clear-hafiz-history="1">Geçmişi Temizle</button>' : ''}
    </div>
    <div class="hafiz-report-pills"><strong>Ezberlenen Sayfalar (%90+ Doğruluk · %70+ Akıcılık):</strong> ${masteredHtml}</div>
    <div class="hafiz-report-pills"><strong>En Çok Takılınan Kelimeler:</strong> ${weakHtml}</div>
  `;
}

const hafizAcousticState = {
  open: false,
  loading: false,
  speed: 1,
  error: '',
  userAnalysis: null,
  reciterAnalysis: null,
  reciterUrl: '',
  reciterLabel: '',
  comparison: null,
  ayahIdx: 0,
  ayahKey: '',
  rafId: 0
};

function stopAcousticCursorLoop() {
  if (hafizAcousticState.rafId) {
    cancelAnimationFrame(hafizAcousticState.rafId);
    hafizAcousticState.rafId = 0;
  }
}

function redrawAcousticCanvases() {
  const recCanvas = document.getElementById('hafizWaveReciter');
  const userCanvas = document.getElementById('hafizWaveUser');
  const isDark = document.documentElement.dataset.theme === 'dark';

  if (recCanvas && hafizAcousticState.reciterAnalysis) {
    const a = hafizAcousticState.reciterAnalysis;
    const rawT = player.audio && !player.audio.paused ? player.audio.currentTime : 0;
    const prog = rawT > 0 ? Math.max(0, Math.min(1, (rawT - a.trimStart) / Math.max(0.1, a.activeDuration))) : 0;
    drawWaveformCanvas(recCanvas, a, {
      barColor: isDark ? 'rgba(72, 199, 155, 0.55)' : 'rgba(20, 108, 83, 0.45)',
      playedColor: isDark ? '#5eead4' : '#0f5c46',
      pauseColor: 'rgba(198, 54, 44, 0.16)',
      cursorColor: '#b88424',
      progress: prog
    });
  }

  if (userCanvas && hafizAcousticState.userAnalysis) {
    const a = hafizAcousticState.userAnalysis;
    const el = hafizlik.recordedAudioEl;
    const rawT = el && !el.paused ? el.currentTime : 0;
    const prog = rawT > 0 ? Math.max(0, Math.min(1, (rawT - a.trimStart) / Math.max(0.1, a.activeDuration))) : 0;
    drawWaveformCanvas(userCanvas, a, {
      barColor: isDark ? 'rgba(226, 184, 91, 0.58)' : 'rgba(184, 132, 36, 0.48)',
      playedColor: isDark ? '#f6d47d' : '#8f6312',
      pauseColor: 'rgba(198, 54, 44, 0.16)',
      cursorColor: '#146c53',
      progress: prog
    });
  }
}

function startAcousticCursorLoop() {
  stopAcousticCursorLoop();
  const tick = () => {
    if (!hafizAcousticState.open) {
      stopAcousticCursorLoop();
      return;
    }
    redrawAcousticCanvases();
    const recPlaying = player.audio && !player.audio.paused;
    const userPlaying = hafizlik.recordedAudioEl && !hafizlik.recordedAudioEl.paused;
    if (recPlaying || userPlaying) {
      hafizAcousticState.rafId = requestAnimationFrame(tick);
    } else {
      hafizAcousticState.rafId = 0;
    }
  };
  hafizAcousticState.rafId = requestAnimationFrame(tick);
}

function renderHafizAcousticBox() {
  const box = document.getElementById('hafizAcousticBox');
  if (!box) return;
  if (!hafizAcousticState.open) {
    box.classList.add('hidden');
    stopAcousticCursorLoop();
    return;
  }
  box.classList.remove('hidden');

  const closeIcon = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
  const speedChips = [1, 0.75, 0.5]
    .map(
      (s) =>
        `<button type="button" class="hafiz-speed-chip${hafizAcousticState.speed === s ? ' active' : ''}" data-acoustic-speed="${s}">${s}x</button>`
    )
    .join('');

  if (hafizAcousticState.loading) {
    box.innerHTML = `
      <div class="hafiz-acoustic-head">
        <div class="hafiz-acoustic-title">
          <strong>〰 Akıllı Kıyaslama</strong>
          <span class="hafiz-acoustic-badge">Ücretsiz · Tarayıcı İçi</span>
        </div>
        <button type="button" class="hafiz-acoustic-close" data-close-acoustic="1" aria-label="Analiz panelini kapat">${closeIcon}</button>
      </div>
      <div class="hafiz-acoustic-foot">Ses dalga formu, süre/med akışı ve duraklamalar analiz ediliyor...</div>
    `;
    return;
  }

  if (hafizAcousticState.error) {
    box.innerHTML = `
      <div class="hafiz-acoustic-head">
        <div class="hafiz-acoustic-title"><strong>〰 Akıllı Kıyaslama</strong></div>
        <button type="button" class="hafiz-acoustic-close" data-close-acoustic="1" aria-label="Analiz panelini kapat">${closeIcon}</button>
      </div>
      <div class="hafiz-ai-error">${escapeHtml(hafizAcousticState.error)}</div>
    `;
    return;
  }

  const cmp = hafizAcousticState.comparison;
  const u = hafizAcousticState.userAnalysis;
  const r = hafizAcousticState.reciterAnalysis;

  const metricsHtml = [];
  if (cmp?.hasReciter) {
    metricsHtml.push(`<span class="hafiz-metric-pill">Ritim Uyumu: %${cmp.rhythmScore}</span>`);
    metricsHtml.push(`<span class="hafiz-metric-pill">Süre Oranı: ${cmp.durationRatio.toFixed(2)}x</span>`);
    metricsHtml.push(`<span class="hafiz-metric-pill">Duraklama: ${cmp.userPauses} / ${cmp.reciterPauses} (Kari)</span>`);
  } else if (u) {
    metricsHtml.push(`<span class="hafiz-metric-pill">Aktif Süre: ${u.activeDuration.toFixed(1)} sn</span>`);
    metricsHtml.push(`<span class="hafiz-metric-pill">Duraklama: ${u.pauseCount}</span>`);
    metricsHtml.push(`<span class="hafiz-metric-pill">Ses Doluluğu: %${Math.round(u.voicedRatio * 100)}</span>`);
  }

  const tipsHtml = (cmp?.tips || [])
    .map(
      (t) =>
        `<div class="hafiz-tip-card" data-tone="${escapeHtml(t.tone || 'info')}"><strong>${escapeHtml(t.title)}</strong><span>${escapeHtml(t.text)}</span></div>`
    )
    .join('');

  box.innerHTML = `
    <div class="hafiz-acoustic-head">
      <div class="hafiz-acoustic-title">
        <strong>〰 Akıllı Kıyaslama (${escapeHtml(hafizAcousticState.ayahKey || '')})</strong>
        <span class="hafiz-acoustic-badge">Ücretsiz · Tarayıcı İçi</span>
      </div>
      <div class="hafiz-acoustic-controls">
        ${speedChips}
        <button type="button" class="hafiz-acoustic-close" data-close-acoustic="1" aria-label="Analiz panelini kapat">${closeIcon}</button>
      </div>
    </div>
    <div class="hafiz-wave-tracks">
      <div class="hafiz-wave-track">
        <div class="hafiz-wave-meta">
          <span class="hafiz-wave-label reciter">Kari: ${escapeHtml(hafizAcousticState.reciterLabel || 'Seçili Okuyucu')}</span>
          <span class="hafiz-wave-stats">${r ? `${r.activeDuration.toFixed(1)} sn · ${r.pauseCount} duraklama` : 'Dalga formu alınamadı (CORS)'}</span>
        </div>
        ${r ? '<canvas class="hafiz-wave-canvas" id="hafizWaveReciter" title="Tıklayarak karinin o noktasından dinleyin"></canvas>' : ''}
      </div>
      <div class="hafiz-wave-track">
        <div class="hafiz-wave-meta">
          <span class="hafiz-wave-label user">Sizin Kaydınız</span>
          <span class="hafiz-wave-stats">${u ? `${u.activeDuration.toFixed(1)} sn · ${u.pauseCount} duraklama` : '—'}</span>
        </div>
        ${u ? '<canvas class="hafiz-wave-canvas" id="hafizWaveUser" title="Tıklayarak kaydınızın o noktasından dinleyin"></canvas>' : ''}
      </div>
    </div>
    <div class="hafiz-acoustic-actions">
      <button type="button" class="hafiz-voice-btn" data-acoustic-play="both">⇄ Sırayla Çal (${hafizAcousticState.speed}x)</button>
      <button type="button" class="hafiz-voice-btn" data-acoustic-play="reciter">▶ Kariyi Çal</button>
      <button type="button" class="hafiz-voice-btn" data-acoustic-play="user">▶ Kaydımı Çal</button>
    </div>
    <div class="hafiz-acoustic-metrics">${metricsHtml.join('')}</div>
    <div class="hafiz-acoustic-tips">${tipsHtml}</div>
    <div class="hafiz-acoustic-foot">Not: Bu yerel analiz süre/tempo, ses doluluğu (med akışı tahmini) ve duraklamaları ölçer; mahreç ve ince hareke için 0.75x / 0.5x yavaşlatıp kulakla kıyaslayın.</div>
  `;

  requestAnimationFrame(() => redrawAcousticCanvases());
}

async function runHafizAcousticAnalysis() {
  if (!hafizlik.recordedAudioBlob) {
    showToast('Analiz için önce "Kaydet" ile sesinizi kaydedin.');
    return;
  }
  const stats = hafizlik.getStats();
  const ayahIdx = stats.currentTarget ? stats.currentTarget.ayahIdx : hafizlik.rangeStartIdx;
  const ayahObj = state.currentData?.ayahs?.[ayahIdx];
  hafizAcousticState.open = true;
  hafizAcousticState.loading = true;
  hafizAcousticState.error = '';
  hafizAcousticState.ayahIdx = ayahIdx;
  hafizAcousticState.ayahKey = ayahObj ? `${ayahObj.surahNumber}:${ayahObj.numberInSurah}` : '';
  hafizAcousticState.reciterLabel = player.reciter?.name || 'Seçili Kari';
  renderHafizAcousticBox();

  try {
    const userPromise = analyzeAudioBlob(hafizlik.recordedAudioBlob);
    const candidates = player.reciter && ayahObj ? buildAudioCandidates(player.reciter, ayahObj) : [];
    const reciterPromise = candidates.length ? analyzeReciterUrls(candidates) : Promise.resolve(null);

    const [userRes, reciterRes] = await Promise.all([userPromise, reciterPromise]);
    hafizAcousticState.userAnalysis = userRes;
    hafizAcousticState.reciterAnalysis = reciterRes?.analysis || null;
    hafizAcousticState.reciterUrl = reciterRes?.url || '';
    hafizAcousticState.comparison = compareAcousticMetrics(
      userRes,
      hafizAcousticState.reciterAnalysis,
      hafizlik.paceMode
    );
    hafizAcousticState.loading = false;
    renderHafizAcousticBox();
  } catch (err) {
    hafizAcousticState.loading = false;
    hafizAcousticState.error = `Ses analizi tamamlanamadı: ${err?.message || 'Bilinmeyen hata'}`;
    renderHafizAcousticBox();
  }
}

function playAcousticSequential(mode = 'both') {
  const speed = hafizAcousticState.speed || 1;
  hafizlik.stopListening();
  const el = hafizlik.recordedAudioEl;

  if (mode === 'user') {
    if (!hafizlik.recordedAudioUrl || !el) return;
    player.audio?.pause();
    el.playbackRate = speed;
    el.currentTime = 0;
    el.play().catch(() => {});
    startAcousticCursorLoop();
    return;
  }

  if (mode === 'reciter') {
    el?.pause();
    player.playAyahIndex(hafizAcousticState.ayahIdx);
    if (player.audio) player.audio.playbackRate = speed;
    startAcousticCursorLoop();
    return;
  }

  // Sequential: reciter -> user at chosen speed (works for full-surah & per-ayah!)
  el?.pause();
  showToast(`Önce kari okuyor (${speed}x), ardından kaydınız çalınacak...`);
  _afterReciterAyah = () => {
    if (!hafizlik.recordedAudioUrl || !el) return;
    setTimeout(() => {
      showToast(`Şimdi sizin kaydınız çalınıyor (${speed}x)...`);
      el.playbackRate = speed;
      el.currentTime = 0;
      el.play().catch(() => {});
      startAcousticCursorLoop();
    }, 350);
  };
  player.playAyahIndex(hafizAcousticState.ayahIdx);
  if (player.audio) player.audio.playbackRate = speed;
  startAcousticCursorLoop();
}

// ============================================================================
// Hafızlık New Tools: 3-Step Talim, Chain, Fade, Chunks, Mutashabihat, SRS, Goal
// ============================================================================
const hafizExtrasState = {
  talimActive: false,
  talimPhase: 'idle', // 'idle' | 'reciter' | 'record' | 'playback' | 'done'
  talimAyahIdx: 0,
  roundsTarget: 1,
  roundsCurrent: 1,
  chainActive: false,
  chainSteps: [],
  chainStepPos: 0,
  chainQueuePos: 0,
  chainRoundCurrent: 1,
  fadeStepIdx: 0,
  activeChunkIdx: null, // null = all visible
  srsOpen: false,
  _onReciterEnd: null,
  _onUserEnd: null
};

function getActiveHafizAyahInfo() {
  const stats = hafizlik.getStats();
  const idx = stats.currentTarget ? stats.currentTarget.ayahIdx : (hafizlik.rangeStartIdx || 0);
  const ayahObj = state.currentData?.ayahs?.[idx] || state.currentData?.ayahs?.[0] || null;
  return { idx, ayahObj, key: ayahObj ? `${ayahObj.surahNumber}:${ayahObj.numberInSurah}` : '' };
}

function stopTalimAndChainListeners() {
  _afterReciterAyah = null;
  if (hafizExtrasState._onUserEnd && hafizlik.recordedAudioEl) {
    hafizlik.recordedAudioEl.removeEventListener('ended', hafizExtrasState._onUserEnd);
    hafizExtrasState._onUserEnd = null;
  }
}

function stopTalimLoop() {
  stopTalimAndChainListeners();
  if (hafizlik.isRecordingAudio) {
    hafizlik.toggleVoiceRecording();
  }
  hafizExtrasState.talimActive = false;
  hafizExtrasState.talimPhase = 'idle';
  renderTalimBar();
}

function playTalimReciterRound(ayahIdx) {
  _afterReciterAyah = () => {
    if (!hafizExtrasState.talimActive) return;
    if (hafizExtrasState.roundsCurrent < hafizExtrasState.roundsTarget) {
      hafizExtrasState.roundsCurrent += 1;
      renderTalimBar();
      setTimeout(() => playTalimReciterRound(ayahIdx), 280);
      return;
    }
    hafizExtrasState.talimPhase = 'record';
    renderTalimBar();
    if (!hafizlik.isRecordingAudio) {
      hafizlik.toggleVoiceRecording();
    }
  };
  player.playAyahIndex(ayahIdx);
}

function startTalimForAyah(ayahIdx) {
  stopTalimAndChainListeners();
  hafizExtrasState.chainActive = false;
  hafizExtrasState.talimActive = true;
  hafizExtrasState.talimAyahIdx = ayahIdx;
  hafizExtrasState.talimPhase = 'reciter';
  hafizExtrasState.roundsCurrent = 1;
  hafizlik.stopListening();
  renderTalimBar();
  playTalimReciterRound(ayahIdx);
}

function waitForRecorderReady(maxWaitMs = 2500) {
  return new Promise((resolve) => {
    const rec = hafizlik.mediaRecorder;
    if (!rec || rec.state === 'inactive') {
      setTimeout(resolve, 120);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      setTimeout(resolve, 80);
    };
    rec.addEventListener('stop', finish, { once: true });
    setTimeout(finish, maxWaitMs);
  });
}

async function finishTalimRecordingAndPlay() {
  if (!hafizExtrasState.talimActive) return;
  const readyPromise = hafizlik.isRecordingAudio ? waitForRecorderReady() : Promise.resolve();
  if (hafizlik.isRecordingAudio) {
    hafizlik.toggleVoiceRecording();
  }
  hafizExtrasState.talimPhase = 'playback';
  renderTalimBar();

  await readyPromise;
  if (!hafizExtrasState.talimActive) return;
  const el = hafizlik.recordedAudioEl;
  if (hafizlik.recordedAudioUrl && el) {
    const onUserDone = () => {
      el.removeEventListener('ended', onUserDone);
      hafizExtrasState._onUserEnd = null;
      if (!hafizExtrasState.talimActive) return;
      hafizExtrasState.talimPhase = 'done';
      const info = getActiveHafizAyahInfo();
      if (info.key) recordGoalProgress(info.key);
      syncHafizExtrasUI();
      renderTalimBar();
    };
    hafizExtrasState._onUserEnd = onUserDone;
    el.addEventListener('ended', onUserDone, { once: true });
    el.playbackRate = 1;
    el.currentTime = 0;
    el.play().catch(() => {
      hafizExtrasState.talimPhase = 'done';
      renderTalimBar();
    });
  } else {
    hafizExtrasState.talimPhase = 'done';
    renderTalimBar();
  }
}

function renderTalimBar() {
  const bar = document.getElementById('hafizTalimBar');
  const btn = document.getElementById('hafizTalimBtn');
  if (btn) btn.classList.toggle('active', hafizExtrasState.talimActive);
  if (!bar) return;
  if (!hafizExtrasState.talimActive) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const p = hafizExtrasState.talimPhase;
  const ayahObj = state.currentData?.ayahs?.[hafizExtrasState.talimAyahIdx];
  const label = ayahObj ? `${ayahObj.surahNumber}:${ayahObj.numberInSurah}` : '';
  const cls = (target, order) => {
    const curOrder = { reciter: 1, record: 2, playback: 3, done: 4 }[p] || 0;
    if (p === target) return 'talim-step-pill active';
    if (curOrder > order) return 'talim-step-pill done';
    return 'talim-step-pill';
  };
  let actionHtml = '';
  if (p === 'record') {
    actionHtml = `<button type="button" class="hafiz-voice-btn active" data-talim-action="finish-rec">⏹ Bitir &amp; Kendini Dinle</button>`;
  } else if (p === 'done') {
    actionHtml = `
      <button type="button" class="hafiz-voice-btn" data-talim-action="repeat">↻ Tekrarla</button>
      <button type="button" class="hafiz-voice-btn" data-talim-action="compare">⇄ Kari + Ben</button>
      <button type="button" class="hafiz-voice-btn active" data-talim-action="next">Sonraki Ayet →</button>
    `;
  }
  const roundText =
    hafizExtrasState.roundsTarget > 1 && p === 'reciter'
      ? ` · Tur ${hafizExtrasState.roundsCurrent}/${hafizExtrasState.roundsTarget}`
      : '';
  bar.innerHTML = `
    <div class="hafiz-talim-steps">
      <strong>🎧 Talim (${escapeHtml(label)}${roundText}):</strong>
      <span class="${cls('reciter', 1)}">1. Kari Okur</span>
      <span class="${cls('record', 2)}">2. Oku (Kayıt)</span>
      <span class="${cls('playback', 3)}">3. Kendini Dinle</span>
    </div>
    <div class="hafiz-talim-actions">
      ${actionHtml}
      <button type="button" class="hafiz-action-btn" data-talim-action="stop">Durdur</button>
    </div>
  `;
}

function playNextChainItem() {
  if (!hafizExtrasState.chainActive) return;
  const step = hafizExtrasState.chainSteps[hafizExtrasState.chainStepPos];
  if (!step) {
    hafizExtrasState.chainActive = false;
    _afterReciterAyah = null;
    showToast('Zincir (kademeli bağlama) turu tamamlandı!');
    syncHafizExtrasUI();
    return;
  }
  const ayahIdx = step.indices[hafizExtrasState.chainQueuePos];
  const rSuffix = hafizExtrasState.roundsTarget > 1 ? ` (${hafizExtrasState.chainRoundCurrent}/${hafizExtrasState.roundsTarget})` : '';
  showToast(`🔗 Zincir: ${step.label}${rSuffix}`);
  _afterReciterAyah = () => {
    if (!hafizExtrasState.chainActive) return;
    hafizExtrasState.chainQueuePos += 1;
    if (hafizExtrasState.chainQueuePos >= step.indices.length) {
      if (hafizExtrasState.chainRoundCurrent < hafizExtrasState.roundsTarget) {
        hafizExtrasState.chainRoundCurrent += 1;
        hafizExtrasState.chainQueuePos = 0;
      } else {
        hafizExtrasState.chainRoundCurrent = 1;
        hafizExtrasState.chainStepPos += 1;
        hafizExtrasState.chainQueuePos = 0;
      }
    }
    setTimeout(playNextChainItem, 300);
  };
  player.playAyahIndex(ayahIdx);
}

function toggleChainMode() {
  const btn = document.getElementById('hafizChainBtn');
  if (hafizExtrasState.chainActive) {
    hafizExtrasState.chainActive = false;
    stopTalimAndChainListeners();
    player.audio?.pause();
    if (btn) btn.classList.remove('active');
    return;
  }
  stopTalimLoop();
  const s = hafizlik.rangeStartIdx || 0;
  const e = Math.max(s, hafizlik.rangeEndIdx ?? s);
  hafizExtrasState.chainSteps = buildChainSequence(s, e);
  hafizExtrasState.chainStepPos = 0;
  hafizExtrasState.chainQueuePos = 0;
  hafizExtrasState.chainRoundCurrent = 1;
  hafizExtrasState.chainActive = true;
  if (btn) btn.classList.add('active');
  playNextChainItem();
}

function applyChunkDimming(ayahIdx, chunk) {
  document.querySelectorAll('.q-word[data-hafiz-ayah]').forEach((el) => {
    if (!chunk || Number(el.dataset.hafizAyah) !== ayahIdx) {
      el.classList.remove('hafiz-chunk-dim');
      return;
    }
    const wi = Number(el.dataset.hafizWord);
    el.classList.toggle('hafiz-chunk-dim', wi < chunk.startWord || wi > chunk.endWord);
  });
}

function syncHafizExtrasUI() {
  const fadeBtn = document.getElementById('hafizFadeBtn');
  if (fadeBtn) {
    const step = FADE_STEPS[hafizExtrasState.fadeStepIdx] || FADE_STEPS[0];
    fadeBtn.textContent = `🌫 ${step.short}`;
  }
  const chainBtn = document.getElementById('hafizChainBtn');
  if (chainBtn) chainBtn.classList.toggle('active', hafizExtrasState.chainActive);

  const dueItems = getDueSrsItems();
  const dueEl = document.getElementById('hafizSrsDueCount');
  if (dueEl) dueEl.textContent = String(dueItems.length);

  const goal = getGoalState();
  const goalEl = document.getElementById('hafizGoalText');
  if (goalEl) goalEl.textContent = `${goal.completedToday}/${goal.dailyTarget}`;

  const { idx, ayahObj, key } = getActiveHafizAyahInfo();

  // Long Ayah Waqf Chunks
  const chunkStrip = document.getElementById('hafizChunkStrip');
  if (chunkStrip) {
    const words = ayahObj?.arabic ? tokenizeArabicWords(ayahObj.arabic) : [];
    const chunks = hafizlik.enabled ? splitAyahIntoChunks(words) : [];
    if (!chunks.length) {
      chunkStrip.classList.add('hidden');
      chunkStrip.innerHTML = '';
      applyChunkDimming(idx, null);
    } else {
      chunkStrip.classList.remove('hidden');
      const chips = chunks
        .map(
          (c) =>
            `<button type="button" class="hafiz-chunk-chip${hafizExtrasState.activeChunkIdx === c.index ? ' active' : ''}" data-chunk-idx="${c.index}">Parça ${c.label}</button>`
        )
        .join('');
      chunkStrip.innerHTML = `<span class="hafiz-strip-title">Uzun Ayet Parçaları:</span><button type="button" class="hafiz-chunk-chip${hafizExtrasState.activeChunkIdx === null ? ' active' : ''}" data-chunk-idx="all">Tümü</button>${chips}`;
      const activeChunk = hafizExtrasState.activeChunkIdx !== null ? chunks[hafizExtrasState.activeChunkIdx] : null;
      applyChunkDimming(idx, activeChunk);
    }
  }

  // Mutashabihat (Similar Ayahs) hints
  const mutStrip = document.getElementById('hafizMutashabihStrip');
  if (mutStrip) {
    const matches = hafizlik.enabled && ayahObj ? findMutashabihat(ayahObj.surahNumber, ayahObj.numberInSurah, ayahObj.arabic) : [];
    if (!matches.length) {
      mutStrip.classList.add('hidden');
      mutStrip.innerHTML = '';
    } else {
      mutStrip.classList.remove('hidden');
      const first = matches[0];
      const links = first.sisters
        .slice(0, 4)
        .map(
          (s) =>
            `<button type="button" class="hafiz-sister-chip" data-compare-surah="${s.surah}" data-compare-ayah="${s.ayah}" data-compare-label="${escapeHtml(s.tr)}" data-compare-note="${escapeHtml(first.note)}">${escapeHtml(s.tr)}</button>`
        )
        .join('');
      mutStrip.innerHTML = `<span class="hafiz-strip-title" title="${escapeHtml(first.note)}">⇄ Müteşâbih (<span class="hafiz-tajweed-ar" dir="rtl" lang="ar">${escapeHtml(first.label)}</span>):</span>${links}`;
    }
  }

  // SRS, Classic Lesson Plan, Daily Goal & Optional Share Drawer
  const srsBox = document.getElementById('hafizSrsBox');
  if (srsBox) {
    if (!hafizExtrasState.srsOpen) {
      srsBox.classList.add('hidden');
    } else {
      srsBox.classList.remove('hidden');
      const curEntry = getSrsEntry(key);
      const dueHtml = dueItems.length
        ? dueItems
            .slice(0, 8)
            .map(
              (d) =>
                `<button type="button" class="hafiz-sister-chip" data-jump-surah="${d.surahNumber}" data-jump-ayah="${d.ayahInSurah}">${escapeHtml(d.surahName || d.surahNumber)} ${d.ayahInSurah}</button>`
            )
            .join('')
        : `<span style="color:var(--ink-muted)">Bugün bekleyen tekrar yok.</span>`;
      const goalChips = [3, 5, 10, 20]
        .map(
          (n) =>
            `<button type="button" class="hafiz-chunk-chip${goal.dailyTarget === n ? ' active' : ''}" data-goal-target="${n}">${n}</button>`
        )
        .join('');

      const plan = getLessonPlan();
      const hasRec = Boolean(hafizlik.recordedAudioBlob);
      srsBox.innerHTML = `
        <div class="hafiz-srs-row">
          <strong>Bu Ayeti (${escapeHtml(key)}) İşaretle${curEntry ? ` · (${curEntry.intervalDays}g)` : ''}:</strong>
          <div class="hafiz-srs-ratings">
            <button type="button" class="srs-rate-btn" data-srs-rate="hard">Zor (1g)</button>
            <button type="button" class="srs-rate-btn" data-srs-rate="medium">Orta (3g+)</button>
            <button type="button" class="srs-rate-btn" data-srs-rate="easy">Sağlam (7g+)</button>
          </div>
        </div>
        <div class="hafiz-srs-row">
          <span><strong>📅 Bugün Tekrar (${dueItems.length}):</strong></span>
          <div class="hafiz-due-list">${dueHtml}</div>
        </div>
        <div class="hafiz-srs-row">
          <span><strong>🔥 Günlük Hedef:</strong> ${goal.completedToday}/${goal.dailyTarget} ayet · Seri: ${goal.streak} gün</span>
          <div class="hafiz-due-list">${goalChips}</div>
        </div>
        <div class="hafiz-goal-track"><div class="hafiz-goal-fill" style="width:${goal.pct}%"></div></div>
        <div class="hafiz-plan-section">
          <div class="hafiz-srs-row">
            <strong>📖 Klasik Ders Planı (Yeni · Dün · Eski)</strong>
            <div class="hafiz-due-list">
              <button type="button" class="hafiz-chunk-chip${plan.pacePages === 0.5 ? ' active' : ''}" data-plan-pace="0.5">Yarım Sayfa</button>
              <button type="button" class="hafiz-chunk-chip${plan.pacePages === 1 ? ' active' : ''}" data-plan-pace="1">1 Sayfa</button>
            </div>
          </div>
          <div class="hafiz-due-list">
            <button type="button" class="hafiz-sister-chip" data-plan-page="${plan.newLesson.page}">Yeni: ${escapeHtml(plan.newLesson.label)}</button>
            ${plan.yesterdayLesson ? `<button type="button" class="hafiz-sister-chip" data-plan-page="${plan.yesterdayLesson.page}">Dün: ${escapeHtml(plan.yesterdayLesson.label)}</button>` : ''}
            ${plan.oldLesson ? `<button type="button" class="hafiz-sister-chip" data-plan-page="${plan.oldLesson.page}">Eski: ${escapeHtml(plan.oldLesson.label)}</button>` : ''}
            <button type="button" class="hafiz-voice-btn${plan.doneToday ? ' active' : ''}" data-plan-complete="1">${plan.doneToday ? '✓ Bugün Tamamlandı' : '✓ Bugünü Tamamla'}</button>
          </div>
        </div>
        <div class="hafiz-share-section">
          <div class="hafiz-srs-row">
            <strong>📤 Haftalık Özet Paylaş (İsteğe Bağlı)</strong>
            <span style="color:var(--ink-muted);font-size:0.7rem">İsterseniz hocanıza gönderin</span>
          </div>
          <div class="hafiz-share-actions">
            <button type="button" class="hafiz-voice-btn" data-share-report="copy">📋 Kopyala</button>
            <button type="button" class="hafiz-voice-btn" data-share-report="email">✉ E-posta</button>
            <button type="button" class="hafiz-voice-btn" data-share-report="whatsapp">💬 WhatsApp</button>
            ${hasRec ? '<button type="button" class="hafiz-voice-btn" data-share-report="audio">⬇ Ses Kaydımı İndir</button>' : ''}
          </div>
        </div>
      `;
    }
  }
}

let _mutCompareTarget = null;
async function openMutashabihCompareModal(sisterSurah, sisterAyah, sisterLabel, note) {
  const modal = document.getElementById('mutashabihCompareModal');
  const grid = document.getElementById('mutCompareGrid');
  const noteEl = document.getElementById('mutCompareNote');
  if (!modal || !grid) return;

  _mutCompareTarget = { surah: sisterSurah, ayah: sisterAyah };
  if (noteEl) noteEl.textContent = note || 'İki benzer ayeti yan yana inceleyebilirsiniz.';

  const { ayahObj } = getActiveHafizAyahInfo();
  const curMeta = ayahObj ? getSurahMeta(ayahObj.surahNumber) : null;
  const curLabel = ayahObj ? `${curMeta?.tr || ayahObj.surahNumber} ${ayahObj.numberInSurah}` : 'Mevcut Ayet';

  grid.innerHTML = `
    <div class="mut-compare-col">
      <div class="mut-compare-col-head">${escapeHtml(curLabel)} (Şu anki)</div>
      <div class="mut-compare-ar" lang="ar">${escapeHtml(ayahObj?.arabic || '')}</div>
      <p class="mut-compare-meal">${escapeHtml(ayahObj?.translation || '')}</p>
    </div>
    <div class="mut-compare-col">
      <div class="mut-compare-col-head">${escapeHtml(sisterLabel || `${sisterSurah}:${sisterAyah}`)} (Benzer)</div>
      <div class="mut-compare-ar" lang="ar">Yükleniyor...</div>
      <p class="mut-compare-meal"></p>
    </div>
  `;
  modal.classList.remove('hidden');

  try {
    const sData = await fetchSurah(sisterSurah, state.prefs.translationId || 'tr.yildirim');
    const target = sData?.ayahs?.find((a) => a.numberInSurah === sisterAyah);
    const secondCol = grid.children[1];
    if (secondCol && target) {
      secondCol.innerHTML = `
        <div class="mut-compare-col-head">${escapeHtml(sisterLabel || `${sisterSurah}:${sisterAyah}`)} (Benzer)</div>
        <div class="mut-compare-ar" lang="ar">${escapeHtml(target.arabic || '')}</div>
        <p class="mut-compare-meal">${escapeHtml(target.translation || '')}</p>
      `;
    }
  } catch {
    const secondCol = grid.children[1];
    if (secondCol) {
      secondCol.innerHTML = `<div class="mut-compare-col-head">${escapeHtml(sisterLabel)}</div><p class="mut-compare-meal">Ayet metni şu an yüklenemedi.</p>`;
    }
  }
}

function renderHafizAiResultBox(stats) {
  const box = document.getElementById('hafizAiResultBox');
  if (!box) return;
  if (stats.isEvaluatingAi) {
    box.classList.remove('hidden');
    box.innerHTML = `<div class="hafiz-ai-head"><strong>✨ Fem-i Muhsin (AI) analizi yapılıyor...</strong></div>`;
    return;
  }
  if (stats.lastAiError) {
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="hafiz-ai-head">
        <strong>✨ Fem-i Muhsin Analizi</strong>
        <button type="button" class="hafiz-action-btn" data-close-ai-box="1">Kapat</button>
      </div>
      <div class="hafiz-ai-error">${escapeHtml(stats.lastAiError)}</div>
    `;
    return;
  }
  const ev = stats.lastAiEvaluation;
  if (!ev) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  const scoreBadge = typeof ev.overallScore === 'number' ? ` · Puan: %${Math.round(ev.overallScore)}` : '';
  const cardsHtml = ev.issues.length
    ? ev.issues
        .map((it) => {
          const timeStr =
            it.startSec !== null && it.endSec !== null
              ? `${it.startSec.toFixed(1)}s – ${it.endSec.toFixed(1)}s`
              : '';
          return `
            <div class="hafiz-ai-card">
              <div class="hafiz-ai-card-top">
                <span class="hafiz-ai-type-badge" data-type="${escapeHtml(it.type)}">${escapeHtml(it.type)}</span>
                ${timeStr ? `<span class="hafiz-ai-time">${timeStr}</span>` : ''}
              </div>
              ${it.word ? `<div class="hafiz-tajweed-ar" dir="rtl" lang="ar">${escapeHtml(it.word)}</div>` : ''}
              ${it.suggestion ? `<div>${escapeHtml(it.suggestion)}</div>` : ''}
            </div>
          `;
        })
        .join('')
    : '<div class="hafiz-ai-error" style="color:var(--accent)">Belirgin bir mahreç/tecvid hatası tespit edilmedi.</div>';

  box.innerHTML = `
    <div class="hafiz-ai-head">
      <strong>✨ Fem-i Muhsin Değerlendirmesi (${ev.surah}:${ev.ayah}${scoreBadge})</strong>
      <button type="button" class="hafiz-action-btn" data-close-ai-box="1">Kapat</button>
    </div>
    ${ev.summary ? `<div style="font-size:0.77rem;color:var(--ink-secondary)">${escapeHtml(ev.summary)}</div>` : ''}
    <div class="hafiz-ai-cards">${cardsHtml}</div>
  `;
}

function syncHafizlikDomState(stats = hafizlik.getStats()) {
  if (!dom.versesSurface) return;
  const active = hafizlik.enabled;

  dom.versesSurface.classList.toggle('hafiz-active', active);
  dom.versesSurface.classList.toggle('hafiz-hide-meal', active && hafizlik.hideMeal);

  if (!active) {
    clearHafizlikVisualState();
    return;
  }

  // Update panel buttons & badges
  dom.hafizMicBtn?.classList.toggle('listening', Boolean(stats.isListening || stats.isStarting));
  if (dom.hafizMicLabel) {
    if (!stats.isSpeechSupported) {
      dom.hafizMicLabel.textContent = 'Canlı Ses Tanıma Yok (Chrome/Edge Önerilir)';
    } else if (stats.isStarting && !stats.isListening) {
      dom.hafizMicLabel.textContent = 'Mikrofon açılıyor...';
    } else {
      dom.hafizMicLabel.textContent = stats.isListening
        ? 'Dinleniyor... Durdur'
        : 'Mikrofonla Oku (Kıraat Kontrolü)';
    }
  }

  dom.hafizMaskGroup?.querySelectorAll('[data-hafiz-mask]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.hafizMask === hafizlik.maskMode);
  });

  if (dom.hafizRecordVoiceBtn) {
    dom.hafizRecordVoiceBtn.classList.toggle('recording', stats.isRecordingAudio);
    dom.hafizRecordVoiceBtn.textContent = stats.isRecordingAudio ? '⏹ Kaydı Bitir' : '⏺ Sesimi Kaydet';
  }
  if (dom.hafizPlayVoiceBtn) {
    dom.hafizPlayVoiceBtn.classList.toggle('hidden', !stats.hasRecordedAudio);
  }
  const compareBtn = document.getElementById('hafizCompareBtn');
  if (compareBtn) {
    compareBtn.classList.toggle('hidden', !stats.hasRecordedAudio);
  }
  const acousticBtn = document.getElementById('hafizAcousticBtn');
  if (acousticBtn) {
    acousticBtn.classList.toggle('hidden', !stats.hasRecordedAudio);
  }
  const aiEvalBtn = document.getElementById('hafizAiEvalBtn');
  if (aiEvalBtn) {
    aiEvalBtn.classList.toggle('hidden', !stats.hasRecordedAudio);
    aiEvalBtn.disabled = Boolean(stats.isEvaluatingAi);
    aiEvalBtn.textContent = stats.isEvaluatingAi ? '⏳ Analiz ediliyor...' : '✨ Fem-i Muhsin';
  }
  renderHafizAiResultBox(stats);
  syncHafizExtrasUI();

  if (dom.hafizTargetBadge) {
    if (stats.completed) {
      dom.hafizTargetBadge.textContent = stats.isChoppy ? 'Kesik Okuma ⚠️' : 'Tamamlandı ✓';
    } else if (stats.currentTarget) {
      const meta = getSurahMeta(stats.currentTarget.surahNumber);
      dom.hafizTargetBadge.textContent = `${meta.tr} ${stats.currentTarget.numberInSurah}`;
    } else {
      dom.hafizTargetBadge.textContent = 'Hazır';
    }
  }

  if (dom.hafizScoreText) {
    const accText = typeof stats.accuracy === 'number' ? `%${stats.accuracy}` : '—';
    const fluText =
      typeof stats.fluency === 'number'
        ? `%${stats.fluency} (${stats.fluencyLabel})`
        : `— (${stats.fluencyLabel || 'Veri yok'})`;
    dom.hafizScoreText.textContent = `Doğru: ${stats.correct}/${stats.total} · Hata: ${stats.mistakes} · ${accText} · Akıcılık: ${fluText}`;
    dom.hafizScoreText.classList.toggle('hafiz-score-choppy', Boolean(stats.isChoppy));
  }

  if (dom.hafizHeardText) {
    if (stats.isListening && stats.isChoppy) {
      dom.hafizHeardText.textContent = `⚠️ Kelime kelime duraksamadan, ayeti bağlayarak akıcı okuyun!${stats.lastHeardText ? ` · Algılanan: "${stats.lastHeardText}"` : ''}`;
    } else if (stats.isListening && stats.lastHeardText) {
      dom.hafizHeardText.textContent = `Algılanan: "${stats.lastHeardText}"`;
    } else if (stats.isListening) {
      dom.hafizHeardText.textContent = 'Mikrofon açık — Arapça ayeti akıcı şekilde okumaya başlayın...';
    } else if (stats.isStarting) {
      dom.hafizHeardText.textContent = 'Mikrofon izni bekleniyor...';
    } else if (stats.completed && stats.isChoppy) {
      dom.hafizHeardText.textContent =
        '⚠️ Ayetler doğru ama kelime kelime kesik okundu (turuncu çizgili yerlerde duraksadınız). Bağlayarak tekrar deneyin.';
    } else if (stats.completed) {
      dom.hafizHeardText.textContent =
        (stats.attempted || 0) > 0
          ? 'Seçili ayet aralığı tamamlandı. Tekrar okumak için Sıfırla düğmesine basın.'
          : 'Aralıktaki kelimeler ipucu ile açıldı. Kıraat ölçümü için Sıfırla deyip mikrofonla okuyun.';
    } else if (!stats.mistakes) {
      dom.hafizHeardText.textContent =
        'Mikrofonla ücretsiz kıraat kontrolü başlatın veya gizli kelimelere tıklayarak ezberinizi sınayın.';
    }
  }

  // Update Kari -> Sen Oku button
  const callRespBtn = document.getElementById('hafizCallRespBtn');
  if (callRespBtn) {
    callRespBtn.classList.toggle('active', Boolean(stats.callAndResponse));
    callRespBtn.textContent = stats.callAndResponse
      ? stats.callAndResponsePhase === 'reciter'
        ? '🔊 Kari Okuyor... (Durdur)'
        : '🎤 Sıra Sende! (Durdur)'
      : '🔁 Kari → Sen Oku';
  }

  // Render live Tajweed hints for active target word (with proper Mushaf Arabic font!)
  const tajweedStrip = document.getElementById('hafizTajweedStrip');
  if (tajweedStrip) {
    const rules = stats.tajweedRules || [];
    if (!rules.length) {
      tajweedStrip.classList.add('hidden');
      tajweedStrip.innerHTML = '';
    } else {
      tajweedStrip.classList.remove('hidden');
      const pills = rules
        .map(
          (r) =>
            `<span class="tajweed-pill" data-tone="${escapeHtml(r.tone)}" title="${escapeHtml(r.desc)}">${escapeHtml(r.label)}</span>`
        )
        .join('');
      const arWord = escapeHtml(stats.currentTarget?.raw || '');
      tajweedStrip.innerHTML = `<span class="hafiz-tajweed-title">Tecvid İpucu (<span class="hafiz-tajweed-ar" dir="rtl" lang="ar">${arWord}</span>):</span>${pills}`;
    }
  }

  // Render clickable mistake chips + "Hatalı Ayetleri Çalış" button
  if (dom.hafizMistakeStrip) {
    if (stats.mistakeLog.length === 0 && !stats.isDrillMode) {
      dom.hafizMistakeStrip.classList.add('hidden');
      dom.hafizMistakeStrip.innerHTML = '';
    } else {
      dom.hafizMistakeStrip.classList.remove('hidden');
      const chips = stats.mistakeLog
        .slice(-10)
        .map(
          (m) =>
            `<button type="button" class="hafiz-mistake-chip" data-hafiz-jump-ayah="${m.ayahIdx}" data-hafiz-jump-word="${m.wordIdx}" title="Duyulan: ${escapeHtml(m.heard)} — Doğrusunu kariden dinlemek için tıklayın">
              <span>${m.surahNumber}:${m.numberInSurah}</span>
              <span class="hafiz-mistake-ar" dir="rtl" lang="ar">${escapeHtml(m.expected)}</span>
            </button>`
        )
        .join('');
      const drillAction = stats.isDrillMode
        ? `<button type="button" class="hafiz-drill-btn" data-hafiz-exit-drill="1">✕ Tam Aralığa Dön</button>`
        : `<button type="button" class="hafiz-drill-btn" data-hafiz-start-drill="1">🎯 Sadece Hatalı Ayetleri Çalış</button>`;
      dom.hafizMistakeStrip.innerHTML = `<span class="hafiz-mistake-label">${stats.isDrillMode ? 'Hatalı Ayetler Tekrar Modu:' : 'Hatalı / Atlanan Kelimeler:'}</span>${chips}${drillAction}`;
    }
  }

  // Update Hafızlık Report box if currently open
  const reportBox = document.getElementById('hafizReportBox');
  if (reportBox && !reportBox.classList.contains('hidden')) {
    renderHafizlikReport(stats.history);
  }

  // Update word classes on Mushaf / Ayah List surface
  const targetAyah = stats.currentTarget?.ayahIdx;
  const targetWord = stats.currentTarget?.wordIdx;
  const drillSet = hafizlik.drillAyahIndices ? new Set(hafizlik.drillAyahIndices) : null;

  dom.versesContent.querySelectorAll('.q-word').forEach((el) => {
    const rawA = el.dataset.ayahIdx || '';
    if (rawA.startsWith('b')) {
      el.classList.remove('hafiz-masked', 'hafiz-correct', 'hafiz-mistake', 'hafiz-revealed', 'hafiz-target', 'hafiz-hesitation');
      return;
    }

    const aIdx = Number(rawA);
    const wIdx = Number(el.dataset.wordIdx);
    const inRange = drillSet
      ? drillSet.has(aIdx)
      : aIdx >= hafizlik.rangeStartIdx && aIdx <= hafizlik.rangeEndIdx;

    el.classList.toggle('hafiz-out-of-range', !inRange);
    if (!inRange) {
      el.classList.remove('hafiz-masked', 'hafiz-correct', 'hafiz-mistake', 'hafiz-revealed', 'hafiz-target', 'hafiz-hesitation');
      return;
    }

    const wKey = `${aIdx}:${wIdx}`;
    const wState = hafizlik.wordStates.get(wKey);
    const shouldMaskByDefault =
      hafizlik.maskMode === 'all-hidden' || (hafizlik.maskMode === 'first-word' && wIdx > 0);
    const isMasked = shouldMaskByDefault && !wState;

    el.classList.toggle('hafiz-masked', isMasked);
    el.classList.toggle('hafiz-correct', wState === 'correct');
    el.classList.toggle('hafiz-mistake', wState === 'mistake');
    el.classList.toggle('hafiz-revealed', wState === 'revealed');
    el.classList.toggle('hafiz-hesitation', wState === 'correct' && hafizlik.hesitationWords.has(wKey));
    el.classList.toggle('hafiz-target', !stats.completed && aIdx === targetAyah && wIdx === targetWord);
  });
}

// ============================================================================
// Preferences Application
// ============================================================================
function applyTheme(theme) {
  dom.html.classList.add('theme-switching');
  state.prefs.theme = theme;
  dom.html.setAttribute('data-theme', theme);
  savePrefs(state.prefs);

  dom.themeChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.setTheme === theme);
  });

  const isDark = theme === 'dark' || theme === 'obsidian' || theme === 'midnight' || theme === 'plum' || theme === 'indigo';
  dom.themeIconSun.classList.toggle('hidden', isDark);
  dom.themeIconMoon.classList.toggle('hidden', !isDark);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      dom.html.classList.remove('theme-switching');
    });
  });
}

function applyTypography() {
  const arabicFont = 'scheherazade';
  if (state.prefs.arabicFont !== arabicFont) {
    state.prefs.arabicFont = arabicFont;
  }
  dom.html.setAttribute('data-arabic-font', arabicFont);
  if (dom.arabicFontSelect) {
    dom.arabicFontSelect.value = arabicFont;
  }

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

  dom.settingsReciterLabel.textContent = reciter.name;
  dom.playerReciterName.textContent = reciter.name;
  dom.playerReciterAvatar.innerHTML = buildReciterAvatarInnerHtml(reciter, { isActive: true });
  dom.playerReciterAvatar.classList.toggle('is-playing', Boolean(player?.isPlaying));
  if (dom.miniReciterAvatar) {
    dom.miniReciterAvatar.innerHTML = buildReciterAvatarInnerHtml(reciter, { isActive: false });
    dom.miniReciterAvatar.classList.toggle('is-playing', Boolean(player?.isPlaying));
  }

  player.setReciter(reciter, true);
  updateTrackSummaryLabel();
  renderReciterGrid(dom.reciterSearchInput.value);
  renderPlayerReciterList(dom.playerReciterSearch.value);

  if (notify) {
    showToast(`Kari seçildi: ${reciter.name}`);
  }
}

function updateTrackSummaryLabel() {
  if (player.isCustomMode && player.customFileLabel) {
    dom.playerAyahInfo.textContent = `MP3: ${player.customFileLabel}`;
    dom.miniPlayerLabel.textContent = `MP3`;
    return;
  }
  const activeItem = player.playlist[player.currentIndex];
  const meta = getSurahMeta(activeItem?.surahNumber || state.currentSurahNumber);
  const ayahNum = activeItem?.ayahInSurah || 1;
  const pageNum = activeItem?.page || state.currentPageNumber;
  dom.playerAyahInfo.textContent = `Sayfa ${pageNum} · ${meta.tr} · Ayet ${ayahNum}`;
  dom.miniPlayerLabel.textContent = `${meta.tr} · S.${pageNum}`;
}

function closeViewModePopover() {
  dom.viewModePopover?.classList.add('hidden');
  dom.viewModeTriggerBtn?.setAttribute('aria-expanded', 'false');
}

function syncLayerCheckboxesFromMode(mode) {
  let arabic = true;
  let meal = true;
  let tafsir = false;
  if (mode === 'combined-layers') {
    const l = state.prefs.layers || { arabic: true, meal: true, tafsir: true };
    arabic = Boolean(l.arabic);
    meal = Boolean(l.meal);
    tafsir = Boolean(l.tafsir);
  } else if (mode === 'mushaf-meal' || mode === 'ayah') {
    arabic = true; meal = true; tafsir = false;
  } else if (mode === 'mushaf' || mode === 'mushaf-double' || mode === 'arabic-only') {
    arabic = true; meal = false; tafsir = false;
  } else if (mode === 'meal-only') {
    arabic = false; meal = true; tafsir = false;
  } else if (mode === 'tafsir-only') {
    arabic = false; meal = false; tafsir = true;
  }
  state.prefs.layers = { arabic, meal, tafsir };
  if (dom.layerArabicCheck) dom.layerArabicCheck.checked = arabic;
  if (dom.layerMealCheck) dom.layerMealCheck.checked = meal;
  if (dom.layerTafsirCheck) dom.layerTafsirCheck.checked = tafsir;
}

function applyLayerSelection(changedCheckbox) {
  const arabic = Boolean(dom.layerArabicCheck?.checked);
  const meal = Boolean(dom.layerMealCheck?.checked);
  const tafsir = Boolean(dom.layerTafsirCheck?.checked);

  if (!arabic && !meal && !tafsir) {
    if (changedCheckbox) changedCheckbox.checked = true;
    showToast('En az bir bölüm (Arapça, Meal veya Tefsir) açık olmalıdır.');
    return;
  }

  state.prefs.layers = { arabic, meal, tafsir };
  savePrefs(state.prefs);

  if (arabic && meal && !tafsir) applyViewMode('mushaf-meal', true, false);
  else if (arabic && !meal && !tafsir) applyViewMode('mushaf', true, false);
  else if (!arabic && meal && !tafsir) applyViewMode('meal-only', true, false);
  else if (!arabic && !meal && tafsir) applyViewMode('tafsir-only', true, false);
  else applyViewMode('combined-layers', true, false);
}

function applyViewMode(mode, reloadData = true, closeMenu = true) {
  if (mode === 'mushaf-double' && typeof window !== 'undefined' && window.innerWidth <= 860) {
    mode = 'mushaf';
  }
  const prevMode = state.prefs.viewMode;
  const prevWasPage = isPageBasedMode(prevMode);
  const nextIsPage = isPageBasedMode(mode);
  const spreadChanged = isDoublePageMode(prevMode) !== isDoublePageMode(mode);

  state.prefs.viewMode = mode;
  syncLayerCheckboxesFromMode(mode);
  savePrefs(state.prefs);

  if (dom.viewModeTriggerLabel) {
    dom.viewModeTriggerLabel.textContent = getDynamicModeLabel(mode);
  }
  dom.viewModeItems.forEach((item) => {
    const active = item.dataset.view === mode;
    item.classList.toggle('active', active);
    item.setAttribute('aria-checked', String(active));
  });
  if (closeMenu) closeViewModePopover();

  dom.layoutChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.setLayout === mode);
  });

  dom.readerContainer.classList.toggle('mushaf-width', mode === 'mushaf' || mode === 'meal-only');
  dom.readerContainer.classList.toggle('double-width', mode === 'mushaf-double');
  dom.readerContainer.classList.toggle(
    'ayah-width',
    mode === 'ayah' || mode === 'arabic-only' || mode === 'tafsir-only'
  );

  dom.topPageStepper.classList.toggle('hidden', !nextIsPage);

  if (mode !== 'mushaf' && mode !== 'mushaf-double') {
    closeMushafInspector();
  }

  if (mode === 'tafsir-only') {
    updateHeaderAndPositionBar();
    renderTafsirOnlyView();
    return;
  }

  // Mod değişiminde eski konumdaki okun ekranda havada asılı kalmasını önle
  hideOkPointer();

  if (reloadData && (prevWasPage !== nextIsPage || spreadChanged || prevMode === 'tafsir-only')) {
    if (nextIsPage) loadPage(state.currentPageNumber);
    else loadSurah(state.currentSurahNumber);
  } else {
    updateHeaderAndPositionBar();
    renderVerses();
    requestAnimationFrame(() => {
      if (mode === 'ayah') {
        const activeItem = player.playlist?.[player.currentIndex];
        if (player.isPlaying && activeItem) {
          scrollToAyahKey(activeItem.surahNumber, activeItem.ayahInSurah, 'start');
        } else {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      }
      if (state.prefs.okTakibi) {
        const pos = mode === 'ayah' && !player.isPlaying ? { ayahIdx: 0, wordIdx: 0 } : state.okPosition;
        if (mode === 'ayah' && !player.isPlaying) {
          state.okPosition = { ayahIdx: 0, wordIdx: 0 };
        }
        positionOkPointer(pos.ayahIdx, pos.wordIdx);
      }
    });
  }
}

function populateTranslationSelect() {
  const list = getAvailableTranslations(Boolean(state.isTurkeyRestricted));
  dom.translationSelect.innerHTML = list.map(
    (t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`
  ).join('');
  if (!list.some((t) => t.id === state.prefs.translationId)) {
    state.prefs.translationId = state.isTurkeyRestricted ? TR_DEFAULT_TRANSLATION : 'tr.yildirim';
  }
  dom.translationSelect.value = state.prefs.translationId;
}

function applyTurkeyRegionRestriction(isTR, { reloadContent = false } = {}) {
  const restricted = Boolean(isTR);
  state.isTurkeyRestricted = restricted;
  document.documentElement.classList.toggle('region-tr-restricted', restricted);

  const prevMealId = state.prefs.translationId;
  populateTranslationSelect();
  syncInspectorSourceControls();

  const ttsLabel = document.getElementById('mealTtsPopLabel');
  if (ttsLabel) {
    ttsLabel.textContent = restricted
      ? 'Ayet Ayet Sesli Meal (Diyanet · Elmalılı)'
      : 'Ayet Ayet Sesli Meal (Suat Yıldırım · Diyanet · Elmalılı · Ali Ünal EN)';
  }

  const creditMeta = document.querySelector('.site-credit-meta');
  if (creditMeta) {
    creditMeta.textContent = restricted
      ? 'İlim, tefekkür ve tilâvet için reklamsız ve ücretsiz olarak hazırlanmıştır. Mushaf: Diyanet İmlâsı (CC BY 4.0) · Mealler: Diyanet İşleri Başkanlığı & Elmalılı Hamdi Yazır · Tefsir: Hak Dini Kur’an Dili · Tilâvet: Seçkin Kariler.'
      : 'İlim, tefekkür ve tilâvet için reklamsız ve ücretsiz olarak hazırlanmıştır. Mushaf: Diyanet İmlâsı (CC BY 4.0) · Mealler: Suat Yıldırım, Diyanet, Elmalılı Hamdi Yazır & Ali Ünal · Tefsir: Hak Dini Kur’an Dili · Tilâvet: Seçkin Kariler.';
  }

  if (restricted) {
    const landingLead = document.querySelector('.landing-app-lead');
    if (landingLead) {
      landingLead.textContent = 'Ok takipli tilavet, Diyanet ve Elmalılı mealleri, Hak Dini tefsiri ve ücretsiz hafızlık araçları.';
    }
    const modeSub = document.querySelector('[data-view-mode="mushaf-meal"] span');
    if (modeSub && /Suat Yıldırım/i.test(modeSub.textContent || '')) {
      modeSub.textContent = 'Yan yana Mushaf ve Diyanet meali';
    }
    if (typeof inspectorMealId === 'string' && TR_RESTRICTED_TRANSLATIONS.has(inspectorMealId)) {
      inspectorMealId = TR_DEFAULT_TRANSLATION;
    }
    // Stop Hayri Küçükdeniz (Suat Yıldırım) audio meal if active
    if (mealAudio?.mode === 'human' && typeof mealAudio.stop === 'function') {
      mealAudio.stop();
    }
    const mealBtn = document.getElementById('playerMealAudioBtn');
    if (mealBtn) {
      mealBtn.setAttribute('title', 'Sesli Meal (Ayet Ayet Diyanet / Elmalılı)');
    }
  }

  const mealSwitched = restricted && TR_RESTRICTED_TRANSLATIONS.has(prevMealId);
  if (mealSwitched) {
    state.prefs.translationId = TR_DEFAULT_TRANSLATION;
    if (dom.translationSelect) dom.translationSelect.value = TR_DEFAULT_TRANSLATION;
  }

  if (reloadContent && mealSwitched) {
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(state.currentPage || 1, null, null, false);
    } else {
      loadSurah(state.currentSurah || 1, null, false);
    }
  }
}

// ============================================================================
// Topbar Collapsible Surah / Juz / Bookmarks Dropdown
// ============================================================================
function openSurahPopover() {
  dom.surahPopover.classList.remove('hidden');
  dom.surahMenuBtn.setAttribute('aria-expanded', 'true');
  renderSidebar();
  if (state.activeSidebarTab === 'surahs') {
    setTimeout(() => dom.surahFilterInput.focus(), 30);
  }
}

function closeSurahPopover() {
  dom.surahPopover.classList.add('hidden');
  dom.surahMenuBtn.setAttribute('aria-expanded', 'false');
}

function toggleSurahPopover() {
  if (dom.surahPopover.classList.contains('hidden')) openSurahPopover();
  else closeSurahPopover();
}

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
  dom.lastReadVal.textContent = `S.${lr.page || meta.page} · ${meta.tr} (${lr.ayah})`;
  dom.lastReadBar.classList.remove('hidden');
}

function saveLastRead(pageNumber, surahNumber, ayahInSurah) {
  const p = Number(pageNumber) || 1;
  const s = Number(surahNumber) || 1;
  const a = Number(ayahInSurah) || 1;
  state.prefs.lastRead = { page: p, surah: s, ayah: a };
  if (p > 1 || s > 1 || a > 1) {
    state.prefs.hasSavedReading = true;
  }
  savePrefs(state.prefs);
  updateLastReadBanner();
}

function parseSurahAyahInput(rawQuery, explicitAyahVal) {
  const raw = String(rawQuery || '').trim();
  const explicitAyah = Number(explicitAyahVal) > 0 ? Math.floor(Number(explicitAyahVal)) : null;

  // 1) "2:255", "2 255", "2/255", "2.255", "2-255"
  const numPair = raw.match(/^(\d{1,3})\s*[:/.\-\s]\s*(\d{1,3})$/);
  if (numPair) {
    const sNum = Number(numPair[1]);
    const aNum = Number(numPair[2]);
    const meta = SURAHS.find((s) => s.number === sNum);
    if (meta && aNum >= 1) {
      return { surah: meta, ayah: Math.min(aNum, meta.ayahs), clamped: aNum > meta.ayahs, requestedAyah: aNum, textQuery: '' };
    }
  }

  // 2) "Bakara 255", "yasin:58", "kehf 10", "al-i imran 190", "bakara suresi 255"
  const textNum = raw.match(/^(.+?)\s*[:/.\s]+\s*(\d{1,3})$/);
  if (textNum) {
    const namePart = normalizeTurkish(textNum[1].replace(/\bsuresi\b/gi, '').trim());
    const aNum = Number(textNum[2]);
    if (namePart && aNum >= 1) {
      const exact = SURAHS.find((s) => normalizeTurkish(s.tr) === namePart);
      const starts = exact || SURAHS.find((s) => normalizeTurkish(s.tr).startsWith(namePart));
      const incl = starts || SURAHS.find((s) => normalizeTurkish(s.tr).includes(namePart) || normalizeTurkish(s.meaning).includes(namePart));
      if (incl) {
        return { surah: incl, ayah: Math.min(aNum, incl.ayahs), clamped: aNum > incl.ayahs, requestedAyah: aNum, textQuery: namePart };
      }
    }
  }

  // 3) Sadece ayet kutusu doluysa (veya sure kutusu + ayet kutusu birlikte)
  if (explicitAyah) {
    const qNorm = normalizeTurkish(raw.replace(/\bsuresi\b/gi, '').trim());
    let target = null;
    if (qNorm) {
      target =
        SURAHS.find((s) => String(s.number) === qNorm) ||
        SURAHS.find((s) => normalizeTurkish(s.tr) === qNorm) ||
        SURAHS.find((s) => normalizeTurkish(s.tr).startsWith(qNorm)) ||
        SURAHS.find((s) => normalizeTurkish(s.tr).includes(qNorm));
    } else {
      target = getSurahMeta(state.currentSurahNumber || 1);
    }
    if (target) {
      return { surah: target, ayah: Math.min(explicitAyah, target.ayahs), clamped: explicitAyah > target.ayahs, requestedAyah: explicitAyah, textQuery: qNorm };
    }
  }

  return null;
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
    const explicitAyah = dom.surahFilterAyahInput?.value || '';
    const parsedJump = parseSurahAyahInput(state.surahFilterQuery, explicitAyah);
    const q = parsedJump ? parsedJump.textQuery : normalizeTurkish(state.surahFilterQuery);
    const filtered = SURAHS.filter((s) => {
      if (!q) return true;
      return (
        String(s.number) === q ||
        normalizeTurkish(s.tr).includes(q) ||
        normalizeTurkish(s.meaning).includes(q) ||
        s.ar.includes(state.surahFilterQuery.trim())
      );
    });

    const jumpHtml = parsedJump
      ? `
        <button type="button" class="surah-item surah-ayah-jump-card" data-jump-surah="${parsedJump.surah.number}" data-jump-ayah="${parsedJump.ayah}">
          <span class="surah-num-badge">${parsedJump.surah.number}:${parsedJump.ayah}</span>
          <span class="surah-item-info">
            <div class="surah-item-name">${escapeHtml(parsedJump.surah.tr)} · ${parsedJump.ayah}. Ayet'e Git</div>
            <div class="surah-item-sub">${
              parsedJump.clamped
                ? `${escapeHtml(parsedJump.surah.tr)} Suresi ${parsedJump.surah.ayahs} ayettir (son ayete gider)`
                : `Enter ile doğrudan bu ayete atla · ${parsedJump.surah.ayahs} ayet`
            }</div>
          </span>
          <span class="surah-item-ar" dir="rtl" lang="ar">${escapeHtml(parsedJump.surah.ar)}</span>
        </button>
      `
      : '';

    if (!filtered.length && !jumpHtml) {
      dom.sidebarList.innerHTML = `<div class="sidebar-empty">Eşleşen sure veya ayet bulunamadı.</div>`;
      return;
    }

    const activeExplicitAyah = Number(explicitAyah) > 0 ? Math.floor(Number(explicitAyah)) : null;
    dom.sidebarList.innerHTML =
      jumpHtml +
      filtered
        .map((s) => {
          const activeClass = s.number === state.currentSurahNumber ? ' active' : '';
          const ayahSuffix = activeExplicitAyah
            ? ` · ${Math.min(activeExplicitAyah, s.ayahs)}. ayete git`
            : '';
          return `
            <button type="button" class="surah-item${activeClass}" data-surah="${s.number}">
              <span class="surah-num-badge">${s.number}</span>
              <span class="surah-item-info">
                <div class="surah-item-name">${escapeHtml(s.tr)}</div>
                <div class="surah-item-sub">Sayfa ${s.page} · ${s.ayahs} ayet${ayahSuffix}</div>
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
          <span class="surah-num-badge">${j.juz}</span>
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
        Bir ayete tıklayıp <strong>Yer İmi</strong> ile kaydedebilirsiniz.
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
            <span class="surah-num-badge">${bm.surah}</span>
            <span class="surah-item-info">
              <div class="surah-item-name">${escapeHtml(meta.tr)} · ${bm.ayah}. Ayet</div>
              <div class="surah-item-sub">Sayfa ${bm.page || meta.page}</div>
            </span>
          </button>
          <button type="button" class="bookmark-del-btn" data-del-bm="${bm.key}" title="Yer imini kaldır" aria-label="Yer imini kaldır">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      `;
    })
    .join('');
}

// ============================================================================
// 30-Juz Bottom Strip (Herkülnağme Style)
// ============================================================================
function renderJuzStrip() {
  dom.juzStrip.innerHTML = JUZ_LIST.map((j) => {
    const active = j.juz === state.currentJuzNumber ? ' active' : '';
    return `<button type="button" class="juz-pill${active}" data-strip-juz="${j.juz}" data-strip-page="${j.page}" data-strip-surah="${j.surah}" data-strip-ayah="${j.ayah}" title="${j.juz}. Cüz — ${escapeHtml(j.label)} (Sayfa ${j.page})">${j.juz}</button>`;
  }).join('');
}

// ============================================================================
// Bookmarks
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
  if (state.activeSidebarTab === 'bookmarks') renderSidebar();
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
// Header, Topbar Trigger & Bottom Position Bar Sync
// ============================================================================
function updateHeaderAndPositionBar() {
  const meta = getSurahMeta(state.currentSurahNumber);
  const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
  const inPageMode = isPageBasedMode(state.prefs.viewMode);
  const inDoubleMode = isDoublePageMode(state.prefs.viewMode);

  // Topbar minimal Surah trigger pill
  dom.surahTriggerName.textContent = `${meta.number}. ${meta.tr}`;
  dom.surahTriggerMeta.textContent = `${state.currentJuzNumber}. Cüz`;

  // Topbar page stepper
  dom.topPageInput.value = String(state.currentPageNumber);
  const atStartPage = state.currentPageNumber <= 1;
  const atEndPage = inDoubleMode ? state.currentPageNumber >= 603 : state.currentPageNumber >= 604;
  dom.topPrevPageBtn.disabled = atStartPage;
  dom.topNextPageBtn.disabled = atEndPage;

  // Hide book page curl corners when no previous/next page exists
  const cornerPrev = document.getElementById('bookCornerPrev');
  const cornerNext = document.getElementById('bookCornerNext');
  if (cornerPrev) cornerPrev.classList.toggle('hidden', atStartPage || !inPageMode);
  if (cornerNext) cornerNext.classList.toggle('hidden', atEndPage || !inPageMode);

  // Slim header only for non-page modes (Ayah List / Arabic-Only)
  dom.surahSlimHeader.classList.toggle('hidden', inPageMode);
  if (!inPageMode) {
    dom.surahSlimTitle.textContent = `${meta.tr} Suresi`;
    dom.surahSlimMeta.textContent = `${meta.revelation} · ${meta.ayahs} Ayet · ${meta.juz}. Cüz · ${mealName} Meali`;
    dom.surahSlimAr.textContent = `سُورَةُ ${meta.ar}`;
    // Besmele is now rendered inside the verses surface (with Ok Takibi word spans)
    dom.bismillahBanner.classList.add('hidden');
  } else {
    dom.bismillahBanner.classList.add('hidden');
  }

  // Page / Hatim progress bar (Herkülnağme style)
  const pct = Math.round(((state.currentPageNumber - 1) / 603) * 100);
  const pageLabel =
    inDoubleMode && state.currentPages.length === 2
      ? `${state.currentPages[0].pageNumber}–${state.currentPages[1].pageNumber} / 604`
      : `${state.currentPageNumber} / 604`;

  dom.positionPageVal.textContent = pageLabel;
  dom.positionPctVal.textContent = `· %${pct}`;
  dom.positionProgressFill.style.width = `${Math.max(0.5, (state.currentPageNumber / 604) * 100)}%`;

  if (inPageMode) {
    const step = inDoubleMode ? 2 : 1;
    dom.prevNavBtn.disabled = state.currentPageNumber <= 1;
    dom.nextNavBtn.disabled = inDoubleMode ? state.currentPageNumber >= 603 : state.currentPageNumber >= 604;
    dom.prevNavName.textContent = inDoubleMode
      ? `Sayfa ${Math.max(1, state.currentPageNumber - step)}–${Math.max(2, state.currentPageNumber - 1)}`
      : `Sayfa ${Math.max(1, state.currentPageNumber - 1)}`;
    dom.nextNavName.textContent = inDoubleMode
      ? `Sayfa ${Math.min(603, state.currentPageNumber + step)}–${Math.min(604, state.currentPageNumber + step + 1)}`
      : `Sayfa ${Math.min(604, state.currentPageNumber + 1)}`;
    document.title = `Sayfa ${pageLabel} (${meta.tr}) — Ufuk`;
  } else {
    dom.prevNavBtn.disabled = meta.number <= 1;
    dom.nextNavBtn.disabled = meta.number >= 114;
    dom.prevNavName.textContent = meta.number > 1 ? getSurahMeta(meta.number - 1).tr : 'İlk Sure';
    dom.nextNavName.textContent = meta.number < 114 ? getSurahMeta(meta.number + 1).tr : 'Son Sure';
    document.title = `${meta.tr} Suresi — Ufuk`;
  }

  renderJuzStrip();
}

function renderSkeleton() {
  hideOkPointer();
  dom.versesContent.innerHTML = `
    <div class="skeleton-list">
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
  if (retryBtn && retryFn) retryBtn.addEventListener('click', retryFn);
}

function hideStatusBanner() {
  dom.statusBanner.classList.add('hidden');
  dom.statusBanner.innerHTML = '';
}

// ============================================================================
// Data Loading: Single Page, 2-Page Spread (1..604), & Full Surah (1..114)
// ============================================================================
function prefetchAdjacentPages(centerPage) {
  const trId = state.prefs.translationId;
  const doubleMode = isDoublePageMode(state.prefs.viewMode);
  const targets = doubleMode
    ? [centerPage + 2, centerPage + 3, centerPage - 2, centerPage - 1]
    : [centerPage + 1, centerPage - 1];
  setTimeout(() => {
    targets.forEach((p) => {
      if (p >= 1 && p <= 604 && !isPageCached(p, trId)) {
        fetchMushafPage(p, trId).catch(() => {});
      }
    });
  }, 350);
}

function isMobileViewport() {
  return window.innerWidth <= 768;
}

function animateMobilePageTurn(forward) {
  const host = dom.versesContent;
  if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (state.prefs.pageTurnSound) playPageTurnSound();
  const dir = forward ? -1 : 1;
  host.style.transition = 'none';
  host.style.transformOrigin = forward ? 'left center' : 'right center';
  host.style.transform = `perspective(1200px) translate3d(${dir * 38}px, 0, 0) rotateY(${dir * -10}deg)`;
  host.style.opacity = '0.55';
  void host.offsetWidth;
  host.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out';
  host.style.transform = 'perspective(1200px) translate3d(0, 0, 0) rotateY(0deg)';
  host.style.opacity = '1';
  setTimeout(() => {
    host.style.transition = '';
    host.style.transform = '';
    host.style.transformOrigin = '';
    host.style.opacity = '';
    if (state.prefs.okTakibi) {
      positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
    }
  }, 280);
}

function beginButtonPageTurn(fromPage, toPage) {
  try {
    const host = dom.versesContent;
    if (state.suppressTurn || state.curl) return null;
    if (!host || !fromPage || fromPage === toPage) return null;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    if (!host.firstElementChild || host.querySelector('.skeleton-list')) return null;

    // Mobilde ağır DOM kopyalamalı clip-path yerine 60fps GPU 3B sayfa geçişi (donmayı sıfırlar)
    if (isMobileViewport()) {
      const forward = toPage > fromPage;
      return {
        refreshBack: () => {},
        animateTo: (_target, _ms, done) => {
          animateMobilePageTurn(forward);
          done?.();
        },
        destroy: () => {}
      };
    }

    const grabY = Math.min(host.offsetHeight - 60, Math.max(80, window.innerHeight * 0.72 - host.getBoundingClientRect().top));
    const curl = createCurl(host, toPage > fromPage, grabY);
    state.curl = curl;
    if (state.prefs.pageTurnSound) playPageTurnSound();
    return curl;
  } catch {
    state.curl = null;
    return null;
  }
}

function initPageDrag() {
  const host = dom.versesContent;
  let ds = null;

  // 1) Masaüstü (geniş ekran) fare ile kitabın herhangi bir yerinden veya köşesinden tutup sayfa çevirme
  host.addEventListener('pointerdown', (e) => {
    if (isMobileViewport() || e.pointerType === 'touch' || e.button > 0) return;
    if (!isPageBasedMode(state.prefs.viewMode) || state.curl) return;
    if (e.target.closest('button, a, input, select, textarea, .mushaf-legend-popover, .mushaf-inspector')) return;
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const zone = Math.max(64, rect.width * 0.25);
    let forward = null;
    if (x <= zone) forward = true;
    else if (x >= rect.width - zone) forward = false;
    ds = {
      x0: e.clientX,
      y0: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
      forward, // null ise ilk yatay çekiş yönüne göre belirlenir (sağa = sonraki sayfa, sola = önceki sayfa)
      fromEdge: forward !== null,
      rect,
      started: false,
      id: e.pointerId,
      origPage: state.currentPageNumber
    };
  });

  host.addEventListener('pointermove', (e) => {
    if (!ds || e.pointerType === 'touch' || e.pointerId !== ds.id) return;
    const now = performance.now();
    const dt = Math.max(1, now - ds.lastT);
    ds.vx = (e.clientX - ds.lastX) / dt;
    ds.lastX = e.clientX;
    ds.lastT = now;

    const dx = e.clientX - ds.x0;
    const dy = e.clientY - ds.y0;
    if (!ds.started) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        ds = null;
        return;
      }
      // Hangi yöne çekiyorsa o yöne çevir (sağa çekiş = ileri/sonraki sayfa, sola çekiş = geri/önceki sayfa)
      const dragForward = dx > 0;
      if (ds.forward !== null && ds.forward !== dragForward) {
        ds.forward = dragForward;
        ds.fromEdge = false;
      } else if (ds.forward === null) {
        ds.forward = dragForward;
      }
      const maxPage = isDoublePageMode(state.prefs.viewMode) ? 603 : 604;
      if (ds.forward ? state.currentPageNumber >= maxPage : state.currentPageNumber <= 1) {
        ds = null;
        return;
      }
      ds.started = true;
      window.getSelection?.()?.removeAllRanges?.();
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        // yok say
      }
      document.body.classList.add('page-dragging');
      state.curl = createCurl(host, ds.forward, ds.y0 - ds.rect.top);
      state.suppressTurn = true;
      if (ds.forward) goNextUnit();
      else goPrevUnit();
      state.suppressTurn = false;
    }

    let p;
    if (ds.fromEdge) {
      const dist = ds.forward ? e.clientX - ds.rect.left : ds.rect.right - e.clientX;
      p = Math.max(0, Math.min(1, dist / Math.max(1, ds.rect.width)));
    } else {
      const delta = ds.forward ? e.clientX - ds.x0 : ds.x0 - e.clientX;
      p = Math.max(0, Math.min(1, delta / Math.max(1, ds.rect.width * 0.62)));
    }
    state.curl?.set(p, (e.clientY - ds.y0) * 0.72);
    e.preventDefault();
  });

  const endMouse = (e) => {
    if (!ds || e.pointerType === 'touch' || e.pointerId !== ds.id) return;
    const cur = ds;
    ds = null;
    document.body.classList.remove('page-dragging');
    if (!cur.started || !state.curl) return;
    state.justDraggedUntil = performance.now() + 280;
    const curl = state.curl;
    const finish = () => {
      curl.destroy();
      if (state.curl === curl) state.curl = null;
    };
    const flickForward = cur.forward ? cur.vx > 0.3 : cur.vx < -0.3;
    if (curl.progress > 0.2 || flickForward) {
      if (state.prefs.pageTurnSound) playPageTurnSound();
      const remMs = Math.max(220, Math.round((1 - curl.progress) * 460));
      curl.animateTo(1, remMs, finish);
    } else {
      const backMs = Math.max(180, Math.round(curl.progress * 360));
      curl.animateTo(0, backMs, () => {
        finish();
        state.suppressTurn = true;
        loadPage(cur.origPage);
        state.suppressTurn = false;
      });
    }
  };
  host.addEventListener('pointerup', endMouse);
  host.addEventListener('pointercancel', endMouse);

  // 2) Mobil/tablet için hafif, sıfır-donma 60fps GPU 3B kaydırmalı sayfa çevirme
  let ts = null;
  host.addEventListener(
    'touchstart',
    (e) => {
      if (!isPageBasedMode(state.prefs.viewMode) || e.touches.length !== 1) return;
      if (e.target.closest('button, a, input, select, .mushaf-legend-popover')) return;
      const t = e.touches[0];
      ts = {
        id: t.identifier,
        x0: t.clientX,
        y0: t.clientY,
        dx: 0,
        t0: performance.now(),
        locked: null // 'h' | 'v'
      };
    },
    { passive: true }
  );

  host.addEventListener(
    'touchmove',
    (e) => {
      if (!ts) return;
      const t = Array.from(e.touches).find((tt) => tt.identifier === ts.id);
      if (!t) return;
      const dx = t.clientX - ts.x0;
      const dy = t.clientY - ts.y0;
      if (!ts.locked) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          ts.locked = 'h';
          host.style.transition = 'none';
        } else {
          ts.locked = 'v';
          ts = null;
          return;
        }
      }
      if (ts.locked === 'h') {
        ts.dx = dx;
        const clamped = Math.max(-160, Math.min(160, dx * 0.55));
        const rot = Math.max(-14, Math.min(14, (dx / 320) * 16));
        host.style.transformOrigin = dx > 0 ? 'right center' : 'left center';
        host.style.transform = `perspective(1200px) translate3d(${Math.round(clamped)}px, 0, 0) rotateY(${rot.toFixed(1)}deg)`;
        if (e.cancelable) e.preventDefault();
      }
    },
    { passive: false }
  );

  const endTouch = (e) => {
    if (!ts) return;
    const cur = ts;
    ts = null;
    if (cur.locked !== 'h') return;
    const dt = Math.max(1, performance.now() - cur.t0);
    const vx = cur.dx / dt;
    const threshold = Math.abs(cur.dx) > 54 || Math.abs(vx) > 0.35;
    // Arapça kitap yönü: parmağı sağa çekmek = sonraki sayfa, sola çekmek = önceki sayfa
    const forward = cur.dx > 0;
    const maxPage = isDoublePageMode(state.prefs.viewMode) ? 603 : 604;
    const canTurn = forward ? state.currentPageNumber < maxPage : state.currentPageNumber > 1;

    if (threshold && canTurn) {
      host.style.transition = '';
      host.style.transform = '';
      host.style.transformOrigin = '';
      if (forward) goNextUnit();
      else goPrevUnit();
    } else {
      host.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      host.style.transform = 'perspective(1200px) translate3d(0, 0, 0) rotateY(0deg)';
      setTimeout(() => {
        host.style.transition = '';
        host.style.transform = '';
        host.style.transformOrigin = '';
      }, 220);
    }
  };
  host.addEventListener('touchend', endTouch, { passive: true });
  host.addEventListener('touchcancel', endTouch, { passive: true });

  document.getElementById('bookCornerNext')?.addEventListener('click', () => {
    if (isPageBasedMode(state.prefs.viewMode)) goNextUnit();
  });
  document.getElementById('bookCornerPrev')?.addEventListener('click', () => {
    if (isPageBasedMode(state.prefs.viewMode)) goPrevUnit();
  });
}

async function loadPage(pageNumber, highlightSurah = null, highlightAyah = null, updateHash = true, options = {}) {
  const doubleMode = isDoublePageMode(state.prefs.viewMode);
  const startPage = doubleMode
    ? normalizeSpreadStart(pageNumber)
    : Math.max(1, Math.min(604, Number(pageNumber) || 1));

  state.currentPageNumber = startPage;

  if (updateHash) {
    const nextHash = `#page/${startPage}`;
    if (window.location.hash !== nextHash) {
      history.pushState(null, '', nextHash);
    }
  }

  const prevPageForTurn = state.lastRenderedPage;
  const cached = doubleMode && startPage < 604
    ? isPageCached(startPage, state.prefs.translationId) && isPageCached(startPage + 1, state.prefs.translationId)
    : isPageCached(startPage, state.prefs.translationId);

  closeMushafInspector();
  closeSurahPopover();
  hideStatusBanner();
  // Sayfa çevirme veya önbellekli geçişte iskelet flaşı gösterme; yalnızca ilk soğuk yüklemede göster
  if (!cached && !state.curl && !prevPageForTurn) {
    renderSkeleton();
  }

  if (state.fetchController) state.fetchController.abort();
  state.fetchController = new AbortController();

  try {
    let pages;
    if (doubleMode && startPage < 604) {
      pages = await Promise.all([
        fetchMushafPage(startPage, state.prefs.translationId, state.fetchController.signal),
        fetchMushafPage(startPage + 1, state.prefs.translationId, state.fetchController.signal)
      ]);
    } else {
      const single = await fetchMushafPage(startPage, state.prefs.translationId, state.fetchController.signal);
      pages = [single];
    }

    state.currentPages = pages;
    const combinedAyahs = pages.flatMap((pg) => pg.ayahs);
    const unified = {
      pageNumber: pages[0].pageNumber,
      surahNumber: pages[0].surahNumber,
      juz: pages[0].juz || 1,
      translationId: state.prefs.translationId,
      ayahs: combinedAyahs,
      offlineFallback: pages.some((p) => p.offlineFallback)
    };

    state.currentData = unified;
    state.currentPageNumber = pages[0].pageNumber;
    state.currentSurahNumber = highlightSurah || pages[0].surahNumber;
    state.currentJuzNumber = pages[0].juz || 1;

    if (unified.offlineFallback) {
      showStatusBanner('Çevrimdışı yedek metin gösteriliyor.', () => loadPage(startPage));
    }

    let startIdx = 0;
    if (highlightSurah && highlightAyah) {
      const found = combinedAyahs.findIndex(
        (a) => a.surahNumber === Number(highlightSurah) && a.numberInSurah === Number(highlightAyah)
      );
      if (found >= 0) startIdx = found;
    }

    const shouldPreserveAudio = !state.pendingAutoPlay && !options.forceResetAudio;
    player.setPlaylist(combinedAyahs, startIdx, {
      keepHatimPosition: Boolean(options.keepHatimPosition),
      preserveIfPlaying: shouldPreserveAudio
    });
    hafizlik.setAyahs(combinedAyahs);
    populateHafizRangeSelects();
    const firstAyah = combinedAyahs[startIdx] || combinedAyahs[0];
    updateTrackSummaryLabel();
    updateHeaderAndPositionBar();

    // Düğme ile geçişte: eski sayfayı tam şu an yakala, yeni sayfayı altına çiz, arka yüzü güncelle ve çevir!
    const btnCurl = beginButtonPageTurn(prevPageForTurn, startPage);
    state.lastRenderedPage = startPage;

    renderVerses();
    state.curl?.refreshBack();

    if (btnCurl) {
      btnCurl.animateTo(1, 680, () => {
        btnCurl.destroy();
        if (state.curl === btnCurl) state.curl = null;
      });
    }

    // Mobilde dahili kaydırmalı Mushaf alanı kaydırıldığında Ok Takibi okunu güncel tut
    dom.versesContent.querySelectorAll('.mushaf-flow').forEach((flowEl) => {
      flowEl.addEventListener(
        'scroll',
        () => {
          if (state.prefs.okTakibi && !dom.okPointer.classList.contains('hidden')) {
            positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
          }
        },
        { passive: true }
      );
    });

    saveLastRead(startPage, firstAyah.surahNumber, firstAyah.numberInSurah);
    prefetchAdjacentPages(startPage);

    const syncOkAfterRender = () => {
      if (player.isPlaying || player.isLoading) {
        const playingItem = player.playlist?.[player.currentIndex];
        const visIdx = getVisibleAyahIndexForItem(playingItem);
        if (visIdx >= 0) {
          highlightPlayingAyah();
          positionOkPointer(visIdx, state.lastPlayingWordIdx || 0);
        } else {
          hideOkPointer();
        }
      } else {
        positionOkPointer(startIdx, 0);
      }
    };

    requestAnimationFrame(() => {
      syncOkAfterRender();
      if (highlightAyah) {
        scrollToAyahKey(firstAyah.surahNumber, firstAyah.numberInSurah, 'center');
      } else if (!state.curl) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    document.fonts?.ready?.then(() => {
      requestAnimationFrame(syncOkAfterRender);
    });

    if (state.pendingAutoPlay) {
      state.pendingAutoPlay = false;
      player.loadIndex(startIdx, true);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    state.pendingAutoPlay = false;
    dom.versesContent.innerHTML = '';
    showStatusBanner('Sayfa verisi yüklenirken bağlantı hatası oluştu.', () => loadPage(startPage));
  }
}

async function loadSurah(surahNumber, targetAyah = null, updateHash = true) {
  const num = Math.max(1, Math.min(114, Number(surahNumber) || 1));
  const meta = getSurahMeta(num);
  state.currentSurahNumber = num;
  state.currentPageNumber = meta.page;
  state.currentJuzNumber = meta.juz;

  if (state.prefs.viewMode === 'tafsir-only') {
    if (updateHash) {
      const nextHash = `#surah/${num}`;
      if (window.location.hash !== nextHash) history.pushState(null, '', nextHash);
    }
    closeMushafInspector();
    closeSurahPopover();
    hideStatusBanner();
    updateHeaderAndPositionBar();
    renderTafsirOnlyView();
    return;
  }

  if (isPageBasedMode(state.prefs.viewMode) && !targetAyah) {
    return loadPage(meta.page, num, 1, updateHash);
  }

  if (updateHash) {
    const nextHash = targetAyah ? `#surah/${num}/${targetAyah}` : `#surah/${num}`;
    if (window.location.hash !== nextHash) {
      history.pushState(null, '', nextHash);
    }
  }

  closeMushafInspector();
  closeSurahPopover();
  hideStatusBanner();
  renderSkeleton();

  if (state.fetchController) state.fetchController.abort();
  state.fetchController = new AbortController();

  try {
    const data = await fetchSurah(num, state.prefs.translationId, state.fetchController.signal);
    const targetObj = targetAyah ? data.ayahs[targetAyah - 1] : data.ayahs[0];

    if (isPageBasedMode(state.prefs.viewMode) && targetObj?.page) {
      return loadPage(targetObj.page, num, targetObj.numberInSurah, updateHash);
    }

    state.currentPages = [];
    state.currentData = data;
    state.currentPageNumber = targetObj?.page || meta.page;
    state.currentJuzNumber = targetObj?.juz || meta.juz;

    if (data.offlineFallback) {
      showStatusBanner('Çevrimdışı yedek metin gösteriliyor.', () => loadSurah(num, targetAyah));
    }

    const startIdx = targetAyah ? Math.max(0, Math.min(data.ayahs.length - 1, targetAyah - 1)) : 0;
    player.setPlaylist(data.ayahs, startIdx);
    hafizlik.setAyahs(data.ayahs);
    populateHafizRangeSelects();
    updateTrackSummaryLabel();
    updateHeaderAndPositionBar();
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
// Rendering Modes: Herkülnağme Split Mushaf+Meal, Tek Sayfa, 2 Sayfa, Ayetler
// ============================================================================
function buildSingleMushafPageHtml(pageData, indexOffset = 0) {
  const pageNum = pageData.pageNumber;
  const juzNum = pageData.juz || state.currentJuzNumber;
  const firstMeta = getSurahMeta(pageData.ayahs[0]?.surahNumber || state.currentSurahNumber);
  const alignClass =
    state.prefs.mushafAlign === 'right'
      ? 'align-right'
      : state.prefs.mushafAlign === 'center'
        ? 'align-center'
        : '';
  const linesClass = state.prefs.mushafLines ? 'with-lines' : '';

  const segments = [];
  let currentFlow = [];

  const flushFlow = () => {
    if (currentFlow.length) {
      segments.push(`<div class="mushaf-flow ${alignClass} ${linesClass}" dir="rtl" lang="ar">${currentFlow.join('')}</div>`);
      currentFlow = [];
    }
  };

  let prevHizbQuarter = pageData.ayahs[0]?.hizbQuarter || null;
  let pageHasSajda = false;

  pageData.ayahs.forEach((ayah, localIdx) => {
    const globalIdx = indexOffset + localIdx;
    const sMeta = getSurahMeta(ayah.surahNumber);
    const sajdaInfo = getSajdaInfo(ayah.surahNumber, ayah.numberInSurah) || (ayah.sajda ? { type: 'vacip', note: 'Tilavet Secdesi Ayeti' } : null);
    const sekteInfo = getSekteInfo(ayah.surahNumber, ayah.numberInSurah);
    const juzStart = getJuzStartAt(ayah.surahNumber, ayah.numberInSurah);
    const isNewHizb =
      Boolean(ayah.hizbQuarter) &&
      ((localIdx > 0 && ayah.hizbQuarter !== prevHizbQuarter) ||
        (localIdx === 0 && (ayah.hizbQuarter - 1) % 4 === 0 && juzStart));
    if (ayah.hizbQuarter) prevHizbQuarter = ayah.hizbQuarter;
    if (sajdaInfo) pageHasSajda = true;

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
          `<div class="mushaf-inline-bismillah" dir="rtl" lang="ar">${buildBesmeleSpansHtml(globalIdx)}</div>`
        );
      }
    }

    let prefixMarks = '';
    if (juzStart) {
      prefixMarks += `<span class="mushaf-juz-mark" dir="ltr" title="${juzStart.juz}. Cüz Başlangıcı (${escapeHtml(juzStart.label)})">${juzStart.juz}. Cüz</span> `;
    }
    if (isNewHizb) {
      const hizbNum = Math.ceil(ayah.hizbQuarter / 4);
      const qIdx = (ayah.hizbQuarter - 1) % 4;
      const qLabel = qIdx === 0 ? `${hizbNum}. Hizb` : `${hizbNum}. Hizb · ${qIdx}/4`;
      prefixMarks += `<span class="mushaf-hizb-mark" title="${qLabel}">۞</span> `;
    }

    const wordsHtml = buildWordSpansHtml(ayah.arabic, globalIdx);
    const marker = `﴿${toArabicDigits(ayah.numberInSurah)}﴾`;
    const sajdaGlyph = sajdaInfo
      ? `<span class="mushaf-sajda-mark" title="${escapeHtml(sajdaInfo.note)}">۩ <span class="mushaf-sajda-label" dir="ltr">${sajdaInfo.type === 'safii' ? 'Secde (Şâfiî)' : 'Secde'}</span></span>`
      : '';
    const sekteGlyph = sekteInfo
      ? `<span class="mushaf-sekte-mark" dir="ltr" title="${escapeHtml(sekteInfo.note)}">سكتة</span>`
      : '';
    const extraCls = sajdaInfo ? ' is-sajda-ayah' : '';

    currentFlow.push(
      `<span class="mushaf-ayah-span${extraCls}" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-mushaf-index="${globalIdx}" title="${escapeHtml(sMeta.tr)} ${ayah.numberInSurah}. Ayet${sajdaInfo ? ' — ' + escapeHtml(sajdaInfo.note) : ''}">${prefixMarks}${wordsHtml}${sekteGlyph}&nbsp;<span class="ayah-end-mark">${marker}</span>${sajdaGlyph} </span>`
    );
  });
  flushFlow();

  return `
    <article class="mushaf-book-page" aria-label="Kur'ân-ı Kerîm Sayfa ${pageNum}">
      <div class="mushaf-page-outer-border">
        <div class="mushaf-page-frame">
          <div class="mushaf-page-header">
            <span>${juzNum}. Cüz</span>
            <span class="mushaf-header-ar" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(firstMeta.ar)}</span>
            <span>Sayfa ${pageNum}${pageHasSajda ? ' · <strong class="header-sajda-flag" title="Bu sayfada tilavet secdesi ayeti var">۩ Secde</strong>' : ''}</span>
          </div>

          ${segments.join('')}

          <div class="mushaf-page-footer">
            <span>${escapeHtml(firstMeta.tr)}</span>
            <span class="mushaf-page-num-medallion" title="Sayfa ${pageNum}">${toArabicDigits(pageNum)}</span>
            <button type="button" class="mushaf-legend-btn" data-toggle-legend aria-label="Mushaf İşaretleri Rehberi" title="Secde, Hizb, Sekte ve Vakıf İşaretleri">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <line x1="12" y1="8" x2="12" y2="8.01" />
                <path d="M11 12h1v4h1" />
              </svg>
              <span>İşaretler</span>
            </button>
          </div>
          <div class="mushaf-legend-popover hidden" role="region" aria-label="Mushaf İşaretleri">
            <div><strong>۩ Secde:</strong> Tilavet secdesi ayeti (14 yer, Hac 77 Şâfiî)</div>
            <div><strong>۞ Hizb:</strong> Hizb / çeyrek hizb başlangıcı</div>
            <div><strong>سكتة Sekte:</strong> Nefes almadan kısa duraklama (4 yer)</div>
            <div><strong>ۖ</strong> Geçmek evlâ · <strong>ۗ</strong> Durmak evlâ · <strong>ۘ</strong> Mutlaka dur · <strong>ۙ</strong> Durulmaz · <strong>ۚ</strong> Câiz · <strong>ۛ</strong> Muânaka</div>
          </div>
        </div>
      </div>
    </article>
  `;
}

function buildHerkulMealColumnHtml(pageObj) {
  const mealName = getTranslationName(state.prefs.translationId).replace(' (Varsayılan)', '');
  const showTranslit = state.prefs.showTransliteration;
  let lastSurah = null;
  let prevHizb = pageObj.ayahs[0]?.hizbQuarter || null;

  const items = pageObj.ayahs
    .map((ayah, idx) => {
      const sMeta = getSurahMeta(ayah.surahNumber);
      const sajdaInfo = getSajdaInfo(ayah.surahNumber, ayah.numberInSurah) || (ayah.sajda ? { type: 'vacip', note: 'Tilavet Secdesi Ayeti' } : null);
      const sekteInfo = getSekteInfo(ayah.surahNumber, ayah.numberInSurah);
      const juzStart = getJuzStartAt(ayah.surahNumber, ayah.numberInSurah);
      const isNewHizb = Boolean(ayah.hizbQuarter) && idx > 0 && ayah.hizbQuarter !== prevHizb;
      if (ayah.hizbQuarter) prevHizb = ayah.hizbQuarter;

      let heading = '';
      if (ayah.surahNumber !== lastSurah) {
        lastSurah = ayah.surahNumber;
        heading = `<div class="herkul-meal-surah-sep">${escapeHtml(sMeta.tr)} Suresi</div>`;
      }

      const badges = [];
      if (juzStart) badges.push(`<span class="meal-sign-badge meal-sign-juz">${juzStart.juz}. Cüz</span>`);
      if (isNewHizb) badges.push(`<span class="meal-sign-badge meal-sign-hizb">۞ Hizb</span>`);
      if (sajdaInfo) {
        badges.push(
          `<span class="meal-sign-badge meal-sign-sajda" title="${escapeHtml(sajdaInfo.note)}">۩ ${sajdaInfo.type === 'safii' ? 'Secde (Şâfiî)' : 'Secde Ayeti'}</span>`
        );
      }
      if (sekteInfo) {
        badges.push(`<span class="meal-sign-badge meal-sign-sekte" title="${escapeHtml(sekteInfo.note)}">Sekte</span>`);
      }

      return `
        ${heading}
        <div class="herkul-meal-verse${sajdaInfo ? ' is-sajda-verse' : ''}" data-meal-row-index="${idx}" id="meal-row-${ayah.surahNumber}-${ayah.numberInSurah}">
          <div>
            <span class="herkul-verse-num">${ayah.numberInSurah}</span>
            ${badges.length ? `<span class="meal-sign-row">${badges.join('')}</span>` : ''}
            <span class="herkul-meal-text">${escapeHtml(String(ayah.translation || '').replace(/([.!?;:])([^\s.!?;:'"’”)\]\d])/g, '$1 $2'))}</span>
          </div>
          ${showTranslit && ayah.transliteration ? `<p class="herkul-meal-translit">${escapeHtml(ayah.transliteration)}</p>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <section class="herkul-meal-col" aria-label="Sayfa ${pageObj.pageNumber} Meali">
      <div class="herkul-meal-header">
        <h1 class="herkul-meal-title">Meal · Sayfa ${pageObj.pageNumber}</h1>
        <div class="herkul-meal-head-actions">
          <span class="herkul-meal-badge">${escapeHtml(mealName)}</span>
          <button type="button" class="meal-header-listen-btn" data-open-meal-audio title="Meali sesli dinle (Hayri Küçükdeniz 30 Cüz veya Ayet Ayet)"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px;margin-right:4px"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>Meal Dinle</button>
        </div>
      </div>
      ${items}
    </section>
  `;
}

function renderVerses() {
  const data = state.currentData;
  if (!data || !Array.isArray(data.ayahs)) return;
  state.wordWeightsByAyah = [];

  const mode = state.prefs.viewMode;

  if (mode === 'mushaf-meal') {
    const pageObj = state.currentPages[0] || {
      pageNumber: state.currentPageNumber,
      juz: state.currentJuzNumber,
      ayahs: data.ayahs
    };
    const mealHtml = buildHerkulMealColumnHtml(pageObj);
    const mushafHtml = `<div class="herkul-mushaf-col">${buildSingleMushafPageHtml(pageObj, 0)}</div>`;
    const activeTab = state.mobileBookTab === 'meal' ? 'meal' : 'mushaf';
    const mobileTabsHtml = `
      <div class="mobile-book-tabs" role="tablist" aria-label="Sayfa Görünümü">
        <button type="button" class="mobile-book-tab${activeTab === 'mushaf' ? ' active' : ''}" data-mobile-book-tab="mushaf" role="tab" aria-selected="${activeTab === 'mushaf'}">Mushaf · Sayfa ${pageObj.pageNumber}</button>
        <button type="button" class="mobile-book-tab${activeTab === 'meal' ? ' active' : ''}" data-mobile-book-tab="meal" role="tab" aria-selected="${activeTab === 'meal'}">Türkçe Meal</button>
      </div>
    `;
    dom.versesContent.innerHTML = `<div class="herkul-split" data-mobile-tab="${activeTab}">${mobileTabsHtml}${mealHtml}${mushafHtml}</div>`;
  } else if (mode === 'mushaf-double' && state.currentPages.length > 0) {
    if (state.currentPages.length === 2) {
      const rightPage = state.currentPages[0];
      const leftPage = state.currentPages[1];
      const rightHtml = buildSingleMushafPageHtml(rightPage, 0);
      const leftHtml = buildSingleMushafPageHtml(leftPage, rightPage.ayahs.length);
      dom.versesContent.innerHTML = `<div class="mushaf-spread">${leftHtml}${rightHtml}</div>`;
    } else {
      dom.versesContent.innerHTML = buildSingleMushafPageHtml(state.currentPages[0], 0);
    }
  } else if (mode === 'mushaf') {
    const pageObj = state.currentPages[0] || {
      pageNumber: state.currentPageNumber,
      juz: state.currentJuzNumber,
      ayahs: data.ayahs
    };
    dom.versesContent.innerHTML = buildSingleMushafPageHtml(pageObj, 0);
  } else if (mode === 'combined-layers') {
    const pageObj = state.currentPages[0] || {
      pageNumber: state.currentPageNumber,
      juz: state.currentJuzNumber,
      ayahs: data.ayahs
    };
    const layers = state.prefs.layers || { arabic: true, meal: true, tafsir: true };
    const pageAyahs = Array.isArray(pageObj.ayahs) ? pageObj.ayahs : [];
    const firstAyah = pageAyahs[0];
    const surahNum = firstAyah?.surahNumber || state.currentSurahNumber || 1;
    const defaultAyahNum = firstAyah?.numberInSurah || 1;
    const sMeta = getSurahMeta(surahNum);
    const activeTafsirId = inspectorTafsirId || 'elmalili-azim';
    const src = getTafsirSource(activeTafsirId);
    const tafsirOptionsHtml = TAFSIR_SOURCES
      .map((t) => `<option value="${escapeHtml(t.id)}"${t.id === src.id ? ' selected' : ''}>${escapeHtml(t.shortName)}</option>`)
      .join('');
    if (
      !state.tafsirFocus ||
      state.tafsirFocus.surah !== surahNum ||
      !pageAyahs.some((a) => a.surahNumber === surahNum && a.numberInSurah === state.tafsirFocus.ayah)
    ) {
      state.tafsirFocus = { surah: surahNum, ayah: defaultAyahNum };
    }
    const activeAyah = state.tafsirFocus.ayah;
    const curScope = state.tafsirScope || 'ayah';
    const embeddedTafsirHtml = `
      <section class="embedded-tafsir-col" aria-label="${escapeHtml(sMeta.tr)} Suresi Tefsiri">
        <div class="herkul-meal-header">
          <h2 class="herkul-meal-title">Tefsir · ${escapeHtml(sMeta.tr)} <span id="embeddedTafsirAyahTag">${curScope === 'ayah' ? `(${activeAyah})` : ''}</span></h2>
          <select id="embeddedTafsirSourceSelect" class="clip-select" aria-label="Tefsir kaynağı seç" style="width:auto;min-width:118px;padding:4px 8px;font-size:0.74rem;">${tafsirOptionsHtml}</select>
        </div>
        <div class="tafsir-scope-bar">
          <div class="tafsir-scope-chips" role="tablist" aria-label="Tefsir kapsamı">
            <button type="button" class="tafsir-scope-chip${curScope === 'ayah' ? ' active' : ''}" data-tafsir-scope="ayah">Bu Ayet</button>
            <button type="button" class="tafsir-scope-chip${curScope === 'page' ? ' active' : ''}" data-tafsir-scope="page">Bu Sayfa</button>
            <button type="button" class="tafsir-scope-chip${curScope === 'surah' ? ' active' : ''}" data-tafsir-scope="surah">Tüm Sure</button>
          </div>
          <div class="tafsir-ayah-stepper" id="embeddedTafsirStepper">
            <button type="button" class="tafsir-step-btn" data-tafsir-step="-1" title="Önceki ayet" aria-label="Önceki ayet">‹</button>
            <span id="embeddedTafsirKeyLabel">${surahNum}:${activeAyah}</span>
            <button type="button" class="tafsir-step-btn" data-tafsir-step="1" title="Sonraki ayet" aria-label="Sonraki ayet">›</button>
          </div>
        </div>
        <div class="embedded-tafsir-search-row">
          <input type="search" id="embeddedTafsirSearch" class="tafsir-search-input embedded-tafsir-search" placeholder="Bu tefsirde ara..." aria-label="Tefsirde ara" />
          <span class="tafsir-search-count hidden" id="embeddedTafsirCount" aria-live="polite"></span>
          <button type="button" class="tafsir-search-clear-btn hidden" id="embeddedTafsirClearBtn" title="Aramayı temizle" aria-label="Tefsir aramasını temizle">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="embedded-tafsir-body" id="embeddedTafsirBody">
          <p class="tafsir-loading">${escapeHtml(src.name)} yükleniyor...</p>
        </div>
      </section>
    `;

    if (layers.arabic && layers.meal && layers.tafsir) {
      const mealHtml = buildHerkulMealColumnHtml(pageObj);
      const mushafHtml = `<div class="herkul-mushaf-col">${buildSingleMushafPageHtml(pageObj, 0)}</div>`;
      dom.versesContent.innerHTML = `<div class="combined-three-wrap"><div class="herkul-split">${mealHtml}${mushafHtml}</div>${embeddedTafsirHtml}</div>`;
    } else if (layers.arabic && layers.tafsir) {
      const mushafHtml = `<div class="herkul-mushaf-col">${buildSingleMushafPageHtml(pageObj, 0)}</div>`;
      dom.versesContent.innerHTML = `<div class="herkul-split">${embeddedTafsirHtml}${mushafHtml}</div>`;
    } else {
      const mealHtml = buildHerkulMealColumnHtml(pageObj);
      dom.versesContent.innerHTML = `<div class="herkul-split">${embeddedTafsirHtml}${mealHtml}</div>`;
    }
    document.getElementById('embeddedTafsirSourceSelect')?.addEventListener('change', (e) => {
      inspectorTafsirId = e.target.value || 'elmalili-azim';
      hydrateEmbeddedTafsir(surahNum, pageAyahs);
    });
    hydrateEmbeddedTafsir(surahNum, pageAyahs);
  } else if (mode === 'meal-only') {
    const pageObj = state.currentPages[0] || {
      pageNumber: state.currentPageNumber,
      juz: state.currentJuzNumber,
      ayahs: data.ayahs
    };
    dom.versesContent.innerHTML = `<div class="meal-only-wrap">${buildHerkulMealColumnHtml(pageObj)}</div>`;
  } else if (mode === 'tafsir-only') {
    renderTafsirOnlyView();
    return;
  } else if (mode === 'arabic-only') {
    renderArabicOnlySurah(data);
  } else {
    renderAyahListView(data);
  }

  highlightPlayingAyah();
  syncHafizlikDomState();
  if (state.prefs.okTakibi) {
    requestAnimationFrame(() => {
      positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
    });
  }
}

async function hydrateEmbeddedTafsir(surahNum, pageAyahs = []) {
  if (state.tafsirController) state.tafsirController.abort();
  state.tafsirController = new AbortController();
  const activeTafsirId = inspectorTafsirId || 'elmalili-azim';
  try {
    const result = await fetchSurahTafsir(surahNum, activeTafsirId, state.tafsirController.signal);
    const bodyEl = document.getElementById('embeddedTafsirBody');
    const searchEl = document.getElementById('embeddedTafsirSearch');
    const clearBtn = document.getElementById('embeddedTafsirClearBtn');
    const countEl = document.getElementById('embeddedTafsirCount');
    const keyLabel = document.getElementById('embeddedTafsirKeyLabel');
    const ayahTag = document.getElementById('embeddedTafsirAyahTag');
    const sectionEl = bodyEl?.closest('.embedded-tafsir-col');
    if (!bodyEl) return;

    const sMeta = getSurahMeta(surahNum);
    const maxAyah = sMeta?.ayahCount || 286;
    const sameSurahPageAyahs = pageAyahs.filter((a) => a.surahNumber === surahNum).map((a) => a.numberInSurah);
    const pageStart = sameSurahPageAyahs.length ? Math.min(...sameSurahPageAyahs) : 1;
    const pageEnd = sameSurahPageAyahs.length ? Math.max(...sameSurahPageAyahs) : maxAyah;

    const renderScoped = () => {
      const scope = state.tafsirScope || 'ayah';
      const curAyah = Math.max(1, Math.min(maxAyah, state.tafsirFocus?.ayah || pageStart));
      const q = (searchEl?.value || '').trim();

      let targetParas = result.paragraphs;
      let matchedLabel = '';
      if (scope === 'ayah') {
        const f = filterTafsirByAyah(result.paragraphs, curAyah);
        targetParas = f.paragraphs;
        matchedLabel = f.matchedLabel;
      } else if (scope === 'page') {
        const f = filterTafsirByAyahRange(result.paragraphs, pageStart, pageEnd);
        targetParas = f.paragraphs;
        matchedLabel = f.matchedLabel;
      }

      if (keyLabel) keyLabel.textContent = `${surahNum}:${curAyah}`;
      if (ayahTag) ayahTag.textContent = scope === 'ayah' ? `(${curAyah})` : scope === 'page' ? `(${pageStart}–${pageEnd})` : '';
      sectionEl?.querySelectorAll('[data-tafsir-scope]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tafsirScope === scope);
      });
      const stepper = document.getElementById('embeddedTafsirStepper');
      if (stepper) stepper.classList.toggle('hidden', scope !== 'ayah');

      const badgeHtml =
        scope !== 'surah' && matchedLabel
          ? `<div class="tafsir-matched-badge">📖 Gösterilen: ${escapeHtml(matchedLabel)}</div>`
          : '';
      bodyEl.innerHTML = `${badgeHtml}${renderTafsirParagraphsHtml(targetParas, q)}`;

      if (clearBtn) clearBtn.classList.toggle('hidden', !q);
      if (countEl) {
        if (!q) {
          countEl.classList.add('hidden');
          countEl.textContent = '';
        } else {
          const hits = bodyEl.querySelectorAll('mark').length || bodyEl.querySelectorAll('.tafsir-para').length;
          countEl.classList.remove('hidden');
          countEl.textContent = hits > 0 ? `${hits} sonuç` : 'Eşleşme yok';
        }
      }
    };

    state._refreshEmbeddedTafsir = renderScoped;
    renderScoped();

    sectionEl?.querySelectorAll('[data-tafsir-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tafsirScope = btn.dataset.tafsirScope;
        renderScoped();
      });
    });

    sectionEl?.querySelectorAll('[data-tafsir-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.tafsirStep) || 0;
        const next = Math.max(1, Math.min(maxAyah, (state.tafsirFocus?.ayah || pageStart) + delta));
        state.tafsirFocus = { surah: surahNum, ayah: next };
        renderScoped();
      });
    });

    searchEl?.addEventListener('input', renderScoped);
    clearBtn?.addEventListener('click', () => {
      if (searchEl) {
        searchEl.value = '';
        searchEl.focus();
      }
      renderScoped();
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    const bodyEl = document.getElementById('embeddedTafsirBody');
    if (bodyEl) {
      bodyEl.innerHTML = `<p class="tafsir-empty">Tefsir şu an yüklenemedi.</p>`;
    }
  }
}

async function renderTafsirOnlyView(focusAyahNumber = null) {
  hideOkPointer();
  const surahNum = state.currentSurahNumber || 1;
  const meta = getSurahMeta(surahNum);
  const activeTafsirId = inspectorTafsirId || 'elmalili-azim';
  const src = getTafsirSource(activeTafsirId);
  const totalAyahs = meta?.ayahs || 1;
  const tafsirOnlyOptions = TAFSIR_SOURCES
    .map((t) => `<option value="${escapeHtml(t.id)}"${t.id === src.id ? ' selected' : ''}>${escapeHtml(t.shortName)}</option>`)
    .join('');

  if (focusAyahNumber && Number(focusAyahNumber) >= 1) {
    state.tafsirFocusAyah = Math.min(totalAyahs, Math.max(1, Number(focusAyahNumber)));
    state.tafsirOnlyScope = 'ayah';
  }
  const activeScope = state.tafsirOnlyScope || 'ayah';
  const targetAyah = Math.min(totalAyahs, Math.max(1, Number(state.tafsirFocusAyah || state.selectedMushafAyah?.numberInSurah || 1)));
  state.tafsirFocusAyah = targetAyah;

  if (state.tafsirController) state.tafsirController.abort();
  state.tafsirController = new AbortController();

  const ayahOptions = Array.from({ length: totalAyahs }, (_, i) => i + 1)
    .map((n) => `<option value="${n}" ${n === targetAyah ? 'selected' : ''}>${n}. Ayet</option>`)
    .join('');

  dom.versesContent.innerHTML = `
    <article class="tafsir-reader-card">
      <div class="tafsir-header">
        <div class="tafsir-header-titles">
          <div class="tafsir-kicker">${escapeHtml(src.bookTitle)} · ${escapeHtml(src.publisher)}</div>
          <h1 class="tafsir-surah-title">${surahNum}. ${escapeHtml(meta.tr)} Suresi Tefsiri</h1>
          <div class="tafsir-surah-ar" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(meta.ar)}</div>
        </div>
        <div class="tafsir-header-actions">
          <button type="button" class="mini-pill-btn" id="tafsirBackMushafBtn">📖 Mushaf'a Dön</button>
        </div>
      </div>
      <div class="tafsir-toolbar">
        <div class="tafsir-scope-tabs" role="tablist" aria-label="Tefsir kapsamı">
          <button type="button" class="tafsir-scope-btn ${activeScope === 'ayah' ? 'active' : ''}" data-only-scope="ayah">Bu Ayet</button>
          <button type="button" class="tafsir-scope-btn ${activeScope === 'surah' ? 'active' : ''}" data-only-scope="surah">Tüm Sure</button>
        </div>
        <select id="tafsirAyahSelect" class="clip-select ${activeScope === 'ayah' ? '' : 'hidden'}" aria-label="Tefsir ayeti seç" style="width:auto; min-width:104px;">
          ${ayahOptions}
        </select>
        <select id="tafsirOnlySourceSelect" class="clip-select" aria-label="Tefsir kaynağı seç" style="width:auto; min-width:130px;">
          ${tafsirOnlyOptions}
        </select>
        <input type="search" id="tafsirSearchInput" class="tafsir-search-input" placeholder="Tefsirde ara (kelime veya ayet no)..." aria-label="Tefsir içinde ara" />
        <span class="tafsir-source-badge" id="tafsirScopeBadge">${escapeHtml(src.shortName)}</span>
      </div>
      <div class="tafsir-body" id="tafsirBody">
        <p class="tafsir-loading">${escapeHtml(src.name)} yükleniyor...</p>
      </div>
      <div class="tafsir-footer-nav">
        <button type="button" class="pos-nav-btn" id="tafsirPrevSurahBtn" ${surahNum <= 1 ? 'disabled' : ''}>← Önceki Sure</button>
        <span class="tafsir-footer-info">${surahNum} / 114 · ${escapeHtml(meta.tr)}</span>
        <button type="button" class="pos-nav-btn" id="tafsirNextSurahBtn" ${surahNum >= 114 ? 'disabled' : ''}>Sonraki Sure →</button>
      </div>
    </article>
  `;

  document.getElementById('tafsirOnlySourceSelect')?.addEventListener('change', (e) => {
    inspectorTafsirId = e.target.value || 'elmalili-azim';
    renderTafsirOnlyView(state.tafsirFocusAyah);
  });
  document.getElementById('tafsirBackMushafBtn')?.addEventListener('click', () => {
    applyViewMode('mushaf-meal');
  });
  document.getElementById('tafsirPrevSurahBtn')?.addEventListener('click', () => {
    if (surahNum > 1) {
      state.tafsirFocusAyah = 1;
      loadSurah(surahNum - 1);
    }
  });
  document.getElementById('tafsirNextSurahBtn')?.addEventListener('click', () => {
    if (surahNum < 114) {
      state.tafsirFocusAyah = 1;
      loadSurah(surahNum + 1);
    }
  });

  try {
    const result = await fetchSurahTafsir(surahNum, activeTafsirId, state.tafsirController.signal);
    if (state.prefs.viewMode !== 'tafsir-only' || state.currentSurahNumber !== surahNum) return;

    const bodyEl = document.getElementById('tafsirBody');
    const searchEl = document.getElementById('tafsirSearchInput');
    const ayahSel = document.getElementById('tafsirAyahSelect');
    const scopeBadge = document.getElementById('tafsirScopeBadge');

    const paint = () => {
      if (!bodyEl) return;
      const scope = state.tafsirOnlyScope || 'ayah';
      const q = (searchEl?.value || '').trim();
      const selAyah = Math.min(totalAyahs, Math.max(1, Number(state.tafsirFocusAyah || 1)));
      if (ayahSel) ayahSel.classList.toggle('hidden', scope !== 'ayah');
      document.querySelectorAll('[data-only-scope]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.onlyScope === scope);
      });

      if (scope === 'ayah' && !q) {
        const focused = filterTafsirByAyah(result.paragraphs, selAyah);
        if (scopeBadge) {
          scopeBadge.textContent = focused.matchedLabel ? `${src.shortName} · ${focused.matchedLabel}` : src.shortName;
        }
        bodyEl.innerHTML = renderTafsirParagraphsHtml(focused.paragraphs, '');
      } else {
        if (scopeBadge) scopeBadge.textContent = `${src.shortName} · Tüm Sure`;
        bodyEl.innerHTML = renderTafsirParagraphsHtml(result.paragraphs, q);
      }
    };

    paint();
    searchEl?.addEventListener('input', paint);
    ayahSel?.addEventListener('change', () => {
      state.tafsirFocusAyah = Number(ayahSel.value) || 1;
      paint();
    });
    document.querySelectorAll('[data-only-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tafsirOnlyScope = btn.dataset.onlyScope;
        paint();
      });
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    const bodyEl = document.getElementById('tafsirBody');
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="tafsir-error">
          <p>Tefsir metni şu an yüklenemedi (${escapeHtml(err?.message || 'Bağlantı hatası')}).</p>
          <button type="button" class="mini-pill-btn" id="tafsirRetryBtn">Tekrar Dene</button>
        </div>
      `;
      document.getElementById('tafsirRetryBtn')?.addEventListener('click', () => renderTafsirOnlyView());
    }
  }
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
      const besHtml =
        ayah.numberInSurah === 1 && ayah.surahNumber !== 1 && ayah.surahNumber !== 9
          ? `<div class="mushaf-inline-bismillah" dir="rtl" lang="ar">${buildBesmeleSpansHtml(idx)}</div>`
          : '';
      return `${besHtml}<span class="mushaf-ayah-span" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-mushaf-index="${idx}">${wordsHtml}&nbsp;<span class="ayah-end-mark">${marker}</span> </span>`;
    })
    .join('');

  dom.versesContent.innerHTML = `
    <article class="mushaf-book-page">
      <div class="mushaf-page-outer-border">
        <div class="mushaf-page-frame">
          <div class="mushaf-page-header">
            <span>${data.juz || meta.juz}. Cüz</span>
            <span class="mushaf-header-ar" dir="rtl" lang="ar">سُورَةُ ${escapeHtml(meta.ar)}</span>
            <span>Sayfa ${data.pageNumber || state.currentPageNumber}</span>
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
      const besHtml =
        ayah.numberInSurah === 1 && ayah.surahNumber !== 1 && ayah.surahNumber !== 9
          ? `<div class="bismillah-banner" dir="rtl" lang="ar">${buildBesmeleSpansHtml(idx)}</div>`
          : '';

      return `${besHtml}
        <article class="ayah-card" id="ayah-${ayah.surahNumber}-${ayah.numberInSurah}" data-ayah-index="${idx}">
          <div class="ayah-card-head">
            <div class="ayah-meta-group">
              <span class="ayah-key-pill">${ayah.surahNumber}:${ayah.numberInSurah}</span>
              <span class="ayah-sub-pill">Sayfa ${ayah.page} · ${ayah.juz}. Cüz</span>
              ${ayah.sajda ? `<span class="ayah-sajdah-pill">Secde Ayeti</span>` : ''}
            </div>
            <div class="ayah-actions">
              <button type="button" class="ayah-action-btn" data-play-index="${idx}" data-ayah-key="${ayah.surahNumber}:${ayah.numberInSurah}" title="Bu ayetten itibaren dinle">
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
          ${showMeal && ayah.translation ? `<p class="ayah-meal">${escapeHtml(String(ayah.translation || '').replace(/([.!?;:])([^\s.!?;:'"’”)\]\d])/g, '$1 $2'))}</p>` : ''}
        </article>
      `;
    })
    .join('');

  dom.versesContent.innerHTML = `<div class="ayah-list">${html}</div>`;
}

// ============================================================================
// Mushaf Inspector Popover (Single / 2-Page Pure Mushaf)
// ============================================================================
let inspectorContentMode = 'meal'; // 'meal' | 'tafsir'
let inspectorMealId = null; // null -> follows active state.prefs.translationId
let inspectorTafsirId = TAFSIR_SOURCES[0]?.id || 'elmalili-azim';
let inspectorLoadToken = 0;

function syncInspectorSourceControls() {
  if (dom.inspectorModeMealBtn) {
    dom.inspectorModeMealBtn.classList.toggle('active', inspectorContentMode === 'meal');
  }
  if (dom.inspectorModeTafsirBtn) {
    dom.inspectorModeTafsirBtn.classList.toggle('active', inspectorContentMode === 'tafsir');
  }
  if (!dom.inspectorSourceSelect) return;

  if (inspectorContentMode === 'meal') {
    const availMeals = getAvailableTranslations(Boolean(state.isTurkeyRestricted));
    const fallbackMealId = state.isTurkeyRestricted ? TR_DEFAULT_TRANSLATION : 'tr.yildirim';
    const activeMealId = inspectorMealId || state.prefs.translationId;
    dom.inspectorSourceSelect.innerHTML = availMeals
      .map((tr) => `<option value="${escapeHtml(tr.id)}">${escapeHtml(tr.name.replace(' (Varsayılan)', ''))}</option>`)
      .join('');
    dom.inspectorSourceSelect.value = availMeals.some((t) => t.id === activeMealId) ? activeMealId : fallbackMealId;
  } else {
    dom.inspectorSourceSelect.innerHTML = TAFSIR_SOURCES
      .map((tf) => `<option value="${escapeHtml(tf.id)}">${escapeHtml(tf.name)}</option>`)
      .join('');
    dom.inspectorSourceSelect.value = TAFSIR_SOURCES.some((t) => t.id === inspectorTafsirId)
      ? inspectorTafsirId
      : TAFSIR_SOURCES[0]?.id || 'elmalili-azim';
  }
}

async function renderInspectorContent() {
  const ayah = state.selectedMushafAyah;
  if (!ayah || !dom.inspectorMeal || !dom.inspectorMealSrc) return;
  const token = ++inspectorLoadToken;
  dom.inspectorMeal.scrollTop = 0;

  if (inspectorContentMode === 'meal') {
    const targetMealId = inspectorMealId || state.prefs.translationId;
    const mealName = getTranslationName(targetMealId).replace(' (Varsayılan)', '');
    dom.inspectorMealSrc.textContent = `${mealName} Meali`;

    if (targetMealId === state.prefs.translationId && ayah.translation) {
      dom.inspectorMeal.textContent = ayah.translation;
      return;
    }

    dom.inspectorMeal.innerHTML = `<p class="inspector-loading">${escapeHtml(mealName)} meali yükleniyor...</p>`;
    try {
      const txt = await fetchSingleAyahTranslation(ayah.surahNumber, ayah.numberInSurah, targetMealId);
      if (token !== inspectorLoadToken) return;
      dom.inspectorMeal.textContent = txt || 'Bu ayet için meal bulunamadı.';
    } catch {
      if (token !== inspectorLoadToken) return;
      dom.inspectorMeal.textContent = 'Meal yüklenirken bağlantı hatası oluştu.';
    }
    return;
  }

  // Tefsir mode (focused strictly on the selected ayah)
  const src = getTafsirSource(inspectorTafsirId);
  dom.inspectorMealSrc.textContent = `${src.name} · ${ayah.surahNumber}:${ayah.numberInSurah} Tefsiri`;
  dom.inspectorMeal.innerHTML = `<p class="inspector-loading">${escapeHtml(src.shortName)} tefsiri yükleniyor...</p>`;
  try {
    const data = await fetchSurahTafsir(ayah.surahNumber, inspectorTafsirId);
    if (token !== inspectorLoadToken) return;
    const focused = filterTafsirByAyah(data.paragraphs, ayah.numberInSurah);
    const items = Array.isArray(focused?.paragraphs) ? focused.paragraphs : [];
    if (items.length) {
      const lbl = focused.matchedLabel ? ` · ${focused.matchedLabel}` : '';
      dom.inspectorMealSrc.textContent = `${src.name}${lbl}`;
      dom.inspectorMeal.innerHTML = renderTafsirParagraphsHtml(items);
    } else {
      dom.inspectorMeal.innerHTML = `<p class="inspector-loading">Bu ayet için doğrudan eşleşen bölüm bulunamadı. Üstteki <strong>📖 Tefsir</strong> butonuyla tüm sure tefsirini açabilirsiniz.</p>`;
    }
  } catch {
    if (token !== inspectorLoadToken) return;
    dom.inspectorMeal.innerHTML = `<p class="inspector-loading">Tefsir yüklenirken bağlantı hatası oluştu.</p>`;
  }
}

function syncInspectorBottomOffset() {
  if (!dom.mushafInspector) return;
  const collapsed = document.body.classList.contains('player-collapsed');
  const activeBar = collapsed ? document.getElementById('playerMiniPill') : dom.audioPlayer;
  if (activeBar && activeBar.offsetParent !== null) {
    const rect = activeBar.getBoundingClientRect();
    const gap = Math.max(0, window.innerHeight - rect.top) + 10;
    if (collapsed) {
      dom.mushafInspector.style.setProperty('--inspector-bottom-collapsed', `${Math.round(gap)}px`);
    } else {
      dom.mushafInspector.style.setProperty('--inspector-bottom', `${Math.round(gap)}px`);
    }
  }
}

function openMushafInspector(index) {
  if (!state.currentData) return;
  const ayah = state.currentData.ayahs[index];
  if (!ayah) return;
  const meta = getSurahMeta(ayah.surahNumber);

  state.selectedMushafAyah = { ...ayah, index };
  dom.inspectorRef.textContent = `${meta.tr} · ${ayah.numberInSurah}. Ayet (Sayfa ${ayah.page})`;

  if (ayah.transliteration && state.prefs.showTransliteration) {
    dom.inspectorTranslit.textContent = ayah.transliteration;
    dom.inspectorTranslit.classList.remove('hidden');
  } else {
    dom.inspectorTranslit.classList.add('hidden');
  }

  syncInspectorSourceControls();
  renderInspectorContent();
  syncInspectorBottomOffset();

  const saved = isBookmarked(ayah.surahNumber, ayah.numberInSurah);
  dom.inspectorBookmarkBtn.textContent = saved ? '★ Kaydedildi' : '★ Yer İmi';
  setInspectorSharePanelOpen(false);
  dom.mushafInspector.classList.remove('hidden');

  document.querySelectorAll('.mushaf-ayah-span.selected').forEach((el) => el.classList.remove('selected'));
  const span = document.getElementById(`ayah-${ayah.surahNumber}-${ayah.numberInSurah}`);
  if (span) span.classList.add('selected');
}

function buildInspectorShareData() {
  const ayah = state.selectedMushafAyah;
  if (!ayah) return null;
  const meta = getSurahMeta(ayah.surahNumber);
  const title = `${meta.tr} Suresi, ${ayah.numberInSurah}. Ayet`;
  const arabic = String(ayah.arabicText || ayah.text || '').trim();
  const mealText = String(dom.inspectorMeal?.textContent || ayah.translation || '').trim();
  const mealSrc = String(dom.inspectorMealSrc?.textContent || '').trim();
  const url = `${location.origin}${location.pathname}#page/${ayah.page || state.currentPageNumber}/${ayah.surahNumber}:${ayah.numberInSurah}`;
  const parts = [title];
  if (arabic) parts.push(arabic);
  if (mealText) parts.push(mealSrc ? `"${mealText}"\n— ${mealSrc}` : `"${mealText}"`);
  parts.push(url);
  return {
    title,
    text: parts.join('\n\n'),
    shortText: `${title}\n${mealText ? `"${mealText}"` : arabic}`.trim(),
    url
  };
}

function updateInspectorShareLinks() {
  const data = buildInspectorShareData();
  if (!data) return;
  const wa = document.getElementById('inspectorShareWa');
  const x = document.getElementById('inspectorShareX');
  const tg = document.getElementById('inspectorShareTg');
  if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(data.text)}`;
  if (x) x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(data.shortText.slice(0, 240))}&url=${encodeURIComponent(data.url)}`;
  if (tg) tg.href = `https://t.me/share/url?url=${encodeURIComponent(data.url)}&text=${encodeURIComponent(data.shortText)}`;
}

function setInspectorSharePanelOpen(open) {
  const panel = document.getElementById('inspectorSharePanel');
  const btn = document.getElementById('inspectorShareBtn');
  if (!panel) return;
  const show = Boolean(open);
  panel.classList.toggle('hidden', !show);
  if (btn) {
    btn.classList.toggle('active', show);
    btn.setAttribute('aria-expanded', String(show));
  }
  if (show) updateInspectorShareLinks();
}

function closeMushafInspector() {
  inspectorLoadToken += 1;
  state.selectedMushafAyah = null;
  setInspectorSharePanelOpen(false);
  dom.mushafInspector.classList.add('hidden');
  document.querySelectorAll('.mushaf-ayah-span.selected').forEach((el) => el.classList.remove('selected'));
}

// ============================================================================
// Active Ayah Highlighting & Player Sync
// ============================================================================
function scrollToAyahKey(surahNumber, ayahInSurah, block = 'center') {
  const ayahEl = document.getElementById(`ayah-${surahNumber}-${ayahInSurah}`);
  const mealEl = document.getElementById(`meal-row-${surahNumber}-${ayahInSurah}`);
  if (ayahEl) ayahEl.scrollIntoView({ behavior: 'smooth', block });
  if (mealEl) {
    const mealBody = mealEl.closest('.herkul-meal-list, .herkul-meal-body, .herkul-meal-col');
    if (mealBody && mealBody.scrollHeight > mealBody.clientHeight + 8) {
      const top =
        mealEl.offsetTop - mealBody.offsetTop - (block === 'start' ? 16 : Math.max(0, (mealBody.clientHeight - mealEl.offsetHeight) / 2));
      mealBody.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else if (!ayahEl) {
      mealEl.scrollIntoView({ behavior: 'smooth', block });
    }
  }
}

function handleActiveAyahChange(item, idx) {
  if (!item) return;
  state.lastPlayingWordIdx = 0;
  updateTrackSummaryLabel();
  saveLastRead(item.page || state.currentPageNumber, item.surahNumber, item.ayahInSurah);
  if (
    state.tafsirFocus?.surah === item.surahNumber &&
    state.tafsirFocus?.ayah !== item.ayahInSurah
  ) {
    state.tafsirFocus = { surah: item.surahNumber, ayah: item.ayahInSurah };
    if (typeof state._refreshEmbeddedTafsir === 'function') {
      state._refreshEmbeddedTafsir();
    }
  }
  highlightPlayingAyah();
  const visibleIdx = getVisibleAyahIndexForItem(item);
  if (visibleIdx >= 0) {
    positionOkPointer(visibleIdx, 0);
    if (state.prefs.autoScroll) {
      scrollToAyahKey(item.surahNumber, item.ayahInSurah, 'center');
    }
  } else {
    hideOkPointer();
  }
}

function highlightPlayingAyah() {
  document
    .querySelectorAll('.ayah-card.playing, .mushaf-ayah-span.playing, .herkul-meal-verse.playing')
    .forEach((el) => el.classList.remove('playing'));

  document.querySelectorAll('[data-play-index]').forEach((btn) => {
    btn.classList.remove('is-playing');
    const content = btn.querySelector('.play-btn-content');
    if (content) content.innerHTML = '▶ Dinle';
  });

  const activeItem = player.playlist[player.currentIndex];
  if (!activeItem || (!player.isPlaying && !player.audio.src && !player._isYouTubeActive())) return;

  const ayahEl = document.getElementById(`ayah-${activeItem.surahNumber}-${activeItem.ayahInSurah}`);
  if (ayahEl && player.isPlaying) ayahEl.classList.add('playing');

  const mealRow = document.getElementById(`meal-row-${activeItem.surahNumber}-${activeItem.ayahInSurah}`);
  if (mealRow && player.isPlaying) mealRow.classList.add('playing');

  const activeKey = `${activeItem.surahNumber}:${activeItem.ayahInSurah}`;
  const activeBtn = document.querySelector(`[data-ayah-key="${activeKey}"]`);
  if (activeBtn && player.isPlaying) {
    activeBtn.classList.add('is-playing');
    const content = activeBtn.querySelector('.play-btn-content');
    if (content) {
      content.innerHTML = `<span class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></span> Duraklat`;
    }
  }
}

function renderRepeatAyahChips() {
  const container = document.getElementById('repeatAyahChips');
  if (!container) return;
  const ayahs = state.currentData?.ayahs || [];
  const selected = new Set(player.selectedIndices || []);
  const multiSurah = new Set(ayahs.map((a) => a.surahNumber)).size > 1;

  container.innerHTML = ayahs
    .map((a, idx) => {
      const lbl = multiSurah ? `${getSurahMeta(a.surahNumber).tr.slice(0, 4)} ${a.numberInSurah}` : String(a.numberInSurah);
      return `<button type="button" class="repeat-ayah-chip${selected.has(idx) ? ' selected' : ''}" data-sel-ayah-idx="${idx}" title="${escapeHtml(getSurahMeta(a.surahNumber).tr)} ${a.numberInSurah}. Ayet">${escapeHtml(lbl)}</button>`;
    })
    .join('');

  const countEl = document.getElementById('repeatSelCount');
  if (countEl) {
    countEl.textContent = selected.size > 0 ? `${selected.size} ayet seçili` : 'Tümü';
  }
  const playBtn = document.getElementById('repeatPlaySelectedBtn');
  if (playBtn) {
    const scope = player.repeatScope === 'group' ? 'group' : 'ayah';
    const rep = player.ayahRepeatCount === 0 ? '∞' : (scope === 'group' ? `${player.ayahRepeatCount} Tur` : `${player.ayahRepeatCount}x`);
    playBtn.textContent =
      selected.size > 0
        ? (scope === 'group' ? `▶ Seçili ${selected.size} Ayeti ${rep} Dinle` : `▶ Seçili ${selected.size} Ayeti Dinle (${rep})`)
        : (scope === 'group' ? `▶ Tüm Sayfayı ${rep} Dinle` : `▶ Mevcut Ayeti Tekrarlı Dinle (${rep})`);
  }
}

function syncRepeatPopoverUi(pState) {
  const cnt = pState.ayahRepeatCount ?? 1;
  const scope = pState.repeatScope === 'group' ? 'group' : 'ayah';
  document.querySelectorAll('#repeatScopeGroup [data-repeat-scope]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.repeatScope === scope);
  });
  const promptEl = document.getElementById('repeatCountPrompt');
  if (promptEl) {
    promptEl.textContent = scope === 'group' ? 'Seçilen grubu kaç tur tekrarla?' : 'Her ayeti kaç kez tekrarla?';
  }
  document.querySelectorAll('#repeatCountChips [data-repeat-count]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.repeatCount) === cnt);
  });
  const customInput = document.getElementById('repeatCustomInput');
  if (customInput && cnt >= 1 && document.activeElement !== customInput) {
    customInput.value = String(cnt);
  }
  const loopChk = document.getElementById('repeatLoopCheck');
  if (loopChk) loopChk.checked = Boolean(pState.loopPlaylist);
  const selCount = (pState.selectedIndices || []).length;
  const countEl = document.getElementById('repeatSelCount');
  if (countEl) countEl.textContent = selCount > 0 ? `${selCount} ayet seçili` : 'Tümü';
  const playBtn = document.getElementById('repeatPlaySelectedBtn');
  if (playBtn) {
    const rep = cnt === 0 ? '∞' : (scope === 'group' ? `${cnt} Tur` : `${cnt}x`);
    playBtn.textContent =
      selCount > 0
        ? (scope === 'group' ? `▶ Seçili ${selCount} Ayeti ${rep} Dinle` : `▶ Seçili ${selCount} Ayeti Dinle (${rep})`)
        : (scope === 'group' ? `▶ Tüm Sayfayı ${rep} Dinle` : `▶ Mevcut Ayeti Tekrarlı Dinle (${rep})`);
  }
}

function syncSelectedAyahHighlights(selectedIndices = []) {
  const set = new Set(selectedIndices);
  document.querySelectorAll('.mushaf-ayah-span[data-mushaf-index]').forEach((el) => {
    el.classList.toggle('is-selected-queue', set.has(Number(el.dataset.mushafIndex)));
  });
  document.querySelectorAll('.herkul-meal-verse[data-meal-row-index]').forEach((el) => {
    el.classList.toggle('is-selected-queue', set.has(Number(el.dataset.mealRowIndex)));
  });
  document.querySelectorAll('.ayah-card[data-ayah-index]').forEach((el) => {
    el.classList.toggle('is-selected-queue', set.has(Number(el.dataset.ayahIndex)));
  });
  updateRepeatPickBar(selectedIndices);
}

function updateRepeatPickBar(selectedIndices = player.selectedIndices || []) {
  const bar = document.getElementById('repeatPickBar');
  if (!bar) return;
  const count = (selectedIndices || []).length;
  const countEl = document.getElementById('repeatPickCount');
  if (countEl) {
    countEl.textContent = count > 0 ? `${count} ayet seçili` : '0 ayet seçili';
  }
  const playBtn = document.getElementById('repeatPickPlayBtn');
  if (playBtn) {
    const scope = player.repeatScope === 'group' ? 'group' : 'ayah';
    const rep = player.ayahRepeatCount === 0 ? '∞' : (scope === 'group' ? `${player.ayahRepeatCount} Tur` : `${player.ayahRepeatCount}x`);
    const labelText = count > 0 ? `Dinle (${count} · ${rep})` : 'Dinle';
    const labelEl = document.getElementById('repeatPickPlayLabel');
    if (labelEl) {
      labelEl.textContent = labelText;
    } else {
      playBtn.textContent = labelText;
    }
    playBtn.disabled = count === 0;
  }
}

function setRepeatPickMode(active) {
  const on = Boolean(active);
  state.repeatPickMode = on;
  document.documentElement.classList.toggle('repeat-pick-active', on);
  const bar = document.getElementById('repeatPickBar');
  if (bar) bar.classList.toggle('hidden', !on);
  const pickBtn = document.getElementById('repeatPickOnPageBtn');
  if (pickBtn) pickBtn.classList.toggle('active', on);
  if (on) {
    updateRepeatPickBar(player.selectedIndices || []);
    syncSelectedAyahHighlights(player.selectedIndices || []);
  }
}

function toggleRepeatAyahIndex(idx) {
  const total = state.currentData?.ayahs?.length || 0;
  if (!Number.isInteger(idx) || idx < 0 || (total > 0 && idx >= total)) return;
  const cur = new Set(player.selectedIndices || []);
  const added = !cur.has(idx);
  if (added) cur.add(idx);
  else cur.delete(idx);
  player.setSelectedIndices([...cur], total);
  renderRepeatAyahChips();
  syncSelectedAyahHighlights(player.selectedIndices || []);
  return { added, count: player.selectedIndices.length };
}

function playRepeatSelectedNow() {
  const ayahs = state.currentData?.ayahs || [];
  const selected = [...(player.selectedIndices || [])]
    .filter((i) => Number.isInteger(i) && i >= 0 && i < ayahs.length)
    .sort((a, b) => a - b);

  setRepeatPickMode(false);

  if (selected.length > 0 && ayahs.length > 0) {
    // Ensure player.playlist matches the currently visible page/surah before playing the selected queue!
    const firstSel = selected[0];
    const playlistMatches =
      player.playlist.length === ayahs.length &&
      player.playlist[0]?.surahNumber === ayahs[0]?.surahNumber &&
      player.playlist[0]?.ayahInSurah === ayahs[0]?.numberInSurah;
    if (!playlistMatches) {
      player.setPlaylist(ayahs, firstSel, { preserveIfPlaying: false });
      player.setSelectedIndices(selected, ayahs.length);
    }
    player.playSelectedQueue();
    showToast(`${selected.length} seçili ayet tekrarlı çalınıyor`);
  } else {
    player.loadIndex(player.currentIndex || 0, true);
  }
}

function updatePlayerUI(pState) {
  const playIcon = dom.playerPlayPauseBtn.querySelector('.icon-play');
  const pauseIcon = dom.playerPlayPauseBtn.querySelector('.icon-pause');
  playIcon.classList.toggle('hidden', pState.isPlaying || pState.isLoading);
  pauseIcon.classList.toggle('hidden', !pState.isPlaying || pState.isLoading);
  dom.playerSpinner.classList.toggle('hidden', !pState.isLoading);

  const miniPlay = dom.miniPlayPauseBtn.querySelector('.mini-icon-play');
  const miniPause = dom.miniPlayPauseBtn.querySelector('.mini-icon-pause');
  miniPlay.classList.toggle('hidden', pState.isPlaying);
  miniPause.classList.toggle('hidden', !pState.isPlaying);

  const topPlay = dom.topPlayBtn.querySelector('.top-play-icon');
  const topPause = dom.topPlayBtn.querySelector('.top-pause-icon');
  topPlay.classList.toggle('hidden', pState.isPlaying);
  topPause.classList.toggle('hidden', !pState.isPlaying);

  if (dom.playerReciterAvatar) {
    dom.playerReciterAvatar.classList.toggle('is-playing', Boolean(pState.isPlaying));
  }
  if (dom.miniReciterAvatar) {
    dom.miniReciterAvatar.classList.toggle('is-playing', Boolean(pState.isPlaying));
  }
  document.querySelectorAll('.player-reciter-item.active .player-reciter-item-avatar').forEach((el) => {
    el.classList.toggle('is-playing', Boolean(pState.isPlaying));
  });
  dom.topPlayLabel.textContent = pState.isPlaying ? 'Duraklat' : 'Dinle';

  updateTrackSummaryLabel();

  const repCount = pState.ayahRepeatCount ?? 1;
  const selLen = (pState.selectedIndices || []).length;
  const repeatActive = repCount !== 1 || Boolean(pState.loopPlaylist) || selLen > 0;
  dom.playerRepeatBtn.classList.toggle('active', repeatActive);
  if (repCount === 0) {
    dom.repeatBadge.textContent = '∞';
    dom.repeatBadge.classList.remove('hidden');
  } else if (repCount > 1) {
    const step = pState.isPlaying ? `${Math.min((pState.ayahRepeatDone || 0) + 1, repCount)}/${repCount}` : `${repCount}x`;
    dom.repeatBadge.textContent = step;
    dom.repeatBadge.classList.remove('hidden');
  } else if (selLen > 0) {
    dom.repeatBadge.textContent = String(selLen);
    dom.repeatBadge.classList.remove('hidden');
  } else {
    dom.repeatBadge.classList.add('hidden');
  }
  syncRepeatPopoverUi(pState);
  syncSelectedAyahHighlights(pState.selectedIndices || []);

  dom.playerSpeedBtn.textContent = `${pState.playbackRate}x`;
  if (dom.hatimSyncWrap) {
    dom.hatimSyncWrap.classList.toggle('hidden', !pState.isYouTubeHatim);
  }

  const volOn = dom.playerMuteBtn.querySelector('.icon-vol-on');
  const volOff = dom.playerMuteBtn.querySelector('.icon-vol-off');
  volOn.classList.toggle('hidden', pState.isMuted);
  volOff.classList.toggle('hidden', !pState.isMuted);
  if (dom.playerVolumeSlider) {
    const shownVol = pState.isMuted ? 0 : (pState.volume ?? 1);
    dom.playerVolumeSlider.value = String(shownVol);
    if (dom.playerVolumePct) dom.playerVolumePct.textContent = `${Math.round(shownVol * 100)}%`;
  }

  const syncBadge = document.getElementById('playerSyncBadge');
  if (syncBadge) {
    const src = pState.syncSource || (pState.isExactWordSync ? 'exact-segment' : 'estimated');
    if (pState.isCustomMode) {
      syncBadge.classList.add('hidden');
    } else if (src === 'exact-segment') {
      syncBadge.classList.remove('hidden', 'is-estimated');
      syncBadge.classList.add('is-exact');
      syncBadge.textContent = 'Gerçek senkron';
      syncBadge.title = 'QuranCDN milisaniye hassasiyetli kelime segmenti aktif';
    } else if (src === 'ayah-timing') {
      syncBadge.classList.remove('hidden', 'is-estimated');
      syncBadge.classList.add('is-exact');
      syncBadge.textContent = 'Ayet zamanlı';
      syncBadge.title = 'MP3Quran gerçek ayet başlangıç/bitiş zamanlaması (kelime geçişi tahmini)';
    } else if (src === 'envelope') {
      syncBadge.classList.remove('hidden', 'is-exact');
      syncBadge.classList.add('is-estimated');
      syncBadge.textContent = 'Ses zarfı';
      syncBadge.title = 'Gerçek konuşma enerjisine göre yaklaşık kelime takibi';
    } else {
      syncBadge.classList.remove('hidden', 'is-exact');
      syncBadge.classList.add('is-estimated');
      syncBadge.textContent = 'Tahmini senkron';
      syncBadge.title = 'Kelime segment API verisi bulunamadı — fonetik ağırlıklı tahmini senkron çalışıyor';
    }
  }

  highlightPlayingAyah();
}

// ============================================================================
// Reciter Modal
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

function getReciterArabicGlyph(reciter) {
  const ar = String(reciter?.ar || '').trim();
  if (!ar) return '';
  return ar[0];
}

function buildReciterAvatarInnerHtml(reciter, { isActive = false } = {}) {
  const initials = escapeHtml(reciter?.initials || '');
  const arGlyph = escapeHtml(getReciterArabicGlyph(reciter));
  const photoUrl = String(reciter?.photoUrl || '').trim();
  const imgHtml = photoUrl
    ? `<img class="reciter-avatar-photo" src="${escapeHtml(photoUrl)}" alt="${escapeHtml(reciter?.name || '')}" loading="lazy" onerror="this.remove()" />`
    : '';
  const eqHtml = isActive
    ? '<span class="reciter-avatar-eq" aria-hidden="true"><i></i><i></i><i></i></span>'
    : '';
  return `${imgHtml}${arGlyph ? `<span class="reciter-avatar-ar-bg" aria-hidden="true">${arGlyph}</span>` : ''}<span class="reciter-avatar-mono">${initials}</span>${eqHtml}`;
}

function renderPlayerReciterList(filter = '') {
  const q = normalizeTurkish(filter);
  const filtered = RECITERS.filter((r) => {
    if (!q) return true;
    return (
      normalizeTurkish(r.name).includes(q) ||
      normalizeTurkish(r.style).includes(q) ||
      r.ar.includes(filter.trim())
    );
  });

  if (dom.playerReciterCount) {
    dom.playerReciterCount.textContent = `${filtered.length} Kari`;
  }

  if (!filtered.length) {
    dom.playerReciterList.innerHTML = `<div class="search-empty">Eşleşen kari bulunamadı.</div>`;
    return;
  }

  const isPlayingNow = Boolean(player?.isPlaying);
  dom.playerReciterList.innerHTML = filtered
    .map((r) => {
      const isActive = r.id === state.prefs.reciterId;
      const featured = r.id === 'mehmet_cevik' ? ' featured' : '';
      const playCls = isActive && isPlayingNow ? ' is-playing' : '';
      return `
        <button
          type="button"
          class="player-reciter-item${isActive ? ' active' : ''}${featured}"
          data-reciter-id="${r.id}"
          role="option"
          aria-selected="${isActive ? 'true' : 'false'}"
        >
          <span class="player-reciter-item-avatar${playCls}">${buildReciterAvatarInnerHtml(r, { isActive })}</span>
          <span class="player-reciter-item-meta">
            <span class="player-reciter-item-name-row">
              <span class="player-reciter-item-name">${escapeHtml(r.name)}</span>
              ${r.ar ? `<span class="player-reciter-item-ar" dir="rtl" lang="ar">${escapeHtml(r.ar)}</span>` : ''}
            </span>
            <span class="player-reciter-item-sub">${escapeHtml(r.style)}</span>
          </span>
          ${isActive ? '<span class="player-reciter-item-check" aria-hidden="true">✓</span>' : ''}
        </button>
      `;
    })
    .join('');
}

function openPlayerReciterPopover() {
  closeSurahPopover();
  dom.playerReciterSearch.value = '';
  renderPlayerReciterList('');
  dom.playerReciterPopover.classList.remove('hidden');
  dom.playerReciterBtn.setAttribute('aria-expanded', 'true');
  const activeEl = dom.playerReciterList.querySelector('.player-reciter-item.active');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  setTimeout(() => dom.playerReciterSearch.focus(), 30);
}

function closePlayerReciterPopover() {
  if (!dom.playerReciterPopover) return;
  dom.playerReciterPopover.classList.add('hidden');
  dom.playerReciterBtn.setAttribute('aria-expanded', 'false');
}

function togglePlayerReciterPopover() {
  if (dom.playerReciterPopover.classList.contains('hidden')) openPlayerReciterPopover();
  else closePlayerReciterPopover();
}

// ============================================================================
// Unified Search
// ============================================================================
function parseDirectJump(raw) {
  const trimmed = raw.trim();

  const pageMatch = trimmed.match(/^(?:s\.?|sayfa)\s*(\d{1,3})$/i);
  if (pageMatch) {
    const p = Number(pageMatch[1]);
    if (p >= 1 && p <= 604) return { type: 'page', page: p };
  }

  const numMatch = trimmed.match(/^(\d{1,3})\s*[:.,\s]\s*(\d{1,3})$/);
  if (numMatch) {
    const s = Number(numMatch[1]);
    const a = Number(numMatch[2]);
    if (s >= 1 && s <= 114) {
      const meta = getSurahMeta(s);
      if (a >= 1 && a <= meta.ayahs) return { type: 'ayah', surah: s, ayah: a, meta };
    }
  }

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
          <span class="search-item-title">${escapeHtml(direct.meta.tr)} · ${direct.ayah}. Ayet (${direct.surah}:${direct.ayah})</span>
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
    : `<div class="search-empty">Sonuç bulunamadı. Örnek: "s.440", "Yasin", "2:255"</div>`;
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
// Settings Drawer & Routing
// ============================================================================
function openSettingsDrawer() {
  closeSurahPopover();
  dom.settingsDrawer.classList.remove('hidden');
  dom.drawerBackdrop.classList.remove('hidden');
  dom.settingsToggleBtn.setAttribute('aria-expanded', 'true');
  dom.settingsToggleBtn.classList.add('active');
  dom.settingsDrawer.scrollTop = 0;
  const body = dom.settingsDrawer.querySelector('.drawer-body');
  if (body) body.scrollTop = 0;
}

function closeSettingsDrawer() {
  dom.settingsDrawer.classList.add('hidden');
  dom.drawerBackdrop.classList.add('hidden');
  dom.settingsToggleBtn.setAttribute('aria-expanded', 'false');
  dom.settingsToggleBtn.classList.remove('active');
}

function parseRouteFromHash() {
  const hash = window.location.hash || '';
  const pageMatch = hash.match(/^#page\/(\d{1,3})(?:\/(\d{1,3})[:\/](\d{1,3}))?$/);
  if (pageMatch) {
    return {
      type: 'page',
      page: Number(pageMatch[1]),
      surah: pageMatch[2] ? Number(pageMatch[2]) : null,
      ayah: pageMatch[3] ? Number(pageMatch[3]) : null
    };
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
    return { type: 'page', page: state.prefs.lastRead?.page || 1, surah: null, ayah: null };
  }
  return { type: 'surah', surah: state.prefs.lastRead?.surah || 1, ayah: null };
}

function focusSharedAyahOnCurrentPage(surahNumber, ayahNumber) {
  if (!surahNumber || !ayahNumber || !state.currentData?.ayahs?.length) return false;
  const idx = state.currentData.ayahs.findIndex(
    (a) => Number(a.surahNumber) === Number(surahNumber) && Number(a.numberInSurah) === Number(ayahNumber)
  );
  if (idx < 0) return false;
  const target = state.currentData.ayahs[idx];
  openMushafInspector(idx);
  requestAnimationFrame(() => {
    scrollToAyahKey(target.surahNumber, target.numberInSurah, 'center');
    positionOkPointer(idx, 0);
  });
  return true;
}

function goPrevUnit() {
  if (isDoublePageMode(state.prefs.viewMode)) {
    if (state.currentPageNumber > 1) loadPage(Math.max(1, state.currentPageNumber - 2));
  } else if (isPageBasedMode(state.prefs.viewMode)) {
    if (state.currentPageNumber > 1) loadPage(state.currentPageNumber - 1);
  } else if (state.currentSurahNumber > 1) {
    loadSurah(state.currentSurahNumber - 1);
  }
}

function goNextUnit() {
  if (isDoublePageMode(state.prefs.viewMode)) {
    if (state.currentPageNumber < 603) loadPage(state.currentPageNumber + 2);
  } else if (isPageBasedMode(state.prefs.viewMode)) {
    if (state.currentPageNumber < 604) loadPage(state.currentPageNumber + 1);
  } else if (state.currentSurahNumber < 114) {
    loadSurah(state.currentSurahNumber + 1);
  }
}

// ============================================================================
// Event Wiring
// ============================================================================
function bindEvents() {
  // Topbar collapsible Surah dropdown
  dom.surahMenuBtn.addEventListener('click', toggleSurahPopover);

  dom.sidebarTabs.forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      state.activeSidebarTab = tabBtn.dataset.tab;
      renderSidebar();
    });
  });

  const executeSurahAyahJump = () => {
    const parsed = parseSurahAyahInput(dom.surahFilterInput.value, dom.surahFilterAyahInput?.value);
    if (parsed) {
      closeSurahPopover();
      loadSurah(parsed.surah.number, parsed.ayah);
      return true;
    }
    const firstSurahBtn = dom.sidebarList.querySelector('[data-surah]');
    if (firstSurahBtn) {
      const sNum = Number(firstSurahBtn.dataset.surah);
      const aVal = Number(dom.surahFilterAyahInput?.value) || null;
      closeSurahPopover();
      loadSurah(sNum, aVal);
      return true;
    }
    return false;
  };

  dom.surahFilterInput.addEventListener('input', (e) => {
    state.surahFilterQuery = e.target.value;
    renderSidebar();
  });

  dom.surahFilterInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSurahAyahJump();
    }
  });

  dom.surahFilterAyahInput?.addEventListener('input', () => renderSidebar());
  dom.surahFilterAyahInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSurahAyahJump();
    }
  });
  dom.surahFilterGoBtn?.addEventListener('click', () => executeSurahAyahJump());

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
    const jumpBtn = e.target.closest('[data-jump-surah]');
    if (jumpBtn) {
      closeSurahPopover();
      loadSurah(Number(jumpBtn.dataset.jumpSurah), Number(jumpBtn.dataset.jumpAyah));
      return;
    }

    const delBtn = e.target.closest('[data-del-bm]');
    if (delBtn) {
      const [s, a] = delBtn.dataset.delBm.split(':').map(Number);
      toggleBookmark(s, a);
      return;
    }

    const surahBtn = e.target.closest('[data-surah]');
    if (surahBtn) {
      const sNum = Number(surahBtn.dataset.surah);
      const explicitAyah = Number(dom.surahFilterAyahInput?.value) || null;
      closeSurahPopover();
      loadSurah(sNum, explicitAyah);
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

  // Topbar inline page stepper (Herkülnağme RTL direction: ‹ = Sonraki, › = Önceki)
  dom.topNextPageBtn.addEventListener('click', goNextUnit);
  dom.topPrevPageBtn.addEventListener('click', goPrevUnit);
  dom.topPageInput.addEventListener('change', () => {
    const p = Math.max(1, Math.min(604, Number(dom.topPageInput.value) || 1));
    loadPage(p);
  });

  // Bottom position card navigation & 30-Juz strip
  dom.prevNavBtn.addEventListener('click', goPrevUnit);
  dom.nextNavBtn.addEventListener('click', goNextUnit);
  dom.juzStrip.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-strip-juz]');
    if (!btn) return;
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(
        Number(btn.dataset.stripPage),
        Number(btn.dataset.stripSurah),
        Number(btn.dataset.stripAyah)
      );
    } else {
      loadSurah(Number(btn.dataset.stripSurah), Number(btn.dataset.stripAyah));
    }
  });

  // Unified Reading Mode Dropdown (Mushaf, Arapça, Meal, Tefsir)
  dom.viewModeTriggerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dom.viewModePopover.classList.contains('hidden');
    closeSurahPopover();
    dom.viewModePopover.classList.toggle('hidden', !isHidden);
    dom.viewModeTriggerBtn.setAttribute('aria-expanded', String(isHidden));
  });

  dom.viewModeItems.forEach((item) => {
    item.addEventListener('click', () => {
      applyViewMode(item.dataset.view);
    });
  });

  [dom.layerArabicCheck, dom.layerMealCheck, dom.layerTafsirCheck].forEach((chk) => {
    chk?.addEventListener('change', () => applyLayerSelection(chk));
  });

  document.addEventListener('click', (e) => {
    if (dom.viewModeDropdown && !dom.viewModeDropdown.contains(e.target)) {
      closeViewModePopover();
    }
  });

  // Topbar Dinle button
  dom.topPlayBtn.addEventListener('click', () => player.togglePlayPause());

  // Ok Takibi quick toggle
  dom.okTakibiToggleBtn.addEventListener('click', () => {
    state.prefs.okTakibi = !state.prefs.okTakibi;
    savePrefs(state.prefs);
    applyOkTakibiSettings();
    showToast(state.prefs.okTakibi ? 'Ok Takibi açıldı' : 'Ok Takibi kapatıldı');
  });

  // Theme cycle
  dom.themeCycleBtn.addEventListener('click', () => {
    const order = ['light', 'sepia', 'emerald', 'pearl', 'bordo', 'olive', 'sand', 'sage', 'slate', 'terracotta', 'dark', 'obsidian', 'midnight', 'plum', 'indigo'];
    const labels = {
      light: 'Gündüz (Parşömen)',
      sepia: 'Klasik Mushaf',
      emerald: 'Zümrüt (Tezhip)',
      pearl: 'İnci (Lacivert)',
      bordo: 'Bordo (Saray)',
      olive: 'Zeytin (Endülüs)',
      sand: 'Kum (Çöl)',
      sage: 'Adaçayı (Sakin)',
      slate: 'Arduvaz (Taş)',
      terracotta: 'Toprak (Bakır)',
      dark: 'Gece (Zümrüt)',
      obsidian: 'Kehribar Gece',
      midnight: 'Gece Mavisi',
      plum: 'Mürdüm (Kadife)',
      indigo: 'Çivit (İznik)'
    };
    const next = order[(order.indexOf(state.prefs.theme) + 1) % order.length];
    applyTheme(next);
    showToast(`Tema: ${labels[next]}`);
  });

  // Settings drawer
  dom.settingsToggleBtn.addEventListener('click', () => {
    if (dom.settingsDrawer.classList.contains('hidden')) openSettingsDrawer();
    else closeSettingsDrawer();
  });
  dom.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
  dom.drawerBackdrop.addEventListener('click', closeSettingsDrawer);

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

  dom.togglePageTurnSound?.addEventListener('change', (e) => {
    state.prefs.pageTurnSound = e.target.checked;
    savePrefs(state.prefs);
    if (state.prefs.pageTurnSound) playPageTurnSound();
    showToast(state.prefs.pageTurnSound ? 'Sayfa çevirme sesi açıldı' : 'Sayfa çevirme sesi kapatıldı');
  });

  dom.togglePauseOnLanding?.addEventListener('change', (e) => {
    state.prefs.pauseOnLanding = e.target.checked;
    savePrefs(state.prefs);
    showToast(
      state.prefs.pauseOnLanding
        ? 'Ana sayfa açılınca tilavet duraklatılacak'
        : 'Ana sayfa açılınca tilavet devam edecek'
    );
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

  if (dom.arabicFontSelect) {
    dom.arabicFontSelect.addEventListener('change', (e) => {
      state.prefs.arabicFont = e.target.value;
      applyTypography();
      savePrefs(state.prefs);
      document.fonts?.ready?.then(() => {
        if (state.prefs.okTakibi) {
          positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
        }
      });
    });
  }

  if (dom.okSpeedRange) {
    dom.okSpeedRange.addEventListener('input', (e) => {
      state.prefs.okSyncFineTune = Number(e.target.value);
      applyOkTakibiSettings();
      savePrefs(state.prefs);
    });
  }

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

  // Bottom Bar Reciter Popover & Settings Reciter Modal
  dom.playerReciterBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePlayerReciterPopover();
  });
  dom.playerReciterSearch.addEventListener('input', (e) => renderPlayerReciterList(e.target.value));
  dom.playerReciterList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-reciter-id]');
    if (!item) return;
    applyReciter(item.dataset.reciterId, true);
    closePlayerReciterPopover();
  });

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

  dom.customMp3Input.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    player.playCustomFile(blobUrl, file.name);
    closeSettingsDrawer();
    showToast(`Özel MP3 oynatılıyor: ${file.name}`);
  });

  // Verses Surface delegation
  dom.versesContent.addEventListener('click', (e) => {
    if (state.justDraggedUntil && performance.now() < state.justDraggedUntil) return;

    const openMealBtn = e.target.closest('[data-open-meal-audio]');
    if (openMealBtn) {
      e.stopPropagation();
      document.getElementById('playerMealAudioBtn')?.click();
      return;
    }

    const mobileTabBtn = e.target.closest('[data-mobile-book-tab]');
    if (mobileTabBtn) {
      const nextTab = mobileTabBtn.dataset.mobileBookTab === 'meal' ? 'meal' : 'mushaf';
      state.mobileBookTab = nextTab;
      const splitEl = mobileTabBtn.closest('.herkul-split');
      if (splitEl) {
        splitEl.dataset.mobileTab = nextTab;
        splitEl.querySelectorAll('[data-mobile-book-tab]').forEach((b) => {
          const isAct = b.dataset.mobileBookTab === nextTab;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-selected', String(isAct));
        });
      }
      if (nextTab === 'mushaf') {
        requestAnimationFrame(() => {
          if (state.prefs.okTakibi) {
            positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
          }
        });
      } else {
        hideOkPointer();
      }
      return;
    }

    const legendBtn = e.target.closest('[data-toggle-legend]');
    if (legendBtn) {
      const frame = legendBtn.closest('.mushaf-page-frame');
      const pop = frame?.querySelector('.mushaf-legend-popover');
      if (pop) pop.classList.toggle('hidden');
      return;
    }

    const playBtn = e.target.closest('[data-play-index]');
    if (playBtn) {
      playVisibleAyahIndex(Number(playBtn.dataset.playIndex));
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

    const wordSpan = e.target.closest('.q-word');
    if (wordSpan) {
      const rawA = wordSpan.dataset.ayahIdx || '0';
      const aIdx = rawA.startsWith('b') ? rawA : Number(rawA);
      const wIdx = Number(wordSpan.dataset.wordIdx);

      // In Hafızlık Mode, clicking a masked Arabic word reveals/peeks it without playing the whole ayah
      if (hafizlik.enabled && typeof aIdx === 'number') {
        if (hafizlik.handleWordClick(aIdx, wIdx)) {
          return;
        }
      }

      if (state.prefs.okTakibi) {
        positionOkPointer(aIdx, wIdx);

        // While Mehmet Çevik Hoca is actively reciting, clicking any Arabic word
        // immediately locks Ok Takibi onto that exact word WITHOUT interrupting the audio!
        if (player._isYouTubeActive() && player.isPlaying && state.currentData?.ayahs?.[aIdx]) {
          const ayah = state.currentData.ayahs[aIdx];
          const thresholds = state.wordWeightsByAyah[aIdx] || [];
          const wordFrac = wIdx > 0 && thresholds[wIdx - 1] ? thresholds[wIdx - 1] : 0;
          if (player.syncHatimToWord(ayah.page, aIdx, wordFrac)) {
            highlightPlayingAyah();
            showToast('Ok bu kelimeye hizalandı');
            return;
          }
        }
      }
    }

    // Tekrar için doğrudan ayet üzerine dokunarak çoklu seçim modu
    if (state.repeatPickMode) {
      const targetEl = e.target.closest('[data-mushaf-index], [data-meal-row-index], [data-ayah-index]');
      if (targetEl) {
        const rawIdx = targetEl.dataset.mushafIndex ?? targetEl.dataset.mealRowIndex ?? targetEl.dataset.ayahIndex;
        const idx = Number(rawIdx);
        const res = toggleRepeatAyahIndex(idx);
        const a = state.currentData?.ayahs?.[idx];
        if (res && a) {
          showToast(
            res.added
              ? `${a.surahNumber}:${a.numberInSurah} seçildi (${res.count} ayet)`
              : `${a.surahNumber}:${a.numberInSurah} çıkarıldı (${res.count} ayet)`
          );
        }
        return;
      }
    }

    const mushafSpan = e.target.closest('[data-mushaf-index]');
    if (mushafSpan && !hafizlik.enabled) {
      const idx = Number(mushafSpan.dataset.mushafIndex);
      if (
        state.prefs.viewMode === 'mushaf' ||
        state.prefs.viewMode === 'mushaf-double' ||
        state.prefs.viewMode === 'arabic-only'
      ) {
        // If a reciter is already playing, tapping another ayah jumps audio straight to it!
        if (player.isPlaying && !player._isYouTubeActive()) {
          playVisibleAyahIndex(idx);
          if (dom.mushafInspector && !dom.mushafInspector.classList.contains('hidden')) {
            openMushafInspector(idx);
          } else {
            const targetAyah = state.currentData?.ayahs?.[idx];
            if (targetAyah) {
              showToast(`${targetAyah.surahNumber}:${targetAyah.numberInSurah} ayetine geçildi`);
            }
          }
        } else {
          openMushafInspector(idx);
        }
      } else {
        playVisibleAyahIndex(idx);
      }
      return;
    }

    const mealRow = e.target.closest('[data-meal-row-index]');
    if (mealRow) {
      playVisibleAyahIndex(Number(mealRow.dataset.mealRowIndex));
    }
  });

  // Hafızlık Modu & Ücretsiz Kıraat Kontrolü Events
  dom.hafizlikToggleBtn?.addEventListener('click', () => toggleHafizlikMode());
  dom.hafizCloseBtn?.addEventListener('click', () => toggleHafizlikMode(false));
  dom.hafizMicBtn?.addEventListener('click', () => hafizlik.toggleListening());

  dom.hafizMaskGroup?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hafiz-mask]');
    if (!btn) return;
    hafizlik.setMaskMode(btn.dataset.hafizMask);
  });

  const handleHafizRangeChange = () => {
    const s = Number(dom.hafizStartSelect.value) || 0;
    const end = Math.max(s, Number(dom.hafizEndSelect.value) || s);
    dom.hafizEndSelect.value = String(end);
    hafizlik.setRange(s, end);
  };
  dom.hafizStartSelect?.addEventListener('change', handleHafizRangeChange);
  dom.hafizEndSelect?.addEventListener('change', handleHafizRangeChange);

  dom.hafizHintBtn?.addEventListener('click', () => {
    const revealed = hafizlik.revealNextHint();
    if (!revealed) {
      showToast('Bu aralıktaki tüm kelimeler zaten açıldı.');
    }
  });

  dom.hafizListenReciterBtn?.addEventListener('click', () => {
    hafizlik.stopListening();
    const stats = hafizlik.getStats();
    const targetIdx = stats.currentTarget ? stats.currentTarget.ayahIdx : hafizlik.rangeStartIdx;
    player.playAyahIndex(targetIdx);
  });

  dom.hafizResetBtn?.addEventListener('click', () => {
    hafizlik.resetProgress(true);
    showToast('Hafızlık ilerlemesi sıfırlandı.');
  });

  dom.hafizHideMealCheck?.addEventListener('change', (e) => {
    hafizlik.setHideMeal(e.target.checked);
  });

  dom.hafizAutoPlayCheck?.addEventListener('change', (e) => {
    hafizlik.setAutoPlayCorrectOnMistake(e.target.checked);
  });

  dom.hafizRecordVoiceBtn?.addEventListener('click', () => hafizlik.toggleVoiceRecording());
  dom.hafizPlayVoiceBtn?.addEventListener('click', () => hafizlik.playRecordedVoice());

  document.getElementById('hafizCompareBtn')?.addEventListener('click', () => {
    if (!hafizlik.recordedAudioUrl) {
      showToast('Kıyaslamak için önce "Kaydet" ile sesinizi kaydedin.');
      return;
    }
    hafizlik.stopListening();
    const stats = hafizlik.getStats();
    const targetIdx = stats.currentTarget ? stats.currentTarget.ayahIdx : hafizlik.rangeStartIdx;
    showToast('Önce kari okuyor, ardından kaydınız çalınacak...');
    _afterReciterAyah = () => {
      if (hafizlik.recordedAudioUrl) {
        setTimeout(() => {
          showToast('Şimdi sizin kaydınız çalınıyor...');
          hafizlik.playRecordedVoice();
        }, 350);
      }
    };
    player.playAyahIndex(targetIdx);
  });

  document.getElementById('hafizAiEvalBtn')?.addEventListener('click', async () => {
    if (!hafizlik.getAiEndpoint()) {
      hafizlik.evaluateRecordingWithAI();
      showToast('Fem-i Muhsin analiz servisi tanımlı değil; ücretsiz yerel mod aktif.');
      return;
    }
    const stats = hafizlik.getStats();
    const ayahObj = state.currentData?.ayahs?.[stats.currentTarget?.ayahIdx ?? hafizlik.rangeStartIdx];
    await hafizlik.evaluateRecordingWithAI(ayahObj || null);
  });

  document.getElementById('hafizAiResultBox')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-ai-box]')) {
      hafizlik.clearAiEvaluation();
    }
  });

  // First-time friendly guide auto-open (collapsible anytime)
  const quickGuideEl = document.getElementById('hafizQuickGuide');
  if (quickGuideEl) {
    try {
      if (!localStorage.getItem('kuran_hafiz_guide_seen_v1')) {
        quickGuideEl.open = true;
        localStorage.setItem('kuran_hafiz_guide_seen_v1', '1');
      }
    } catch {
      // ignore storage errors
    }
    quickGuideEl.addEventListener('click', (e) => {
      const card = e.target.closest('[data-guide-action]');
      if (!card) return;
      const act = card.dataset.guideAction;
      if (act === 'talim') document.getElementById('hafizTalimBtn')?.click();
      else if (act === 'chain') document.getElementById('hafizChainBtn')?.click();
      else if (act === 'fade') document.getElementById('hafizFadeBtn')?.click();
      else if (act === 'srs') document.getElementById('hafizSrsToggleBtn')?.click();
    });
  }

  document.getElementById('hafizTalimBtn')?.addEventListener('click', () => {
    if (hafizExtrasState.talimActive) {
      stopTalimLoop();
      return;
    }
    const { idx } = getActiveHafizAyahInfo();
    startTalimForAyah(idx);
  });

  document.getElementById('hafizTalimBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-talim-action]');
    if (!btn) return;
    const act = btn.dataset.talimAction;
    if (act === 'stop') {
      stopTalimLoop();
    } else if (act === 'finish-rec') {
      finishTalimRecordingAndPlay();
    } else if (act === 'repeat') {
      startTalimForAyah(hafizExtrasState.talimAyahIdx);
    } else if (act === 'compare') {
      document.getElementById('hafizCompareBtn')?.click();
    } else if (act === 'next') {
      const nextIdx = Math.min(
        (state.currentData?.ayahs?.length || 1) - 1,
        hafizExtrasState.talimAyahIdx + 1
      );
      startTalimForAyah(nextIdx);
    }
  });

  document.getElementById('hafizChainBtn')?.addEventListener('click', () => {
    toggleChainMode();
  });

  document.getElementById('hafizFadeBtn')?.addEventListener('click', () => {
    hafizExtrasState.fadeStepIdx = (hafizExtrasState.fadeStepIdx + 1) % FADE_STEPS.length;
    const nextStep = FADE_STEPS[hafizExtrasState.fadeStepIdx];
    hafizlik.setMaskMode(nextStep.id);
    syncHafizExtrasUI();
    showToast(`Silinerek Ezberleme: ${nextStep.label}`);
  });

  const toggleSrsBox = () => {
    hafizExtrasState.srsOpen = !hafizExtrasState.srsOpen;
    syncHafizExtrasUI();
  };
  document.getElementById('hafizSrsToggleBtn')?.addEventListener('click', toggleSrsBox);
  document.getElementById('hafizGoalBadgeBtn')?.addEventListener('click', toggleSrsBox);

  document.getElementById('hafizChunkStrip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chunk-idx]');
    if (!chip) return;
    hafizExtrasState.activeChunkIdx = chip.dataset.chunkIdx === 'all' ? null : Number(chip.dataset.chunkIdx);
    syncHafizExtrasUI();
  });

  const handleSisterJump = (e) => {
    const btn = e.target.closest('[data-jump-surah]');
    if (!btn) return;
    const s = Number(btn.dataset.jumpSurah);
    const a = Number(btn.dataset.jumpAyah);
    if (s && a) {
      state.tafsirFocus = { surah: s, ayah: a };
      if (typeof jumpToSurahAyah === 'function') {
        jumpToSurahAyah(s, a);
      } else {
        loadSurah(s, a);
      }
    }
  };
  document.getElementById('hafizRoundsSelect')?.addEventListener('change', (e) => {
    hafizExtrasState.roundsTarget = Math.max(1, Number(e.target.value) || 1);
    showToast(`Tekrar tur sayısı: ${hafizExtrasState.roundsTarget}x`);
  });

  document.getElementById('hafizMutashabihStrip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-compare-surah]');
    if (!chip) return;
    openMutashabihCompareModal(
      Number(chip.dataset.compareSurah),
      Number(chip.dataset.compareAyah),
      chip.dataset.compareLabel || '',
      chip.dataset.compareNote || ''
    );
  });

  const closeMutModal = () => document.getElementById('mutashabihCompareModal')?.classList.add('hidden');
  document.getElementById('closeMutCompareBtn')?.addEventListener('click', closeMutModal);
  document.getElementById('mutCompareOkBtn')?.addEventListener('click', closeMutModal);
  document.getElementById('mutashabihCompareModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'mutashabihCompareModal') closeMutModal();
  });
  document.getElementById('mutCompareJumpBtn')?.addEventListener('click', () => {
    if (_mutCompareTarget) {
      const { surah, ayah } = _mutCompareTarget;
      closeMutModal();
      state.tafsirFocus = { surah, ayah };
      if (typeof jumpToSurahAyah === 'function') jumpToSurahAyah(surah, ayah);
      else loadSurah(surah, ayah);
    }
  });

  document.getElementById('hafizSrsBox')?.addEventListener('click', (e) => {
    const paceBtn = e.target.closest('[data-plan-pace]');
    if (paceBtn) {
      configureLessonPlan({ pacePages: Number(paceBtn.dataset.planPace) });
      syncHafizExtrasUI();
      showToast(`Ders planı: günde ${paceBtn.dataset.planPace === '0.5' ? 'yarım' : '1'} sayfa.`);
      return;
    }
    const planPageBtn = e.target.closest('[data-plan-page]');
    if (planPageBtn) {
      const pg = Number(planPageBtn.dataset.planPage);
      if (pg >= 1 && pg <= 604) loadPage(pg);
      return;
    }
    if (e.target.closest('[data-plan-complete]')) {
      const next = completeTodayLesson();
      syncHafizExtrasUI();
      showToast(`Tebrikler! Bugünün dersi tamamlandı. Sıradaki: Sayfa ${next.currentPage}.`);
      return;
    }
    const shareBtn = e.target.closest('[data-share-report]');
    if (shareBtn) {
      const mode = shareBtn.dataset.shareReport;
      if (mode === 'audio') {
        if (!hafizlik.recordedAudioBlob) {
          showToast('İndirilecek ses kaydı yok.');
          return;
        }
        const ext = (hafizlik.recordedAudioBlob.type || '').includes('mp4') ? 'm4a' : 'webm';
        const url = URL.createObjectURL(hafizlik.recordedAudioBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hafizlik-kayit.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Ses kaydınız indirildi.');
        return;
      }
      const { key } = getActiveHafizAyahInfo();
      const text = buildWeeklyReportText({
        history: typeof hafizlik.getHistory === 'function' ? hafizlik.getHistory() : hafizlik.history,
        goal: getGoalState(),
        plan: getLessonPlan(),
        dueCount: getDueSrsItems().length,
        currentAyahKey: key
      });
      if (mode === 'copy') {
        navigator.clipboard?.writeText(text).then(() => showToast('Haftalık özet panoya kopyalandı.')).catch(() => showToast('Kopyalanamadı.'));
      } else if (mode === 'email') {
        window.location.href = `mailto:?subject=${encodeURIComponent('Hafızlık Haftalık Çalışma Özeti')}&body=${encodeURIComponent(text)}`;
      } else if (mode === 'whatsapp') {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      }
      return;
    }
    const rateBtn = e.target.closest('[data-srs-rate]');
    if (rateBtn) {
      const { ayahObj, key } = getActiveHafizAyahInfo();
      if (!ayahObj) return;
      const meta = getSurahMeta(ayahObj.surahNumber);
      const entry = recordSrsRating(
        key,
        {
          surahNumber: ayahObj.surahNumber,
          ayahInSurah: ayahObj.numberInSurah,
          page: ayahObj.page || state.currentPageNumber,
          surahName: meta?.tr || ''
        },
        rateBtn.dataset.srsRate
      );
      recordGoalProgress(key);
      syncHafizExtrasUI();
      if (entry) showToast(`Kaydedildi (${key}) · Sonraki tekrar: ${entry.intervalDays} gün sonra.`);
      return;
    }
    const goalBtn = e.target.closest('[data-goal-target]');
    if (goalBtn) {
      setDailyTarget(Number(goalBtn.dataset.goalTarget));
      syncHafizExtrasUI();
      showToast(`Günlük hedef ${goalBtn.dataset.goalTarget} ayet olarak ayarlandı.`);
      return;
    }
    handleSisterJump(e);
  });

  document.getElementById('hafizAcousticBtn')?.addEventListener('click', () => {
    runHafizAcousticAnalysis();
  });

  document.getElementById('hafizAcousticBox')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-acoustic]')) {
      hafizAcousticState.open = false;
      renderHafizAcousticBox();
      return;
    }
    const speedBtn = e.target.closest('[data-acoustic-speed]');
    if (speedBtn) {
      const nextSpeed = Number(speedBtn.dataset.acousticSpeed) || 1;
      hafizAcousticState.speed = nextSpeed;
      if (player.audio && !player.audio.paused) player.audio.playbackRate = nextSpeed;
      if (hafizlik.recordedAudioEl && !hafizlik.recordedAudioEl.paused) {
        hafizlik.recordedAudioEl.playbackRate = nextSpeed;
      }
      renderHafizAcousticBox();
      return;
    }
    const playBtn = e.target.closest('[data-acoustic-play]');
    if (playBtn) {
      playAcousticSequential(playBtn.dataset.acousticPlay);
      return;
    }
    const recCanvas = e.target.closest('#hafizWaveReciter');
    if (recCanvas && hafizAcousticState.reciterAnalysis) {
      const rect = recCanvas.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const a = hafizAcousticState.reciterAnalysis;
      hafizlik.recordedAudioEl?.pause();
      player.playAyahIndex(hafizAcousticState.ayahIdx);
      if (player.audio) {
        player.audio.playbackRate = hafizAcousticState.speed || 1;
        player.audio.currentTime = a.trimStart + frac * a.activeDuration;
      }
      startAcousticCursorLoop();
      return;
    }
    const userCanvas = e.target.closest('#hafizWaveUser');
    if (userCanvas && hafizAcousticState.userAnalysis && hafizlik.recordedAudioUrl) {
      const rect = userCanvas.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const a = hafizAcousticState.userAnalysis;
      player.audio?.pause();
      const el = hafizlik.recordedAudioEl;
      if (el) {
        el.playbackRate = hafizAcousticState.speed || 1;
        el.currentTime = a.trimStart + frac * a.activeDuration;
        el.play().catch(() => {});
        startAcousticCursorLoop();
      }
    }
  });

  dom.hafizMistakeStrip?.addEventListener('click', (e) => {
    const startDrill = e.target.closest('[data-hafiz-start-drill]');
    if (startDrill) {
      if (hafizlik.startMistakeDrill()) {
        showToast('Sadece hatalı ayetler seçildi — tekrar okuyabilirsiniz.');
      }
      return;
    }
    const exitDrill = e.target.closest('[data-hafiz-exit-drill]');
    if (exitDrill) {
      hafizlik.clearMistakeDrill();
      showToast('Tam ayet aralığına dönüldü.');
      return;
    }
    const chip = e.target.closest('[data-hafiz-jump-ayah]');
    if (!chip) return;
    const aIdx = Number(chip.dataset.hafizJumpAyah);
    const wIdx = Number(chip.dataset.hafizJumpWord);
    hafizlik.stopListening();
    positionOkPointer(aIdx, wIdx);
    playVisibleAyahIndex(aIdx);
  });

  document.getElementById('hafizCallRespBtn')?.addEventListener('click', () => {
    hafizlik.toggleCallAndResponse();
  });

  document.getElementById('hafizStrictnessSelect')?.addEventListener('change', (e) => {
    hafizlik.setStrictness(e.target.value);
    const labels = { lenient: 'Esnek', balanced: 'Dengeli', strict: 'Sıkı (Sınav)' };
    showToast(`Kıraat hassasiyeti: ${labels[e.target.value] || e.target.value}`);
  });

  document.getElementById('hafizPaceSelect')?.addEventListener('change', (e) => {
    hafizlik.setPaceMode(e.target.value);
    const labels = {
      tahkik: 'Tahkîk (Yavaş ve tane tane)',
      tedvir: 'Tedvîr (Orta ve akıcı)',
      hadr: 'Hadr (Hızlı akıcı)'
    };
    showToast(`Tilâvet hızı: ${labels[e.target.value] || e.target.value}`);
  });

  document.getElementById('hafizWaitCorrectCheck')?.addEventListener('change', (e) => {
    hafizlik.setWaitUntilCorrect(e.target.checked);
    showToast(
      e.target.checked
        ? 'Doğru okuyana kadar bekle açıldı.'
        : 'Doğru okuyana kadar bekle kapatıldı.'
    );
  });

  document.getElementById('hafizReportToggleBtn')?.addEventListener('click', () => {
    const box = document.getElementById('hafizReportBox');
    if (!box) return;
    const willOpen = box.classList.contains('hidden');
    box.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      renderHafizlikReport(hafizlik.history);
    }
  });

  document.getElementById('hafizReportBox')?.addEventListener('click', (e) => {
    const pgBtn = e.target.closest('[data-report-page]');
    if (pgBtn) {
      loadPage(Number(pgBtn.dataset.reportPage));
      return;
    }
    if (e.target.closest('[data-clear-hafiz-history]')) {
      hafizlik.clearHistory();
      renderHafizlikReport(hafizlik.history);
      showToast('Hafızlık geçmişi sıfırlandı.');
    }
  });

  // Sekme arka plana alındığında veya sayfa kapatıldığında mikrofon/kayıt track'lerini kesin serbest bırak
  window.addEventListener('pagehide', () => {
    hafizlik?.releaseAllAudioInputs();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && hafizlik?.enabled) {
      hafizlik.releaseAllAudioInputs();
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
  dom.inspectorModeMealBtn?.addEventListener('click', () => {
    if (inspectorContentMode === 'meal') return;
    inspectorContentMode = 'meal';
    syncInspectorSourceControls();
    renderInspectorContent();
  });
  dom.inspectorModeTafsirBtn?.addEventListener('click', () => {
    if (inspectorContentMode === 'tafsir') return;
    inspectorContentMode = 'tafsir';
    syncInspectorSourceControls();
    renderInspectorContent();
  });
  dom.inspectorSourceSelect?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (inspectorContentMode === 'meal') {
      inspectorMealId = val;
    } else {
      inspectorTafsirId = val;
    }
    renderInspectorContent();
  });
  dom.inspectorPlayBtn.addEventListener('click', () => {
    if (state.selectedMushafAyah) player.loadIndex(state.selectedMushafAyah.index, true);
  });
  const clipStudio = new ClipStudio({
    getContext: () => ({
      ayahs: state.currentData?.ayahs || [],
      reciterId: state.prefs.reciterId,
      translationId: state.prefs.translationId,
      isTurkeyRestricted: Boolean(state.isTurkeyRestricted)
    }),
    onBeforeRecord: () => {
      hafizlik?.releaseAllAudioInputs();
      if (player.isPlaying) player.pause();
    },
    onToast: (msg) => showToast(msg)
  });

  document.getElementById('clipOpenBtn')?.addEventListener('click', () => {
    const idx = state.selectedMushafAyah?.index ?? player.currentIndex ?? 0;
    clipStudio.open(idx);
  });

  document.getElementById('inspectorTafsirBtn')?.addEventListener('click', () => {
    if (state.selectedMushafAyah?.surahNumber) {
      state.currentSurahNumber = state.selectedMushafAyah.surahNumber;
      state.tafsirFocusAyah = state.selectedMushafAyah.numberInSurah || 1;
      state.tafsirOnlyScope = 'ayah';
    }
    closeMushafInspector();
    applyViewMode('tafsir-only');
  });

  document.getElementById('inspectorClipBtn')?.addEventListener('click', () => {
    const idx = state.selectedMushafAyah?.index ?? 0;
    closeMushafInspector();
    clipStudio.open(idx);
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

  document.getElementById('inspectorShareBtn')?.addEventListener('click', () => {
    const panel = document.getElementById('inspectorSharePanel');
    const willOpen = panel ? panel.classList.contains('hidden') : false;
    setInspectorSharePanelOpen(willOpen);
  });

  document.getElementById('inspectorShareNativeBtn')?.addEventListener('click', async () => {
    const data = buildInspectorShareData();
    if (!data) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: data.title, text: data.text });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(data.text);
      showToast('Ayet metni panoya kopyalandı — istediğiniz yerde paylaşabilirsiniz');
    } catch {
      showToast('Paylaşım desteklenmiyor');
    }
  });

  document.getElementById('inspectorCopyTextBtn')?.addEventListener('click', async () => {
    const data = buildInspectorShareData();
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.text);
      showToast('Ayet ve meali kopyalandı');
    } catch {
      showToast('Kopyalanamadı');
    }
  });

  document.getElementById('inspectorCopyLinkBtn')?.addEventListener('click', async () => {
    const data = buildInspectorShareData();
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.url);
      showToast('Sayfa linki kopyalandı');
    } catch {
      showToast('Link kopyalanamadı');
    }
  });

  // Global search & mobile search bar toggle
  const closeMobileSearch = () => {
    dom.globalSearchWrap.classList.remove('mobile-open');
    dom.mobileSearchToggleBtn?.classList.remove('active');
    dom.mobileSearchToggleBtn?.setAttribute('aria-expanded', 'false');
  };

  dom.mobileSearchToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !dom.globalSearchWrap.classList.contains('mobile-open');
    dom.globalSearchWrap.classList.toggle('mobile-open', open);
    dom.mobileSearchToggleBtn.classList.toggle('active', open);
    dom.mobileSearchToggleBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      closeSurahPopover();
      requestAnimationFrame(() => dom.globalSearchInput.focus());
    } else {
      dom.globalSearchDropdown.classList.add('hidden');
    }
  });

  dom.globalSearchInput.addEventListener('input', handleGlobalSearchInput);
  dom.globalSearchInput.addEventListener('focus', () => {
    if (dom.globalSearchInput.value.trim()) handleGlobalSearchInput();
  });
  dom.globalSearchDropdown.addEventListener('click', (e) => {
    const pageItem = e.target.closest('[data-jump-page]');
    if (pageItem) {
      dom.globalSearchDropdown.classList.add('hidden');
      dom.globalSearchInput.value = '';
      closeMobileSearch();
      if (!isPageBasedMode(state.prefs.viewMode)) applyViewMode('mushaf-meal', false);
      loadPage(Number(pageItem.dataset.jumpPage));
      return;
    }

    const item = e.target.closest('[data-jump-surah]');
    if (!item) return;
    const surah = Number(item.dataset.jumpSurah);
    const ayah = item.dataset.jumpAyah ? Number(item.dataset.jumpAyah) : null;
    dom.globalSearchDropdown.classList.add('hidden');
    dom.globalSearchInput.value = '';
    closeMobileSearch();
    loadSurah(surah, ayah);
  });

  // Close popovers on outside click
  document.addEventListener('click', (e) => {
    if (!dom.globalSearchWrap.contains(e.target) && !dom.mobileSearchToggleBtn?.contains(e.target)) {
      dom.globalSearchDropdown.classList.add('hidden');
      closeMobileSearch();
    }
    if (!dom.surahMenuWrap.contains(e.target)) {
      closeSurahPopover();
    }
    if (!dom.playerReciterPopover.contains(e.target) && !dom.playerReciterBtn.contains(e.target)) {
      closePlayerReciterPopover();
    }
  });

  // Minimal Audio Player & Collapse/Expand
  dom.playerPlayPauseBtn.addEventListener('click', () => player.togglePlayPause());
  dom.miniPlayPauseBtn.addEventListener('click', () => player.togglePlayPause());
  dom.playerPrevBtn.addEventListener('click', () => player.prev());
  dom.playerNextBtn.addEventListener('click', () => player.next());
  dom.playerSeekBar.addEventListener('input', (e) => player.seekToPercent(Number(e.target.value)));
  const repeatPopover = document.getElementById('playerRepeatPopover');
  const closeRepeatPopover = () => repeatPopover?.classList.add('hidden');
  repeatPopover?.addEventListener('click', (e) => e.stopPropagation());

  dom.playerRepeatBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!repeatPopover) return;
    const willOpen = repeatPopover.classList.contains('hidden');
    closePlayerReciterPopover();
    if (willOpen) {
      renderRepeatAyahChips();
      syncRepeatPopoverUi({
        ayahRepeatCount: player.ayahRepeatCount,
        repeatScope: player.repeatScope,
        loopPlaylist: player.loopPlaylist,
        selectedIndices: player.selectedIndices
      });
    }
    repeatPopover.classList.toggle('hidden', !willOpen);
  });

  document.getElementById('closeRepeatPopoverBtn')?.addEventListener('click', closeRepeatPopover);

  document.getElementById('repeatScopeGroup')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-repeat-scope]');
    if (!btn) return;
    const scope = btn.dataset.repeatScope === 'group' ? 'group' : 'ayah';
    player.setRepeatScope(scope);
    showToast(
      scope === 'group'
        ? 'Grup tekrarı: Seçilen ayetler bitince baştan başlayacak'
        : 'Ayet ayet tekrar: Her ayet ayrı ayrı tekrarlanacak'
    );
  });

  document.getElementById('repeatCountChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-repeat-count]');
    if (!btn) return;
    const cnt = Number(btn.dataset.repeatCount);
    player.setAyahRepeatCount(cnt);
    const isGroup = player.repeatScope === 'group';
    showToast(
      cnt === 0
        ? (isGroup ? 'Seçilen grup sonsuz tekrarlanacak' : 'Sonsuz ayet tekrarı açık')
        : cnt === 1
          ? 'Tekrar kapalı (1 kez)'
          : (isGroup ? `Seçilen grup ${cnt} tur tekrarlanacak` : `Her ayet ${cnt} kez tekrarlanacak`)
    );
  });

  document.getElementById('repeatCustomInput')?.addEventListener('change', (e) => {
    const val = Math.max(1, Math.min(99, Number(e.target.value) || 1));
    e.target.value = String(val);
    player.setAyahRepeatCount(val);
    showToast(
      player.repeatScope === 'group'
        ? `Seçilen grup ${val} tur tekrarlanacak`
        : `Her ayet ${val} kez tekrarlanacak`
    );
  });

  document.getElementById('repeatLoopCheck')?.addEventListener('change', (e) => {
    player.setLoopPlaylist(e.target.checked);
  });

  document.getElementById('repeatAyahChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-sel-ayah-idx]');
    if (!chip) return;
    toggleRepeatAyahIndex(Number(chip.dataset.selAyahIdx));
  });

  document.getElementById('repeatPickOnPageBtn')?.addEventListener('click', () => {
    closeRepeatPopover();
    setRepeatPickMode(true);
    showToast('Ayetlerin üzerine dokunarak çoklu seçin');
  });

  document.getElementById('repeatPickPlayBtn')?.addEventListener('click', () => {
    playRepeatSelectedNow();
  });

  document.getElementById('repeatPickClearBtn')?.addEventListener('click', () => {
    const total = state.currentData?.ayahs?.length || 0;
    player.setSelectedIndices([], total);
    renderRepeatAyahChips();
    syncSelectedAyahHighlights([]);
  });

  document.getElementById('repeatPickDoneBtn')?.addEventListener('click', () => {
    setRepeatPickMode(false);
    const cnt = (player.selectedIndices || []).length;
    if (cnt > 0) showToast(`${cnt} ayet seçili — Tekrar penceresinden veya oynatıcıdan dinleyebilirsiniz`);
  });

  document.getElementById('repeatSelectAllBtn')?.addEventListener('click', () => {
    const total = state.currentData?.ayahs?.length || 0;
    player.setSelectedIndices(Array.from({ length: total }, (_, i) => i), total);
    renderRepeatAyahChips();
    syncSelectedAyahHighlights(player.selectedIndices || []);
  });

  document.getElementById('repeatClearSelBtn')?.addEventListener('click', () => {
    const total = state.currentData?.ayahs?.length || 0;
    player.setSelectedIndices([], total);
    renderRepeatAyahChips();
    syncSelectedAyahHighlights([]);
  });

  document.getElementById('repeatPlaySelectedBtn')?.addEventListener('click', () => {
    closeRepeatPopover();
    playRepeatSelectedNow();
  });

  document.getElementById('inspectorSelectBtn')?.addEventListener('click', () => {
    if (!state.selectedMushafAyah) return;
    const res = toggleRepeatAyahIndex(state.selectedMushafAyah.index);
    if (res) {
      showToast(
        res.added
          ? `Ayet tekrar listesine eklendi (${res.count} ayet)`
          : 'Ayet tekrar listesinden çıkarıldı'
      );
    }
  });

  document.addEventListener('click', (e) => {
    if (repeatPopover && !repeatPopover.classList.contains('hidden')) {
      if (!repeatPopover.contains(e.target) && !dom.playerRepeatBtn.contains(e.target)) {
        closeRepeatPopover();
      }
    }
  });
  dom.playerSpeedBtn.addEventListener('click', () => {
    const rate = player.cyclePlaybackRate();
    showToast(`Tilavet hızı: ${rate}x`);
  });
  if (dom.hatimSyncBackBtn) {
    dom.hatimSyncBackBtn.addEventListener('click', () => {
      const off = player.nudgeHatimSync(-2);
      showToast(`Ok hizalama: ${off >= 0 ? '+' : ''}${Math.round(off)} sn`);
    });
  }
  if (dom.hatimSyncFwdBtn) {
    dom.hatimSyncFwdBtn.addEventListener('click', () => {
      const off = player.nudgeHatimSync(2);
      showToast(`Ok hizalama: ${off >= 0 ? '+' : ''}${Math.round(off)} sn`);
    });
  }
  dom.playerMuteBtn.addEventListener('click', () => player.toggleMute());
  if (dom.playerVolumeSlider) {
    const savedVol = Number.isFinite(Number(state.prefs.volume)) ? Number(state.prefs.volume) : 1;
    dom.playerVolumeSlider.value = String(savedVol);
    if (dom.playerVolumePct) dom.playerVolumePct.textContent = `${Math.round(savedVol * 100)}%`;
    player.setVolume(savedVol);
    dom.playerVolumeSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, Number(e.target.value)));
      player.setVolume(v);
      if (dom.playerVolumePct) dom.playerVolumePct.textContent = `${Math.round(v * 100)}%`;
      state.prefs.volume = v;
      savePrefs(state.prefs);
    });
  }
  dom.playerCollapseBtn.addEventListener('click', () => applyPlayerCollapsed(true));
  dom.playerExpandBtn.addEventListener('click', () => applyPlayerCollapsed(false));

  window.addEventListener('resize', () => {
    if (state.prefs.okTakibi) {
      positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
    }
  });

  window.addEventListener('hashchange', async () => {
    const route = parseRouteFromHash();
    if (route.type === 'page') {
      if (route.page !== state.currentPageNumber) {
        if (!isPageBasedMode(state.prefs.viewMode)) applyViewMode('mushaf-meal', false);
        await loadPage(route.page, route.surah || null, route.ayah || null, false);
      }
      if (route.surah && route.ayah) {
        focusSharedAyahOnCurrentPage(route.surah, route.ayah);
      }
    } else if (route.type === 'surah') {
      loadSurah(route.surah, route.ayah, false);
    }
  });

  document.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const tag = active?.tagName;
    const isTyping =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(active?.isContentEditable);

    if (e.key === 'Escape') {
      closeReciterModal();
      closePlayerReciterPopover();
      closeSettingsDrawer();
      closeSurahPopover();
      closeMushafInspector();
      dom.globalSearchDropdown.classList.add('hidden');
      closeMobileSearch();
      return;
    }

    if (e.key === '/' && !isTyping) {
      e.preventDefault();
      if (window.innerWidth <= 960) {
        dom.globalSearchWrap.classList.add('mobile-open');
      }
      dom.globalSearchInput.focus();
      return;
    }

    if (isTyping) return;
    if (document.documentElement.classList.contains('tv-mode')) return;

    if ((e.key === 'h' || e.key === 'H') && hafizlik.enabled) {
      e.preventDefault();
      hafizlik.revealNextHint();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      player.togglePlayPause();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNextUnit();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrevUnit();
    } else if (e.key === 'PageDown' && isPageBasedMode(state.prefs.viewMode)) {
      e.preventDefault();
      goNextUnit();
    } else if (e.key === 'PageUp' && isPageBasedMode(state.prefs.viewMode)) {
      e.preventDefault();
      goPrevUnit();
    }
  });
}

function initLandingScreen(hadSavedReading, savedLastRead) {
  const screen = document.getElementById('landingScreen');
  const resumeBox = document.getElementById('landingResumeBox');
  const resumePos = document.getElementById('landingResumePos');
  const firstCta = document.getElementById('landingFirstCta');
  const dontAskCheck = document.getElementById('landingDontAskCheck');
  const resumeSelect = document.getElementById('resumeBehaviorSelect');

  if (resumeSelect) {
    resumeSelect.value = state.prefs.resumeBehavior || 'ask';
    resumeSelect.addEventListener('change', (e) => {
      state.prefs.resumeBehavior = e.target.value;
      savePrefs(state.prefs);
      showToast('Açılış tercihiniz kaydedildi');
    });
  }

  const syncResumeCard = (lr, showResume) => {
    if (!resumeBox || !firstCta) return;
    if (showResume && lr) {
      const meta = getSurahMeta(lr.surah || 1);
      if (resumePos) {
        resumePos.textContent = `${lr.surah || 1}. ${meta.tr} Suresi · Sayfa ${lr.page || 1} · Ayet ${lr.ayah || 1}`;
      }
      resumeBox.classList.remove('hidden');
      firstCta.classList.add('hidden');
    } else {
      resumeBox.classList.add('hidden');
      firstCta.classList.remove('hidden');
    }
    if (dontAskCheck) dontAskCheck.checked = false;
  };

  const LANDING_QUOTES = [
    ['“Andolsun, Biz Kur’ân’ı öğüt alınsın diye kolaylaştırdık.”', '— Kamer, 17'],
    ['“Şüphesiz bu Kur’ân, en doğru yola iletir.”', '— İsrâ, 9'],
    ['“Kalpler ancak Allah’ı anmakla huzur bulur.”', '— Ra’d, 28'],
    ['“Kur’ân’ı ağır ağır, tane tane oku.”', '— Müzzemmil, 4'],
    ['“Biz Kur’ân’dan mü’minler için şifa ve rahmet olacak şeyler indiriyoruz.”', '— İsrâ, 82']
  ];
  const quoteEl = document.getElementById('landingAyahQuote');
  let quoteIdx = Math.floor(Math.random() * LANDING_QUOTES.length);
  const renderQuote = () => {
    if (!quoteEl) return;
    const [text, ref] = LANDING_QUOTES[quoteIdx % LANDING_QUOTES.length];
    quoteEl.style.opacity = '0';
    setTimeout(() => {
      quoteEl.innerHTML = `${escapeHtml(text)} <span>${escapeHtml(ref)}</span>`;
      quoteEl.style.opacity = '0.9';
    }, 260);
  };
  if (quoteEl) {
    const [text, ref] = LANDING_QUOTES[quoteIdx];
    quoteEl.innerHTML = `${escapeHtml(text)} <span>${escapeHtml(ref)}</span>`;
    setInterval(() => {
      if (screen && !screen.classList.contains('hidden')) {
        quoteIdx = (quoteIdx + 1) % LANDING_QUOTES.length;
        renderQuote();
      }
    }, 6500);
  }

  const audioToggleBtn = document.getElementById('landingAudioToggleBtn');
  const audioToggleLabel = document.getElementById('landingAudioToggleLabel');
  const closeXBtn = document.getElementById('landingCloseBtn');

  const syncLandingAudioPill = () => {
    if (!audioToggleBtn || !audioToggleLabel) return;
    const hasAudio = Boolean(player.isPlaying || (player.audio && player.audio.src));
    if (!hasAudio) {
      audioToggleBtn.classList.add('hidden');
      return;
    }
    audioToggleBtn.classList.remove('hidden');
    if (player.isPlaying) {
      audioToggleBtn.classList.remove('is-paused');
      audioToggleLabel.textContent = 'Duraklat';
    } else {
      audioToggleBtn.classList.add('is-paused');
      audioToggleLabel.textContent = 'Devam Et';
    }
  };

  const openLanding = (fromLogo = false) => {
    if (fromLogo && state.prefs.pauseOnLanding && player.isPlaying) {
      player.pause();
    }
    const lr = state.prefs.lastRead;
    const hasPos = Boolean(lr && (lr.page > 1 || lr.surah > 1 || lr.ayah > 1 || state.prefs.hasSavedReading));
    syncResumeCard(lr, hasPos);
    closeXBtn?.classList.toggle('hidden', !fromLogo);
    syncLandingAudioPill();
    screen?.classList.remove('hidden', 'landing-leaving');
  };

  const closeLanding = () => {
    if (!screen || screen.classList.contains('hidden')) return;
    screen.classList.add('landing-leaving');
    setTimeout(() => {
      screen.classList.add('hidden');
      screen.classList.remove('landing-leaving');
    }, 340);
  };

  audioToggleBtn?.addEventListener('click', () => {
    if (player.isPlaying) {
      player.pause();
    } else if (player.audio && player.audio.src) {
      player.togglePlay();
    }
    setTimeout(syncLandingAudioPill, 60);
  });

  closeXBtn?.addEventListener('click', closeLanding);

  // Logo tıklanınca giriş sayfasına dön
  document.getElementById('brandHomeLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    openLanding(true);
  });

  document.getElementById('landingResumeBtn')?.addEventListener('click', () => {
    if (dontAskCheck?.checked) {
      state.prefs.resumeBehavior = 'auto';
      if (resumeSelect) resumeSelect.value = 'auto';
      savePrefs(state.prefs);
    }
    const lr = savedLastRead || state.prefs.lastRead || { page: 1, surah: 1, ayah: 1 };
    closeLanding();
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(lr.page || 1, lr.surah || null, lr.ayah || null, true);
    } else {
      loadSurah(lr.surah || 1, lr.ayah || 1, true);
    }
  });

  document.getElementById('landingStartOverBtn')?.addEventListener('click', () => {
    if (dontAskCheck?.checked) {
      state.prefs.resumeBehavior = 'start';
      if (resumeSelect) resumeSelect.value = 'start';
      savePrefs(state.prefs);
    }
    closeLanding();
    if (isPageBasedMode(state.prefs.viewMode)) loadPage(1, 1, 1, true);
    else loadSurah(1, 1, true);
  });

  document.getElementById('landingEnterBtn')?.addEventListener('click', () => {
    state.prefs.hasSavedReading = true;
    savePrefs(state.prefs);
    closeLanding();
  });

  screen?.querySelectorAll('[data-landing-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.landingAction;
      closeLanding();
      if (act === 'mushaf-meal') {
        applyViewMode('mushaf-meal');
      } else if (act === 'tafsir-only') {
        applyViewMode('tafsir-only');
      } else if (act === 'hafizlik') {
        if (!hafizlik.enabled) toggleHafizlikMode();
      } else if (act === 'prayer') {
        document.getElementById('prayerTimesBtn')?.click();
      } else if (act === 'tv') {
        document.getElementById('tvModeBtn')?.click();
      } else if (act === 'clip') {
        document.getElementById('clipOpenBtn')?.click();
      } else if (act === 'surah-menu') {
        openSurahPopover();
      }
    });
  });

  screen?.querySelectorAll('[data-quick-surah]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.quickSurah) || 1;
      const a = btn.dataset.quickAyah ? Number(btn.dataset.quickAyah) : 1;
      const p = Number(btn.dataset.quickPage) || getSurahMeta(s).page;
      closeLanding();
      if (isPageBasedMode(state.prefs.viewMode)) {
        loadPage(p, s, a, true);
      } else {
        loadSurah(s, a, true);
      }
    });
  });

  // Açılış akışı: 'auto' ise doğrudan kaldığı yerden aç, 'start' ise 1. sayfadan aç, 'ask' ise Giriş Sayfası + sor
  const behavior = state.prefs.resumeBehavior || 'ask';

  if (behavior === 'auto' && hadSavedReading && savedLastRead) {
    const meta = getSurahMeta(savedLastRead.surah || 1);
    showToast(`Kaldığınız yerden devam ediliyor: ${meta.tr} · Sayfa ${savedLastRead.page}`);
    return 'auto-resume';
  }
  if (behavior === 'start') {
    return 'start';
  }

  // Varsayılan ('ask'): Her açılışta Giriş Sayfasını göster; kayıtlı yer varsa "Kaldığınız yerden devam edelim mi?" sorar
  syncResumeCard(savedLastRead, hadSavedReading);
  screen?.classList.remove('hidden');
  return 'landing';
}

// ============================================================================
// Bootstrap
// ============================================================================
function initMealAudioUI() {
  const pop = document.getElementById('playerMealAudioPopover');
  const triggerBtn = document.getElementById('playerMealAudioBtn');
  const closeBtn = document.getElementById('closeMealAudioPopoverBtn');
  const juzSel = document.getElementById('mealHumanJuzSelect');
  const humanPlayBtn = document.getElementById('mealHumanPlayBtn');
  const humanSeek = document.getElementById('mealHumanSeekBar');
  const humanTime = document.getElementById('mealHumanTimeLabel');
  const ttsPageBtn = document.getElementById('mealTtsPageBtn');
  const ttsRateSel = document.getElementById('mealTtsRateSelect');
  const afterArabicCheck = document.getElementById('mealAfterArabicCheck');

  if (juzSel && !juzSel.options.length) {
    juzSel.innerHTML = Array.from({ length: 30 }, (_, i) => {
      const n = i + 1;
      return `<option value="${n}">${n}. Cüz (Hayri Küçükdeniz)</option>`;
    }).join('');
  }

  mealAudio = new MealAudioController({
    getContext: () => ({
      ayahs: state.currentData?.ayahs || [],
      translationId: state.prefs.translationId
    }),
    onBeforeHumanPlay: () => {
      if (player.isPlaying) player.pause();
    },
    onBeforeTtsPlay: () => {
      if (player.isPlaying) player.pause();
    },
    onAyahHighlight: (ref) => {
      document.querySelectorAll('.meal-speaking').forEach((el) => el.classList.remove('meal-speaking'));
      if (!ref) return;
      const mealRow = document.getElementById(`meal-row-${ref.surahNumber}-${ref.ayahInSurah}`);
      const card = document.getElementById(`ayah-${ref.surahNumber}-${ref.ayahInSurah}`);
      if (mealRow) mealRow.classList.add('meal-speaking');
      if (card) card.classList.add('meal-speaking');
    },
    onStatusChange: (st) => {
      triggerBtn?.classList.toggle('active', Boolean(st.anyActive));
      if (humanPlayBtn) {
        humanPlayBtn.textContent = st.isHumanLoading
          ? '⏳ Yükleniyor...'
          : st.isHumanPlaying
            ? '⏸ Duraklat'
            : '▶ Cüzü Dinle';
      }
      if (juzSel && st.humanJuz) {
        juzSel.value = String(st.humanJuz);
      }
      if (humanSeek) humanSeek.value = String(st.humanPct || 0);
      if (humanTime) humanTime.textContent = st.humanTimeLabel || '0:00 / 0:00';
      if (ttsPageBtn) {
        ttsPageBtn.textContent = st.isTtsPagePlaying ? '⏹ Okumayı Durdur' : '▶ Sayfanın Mealini Oku';
        ttsPageBtn.classList.toggle('playing', Boolean(st.isTtsPagePlaying));
      }
    },
    onToast: (msg) => showToast(msg)
  });

  const closeMealPop = () => pop?.classList.add('hidden');
  triggerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = pop?.classList.contains('hidden');
    closePlayerReciterPopover();
    document.getElementById('playerRepeatPopover')?.classList.add('hidden');
    if (willOpen) {
      if (juzSel && !mealAudio.isHumanPlaying) {
        juzSel.value = String(state.currentJuzNumber || 1);
      }
      pop?.classList.remove('hidden');
    } else {
      closeMealPop();
    }
  });
  closeBtn?.addEventListener('click', closeMealPop);
  pop?.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', (e) => {
    if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target) && e.target !== triggerBtn) {
      closeMealPop();
    }
  });

  humanPlayBtn?.addEventListener('click', () => {
    const j = Number(juzSel?.value) || state.currentJuzNumber || 1;
    mealAudio.toggleHumanJuz(j);
  });
  juzSel?.addEventListener('change', () => {
    const j = Number(juzSel.value) || 1;
    if (mealAudio.isHumanPlaying) {
      mealAudio.playHumanJuz(j);
    } else {
      mealAudio.humanJuz = j;
    }
  });
  humanSeek?.addEventListener('input', (e) => {
    mealAudio.seekHumanPercent(e.target.value);
  });

  ttsPageBtn?.addEventListener('click', () => mealAudio.togglePageTts());
  ttsRateSel?.addEventListener('change', (e) => mealAudio.setTtsRate(e.target.value));
  afterArabicCheck?.addEventListener('change', (e) => {
    mealAudio.setAfterArabicEnabled(e.target.checked);
    showToast(
      e.target.checked
        ? 'Arapça → Ardından Meal açıldı. Kari her ayeti bitirince meali okunacak.'
        : 'Arapça → Ardından Meal kapatıldı.'
    );
  });
}

function init() {
  initMealAudioUI();
  new PrayerTimesController({ onToast: showToast });
  const savedLastRead = state.prefs.lastRead ? { ...state.prefs.lastRead } : null;
  const hadSavedReading = Boolean(
    savedLastRead &&
      (savedLastRead.page > 1 || savedLastRead.surah > 1 || savedLastRead.ayah > 1 || state.prefs.hasSavedReading)
  );

  // Turkey region restriction removed: all meals (Suat Yıldırım, Diyanet, Elmalılı, Ali Ünal)
  // and Hayri Küçükdeniz audio meal are enabled for everyone.
  state.isTurkeyRestricted = false;
  document.documentElement.classList.remove('region-tr-restricted');
  populateTranslationSelect();

  applyTheme(state.prefs.theme);
  applyTypography();
  applyOkTakibiSettings();
  applyPlayerCollapsed(state.prefs.playerCollapsed);

  if (dom.togglePageTurnSound) dom.togglePageTurnSound.checked = Boolean(state.prefs.pageTurnSound);
  if (dom.togglePauseOnLanding) dom.togglePauseOnLanding.checked = Boolean(state.prefs.pauseOnLanding);
  dom.toggleMushafLines.checked = state.prefs.mushafLines;
  dom.toggleTranslation.checked = state.prefs.showTranslation;
  dom.toggleTransliteration.checked = state.prefs.showTransliteration;
  dom.toggleAutoScroll.checked = state.prefs.autoScroll;

  applyViewMode(state.prefs.viewMode, false);
  applyReciter(state.prefs.reciterId, false);
  updateBookmarkBadge();
  updateLastReadBanner();
  renderJuzStrip();
  bindEvents();
  initPageDrag();

  const rawHash = window.location.hash || '';
  const hasExplicitPageHash = /^#page\/(\d{1,3})(?:\/(\d{1,3})[:\/](\d{1,3}))?$/.exec(rawHash);
  const hasExplicitSurahHash = /^#surah\/(\d{1,3})(?:\/(\d{1,3}))?$/.exec(rawHash);
  const hasExplicitHashRoute = Boolean(hasExplicitPageHash || hasExplicitSurahHash);

  const startupDecision = initLandingScreen(hadSavedReading, savedLastRead);

  if (hasExplicitHashRoute) {
    const landingEl = document.getElementById('landingScreen');
    if (landingEl) {
      landingEl.classList.add('hidden');
      landingEl.classList.remove('landing-leaving');
    }
    if (hasExplicitPageHash) {
      const pg = Math.max(1, Math.min(604, Number(hasExplicitPageHash[1]) || 1));
      const sNum = hasExplicitPageHash[2] ? Math.max(1, Math.min(114, Number(hasExplicitPageHash[2]))) : null;
      const aNum = hasExplicitPageHash[3] ? Math.max(1, Number(hasExplicitPageHash[3])) : null;
      loadPage(pg, sNum, aNum, false).then(() => {
        if (sNum && aNum) {
          focusSharedAyahOnCurrentPage(sNum, aNum);
        }
      });
    } else {
      const sNum = Math.max(1, Math.min(114, Number(hasExplicitSurahHash[1]) || 1));
      const aNum = hasExplicitSurahHash[2] ? Math.max(1, Number(hasExplicitSurahHash[2])) : 1;
      if (isPageBasedMode(state.prefs.viewMode)) {
        const targetMeta = getSurahMeta(sNum);
        loadPage(targetMeta?.page || 1, sNum, aNum, false);
      } else {
        loadSurah(sNum, aNum, false);
      }
    }
  } else if (startupDecision === 'auto-resume' && savedLastRead) {
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(savedLastRead.page || 1, savedLastRead.surah || null, savedLastRead.ayah || null, true);
    } else {
      loadSurah(savedLastRead.surah || 1, savedLastRead.ayah || 1, true);
    }
  } else if (startupDecision === 'start') {
    if (isPageBasedMode(state.prefs.viewMode)) loadPage(1, 1, 1, true);
    else loadSurah(1, 1, true);
  } else {
    // Giriş ekranı açıkken arka planda kaldığı sayfayı (veya 1. sayfayı) hazırla ama lastRead'i ezme
    const bgPage = hadSavedReading && savedLastRead?.page ? savedLastRead.page : 1;
    if (isPageBasedMode(state.prefs.viewMode)) {
      loadPage(bgPage, null, null, false);
    } else {
      loadSurah(hadSavedReading && savedLastRead?.surah ? savedLastRead.surah : 1, null, false);
    }
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (state.prefs.okTakibi) {
        positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
      }
    });
  }
}

// Kendi destek linklerinizi buraya ekleyin (Shopier, Kreosus, Buy Me a Coffee, IBAN vb.)
const SUPPORT_CONFIG = {
  links: [
    // Örnek: { label: 'Shopier ile Destek Ol', url: 'https://www.shopier.com/...' },
    // Örnek: { label: 'Buy Me a Coffee', url: 'https://buymeacoffee.com/...' },
  ],
  iban: '' // Örnek: 'TR00 0000 0000 0000 0000 0000 00'
};

function initSupportModal() {
  const modal = document.getElementById('supportModal');
  const openBtn = document.getElementById('openSupportModalBtn');
  const closeBtn = document.getElementById('closeSupportModalBtn');
  const listEl = document.getElementById('supportLinksList');
  const noteEl = document.getElementById('supportNoteText');
  if (!modal || !openBtn) return;

  const renderLinks = () => {
    if (!listEl) return;
    const rows = [];
    for (const item of SUPPORT_CONFIG.links || []) {
      if (!item?.url) continue;
      rows.push(
        `<a class="support-action-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(item.label || item.url)}</span><span>↗</span></a>`
      );
    }
    if (SUPPORT_CONFIG.iban) {
      rows.push(
        `<button type="button" class="support-action-link" id="copyIbanBtn"><span>IBAN Kopyala</span><span>${escapeHtml(SUPPORT_CONFIG.iban)}</span></button>`
      );
    }
    listEl.innerHTML = rows.join('');
    if (noteEl) noteEl.classList.toggle('hidden', rows.length > 0);
    document.getElementById('copyIbanBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(SUPPORT_CONFIG.iban).then(() => showToast('IBAN kopyalandı')).catch(() => {});
    });
  };

  const close = () => modal.classList.add('hidden');
  openBtn.addEventListener('click', () => {
    renderLinks();
    modal.classList.remove('hidden');
  });
  closeBtn?.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
}

function initMobileMoreAndTvMode() {
  const moreBtn = document.getElementById('mobileMoreBtn');
  const morePop = document.getElementById('mobileMorePopover');
  const tvBtn = document.getElementById('tvModeBtn');
  const tvHud = document.getElementById('tvHudBar');
  const tvPrev = document.getElementById('tvHudPrevBtn');
  const tvNext = document.getElementById('tvHudNextBtn');
  const tvPlay = document.getElementById('tvHudPlayBtn');
  const tvTheme = document.getElementById('tvHudThemeBtn');
  const tvExit = document.getElementById('tvHudExitBtn');
  const tvLabel = document.getElementById('tvHudLabel');

  const closeMore = () => {
    morePop?.classList.add('hidden');
    moreBtn?.setAttribute('aria-expanded', 'false');
  };

  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = morePop?.classList.contains('hidden');
    if (isHidden) {
      morePop?.classList.remove('hidden');
      moreBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeMore();
    }
  });

  morePop?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-mobile-action]');
    if (!item) return;
    const act = item.dataset.mobileAction;
    closeMore();
    if (act === 'prayer') {
      document.getElementById('prayerTimesBtn')?.click();
    } else if (act === 'tv') {
      toggleTvMode(true);
    } else if (act === 'clip') {
      document.getElementById('clipOpenBtn')?.click();
    } else if (act === 'theme') {
      document.getElementById('themeCycleBtn')?.click();
    } else if (act === 'settings') {
      document.getElementById('settingsToggleBtn')?.click();
    }
  });

  document.addEventListener('click', (e) => {
    if (morePop && !morePop.classList.contains('hidden') && !morePop.contains(e.target) && e.target !== moreBtn) {
      closeMore();
    }
  });

  const tvStage = document.getElementById('tvSpotlightStage');
  const tvSpotProgress = document.getElementById('tvSpotProgressFill');
  const tvSpotAvatar = document.getElementById('tvSpotReciterAvatar');
  const tvSpotReciterName = document.getElementById('tvSpotReciterName');
  const tvSpotBadge = document.getElementById('tvSpotBadge');
  const tvSpotPrayer = document.getElementById('tvSpotPrayer');
  const tvSpotArabic = document.getElementById('tvSpotArabic');
  const tvSpotMeal = document.getElementById('tvSpotMeal');
  const tvLayoutBtn = document.getElementById('tvHudLayoutBtn');
  const tvLayoutLabel = document.getElementById('tvHudLayoutLabel');
  const tvZoomOut = document.getElementById('tvHudZoomOutBtn');
  const tvZoomIn = document.getElementById('tvHudZoomInBtn');
  const tvReciterSel = document.getElementById('tvHudReciterSelect');
  const tvMealSel = document.getElementById('tvHudMealSelect');
  const tvTafsirSel = document.getElementById('tvHudTafsirSelect');
  const tvSpotTafsirBox = document.getElementById('tvSpotTafsirBox');
  const tvSpotTafsirHead = document.getElementById('tvSpotTafsirHead');
  const tvSpotTafsirBody = document.getElementById('tvSpotTafsirBody');

  let tvTafsirId = ''; // '' = hidden | tafsir source id
  let lastTvTafsirKey = '';
  let tvTafsirReqId = 0;

  const populateTvSelects = () => {
    if (tvReciterSel) {
      if (!tvReciterSel.options.length) {
        tvReciterSel.innerHTML = RECITERS.map(
          (r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`
        ).join('');
      }
      tvReciterSel.value = state.prefs.reciterId || RECITERS[0]?.id || '';
    }
    if (tvMealSel) {
      const meals = getAvailableTranslations();
      if (tvMealSel.options.length !== meals.length) {
        tvMealSel.innerHTML = meals.map(
          (t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name.replace(/\s*\(Varsayılan\)\s*/i, ''))}</option>`
        ).join('');
      }
      tvMealSel.value = state.prefs.translationId || meals[0]?.id || 'tr.yildirim';
    }
    if (tvTafsirSel) {
      if (!tvTafsirSel.options.length) {
        tvTafsirSel.innerHTML = [
          `<option value="">Tefsir: Kapalı</option>`,
          ...TAFSIR_SOURCES.map(
            (t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.shortName)}</option>`
          )
        ].join('');
      }
      tvTafsirSel.value = tvTafsirId;
    }
  };

  const renderTvTafsir = async (surahNum, ayahNum, force = false) => {
    if (!tvSpotTafsirBox || !tvSpotTafsirBody || !tvSpotTafsirHead) return;
    if (!tvTafsirId) {
      tvSpotTafsirBox.classList.add('hidden');
      lastTvTafsirKey = '';
      return;
    }
    const key = `${tvTafsirId}:${surahNum}:${ayahNum}`;
    if (!force && key === lastTvTafsirKey) return;
    lastTvTafsirKey = key;

    const src = getTafsirSource(tvTafsirId);
    const reqId = ++tvTafsirReqId;
    tvSpotTafsirBox.classList.remove('hidden');
    tvSpotTafsirHead.textContent = `${src.shortName} · ${surahNum}:${ayahNum}`;
    tvSpotTafsirBody.classList.toggle('is-rtl', src.dir === 'rtl');
    tvSpotTafsirBody.innerHTML = `<p class="tafsir-para">Tefsir yükleniyor...</p>`;

    try {
      const data = await fetchSurahTafsir(surahNum, tvTafsirId);
      if (reqId !== tvTafsirReqId || !tvTafsirId) return;
      const filtered = filterTafsirByAyah(data.paragraphs, ayahNum);
      const label = filtered.matchedLabel ? ` · ${filtered.matchedLabel}` : '';
      tvSpotTafsirHead.textContent = `${src.shortName}${label}`;
      tvSpotTafsirBody.innerHTML = renderTafsirParagraphsHtml(filtered.paragraphs);
      tvSpotTafsirBox.scrollTop = 0;
    } catch {
      if (reqId !== tvTafsirReqId) return;
      tvSpotTafsirBody.innerHTML = `<p class="tafsir-para">Tefsir şu an yüklenemedi.</p>`;
    }
  };

  tvReciterSel?.addEventListener('change', (e) => {
    wakeTvHud();
    const id = e.target.value;
    if (id && typeof applyReciter === 'function') {
      applyReciter(id, true);
      const rec = RECITERS.find((r) => r.id === id);
      if (rec) showToast(`Kari: ${rec.name}`);
    }
    renderTvSpotlight();
  });

  tvMealSel?.addEventListener('change', (e) => {
    wakeTvHud();
    const id = e.target.value;
    if (id && dom.translationSelect) {
      dom.translationSelect.value = id;
      dom.translationSelect.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(renderTvSpotlight, 350);
    }
  });

  tvTafsirSel?.addEventListener('change', (e) => {
    wakeTvHud();
    tvTafsirId = e.target.value || '';
    if (tvTafsirId) {
      inspectorTafsirId = tvTafsirId;
      if (tvLayout !== 'spotlight') applyTvLayout('spotlight');
      const src = getTafsirSource(tvTafsirId);
      showToast(`Tefsir: ${src.shortName}`);
    }
    lastTvTafsirKey = '';
    renderTvSpotlight();
  });

  let wakeLock = null;
  let hudTimer = null;
  let idleTimer = null;
  let tvLayout = 'spotlight'; // 'spotlight' (default cinema) | 'book'
  let tvScale = 1;
  let tvSpotAyahIdx = 0;

  const wakeTvHud = () => {
    document.documentElement.classList.remove('tv-hud-idle');
    clearTimeout(idleTimer);
    if (!document.documentElement.classList.contains('tv-mode')) return;
    idleTimer = setTimeout(() => {
      if (document.documentElement.classList.contains('tv-mode')) {
        document.documentElement.classList.add('tv-hud-idle');
      }
    }, 3800);
  };

  const applyTvScale = (next) => {
    tvScale = Math.max(0.8, Math.min(1.4, Math.round(next * 10) / 10));
    document.documentElement.style.setProperty('--tv-scale', String(tvScale));
    if (tvLayout === 'book' && state.prefs.okTakibi) {
      requestAnimationFrame(() => positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx));
    }
  };

  const getPageAyahList = () => {
    const cur = state.currentPages?.[0]?.ayahs;
    if (Array.isArray(cur) && cur.length) return cur;
    return Array.isArray(state.currentData?.ayahs) ? state.currentData.ayahs : [];
  };

  const renderTvSpotlight = () => {
    if (!document.documentElement.classList.contains('tv-mode') || tvLayout !== 'spotlight') return;
    const list = getPageAyahList();
    if (!list.length) return;

    // Follow active ok/playback ayah automatically if valid
    const preferredIdx = Number(state.okPosition?.ayahIdx);
    if (
      Number.isFinite(preferredIdx) &&
      preferredIdx >= 0 &&
      preferredIdx < list.length &&
      player?.isPlaying &&
      Date.now() > manualSpotHoldUntil
    ) {
      tvSpotAyahIdx = preferredIdx;
    } else if (tvSpotAyahIdx >= list.length) {
      tvSpotAyahIdx = 0;
    } else if (tvSpotAyahIdx < 0) {
      tvSpotAyahIdx = list.length - 1;
    }

    const ayah = list[tvSpotAyahIdx];
    const sMeta = getSurahMeta(ayah.surahNumber || state.currentSurahNumber || 1);
    const pNum = ayah.page || state.currentPageNumber || 1;
    const aNum = ayah.numberInSurah || 1;

    if (tvSpotBadge) {
      tvSpotBadge.textContent = `${sMeta?.tr || ''} Suresi · ${ayah.surahNumber || 1}:${aNum} · Sayfa ${pNum}`;
    }
    if (tvLabel) {
      tvLabel.textContent = `${ayah.surahNumber || 1}:${aNum} · ${sMeta?.tr || ''}`;
    }
    if (tvSpotProgress) {
      const pct = Math.round(((tvSpotAyahIdx + 1) / list.length) * 100);
      tvSpotProgress.style.width = `${pct}%`;
    }

    // Reciter medallion
    const rec = RECITERS.find((r) => r.id === state.prefs.reciterId) || RECITERS[0];
    if (tvSpotReciterName && rec) tvSpotReciterName.textContent = rec.name;
    if (tvSpotAvatar && rec) {
      const key = rec.id;
      if (tvSpotAvatar.dataset.reciterId !== key) {
        tvSpotAvatar.dataset.reciterId = key;
        tvSpotAvatar.innerHTML = rec.photoUrl
          ? `<img src="${escapeHtml(rec.photoUrl)}" alt="${escapeHtml(rec.name)}" onerror="this.remove()" />`
          : escapeHtml(rec.initials || '');
      }
    }

    // Subtle live next prayer indicator from #prayerBar
    if (tvSpotPrayer) {
      const nextTxt = document.getElementById('prayerBarNext')?.textContent?.trim() || '';
      const cdTxt = document.getElementById('prayerBarCountdown')?.textContent?.trim() || '';
      tvSpotPrayer.textContent = nextTxt && cdTxt && cdTxt !== '--:--:--' ? `${nextTxt} · ${cdTxt}` : '';
    }

    // Arabic word-by-word highlight + auto-fit sizing tier
    const rawAr = String(ayah.text || ayah.arabic || '').trim();
    const words = rawAr ? rawAr.split(/\s+/).filter(Boolean) : [];
    const mealText = String(ayah.translation || '').trim();
    if (tvStage) {
      const lenScore = words.length + Math.round(mealText.length / 26);
      tvStage.classList.remove('tv-len-med', 'tv-len-long', 'tv-len-xl');
      if (lenScore >= 72) tvStage.classList.add('tv-len-xl');
      else if (lenScore >= 40) tvStage.classList.add('tv-len-long');
      else if (lenScore >= 20) tvStage.classList.add('tv-len-med');
    }
    const activeWordIdx =
      player?.isPlaying || tvSpotAyahIdx === Number(state.okPosition?.ayahIdx)
        ? Number(state.okPosition?.wordIdx ?? -1)
        : -1;
    const renderKey = `${ayah.surahNumber}:${aNum}:${rawAr.length}`;
    if (tvSpotArabic) {
      if (tvSpotArabic.dataset.ayahKey !== renderKey) {
        tvSpotArabic.dataset.ayahKey = renderKey;
        tvSpotArabic.innerHTML = words
          .map((w, i) => `<span class="tv-word${i === activeWordIdx ? ' is-active' : ''}" data-tw="${i}">${escapeHtml(w)}</span>`)
          .join(' ');
      } else {
        tvSpotArabic.querySelectorAll('.tv-word').forEach((el, i) => {
          el.classList.toggle('is-active', i === activeWordIdx);
        });
      }
    }

    if (tvSpotMeal) {
      tvSpotMeal.textContent = mealText;
    }

    renderTvTafsir(ayah.surahNumber || state.currentSurahNumber || 1, aNum);
  };

  const applyTvLayout = (layout) => {
    tvLayout = layout === 'book' ? 'book' : 'spotlight';
    const isSpot = tvLayout === 'spotlight';
    document.documentElement.classList.toggle('tv-layout-spotlight', isSpot);
    tvStage?.classList.toggle('hidden', !document.documentElement.classList.contains('tv-mode') || !isSpot);
    if (tvLayoutLabel) tvLayoutLabel.textContent = isSpot ? 'Kitap' : 'Ayet Odak';
    if (isSpot) {
      tvSpotAyahIdx = Math.max(0, Number(state.okPosition?.ayahIdx || 0));
      renderTvSpotlight();
    } else if (state.prefs.okTakibi) {
      requestAnimationFrame(() => positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx));
    }
    syncTvHud();
  };

  const syncTvHud = () => {
    if (!document.documentElement.classList.contains('tv-mode')) return;
    if (tvLayout === 'spotlight') {
      renderTvSpotlight();
    } else {
      const p = state.currentPageNumber || 1;
      const s = getSurahMeta(state.currentSurahNumber || 1);
      if (tvLabel) tvLabel.textContent = `Sayfa ${p} · ${s?.tr || ''}`;
    }
    const playing = Boolean(player?.isPlaying);
    tvPlay?.querySelector('.tv-play-icon')?.classList.toggle('hidden', playing);
    tvPlay?.querySelector('.tv-pause-icon')?.classList.toggle('hidden', !playing);
  };

  const releaseWakeLock = async () => {
    try {
      if (wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch {}
  };

  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {}
  };

  let manualSpotHoldUntil = 0;

  const stepTv = async (dir) => {
    wakeTvHud();
    if (tvLayout === 'spotlight') {
      manualSpotHoldUntil = Date.now() + 2600;
      const list = getPageAyahList();
      const nextIdx = tvSpotAyahIdx + dir;
      if (nextIdx >= 0 && nextIdx < list.length) {
        tvSpotAyahIdx = nextIdx;
        state.okPosition = { ayahIdx: nextIdx, wordIdx: 0 };
        renderTvSpotlight();
        if (player?.isPlaying && typeof player.playIndex === 'function') {
          try { player.playIndex(nextIdx, true); } catch {}
        }
        return;
      }
      // Cross page boundary cleanly with await (no fragile timeout!)
      const curPage = Math.max(1, Math.min(604, Number(state.currentPageNumber || 1)));
      const targetPage = Math.max(1, Math.min(604, curPage + dir));
      if (targetPage === curPage) return;
      try {
        await loadPage(targetPage, null, null, false);
      } catch {}
      const fresh = getPageAyahList();
      tvSpotAyahIdx = dir > 0 ? 0 : Math.max(0, fresh.length - 1);
      state.okPosition = { ayahIdx: tvSpotAyahIdx, wordIdx: 0 };
      renderTvSpotlight();
      syncTvHud();
    } else {
      const curPage = Math.max(1, Math.min(604, Number(state.currentPageNumber || 1)));
      const targetPage = Math.max(1, Math.min(604, curPage + dir));
      if (targetPage === curPage) return;
      try {
        await loadPage(targetPage, null, null, false);
      } catch {}
      syncTvHud();
    }
  };

  const toggleTvMode = async (enable) => {
    const active = typeof enable === 'boolean'
      ? enable
      : !document.documentElement.classList.contains('tv-mode');

    closeMore();
    document.documentElement.classList.toggle('tv-mode', active);
    tvBtn?.setAttribute('aria-pressed', active ? 'true' : 'false');
    tvHud?.classList.toggle('hidden', !active);

    if (active) {
      populateTvSelects();
      applyTvLayout(tvLayout);
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {}
      try {
        if (screen.orientation && screen.orientation.lock) {
          await screen.orientation.lock('landscape');
        }
      } catch {}
      requestWakeLock();
      wakeTvHud();
      clearInterval(hudTimer);
      hudTimer = setInterval(syncTvHud, 350);
      showToast('TV Modu açıldı · Telefonu yan çevirin veya 16:9 döndürün');
    } else {
      clearInterval(hudTimer);
      clearTimeout(idleTimer);
      document.documentElement.classList.remove('tv-hud-idle', 'tv-layout-spotlight', 'tv-rotate-landscape');
      tvStage?.classList.add('hidden');
      releaseWakeLock();
      try {
        if (screen.orientation && screen.orientation.unlock) {
          screen.orientation.unlock();
        }
      } catch {}
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {}
      if (state.prefs.okTakibi) {
        requestAnimationFrame(() => {
          setTimeout(() => {
            positionOkPointer(state.okPosition.ayahIdx, state.okPosition.wordIdx);
          }, 120);
        });
      }
    }
  };

  document.getElementById('tvHudRotateBtn')?.addEventListener('click', () => {
    wakeTvHud();
    const rotated = document.documentElement.classList.toggle('tv-rotate-landscape');
    showToast(rotated ? 'Yatay 16:9 TV görünümü açık' : 'Normal ekran görünümü');
  });

  tvBtn?.addEventListener('click', () => toggleTvMode());
  tvExit?.addEventListener('click', () => toggleTvMode(false));
  tvLayoutBtn?.addEventListener('click', () => {
    wakeTvHud();
    applyTvLayout(tvLayout === 'spotlight' ? 'book' : 'spotlight');
  });
  tvZoomOut?.addEventListener('click', () => {
    wakeTvHud();
    applyTvScale(tvScale - 0.1);
  });
  tvZoomIn?.addEventListener('click', () => {
    wakeTvHud();
    applyTvScale(tvScale + 0.1);
  });
  tvPrev?.addEventListener('click', () => stepTv(-1));
  tvNext?.addEventListener('click', () => stepTv(1));
  tvPlay?.addEventListener('click', () => {
    wakeTvHud();
    player?.togglePlayPause?.();
    setTimeout(syncTvHud, 120);
  });
  tvTheme?.addEventListener('click', () => {
    wakeTvHud();
    document.getElementById('themeCycleBtn')?.click();
  });

  ['mousemove', 'touchstart', 'click'].forEach((evt) => {
    document.addEventListener(evt, () => {
      if (document.documentElement.classList.contains('tv-mode')) wakeTvHud();
    }, { passive: true });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMore();
      if (document.documentElement.classList.contains('tv-mode')) {
        toggleTvMode(false);
      }
    } else if (document.documentElement.classList.contains('tv-mode')) {
      wakeTvHud();
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ' && tag !== 'BUTTON') {
        e.preventDefault();
        player?.togglePlayPause?.();
        setTimeout(syncTvHud, 120);
      } else if (e.key === 'ArrowRight' && tvLayout === 'spotlight') {
        e.preventDefault();
        stepTv(1);
      } else if (e.key === 'ArrowLeft' && tvLayout === 'spotlight') {
        e.preventDefault();
        stepTv(-1);
      }
    }
  });

  document.getElementById('tvHudLinkBtn')?.addEventListener('click', () => {
    wakeTvHud();
    const p = Math.max(1, Math.min(604, Number(state.currentPageNumber || 1)));
    const url = `${window.location.origin}${window.location.pathname}#tv/${p}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        showToast('TV bağlantısı kopyalandı — TV tarayıcısında siyah boşluksuz açılır');
      }).catch(() => {
        showToast(`TV linki: #tv/${p}`);
      });
    } else {
      showToast(`TV linki: #tv/${p}`);
    }
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.documentElement.classList.contains('tv-mode')) {
      toggleTvMode(false);
    }
  });

  // --- Real TV Cast & Second-Screen Sync (Presentation API + BroadcastChannel) ---
  const tvCastBtn = document.getElementById('tvHudCastBtn');
  const tvCastLabel = document.getElementById('tvHudCastLabel');
  let lastCastKey = '';
  let applyingRemoteState = false;

  const getCastSnapshot = () => ({
    page: Math.max(1, Math.min(604, Number(state.currentPageNumber || 1))),
    surahNumber: Number(state.currentSurahNumber || 1),
    ayahIdx: Math.max(0, Number(tvSpotAyahIdx || 0)),
    wordIdx: Number(state.okPosition?.wordIdx ?? -1),
    reciterId: state.prefs.reciterId || RECITERS[0]?.id || '',
    translationId: state.prefs.translationId || 'tr.yildirim',
    tafsirId: tvTafsirId || '',
    theme: state.prefs.theme || 'light',
    layout: tvLayout || 'spotlight',
    scale: tvScale || 1
  });

  const applyRemoteTvState = (snap) => {
    if (!snap) return;
    const nowEl = document.getElementById('tvRemoteNowPlaying');
    if (nowEl && snap.page) {
      const sMeta = getSurahMeta(snap.surahNumber || state.currentSurahNumber || 1);
      nowEl.textContent = `TV’de: Sayfa ${snap.page} · ${sMeta?.tr || ''} · Ayet ${(Number(snap.ayahIdx) || 0) + 1}`;
    }
    if (!document.documentElement.classList.contains('tv-mode')) return;
    applyingRemoteState = true;
    try {
      if (snap.theme && snap.theme !== state.prefs.theme && typeof applyTheme === 'function') {
        applyTheme(snap.theme);
      }
      if (snap.layout && snap.layout !== tvLayout) {
        applyTvLayout(snap.layout);
      }
      if (typeof snap.scale === 'number' && Math.abs(snap.scale - tvScale) > 0.01) {
        applyTvScale(snap.scale);
      }
      if (snap.reciterId && snap.reciterId !== state.prefs.reciterId && typeof applyReciter === 'function') {
        applyReciter(snap.reciterId, false);
        if (tvReciterSel) tvReciterSel.value = snap.reciterId;
      }
      if (snap.translationId && snap.translationId !== state.prefs.translationId && dom.translationSelect) {
        dom.translationSelect.value = snap.translationId;
        dom.translationSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (typeof snap.tafsirId === 'string' && snap.tafsirId !== tvTafsirId) {
        tvTafsirId = snap.tafsirId;
        if (tvTafsirSel) tvTafsirSel.value = tvTafsirId;
        lastTvTafsirKey = '';
      }
      if (snap.page && snap.page !== state.currentPageNumber) {
        loadPage(snap.page, null, null, false);
      }
      if (Number.isFinite(snap.ayahIdx)) {
        tvSpotAyahIdx = Math.max(0, snap.ayahIdx);
      }
      if (Number.isFinite(snap.wordIdx)) {
        state.okPosition = { ayahIdx: tvSpotAyahIdx, wordIdx: snap.wordIdx };
      }
      renderTvSpotlight();
    } finally {
      applyingRemoteState = false;
    }
  };

  // Side chevron buttons & touch swipe on TV Spotlight canvas
  document.getElementById('tvSpotSidePrev')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepTv(-1);
  });
  document.getElementById('tvSpotSideNext')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepTv(1);
  });
  const tvSpotCanvasEl = document.getElementById('tvSpotCanvas');
  let swipeStartX = 0;
  let swipeStartY = 0;
  tvSpotCanvasEl?.addEventListener('touchstart', (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    swipeStartX = t.clientX;
    swipeStartY = t.clientY;
  }, { passive: true });
  tvSpotCanvasEl?.addEventListener('touchend', (e) => {
    const t = e.changedTouches?.[0];
    if (!t || !swipeStartX) return;
    const dx = t.clientX - swipeStartX;
    const dy = t.clientY - swipeStartY;
    swipeStartX = 0;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepTv(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // Handle remote commands sent from iPhone / phone controller
  const handleRemoteCommand = (cmd, payload = {}) => {
    if (!cmd) return;
    if (cmd === 'prev-ayah') {
      stepTv(-1);
    } else if (cmd === 'next-ayah') {
      stepTv(1);
    } else if (cmd === 'prev-page') {
      const p = Math.max(1, (state.currentPageNumber || 1) - 1);
      loadPage(p, null, null, false).then(() => {
        tvSpotAyahIdx = 0;
        renderTvSpotlight();
      });
    } else if (cmd === 'next-page') {
      const p = Math.min(604, (state.currentPageNumber || 1) + 1);
      loadPage(p, null, null, false).then(() => {
        tvSpotAyahIdx = 0;
        renderTvSpotlight();
      });
    } else if (cmd === 'toggle-play') {
      player?.togglePlayPause?.();
      setTimeout(syncTvHud, 120);
    } else if (cmd === 'toggle-layout') {
      applyTvLayout(tvLayout === 'spotlight' ? 'book' : 'spotlight');
    } else if (cmd === 'zoom-in') {
      applyTvScale(tvScale + 0.1);
    } else if (cmd === 'zoom-out') {
      applyTvScale(tvScale - 0.1);
    } else if (cmd === 'theme-cycle') {
      document.getElementById('themeCycleBtn')?.click();
    } else if (cmd === 'set-reciter' && payload.id && typeof applyReciter === 'function') {
      applyReciter(payload.id, true);
      if (tvReciterSel) tvReciterSel.value = payload.id;
      renderTvSpotlight();
    } else if (cmd === 'set-meal' && payload.id && dom.translationSelect) {
      dom.translationSelect.value = payload.id;
      dom.translationSelect.dispatchEvent(new Event('change', { bubbles: true }));
      if (tvMealSel) tvMealSel.value = payload.id;
      setTimeout(renderTvSpotlight, 350);
    } else if (cmd === 'set-tafsir') {
      tvTafsirId = payload.id || '';
      if (tvTafsirSel) tvTafsirSel.value = tvTafsirId;
      lastTvTafsirKey = '';
      if (tvTafsirId && tvLayout !== 'spotlight') applyTvLayout('spotlight');
      renderTvSpotlight();
    }
  };

  // --- 4-Digit Pairing Modal Elements ---
  const pairModal = document.getElementById('tvPairModal');
  const closePairBtn = document.getElementById('closeTvPairModalBtn');
  const pairHostPane = document.getElementById('tvPairHostPane');
  const pairRemotePane = document.getElementById('tvPairRemotePane');
  const pairCodeDisplay = document.getElementById('tvPairCodeDisplay');
  const pairQrBox = document.getElementById('tvPairQrBox');
  const pairHostStatus = document.getElementById('tvPairHostStatus');
  const pairCopyBtn = document.getElementById('tvPairCopyLinkBtn');
  const pairCastNowBtn = document.getElementById('tvPairCastNowBtn');
  const pairCodeInput = document.getElementById('tvPairCodeInput');
  const pairJoinBtn = document.getElementById('tvPairJoinBtn');
  const pairRemoteStatus = document.getElementById('tvPairRemoteStatus');
  const remoteDeck = document.getElementById('tvRemoteDeck');
  const remoteReciterSel = document.getElementById('tvRemoteReciterSel');
  const remoteMealSel = document.getElementById('tvRemoteMealSel');
  const remoteTafsirSel = document.getElementById('tvRemoteTafsirSel');
  const remoteDisconnectBtn = document.getElementById('tvRemoteDisconnectBtn');

  const populateRemoteSelects = () => {
    if (remoteReciterSel && !remoteReciterSel.options.length) {
      remoteReciterSel.innerHTML = RECITERS.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('');
      remoteReciterSel.value = state.prefs.reciterId || RECITERS[0]?.id || '';
    }
    if (remoteMealSel && !remoteMealSel.options.length) {
      const meals = getAvailableTranslations();
      remoteMealSel.innerHTML = meals.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name.replace(/\s*\(Varsayılan\)\s*/i, ''))}</option>`).join('');
      remoteMealSel.value = state.prefs.translationId || meals[0]?.id || 'tr.yildirim';
    }
    if (remoteTafsirSel && !remoteTafsirSel.options.length) {
      remoteTafsirSel.innerHTML = [
        `<option value="">Tefsir: Kapalı</option>`,
        ...TAFSIR_SOURCES.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.shortName)}</option>`)
      ].join('');
      remoteTafsirSel.value = tvTafsirId || '';
    }
  };

  const tvCast = new TvCastController({
    onReceiveState: applyRemoteTvState,
    onReceiveCommand: handleRemoteCommand,
    onStatusChange: (status) => {
      const active = Boolean(status?.active);
      tvCastBtn?.classList.toggle('is-casting', active);
      if (tvCastLabel) {
        tvCastLabel.textContent = status?.pairCode
          ? `TV: ${status.pairCode}`
          : active
            ? 'Yayınlanıyor'
            : 'Yayınla / Kumanda';
      }
      if (pairHostStatus && status?.pairRole === 'tv') {
        pairHostStatus.textContent = status.remotePeerSeen
          ? 'Telefon bağlandı — canlı kontrol aktif'
          : status.pairConnected
            ? 'Kod hazır — telefondan girin veya QR okutun'
            : 'Bağlantı kesildi';
      }
      if (pairRemoteStatus && status?.pairRole === 'remote') {
        pairRemoteStatus.textContent = status.pairConnected
          ? `TV (${status.pairCode}) ile eşleşti — kumanda hazır`
          : 'Bağlantı kesildi';
      }
    },
    onToast: showToast
  });

  const switchPairTab = async (tab) => {
    const isHost = tab === 'host';
    pairModal?.querySelectorAll('[data-pair-tab]').forEach((b) => {
      const active = b.dataset.pairTab === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    pairHostPane?.classList.toggle('hidden', !isHost);
    pairRemotePane?.classList.toggle('hidden', isHost);
    populateRemoteSelects();

    if (isHost) {
      if (pairHostStatus) pairHostStatus.textContent = '4 haneli kod hazırlanıyor...';
      try {
        const code = await tvCast.hostTvPair(tvCast.pairRole === 'tv' ? tvCast.pairCode : '');
        if (pairCodeDisplay) pairCodeDisplay.textContent = code;
        const remoteUrl = tvCast.buildRemoteUrl(code);
        if (pairQrBox) {
          const svg = await renderQrSvg(remoteUrl, 4);
          pairQrBox.innerHTML = svg || `<span style="font-size:11px;color:#333;text-align:center;">${escapeHtml(code)}</span>`;
        }
        if (pairHostStatus) pairHostStatus.textContent = 'Kod hazır — telefondan girin veya QR okutun';
      } catch {
        if (pairHostStatus) pairHostStatus.textContent = 'Bağlantı kurulamadı. İnternetinizi kontrol edin.';
      }
    }
  };

  const openPairModal = (defaultTab) => {
    if (!pairModal) return;
    pairModal.classList.remove('hidden');
    const ua = navigator.userAgent || '';
    const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
    switchPairTab(defaultTab || (isMobile ? 'remote' : 'host'));
  };

  pairModal?.querySelectorAll('[data-pair-tab]').forEach((b) => {
    b.addEventListener('click', () => switchPairTab(b.dataset.pairTab));
  });
  closePairBtn?.addEventListener('click', () => pairModal?.classList.add('hidden'));
  pairModal?.addEventListener('click', (e) => {
    if (e.target === pairModal) pairModal.classList.add('hidden');
  });

  pairCopyBtn?.addEventListener('click', () => {
    const p = Math.max(1, Math.min(604, Number(state.currentPageNumber || 1)));
    const url = tvCast.buildTvUrl(p);
    navigator.clipboard?.writeText(url).then(() => {
      showToast('TV linki kopyalandı (#tv)');
    }).catch(() => showToast(url));
  });

  pairCastNowBtn?.addEventListener('click', () => {
    const snap = getCastSnapshot();
    lastCastKey = JSON.stringify(snap);
    tvCast.startPresentationOrPopup(snap.page, snap);
  });

  const joinRemoteCode = async (rawCode) => {
    const code = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) {
      if (pairRemoteStatus) pairRemoteStatus.textContent = 'Lütfen 4 haneli kodu eksiksiz girin.';
      return;
    }
    if (pairRemoteStatus) pairRemoteStatus.textContent = `${code} kodlu TV’ye bağlanıyor...`;
    try {
      await tvCast.joinAsRemote(code);
      remoteDeck?.classList.remove('hidden');
      populateRemoteSelects();
      if (pairRemoteStatus) pairRemoteStatus.textContent = `TV (${code}) ile eşleşti — kumanda hazır`;
      showToast(`TV (${code}) ile eşleşti`);
    } catch {
      if (pairRemoteStatus) pairRemoteStatus.textContent = 'TV’ye bağlanılamadı. Kodu kontrol edin.';
    }
  };

  pairJoinBtn?.addEventListener('click', () => joinRemoteCode(pairCodeInput?.value));
  pairCodeInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRemoteCode(pairCodeInput.value);
  });
  remoteDisconnectBtn?.addEventListener('click', () => {
    tvCast.disconnectPair(true);
    remoteDeck?.classList.add('hidden');
    if (pairRemoteStatus) pairRemoteStatus.textContent = 'Bağlantı kesildi.';
  });

  pairModal?.querySelectorAll('[data-rcmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tvCast.sendCommand(btn.dataset.rcmd);
    });
  });
  remoteReciterSel?.addEventListener('change', (e) => {
    tvCast.sendCommand('set-reciter', { id: e.target.value });
  });
  remoteMealSel?.addEventListener('change', (e) => {
    tvCast.sendCommand('set-meal', { id: e.target.value });
  });
  remoteTafsirSel?.addEventListener('change', (e) => {
    tvCast.sendCommand('set-tafsir', { id: e.target.value });
  });

  // Also listen to window postMessage from opener/controller popup
  window.addEventListener('message', (evt) => {
    if (evt.origin !== window.location.origin) return;
    if (evt.data?.type === 'ufuk-tv-state' && evt.data.payload) {
      applyRemoteTvState(evt.data.payload);
    }
  });

  // Push live updates to cast receiver whenever anything changes
  setInterval(() => {
    if (applyingRemoteState || !tvCast.hasActiveCast || tvCast.pairRole === 'remote') return;
    const snap = getCastSnapshot();
    const key = JSON.stringify(snap);
    if (key !== lastCastKey) {
      lastCastKey = key;
      tvCast.broadcast(snap);
    }
  }, 260);

  tvCastBtn?.addEventListener('click', () => {
    wakeTvHud();
    openPairModal();
  });

  // Direct #tv/<page> (TV receiver) and #remote/<code> (iPhone QR remote) routes
  const checkTvHashRoute = () => {
    const h = String(window.location.hash || '');
    const rm = h.match(/^#\/?remote\/(\d{4})/i);
    if (rm) {
      const code = rm[1];
      document.getElementById('landingScreen')?.classList.add('hidden');
      openPairModal('remote');
      if (pairCodeInput) pairCodeInput.value = code;
      setTimeout(() => joinRemoteCode(code), 350);
      return;
    }
    const m = h.match(/^#\/?tv(?:\/(\d{1,3}))?/i);
    if (!m) return;
    const targetPage = m[1] ? Math.max(1, Math.min(604, Number(m[1]))) : null;
    document.getElementById('landingScreen')?.classList.add('hidden');
    if (targetPage && targetPage !== state.currentPageNumber) {
      loadPage(targetPage, null, null, false);
    }
    setTimeout(() => {
      toggleTvMode(true);
      // Auto-host a 4-digit pairing code quietly when opened on TV via #tv
      if (!tvCast.pairCode) {
        tvCast.hostTvPair().catch(() => {});
      }
    }, 350);
  };
  window.addEventListener('hashchange', checkTvHashRoute);
  checkTvHashRoute();
}

init();
initSupportModal();
initMobileMoreAndTvMode();
initUfukExtras({
  getCurrentPage: () => state.currentPageNumber || 1,
  onToast: showToast
});
