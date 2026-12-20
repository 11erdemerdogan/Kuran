/**
 * Gerçekçi Kitap Sayfası Fiziği (Kütüphanesiz, CSS clip-path + 2D Yansıma Matrisi)
 *
 * 2-Sayfa Açık Kitap (Mushaf + Meal ve 2 Sayfa):
 *   - Kitabın ortasında gerçek bir cilt sırtı (spineX) vardır.
 *   - İleri çevirme (forward=true): Sol kenar (x=0) tutulup sağa çekilir.
 *     Sol sayfa ciltten menteşeli biçimde kalkar; altında YENİ sol sayfa açılır,
 *     kıvrılan yaprağın arkasında YENİ sağ sayfa düz ve okunaklı biçimde görünür,
 *     bırakıldığında sağ tarafa tam oturur.
 *   - Geri çevirme (forward=false): Sağ kenar (x=W) tutulup sola çekilir.
 *     Sağ sayfa ciltten menteşeli kalkar; altında YENİ (önceki) sağ sayfa açılır,
 *     kıvrılan yaprağın arkasında YENİ sol sayfa düz ve okunaklı biçimde görünür.
 *
 * Tek Sayfa (Mushaf):
 *   - Sol kenardan sağa (ileri) veya sağ kenardan sola (geri) tam yaprak olarak kıvrılır;
 *     altında yeni sayfa açılır, kıvrılan kâğıdın arkasında yaprağın arka yüzü görünür.
 */

function detectSpine(host, W) {
  const spread = host.querySelector('.herkul-split, .mushaf-spread');
  if (!spread || spread.children.length < 2) {
    return { isSpread: false, spineX: W / 2 };
  }
  const leftRect = spread.children[0].getBoundingClientRect();
  const rightRect = spread.children[1].getBoundingClientRect();
  // Yan yana 2 sütun varsa (aynı yatay satırda) açık kitap sayılır
  if (Math.abs(leftRect.top - rightRect.top) < 80 && rightRect.left >= leftRect.right - 20) {
    const hostRect = host.getBoundingClientRect();
    const seam = (leftRect.right + rightRect.left) / 2 - hostRect.left;
    if (seam > W * 0.25 && seam < W * 0.75) {
      return { isSpread: true, spineX: seam };
    }
    return { isSpread: true, spineX: W / 2 };
  }
  return { isSpread: false, spineX: W / 2 };
}

export function createCurl(host, forward, grabY) {
  const parent = host.parentElement;
  if (getComputedStyle(parent).position === 'static') {
    parent.style.position = 'relative';
  }
  const W = host.offsetWidth;
  const H = host.offsetHeight;
  const L = Math.max(W, H) * 4 + 2000;
  const { isSpread, spineX } = detectSpine(host, W);

  const gy = Math.max(48, Math.min(H - 48, grabY ?? Math.min(H - 60, window.innerHeight * 0.65)));
  const Gx = forward ? 0 : W;

  const root = document.createElement('div');
  root.className = 'curl-root';
  root.style.cssText = `top:${host.offsetTop}px;left:${host.offsetLeft}px;width:${W}px;height:${H}px`;

  const makeClone = (sourceEl) => {
    const c = sourceEl.cloneNode(true);
    c.removeAttribute('id');
    c.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    c.style.cssText = `position:absolute;top:0;left:0;margin:0;width:${W}px;height:${H}px;transform-origin:0 0;`;
    c.classList.add('curl-clone');
    return c;
  };

  // Alttaki yeni sayfaya düşen gerçekçi kıvrım gölgesi
  const underShadow = document.createElement('div');
  underShadow.className = 'curl-strip-wrap';
  underShadow.innerHTML = '<div class="curl-strip curl-strip-under"></div>';

  // Mevcut (eski) sayfa katmanı — kıvrım çizgisinin ön tarafında kalır
  const front = makeClone(host);
  front.classList.add('curl-front');

  // Kıvrılan yaprak (sayfanın arka yüzü)
  const flap = document.createElement('div');
  flap.className = 'curl-flap';

  // Yaprak sınır kırpması: 2 sayfalık açık kitapta yaprak cilt sırtını (spineX) asla geçmez
  const flapLeafClip = document.createElement('div');
  flapLeafClip.className = 'curl-flap-leaf';
  if (isSpread) {
    if (forward) {
      flapLeafClip.style.cssText = `position:absolute;top:0;left:0;width:${spineX}px;height:${H}px;overflow:hidden;`;
    } else {
      flapLeafClip.style.cssText = `position:absolute;top:0;left:${spineX}px;width:${W - spineX}px;height:${H}px;overflow:hidden;`;
    }
  } else {
    flapLeafClip.style.cssText = `position:absolute;top:0;left:0;width:${W}px;height:${H}px;overflow:hidden;`;
  }

  const flapBack = document.createElement('div');
  flapBack.className = 'curl-flap-back';
  flapBack.style.cssText = isSpread && !forward
    ? `position:absolute;top:0;left:${-spineX}px;width:${W}px;height:${H}px;`
    : `position:absolute;top:0;left:0;width:${W}px;height:${H}px;`;

  const flapShade = document.createElement('div');
  flapShade.className = 'curl-strip-wrap';
  flapShade.innerHTML = '<div class="curl-strip curl-strip-flap"></div>';

  flapLeafClip.appendChild(flapBack);
  flap.append(flapLeafClip, flapShade);

  // Orta cilt sırtı gölgesi (açık kitap hissini korur)
  if (isSpread) {
    const spineShadow = document.createElement('div');
    spineShadow.className = 'curl-spine-crease';
    spineShadow.style.left = `${spineX - 18}px`;
    root.append(underShadow, front, spineShadow, flap);
  } else {
    root.append(underShadow, front, flap);
  }
  parent.appendChild(root);

  // İlk anda bile kıvrılan yaprağın arkası asla boş beyaz görünmesin (tek sayfada eski sayfanın ters baskısı)
  function populateSinglePageBack(sourceEl) {
    flapBack.innerHTML = '';
    const c = makeClone(sourceEl);
    c.style.opacity = '0.32';
    flapBack.appendChild(c);
  }

  // Yeni sayfa DOM'a çizildiğinde çağrılır: 2 sayfalık açık kitapta yaprağın arkasını
  // gerçek yeni karşı sayfa ile doldurur (cilt sırtına göre aynalanır -> katlanınca düz okunur).
  function refreshBack() {
    if (!host.firstElementChild || host.querySelector('.skeleton-list')) return;
    if (isSpread) {
      flapBack.innerHTML = '';
      const c = makeClone(host);
      // transform-origin: 0 0 olduğu için matrix(-1, 0, 0, 1, 2*spineX, 0) noktayı x' = 2*spineX - x'e taşır.
      // Flap katmanı spineX'te yansıtıldığında 2*spineX - (2*spineX - x) = x olur -> %100 düz, kaymasız!
      c.style.transform = `matrix(-1, 0, 0, 1, ${2 * spineX}, 0)`;
      flapBack.appendChild(c);
    } else {
      populateSinglePageBack(front);
    }
  }

  if (!isSpread) {
    populateSinglePageBack(front);
  }

  let progress = 0;
  let dyOff = 0;
  let raf = 0;

  function set(p, dy = dyOff) {
    progress = Math.max(0, Math.min(1, p));
    dyOff = dy;

    const dir = forward ? 1 : -1;
    // 2 sayfalık açık kitapta tutulan köşe cilt sırtı üzerinden karşı kenara gider (mesafe = 2*spineX veya 2*(W-spineX)).
    // Tek sayfada tüm sayfa boyunca (2*W) gider.
    const travel = isSpread
      ? (forward ? 2 * spineX : 2 * (W - spineX))
      : 2.04 * W;

    let Px = Gx + dir * travel * progress;
    // Bitişe yaklaşırken (progress > 0.78) dikey sapma doğal olarak sıfırlanır ve sayfa düz oturur
    const dyFade = progress > 0.75 ? Math.max(0, 1 - (progress - 0.75) / 0.25) : 1;
    let Py = gy + dy * Math.min(1, progress * 3.5) * dyFade;

    // Fiziksel cilt kısıtı: 2 sayfalık kitapta tutulan köşe cilt sırtından yaprak genişliğinden fazla uzaklaşamaz
    if (isSpread) {
      const leafW = forward ? spineX : W - spineX;
      const dxS = Px - spineX;
      const dyS = Py - gy;
      const distS = Math.hypot(dxS, dyS);
      if (distS > leafW && distS > 1) {
        const scale = leafW / distS;
        Px = spineX + dxS * scale;
        Py = gy + dyS * scale;
      }
    }

    const vx = Px - Gx;
    const vy = Py - gy;
    const len = Math.hypot(vx, vy);
    if (len < 2) {
      front.style.clipPath = 'none';
      flap.style.display = 'none';
      underShadow.style.display = 'none';
      return;
    }

    flap.style.display = 'block';
    underShadow.style.display = 'block';

    const nx = vx / len;
    const ny = vy / len;
    const mx = (Gx + Px) / 2;
    const my = (gy + Py) / 2;
    const lx = -ny;
    const ly = nx;
    const phi = (Math.atan2(ny, nx) * 180) / Math.PI;

    // Ön sayfa (eski sayfa) kıvrım çizgisinin (x-m)·n > 0 tarafında görünür
    const frontPts = [
      [mx + L * lx, my + L * ly],
      [mx - L * lx, my - L * ly],
      [mx - L * lx + L * nx, my - L * ly + L * ny],
      [mx + L * lx + L * nx, my + L * ly + L * ny]
    ];
    front.style.clipPath = `polygon(${frontPts.map((q) => `${q[0]}px ${q[1]}px`).join(',')})`;

    // Kıvrılan yaprağın yansıma matrisi (kıvrım çizgisine göre 2D ayna simetrisi)
    const dot = mx * nx + my * ny;
    const a = 1 - 2 * nx * nx;
    const b = -2 * nx * ny;
    const d = 1 - 2 * ny * ny;
    flap.style.transform = `matrix(${a},${b},${b},${d},${2 * dot * nx},${2 * dot * ny})`;

    const flapPts = [
      [mx + L * lx, my + L * ly],
      [mx - L * lx, my - L * ly],
      [mx - L * lx - L * nx, my - L * ly - L * ny],
      [mx + L * lx - L * nx, my + L * ly - L * ny]
    ];
    flap.style.clipPath = `polygon(${flapPts.map((q) => `${q[0]}px ${q[1]}px`).join(',')})`;

    // Kıvrım hattı boyunca kâğıt kavis ışığı ve alttaki sayfaya düşen gölge
    const shadowAlpha = Math.sin(progress * Math.PI);
    flapShade.style.transform = `translate(${mx}px,${my}px) rotate(${phi}deg)`;
    flapShade.style.opacity = String(0.25 + 0.75 * shadowAlpha);
    underShadow.style.transform = `translate(${mx}px,${my}px) rotate(${phi}deg)`;
    underShadow.style.opacity = String(0.15 + 0.85 * shadowAlpha);
  }

  function animateTo(target, ms, done) {
    cancelAnimationFrame(raf);
    const start = progress;
    const dy0 = dyOff;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      // Doğal kâğıt bırakma ivmesi (cubic ease-out)
      const e = 1 - Math.pow(1 - t, 3);
      const curP = start + (target - start) * e;
      // Düğme ile çevirmede hafif bir alt-köşe kavisi (yay) oluşturur
      const naturalArc = target === 1 && Math.abs(dy0) < 10 ? -Math.sin(curP * Math.PI) * 90 : dy0 * (1 - e);
      set(curP, naturalArc);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        done?.();
      }
    };
    raf = requestAnimationFrame(step);
  }

  function destroy() {
    cancelAnimationFrame(raf);
    root.remove();
  }

  set(0);
  return {
    set,
    animateTo,
    destroy,
    refreshBack,
    isSpread,
    get progress() {
      return progress;
    },
    width: W
  };
}

// ============================================================================
// Gerçekçi Kâğıt Sayfa Çevirme Sesi (Sıfır AudioContext, Sıfır Repo Boyutu)
// Bellekte 0.36 sn'lik filtrelenmiş kâğıt hışırtısı WAV oluşturup <audio> ile çalar.
// ============================================================================
let _pageTurnAudioUrl = null;
let _pageTurnAudioEl = null;

function buildPaperFlipWavUrl() {
  if (_pageTurnAudioUrl) return _pageTurnAudioUrl;
  const sampleRate = 44100;
  const durationSec = 0.34;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Deterministik pembe (1/f) gürültü üreteci — tiz cızırtı yerine yumuşak kâğıt dokusu
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  const pinkNoise = () => {
    const w = rand();
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    const out = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
    return out;
  };

  // Yumuşak 3-kutuplu alçak geçiren + nazik yüksek geçiren filtre (tüm sert tizleri keser)
  let lp1 = 0;
  let lp2 = 0;
  let lp3 = 0;
  let hpState = 0;
  let thudLp = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples; // 0..1
    const sec = i / sampleRate;
    const p = pinkNoise();

    // Sayfa havadayken yumuşak süpürme, inerken daha sıcak ve tok ton
    const cutoff = 0.055 + 0.075 * Math.sin(t * Math.PI);
    lp1 += cutoff * (p - lp1);
    lp2 += cutoff * (lp1 - lp2);
    lp3 += (cutoff * 1.15) * (lp2 - lp3);

    // 180 Hz altı uğultuyu temizle
    hpState += 0.025 * (lp3 - hpState);
    const paperSwish = lp3 - hpState;

    // 1) Kâğıt kalkış & kayma zarfı (yumuşak eğri, ani patlama yok)
    const swishEnv =
      t < 0.72
        ? Math.pow(Math.sin((t / 0.72) * Math.PI), 1.45) * 0.82
        : 0;

    // 2) Sayfanın karşı tarafa yumuşakça oturma sesi (0.62..0.96 arası hafif tok kâğıt teması)
    let settleSample = 0;
    if (t > 0.60 && t < 0.96) {
      const u = (t - 0.60) / 0.36;
      const settleEnv = Math.sin(u * Math.PI) * Math.pow(1 - u, 1.35);
      thudLp += 0.032 * (p - thudLp);
      const softAir = Math.sin(2 * Math.PI * (145 - 55 * u) * sec) * 0.18;
      settleSample = (thudLp * 0.9 + softAir) * settleEnv * 0.55;
    }

    // Yumuşak başlangıç/bitiş fade (tık sesi olmasın)
    const edgeFade = Math.min(1, t / 0.05) * Math.min(1, (1 - t) / 0.08);
    const mixed = (paperSwish * swishEnv * 1.65 + settleSample) * edgeFade;
    const sample = Math.max(-1, Math.min(1, mixed));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  _pageTurnAudioUrl = URL.createObjectURL(blob);
  return _pageTurnAudioUrl;
}

export function playPageTurnSound(volume = 0.28) {
  try {
    const url = buildPaperFlipWavUrl();
    if (!_pageTurnAudioEl) {
      _pageTurnAudioEl = new Audio(url);
      _pageTurnAudioEl.preload = 'auto';
    }
    _pageTurnAudioEl.volume = Math.max(0, Math.min(1, volume));
    _pageTurnAudioEl.currentTime = 0;
    const p = _pageTurnAudioEl.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    // sessizce yok say
  }
}
