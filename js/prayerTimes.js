/**
 * Kur'ân-ı Kerîm — Ücretsiz Namaz Vakitleri Modülü (Sıfır Sunucu / Sıfır API Anahtarı)
 *
 * Kaynaklar:
 * - Vakitler: AlAdhan API (https://api.aladhan.com/v1, CORS açık, ücretsiz)
 *   • method 13: Diyanet (Türkiye)
 *   • method 4 : Ümmü'l-Kurâ (Suudi Arabistan)
 *   • method 2 : Kuzey Amerika (FCNA/ISNA)
 * - Şehir Arama: Open-Meteo Geocoding API (https://geocoding-api.open-meteo.com, CORS açık, ücretsiz)
 */

const PRAYER_PREFS_KEY = 'kuran_prayer_prefs_v1';
const PRAYER_CACHE_KEY = 'kuran_prayer_cache_v1';

export const PRAYER_METHOD_GROUPS = [
  {
    groupLabel: 'HESAPLA BELİRLENEN',
    methods: [
      {
        id: 13,
        key: 'diyanet',
        name: 'Diyanet (Türkiye)',
        desc: 'Hilalin dünyanın herhangi bir yerinde görülebilirliğine göre önceden hesaplanır'
      },
      {
        id: 4,
        key: 'ummulqura',
        name: "Ümmü'l-Kurâ (Suudi Arabistan)",
        desc: "Suudi Arabistan'ın resmî takvimi; dinî günler ru'yetle ilan edilir"
      }
    ]
  },
  {
    groupLabel: 'AY GÖZLEMİNE GÖRE · TAHMİNİ',
    methods: [
      {
        id: 2,
        key: 'isna',
        name: 'Kuzey Amerika (FCNA/ISNA)',
        desc: "Fıkıh Konseyi'nin ilanlarına göre"
      }
    ]
  }
];

const HIJRI_MONTHS_TR = [
  '',
  'Muharrem',
  'Safer',
  'Rebîülevvel',
  'Rebîülâhir',
  'Cemâziyelevvel',
  'Cemâziyelâhir',
  'Receb',
  'Şâban',
  'Ramazan',
  'Şevval',
  'Zilkâde',
  'Zilhicce'
];

const PRAYER_KEYS = [
  { key: 'Fajr', label: 'İmsak / Sabah', nextLabel: 'İmsak vaktine' },
  { key: 'Sunrise', label: 'Güneş', nextLabel: 'Güneş doğuşuna' },
  { key: 'Dhuhr', label: 'Öğle', nextLabel: 'Öğle vaktine' },
  { key: 'Asr', label: 'İkindi', nextLabel: 'İkindi vaktine' },
  { key: 'Maghrib', label: 'Akşam', nextLabel: 'Akşam vaktine' },
  { key: 'Isha', label: 'Yatsı', nextLabel: 'Yatsı vaktine' }
];

const DEFAULT_PREFS = {
  methodId: 13,
  label: 'İstanbul, Türkiye',
  city: 'Istanbul',
  country: 'Turkey',
  lat: 41.0082,
  lng: 28.9784
};

function todayKey(d = new Date()) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${d.getFullYear()}`;
}

function cleanTime(str) {
  return String(str || '').replace(/\s*\(.*?\)\s*/g, '').trim().slice(0, 5);
}

function loadPrayerPrefs() {
  try {
    const raw = localStorage.getItem(PRAYER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const p = JSON.parse(raw);
    const validMethod = [13, 4, 2].includes(Number(p.methodId)) ? Number(p.methodId) : 13;
    return {
      ...DEFAULT_PREFS,
      ...p,
      methodId: validMethod
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrayerPrefs(prefs) {
  try {
    localStorage.setItem(PRAYER_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

function readCache(cacheKey) {
  try {
    const raw = localStorage.getItem(PRAYER_CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && obj.key === cacheKey ? obj.data : null;
  } catch {
    return null;
  }
}

function writeCache(cacheKey, data) {
  try {
    localStorage.setItem(PRAYER_CACHE_KEY, JSON.stringify({ key: cacheKey, data }));
  } catch {}
}

async function fetchPrayerTimes(prefs) {
  const dateStr = todayKey();
  const hasCoords = Number.isFinite(Number(prefs.lat)) && Number.isFinite(Number(prefs.lng));
  const locKey = hasCoords
    ? `${Number(prefs.lat).toFixed(3)},${Number(prefs.lng).toFixed(3)}`
    : `${prefs.city || ''},${prefs.country || ''}`;
  const cacheKey = `${dateStr}|${prefs.methodId}|${locKey}`;
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const url = hasCoords
    ? `https://api.aladhan.com/v1/timings/${dateStr}?latitude=${encodeURIComponent(prefs.lat)}&longitude=${encodeURIComponent(prefs.lng)}&method=${encodeURIComponent(prefs.methodId)}`
    : `https://api.aladhan.com/v1/timingsByCity/${dateStr}?city=${encodeURIComponent(prefs.city)}&country=${encodeURIComponent(prefs.country)}&method=${encodeURIComponent(prefs.methodId)}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json?.data?.timings) throw new Error('Geçersiz namaz vakti yanıtı');

  const d = json.data;
  const h = d.date?.hijri;
  const hijriMonthTr = HIJRI_MONTHS_TR[Number(h?.month?.number)] || h?.month?.en || '';
  const data = {
    timings: Object.fromEntries(
      PRAYER_KEYS.map((k) => [k.key, cleanTime(d.timings[k.key])])
    ),
    hijriText: h ? `${h.day} ${hijriMonthTr} ${h.year}` : '',
    gregorianText: new Date().toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long'
    }),
    timezone: d.meta?.timezone || ''
  };
  writeCache(cacheKey, data);
  return data;
}

async function searchCities(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=tr&format=json`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json?.results) ? json.results : [];
}

function parseTimeToTodayDate(hhmm, baseDate = new Date()) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  const dt = new Date(baseDate);
  dt.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
  return dt;
}

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function computeNextPrayer(timings, now = new Date()) {
  for (const p of PRAYER_KEYS) {
    const t = timings?.[p.key];
    if (!t) continue;
    const dt = parseTimeToTodayDate(t, now);
    if (dt.getTime() > now.getTime()) {
      return {
        key: p.key,
        label: p.label,
        nextLabel: p.nextLabel,
        time: t,
        remainingMs: dt.getTime() - now.getTime()
      };
    }
  }
  // All today's prayers passed -> tomorrow's Fajr
  const fajr = timings?.Fajr || '05:00';
  const tomorrow = parseTimeToTodayDate(fajr, now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    key: 'Fajr',
    label: 'İmsak / Sabah',
    nextLabel: 'İmsak vaktine',
    time: fajr,
    remainingMs: tomorrow.getTime() - now.getTime()
  };
}

export class PrayerTimesController {
  constructor({ onToast } = {}) {
    this.onToast = onToast;
    this.prefs = loadPrayerPrefs();
    this.data = null;
    this.timerId = null;
    this.searchTimer = null;

    this.modal = document.getElementById('prayerModal');
    this.openBtn = document.getElementById('prayerTimesBtn');
    this.closeBtn = document.getElementById('closePrayerModalBtn');
    this.locLabel = document.getElementById('prayerLocationLabel');
    this.dateLabel = document.getElementById('prayerDateLabel');
    this.nextLabel = document.getElementById('prayerNextLabel');
    this.countdownEl = document.getElementById('prayerCountdown');
    this.gridEl = document.getElementById('prayerTimesGrid');
    this.methodsEl = document.getElementById('prayerMethodsWrap');
    this.cityInput = document.getElementById('prayerCitySearch');
    this.citySuggest = document.getElementById('prayerCitySuggestions');
    this.gpsBtn = document.getElementById('prayerGpsBtn');
    this.statusEl = document.getElementById('prayerStatusText');

    // Compact live ribbon above the reading canvas
    this.bar = document.getElementById('prayerBar');
    this.barCity = document.getElementById('prayerBarCity');
    this.barNext = document.getElementById('prayerBarNext');
    this.barGrid = document.getElementById('prayerBarMiniGrid');
    this.barCountdown = document.getElementById('prayerBarCountdown');

    this._renderMethods();
    this._bindEvents();
    this.load({ silent: true });
  }

  _bindEvents() {
    this.openBtn?.addEventListener('click', () => this.open());
    this.bar?.addEventListener('click', () => this.open());
    this.closeBtn?.addEventListener('click', () => this.close());
    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    this.methodsEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-prayer-method]');
      if (!btn) return;
      const methodId = Number(btn.dataset.prayerMethod);
      if (methodId === this.prefs.methodId) return;
      this.prefs.methodId = methodId;
      savePrayerPrefs(this.prefs);
      this._renderMethods();
      this.load();
    });

    this.cityInput?.addEventListener('input', (e) => {
      clearTimeout(this.searchTimer);
      const q = e.target.value.trim();
      if (q.length < 2) {
        this.citySuggest?.classList.add('hidden');
        return;
      }
      this.searchTimer = setTimeout(() => this._runCitySearch(q), 280);
    });

    this.citySuggest?.addEventListener('click', (e) => {
      const item = e.target.closest('[data-lat]');
      if (!item) return;
      this.prefs.label = item.dataset.label;
      this.prefs.city = item.dataset.city || '';
      this.prefs.country = item.dataset.country || '';
      this.prefs.lat = Number(item.dataset.lat);
      this.prefs.lng = Number(item.dataset.lng);
      savePrayerPrefs(this.prefs);
      if (this.cityInput) this.cityInput.value = '';
      this.citySuggest.classList.add('hidden');
      this.load();
      this.onToast?.(`Konum: ${this.prefs.label}`);
    });

    this.gpsBtn?.addEventListener('click', () => this._useGps());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modal && !this.modal.classList.contains('hidden')) {
        this.close();
      }
    });
  }

  async _runCitySearch(q) {
    if (!this.citySuggest) return;
    try {
      const list = await searchCities(q);
      if (!list.length) {
        this.citySuggest.innerHTML = '<div class="prayer-city-empty">Şehir bulunamadı</div>';
        this.citySuggest.classList.remove('hidden');
        return;
      }
      this.citySuggest.innerHTML = list
        .map((c) => {
          const parts = [c.name, c.admin1, c.country].filter(Boolean);
          const lbl = `${c.name}${c.country ? ', ' + c.country : ''}`;
          return `<button type="button" class="prayer-city-opt" data-lat="${c.latitude}" data-lng="${c.longitude}" data-city="${String(c.name || '').replace(/"/g, '')}" data-country="${String(c.country || '').replace(/"/g, '')}" data-label="${lbl.replace(/"/g, '')}">
            <strong>${c.name}</strong>
            <span>${parts.slice(1).join(' · ')}</span>
          </button>`;
        })
        .join('');
      this.citySuggest.classList.remove('hidden');
    } catch {
      this.citySuggest.classList.add('hidden');
    }
  }

  _useGps() {
    if (!navigator.geolocation) {
      this.onToast?.('Tarayıcınız konum özelliğini desteklemiyor.');
      return;
    }
    if (this.statusEl) this.statusEl.textContent = 'Konumunuz alınıyor...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.prefs.lat = pos.coords.latitude;
        this.prefs.lng = pos.coords.longitude;
        this.prefs.city = '';
        this.prefs.country = '';
        this.prefs.label = `Konumum (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`;
        savePrayerPrefs(this.prefs);
        this.load();
        this.onToast?.('GPS konumuna göre vakitler güncellendi');
      },
      () => {
        if (this.statusEl) this.statusEl.textContent = 'Konum izni alınamadı. Şehir arayabilirsiniz.';
      },
      { timeout: 8000 }
    );
  }

  _renderMethods() {
    if (!this.methodsEl) return;
    this.methodsEl.innerHTML = PRAYER_METHOD_GROUPS.map(
      (grp) => `
        <div class="prayer-method-group">
          <div class="prayer-method-group-label">${grp.groupLabel}</div>
          ${grp.methods
            .map((m) => {
              const active = m.id === this.prefs.methodId;
              return `
                <button type="button" class="prayer-method-card${active ? ' active' : ''}" data-prayer-method="${m.id}" aria-pressed="${active ? 'true' : 'false'}">
                  <span class="prayer-method-copy">
                    <strong>${m.name}</strong>
                    <span>${m.desc}</span>
                  </span>
                  <span class="prayer-method-check" aria-hidden="true">${active ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
    ).join('');
  }

  _renderTimes() {
    if (!this.data?.timings) return;
    const next = computeNextPrayer(this.data.timings);
    const cd = formatCountdown(next.remainingMs);
    if (this.locLabel) this.locLabel.textContent = this.prefs.label;
    if (this.dateLabel) {
      const parts = [this.data.hijriText, this.data.gregorianText].filter(Boolean);
      this.dateLabel.textContent = parts.join(' · ');
    }
    if (this.nextLabel) this.nextLabel.textContent = `${next.nextLabel} (${next.time})`;
    if (this.countdownEl) this.countdownEl.textContent = cd;

    if (this.gridEl) {
      this.gridEl.innerHTML = PRAYER_KEYS.map((p) => {
        const isNext = p.key === next.key;
        return `
          <div class="prayer-time-card${isNext ? ' is-next' : ''}">
            <span class="prayer-time-name">${p.label}</span>
            <strong class="prayer-time-val">${this.data.timings[p.key] || '--:--'}</strong>
          </div>
        `;
      }).join('');
    }

    // Update live top ribbon
    if (this.barCity) {
      this.barCity.textContent = (this.prefs.city || this.prefs.label.split(',')[0] || 'İstanbul').trim();
    }
    if (this.barNext) {
      this.barNext.textContent = `${next.nextLabel} ${next.time}`;
    }
    if (this.barCountdown) {
      this.barCountdown.textContent = cd;
    }
    if (this.barGrid) {
      this.barGrid.innerHTML = PRAYER_KEYS.map((p) => {
        const isNext = p.key === next.key;
        return `<span class="prayer-ribbon-pill${isNext ? ' is-next' : ''}">${p.label} <strong>${this.data.timings[p.key] || '--:--'}</strong></span>`;
      }).join('');
    }
  }

  _startTicker() {
    clearInterval(this.timerId);
    this.lastNextKey = this.data?.timings ? computeNextPrayer(this.data.timings).key : null;
    this.timerId = setInterval(() => {
      if (!this.data?.timings) return;
      const next = computeNextPrayer(this.data.timings);
      const cd = formatCountdown(next.remainingMs);
      if (next.key !== this.lastNextKey) {
        this.lastNextKey = next.key;
        this._renderTimes();
        return;
      }
      if (this.modal && !this.modal.classList.contains('hidden')) {
        if (this.nextLabel) this.nextLabel.textContent = `${next.nextLabel} (${next.time})`;
        if (this.countdownEl) this.countdownEl.textContent = cd;
      }
      if (this.barNext) this.barNext.textContent = `${next.nextLabel} ${next.time}`;
      if (this.barCountdown) this.barCountdown.textContent = cd;
    }, 1000);
  }

  async load({ silent = false } = {}) {
    if (this.locLabel) this.locLabel.textContent = this.prefs.label;
    if (this.barCity) {
      this.barCity.textContent = (this.prefs.city || this.prefs.label.split(',')[0] || 'İstanbul').trim();
    }
    if (!silent && this.statusEl) this.statusEl.textContent = 'Vakitler yükleniyor...';
    try {
      this.data = await fetchPrayerTimes(this.prefs);
      if (this.statusEl) this.statusEl.textContent = '';
      this._renderTimes();
      this._startTicker();
    } catch {
      if (!silent && this.statusEl) this.statusEl.textContent = 'Vakitler alınamadı. İnternet bağlantınızı kontrol edin.';
    }
  }

  open() {
    this.modal?.classList.remove('hidden');
    this._renderMethods();
    this.load();
  }

  close() {
    this.modal?.classList.add('hidden');
    this.citySuggest?.classList.add('hidden');
  }
}
