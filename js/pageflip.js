/**
 * Gerçekçi kitap sayfası kıvrılması (kütüphanesiz, CSS clip-path + matrix).
 * Kıvrım çizgisi, tutulan nokta (G) ile parmak/fare noktasının (P) orta dikmesidir;
 * sayfanın arkası (gerçek bir sonraki/önceki sayfa içeriği) bu çizgiye göre yansıtılarak çizilir.
 * forward=true: sol kenardan tutulur (ileri), false: sağ kenardan (geri).
 */
export function createCurl(host, forward, grabY) {
  const parent = host.parentElement;
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const W = host.offsetWidth;
  const H = host.offsetHeight;
  const L = 6000;
  const gy = Math.max(60, Math.min(H - 60, grabY ?? Math.min(H - 60, window.innerHeight * 0.7)));
  const Gx = forward ? 0 : W;

  const root = document.createElement('div');
  root.className = 'curl-root';
  root.style.cssText = `top:${host.offsetTop}px;left:${host.offsetLeft}px;width:${W}px;height:${H}px`;

  const makeClone = () => {
    const c = host.cloneNode(true);
    c.removeAttribute('id');
    c.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    c.style.cssText = `position:absolute;top:0;left:0;margin:0;width:${W}px;height:${H}px`;
    c.classList.add('curl-clone');
    return c;
  };

  const underShadow = document.createElement('div');
  underShadow.className = 'curl-strip-wrap';
  underShadow.innerHTML = '<div class="curl-strip curl-strip-under"></div>';

  const front = makeClone();
  front.classList.add('curl-front');

  const flap = document.createElement('div');
  flap.className = 'curl-flap';
  const flapBack = document.createElement('div');
  flapBack.className = 'curl-flap-back';
  flapBack.style.cssText = `width:${W}px;height:${H}px`;
  const flapShade = document.createElement('div');
  flapShade.className = 'curl-strip-wrap';
  flapShade.innerHTML = '<div class="curl-strip curl-strip-flap"></div>';
  flap.append(flapBack, flapShade);

  root.append(underShadow, front, flap);
  parent.appendChild(root);

  function refreshBack() {
    flapBack.innerHTML = '';
    const c = makeClone();
    c.style.transform = `matrix(-1,0,0,1,${W},0)`;
    flapBack.appendChild(c);
  }
  // Başlangıçta yükleme iskeleti yerine boş kâğıt göster; içerik gelince refreshBack çağrılır.

  let progress = 0;
  let dyOff = 0;
  let raf = 0;

  function set(p, dy = dyOff) {
    progress = Math.max(0, Math.min(1, p));
    dyOff = dy;
    const dir = forward ? 1 : -1;
    const Px = Gx + dir * 2.15 * W * progress;
    const Py = gy + dy * Math.min(1, progress * 4);
    let vx = Px - Gx;
    let vy = Py - gy;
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

    // Düz kalan taraf: (x-m)·n > 0
    const pts = [
      [mx + L * lx, my + L * ly],
      [mx - L * lx, my - L * ly],
      [mx - L * lx + L * nx, my - L * ly + L * ny],
      [mx + L * lx + L * nx, my + L * ly + L * ny]
    ];
    front.style.clipPath = `polygon(${pts.map((q) => `${q[0]}px ${q[1]}px`).join(',')})`;

    // Yansıtma matrisi
    const dot = mx * nx + my * ny;
    const a = 1 - 2 * nx * nx;
    const b = -2 * nx * ny;
    const d = 1 - 2 * ny * ny;
    flap.style.transform = `matrix(${a},${b},${b},${d},${2 * dot * nx},${2 * dot * ny})`;
    const gpts = [
      [mx + L * lx, my + L * ly],
      [mx - L * lx, my - L * ly],
      [mx - L * lx - L * nx, my - L * ly - L * ny],
      [mx + L * lx - L * nx, my + L * ly - L * ny]
    ];
    flap.style.clipPath = `polygon(${gpts.map((q) => `${q[0]}px ${q[1]}px`).join(',')})`;

    // Kıvrım çevresindeki gölgeler
    flapShade.style.transform = `translate(${mx}px,${my}px) rotate(${phi}deg)`;
    underShadow.style.transform = `translate(${mx}px,${my}px) rotate(${phi}deg)`;
  }

  function animateTo(target, ms, done) {
    cancelAnimationFrame(raf);
    const start = progress;
    const dy0 = dyOff;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      set(start + (target - start) * e, target === 0 ? dy0 * (1 - e) : dy0 - e * 160);
      if (t < 1) raf = requestAnimationFrame(step);
      else done?.();
    };
    raf = requestAnimationFrame(step);
  }

  function destroy() {
    cancelAnimationFrame(raf);
    root.remove();
  }

  set(0);
  return { set, animateTo, destroy, refreshBack, get progress() { return progress; }, width: W };
}
