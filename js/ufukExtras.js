/**
 * Ufuk — Hatim Takibi, Günlük Vird, JSON Yedekleme ve Kıble Pusulası
 * %100 Ücretsiz · Çevrimdışı Çalışır · Sıfır Sunucu / Sıfır API Anahtarı
 */

const HATIM_KEY = 'ufuk_hatim_v1';
const KAABA_LAT = 21.422487;
const KAABA_LNG = 39.826206;

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadHatimState() {
  try {
    const raw = JSON.parse(localStorage.getItem(HATIM_KEY) || '{}');
    const pages = Array.isArray(raw.pages) ? [...new Set(raw.pages.filter((n) => n >= 1 && n <= 604))] : [];
    const daily = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
    const goal = Math.max(1, Math.min(60, Number(raw.goal) || 4));
    return { pages, daily, goal };
  } catch {
    return { pages: [], daily: {}, goal: 4 };
  }
}

export function saveHatimState(st) {
  try {
    localStorage.setItem(HATIM_KEY, JSON.stringify(st));
  } catch {}
}

export function markHatimPageRead(pageNum) {
  const p = Math.max(1, Math.min(604, Number(pageNum) || 1));
  const st = loadHatimState();
  const isNew = !st.pages.includes(p);
  if (isNew) {
    st.pages.push(p);
    st.pages.sort((a, b) => a - b);
    const tk = todayKey();
    st.daily[tk] = (Number(st.daily[tk]) || 0) + 1;
    saveHatimState(st);
  }
  return { state: st, isNew };
}

export function computeQiblaBearing(lat, lng) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const φ1 = toRad(Number(lat) || 41.0082);
  const λ1 = toRad(Number(lng) || 28.9784);
  const φ2 = toRad(KAABA_LAT);
  const λ2 = toRad(KAABA_LNG);
  const Δλ = λ2 - λ1;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function compassLabel(deg) {
  const dirs = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  return dirs[Math.round(deg / 45) % 8];
}

function getSavedLocation() {
  try {
    const p = JSON.parse(localStorage.getItem('kuran_prayer_prefs_v1') || '{}');
    if (Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))) {
      return { lat: Number(p.lat), lng: Number(p.lng), label: p.label || 'İstanbul, Türkiye' };
    }
  } catch {}
  return { lat: 41.0082, lng: 28.9784, label: 'İstanbul, Türkiye' };
}

export function exportUserBackup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (k.startsWith('kuran_') || k.startsWith('ufuk_')) {
      data[k] = localStorage.getItem(k);
    }
  }
  const blob = new Blob([JSON.stringify({ app: 'Ufuk', version: 1, exportedAt: new Date().toISOString(), data }, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ufuk-yedek-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return Object.keys(data).length;
}

export async function importUserBackup(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const payload = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object') throw new Error('Geçersiz yedek dosyası');
  let count = 0;
  for (const [k, v] of Object.entries(payload)) {
    if ((k.startsWith('kuran_') || k.startsWith('ufuk_')) && typeof v === 'string') {
      localStorage.setItem(k, v);
      count++;
    }
  }
  if (!count) throw new Error('Yedekte uygun Ufuk verisi bulunamadı');
  return count;
}

export function initUfukExtras({ getCurrentPage, onToast } = {}) {
  // 1. Register offline-capable Service Worker
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // 2. Inject Hatim Takibi + JSON Yedekleme card cleanly inside #settingsDrawer
  const settingsDrawer = document.getElementById('settingsDrawer');
  const settingsBody = settingsDrawer?.querySelector('.drawer-body') || settingsDrawer;
  if (settingsBody && !document.getElementById('ufukHatimCard')) {
    const card = document.createElement('div');
    card.className = 'setting-group ufuk-extras-card';
    card.id = 'ufukHatimCard';
    card.innerHTML = `
      <label class="setting-label">Hatim Takibi &amp; Günlük Vird</label>
      <div class="hatim-stats-row">
        <div>
          <strong id="hatimCountLabel">0 / 604</strong>
          <small id="hatimPctLabel">%0 tamamlandı</small>
        </div>
        <div class="hatim-today-pill" id="hatimTodayPill">Bugün: 0 / 4 sf</div>
      </div>
      <div class="hatim-progress-track"><div class="hatim-progress-fill" id="hatimProgressFill"></div></div>
      <div class="hatim-actions-row">
        <button type="button" class="ufuk-mini-btn primary" id="hatimMarkReadBtn">Bu Sayfayı Okudum</button>
        <select id="hatimGoalSelect" class="ufuk-mini-select" aria-label="Günlük sayfa hedefi">
          <option value="1">1 sf / gün</option>
          <option value="2">2 sf / gün</option>
          <option value="4">4 sf / gün</option>
          <option value="10">10 sf / gün</option>
          <option value="20">20 sf / gün (1 cüz)</option>
        </select>
        <button type="button" class="ufuk-mini-btn ghost" id="hatimResetBtn" title="Hatim ilerlemesini sıfırla">Sıfırla</button>
      </div>
      <div class="ufuk-backup-row">
        <button type="button" class="ufuk-mini-btn ghost" id="ufukExportBtn">Yedek İndir</button>
        <label class="ufuk-mini-btn ghost" for="ufukImportInput" style="cursor:pointer;">Yedek Yükle</label>
        <input type="file" id="ufukImportInput" accept="application/json" class="hidden" />
      </div>
    `;
    settingsBody.appendChild(card);

    const paintHatim = () => {
      const st = loadHatimState();
      const count = st.pages.length;
      const pct = Math.min(100, Math.round((count / 604) * 100));
      const todayCount = Number(st.daily[todayKey()]) || 0;
      const countEl = document.getElementById('hatimCountLabel');
      const pctEl = document.getElementById('hatimPctLabel');
      const fillEl = document.getElementById('hatimProgressFill');
      const todayEl = document.getElementById('hatimTodayPill');
      const goalSel = document.getElementById('hatimGoalSelect');
      if (countEl) countEl.textContent = `${count} / 604 Sayfa`;
      if (pctEl) pctEl.textContent = `%${pct} tamamlandı`;
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (todayEl) todayEl.textContent = `Bugün: ${todayCount} / ${st.goal} sf`;
      if (goalSel) goalSel.value = String(st.goal);
    };
    paintHatim();

    document.getElementById('hatimMarkReadBtn')?.addEventListener('click', () => {
      const cur = typeof getCurrentPage === 'function' ? getCurrentPage() : 1;
      const { isNew } = markHatimPageRead(cur);
      paintHatim();
      onToast?.(isNew ? `Sayfa ${cur} hatim takibine eklendi` : `Sayfa ${cur} zaten okundu olarak işaretli`);
    });
    document.getElementById('hatimGoalSelect')?.addEventListener('change', (e) => {
      const st = loadHatimState();
      st.goal = Math.max(1, Math.min(60, Number(e.target.value) || 4));
      saveHatimState(st);
      paintHatim();
    });
    document.getElementById('hatimResetBtn')?.addEventListener('click', () => {
      if (!confirm('Hatim ilerlemeniz sıfırlansın mı?')) return;
      const st = loadHatimState();
      saveHatimState({ pages: [], daily: {}, goal: st.goal });
      paintHatim();
      onToast?.('Hatim takibi sıfırlandı');
    });
    document.getElementById('ufukExportBtn')?.addEventListener('click', () => {
      const n = exportUserBackup();
      onToast?.(`Yedek indirildi (${n} ayar/kayıt)`);
    });
    document.getElementById('ufukImportInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const n = await importUserBackup(file);
        paintHatim();
        onToast?.(`Yedek yüklendi (${n} kayıt). Sayfa yenileniyor...`);
        setTimeout(() => location.reload(), 900);
      } catch (err) {
        onToast?.(err?.message || 'Yedek okunamadı');
      } finally {
        e.target.value = '';
      }
    });
  }

  // 3. Inject Kıble Pusulası cleanly inside #prayerModal body
  const prayerBody = document.querySelector('#prayerModal .prayer-body');
  if (prayerBody && !document.getElementById('ufukQiblaCard')) {
    const qCard = document.createElement('div');
    qCard.className = 'ufuk-qibla-card';
    qCard.id = 'ufukQiblaCard';
    qCard.innerHTML = `
      <div class="ufuk-qibla-dial" aria-hidden="true">
        <span class="ufuk-qibla-n">K</span>
        <div class="ufuk-qibla-needle" id="ufukQiblaNeedle"><span>🕋</span></div>
      </div>
      <div class="ufuk-qibla-info">
        <strong>Kıble Yönü</strong>
        <span id="ufukQiblaAngle">--°</span>
        <small id="ufukQiblaLoc">Konum alınıyor...</small>
      </div>
      <button type="button" class="ufuk-mini-btn ghost" id="ufukQiblaSensorBtn">Pusulayı Aç</button>
    `;
    prayerBody.appendChild(qCard);

    let qiblaDeg = 151.6;
    const updateQiblaStatic = () => {
      const loc = getSavedLocation();
      qiblaDeg = computeQiblaBearing(loc.lat, loc.lng);
      const needle = document.getElementById('ufukQiblaNeedle');
      const ang = document.getElementById('ufukQiblaAngle');
      const lbl = document.getElementById('ufukQiblaLoc');
      if (needle) needle.style.transform = `rotate(${qiblaDeg.toFixed(1)}deg)`;
      if (ang) ang.textContent = `${qiblaDeg.toFixed(1)}° (${compassLabel(qiblaDeg)})`;
      if (lbl) lbl.textContent = `${loc.label} · Kâbe yönü`;
    };
    updateQiblaStatic();
    document.getElementById('prayerTimesBtn')?.addEventListener('click', updateQiblaStatic);
    document.getElementById('prayerBar')?.addEventListener('click', updateQiblaStatic);

    let sensorActive = false;
    const onOrient = (evt) => {
      const heading = typeof evt.webkitCompassHeading === 'number'
        ? evt.webkitCompassHeading
        : (typeof evt.alpha === 'number' ? (360 - evt.alpha) % 360 : null);
      if (heading === null) return;
      const needle = document.getElementById('ufukQiblaNeedle');
      if (needle) needle.style.transform = `rotate(${((qiblaDeg - heading + 360) % 360).toFixed(1)}deg)`;
    };
    document.getElementById('ufukQiblaSensorBtn')?.addEventListener('click', async (e) => {
      if (sensorActive) {
        window.removeEventListener('deviceorientation', onOrient);
        sensorActive = false;
        e.currentTarget.textContent = 'Pusulayı Aç';
        updateQiblaStatic();
        return;
      }
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== 'granted') {
            onToast?.('Pusula sensör izni verilmedi; sabit derece gösteriliyor.');
            return;
          }
        } catch {
          return;
        }
      }
      window.addEventListener('deviceorientation', onOrient);
      sensorActive = true;
      e.currentTarget.textContent = 'Kapat';
      onToast?.('Canlı pusula açıldı — telefonu düz tutun');
    });
  }
}
