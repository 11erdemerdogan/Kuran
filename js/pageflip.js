/**
 * Gerçek kitap sayfası kıvrılma efekti (CSS + clip-path, kütüphanesiz).
 * forward=true: sayfa sol kenardan tutulup sağa çekilir (mushaf: ileri),
 * forward=false: sağ kenardan sola çekilir (geri).
 */
export function createCurl(host, forward) {
  const parent = host.parentElement;
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const W = host.offsetWidth;
  const H = host.offsetHeight;

  const root = document.createElement('div');
  root.className = 'curl-root';
  root.style.cssText = `top:${host.offsetTop}px;left:${host.offsetLeft}px;width:${W}px;height:${H}px`;

  const under = document.createElement('div');
  under.className = 'curl-under-shadow';
  const page = host.cloneNode(true);
  page.removeAttribute('id');
  page.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  page.classList.add('curl-page');
  page.style.cssText = `width:${W}px;height:${H}px`;
  const flap = document.createElement('div');
  flap.className = 'curl-flap';
  root.append(under, page, flap);
  parent.appendChild(root);

  let progress = 0;
  let raf = 0;

  function set(p) {
    progress = Math.max(0, Math.min(1, p));
    const d = 2 * W * progress;
    const f = d / 2;
    const dirSign = forward ? 1 : -1;
    page.style.clipPath = forward ? `inset(0 0 0 ${f}px)` : `inset(0 ${f}px 0 0)`;
    flap.style.width = `${f}px`;
    flap.style.left = `${forward ? f : W - d}px`;
    flap.style.display = f < 1 ? 'none' : 'block';
    flap.style.background = forward
      ? 'linear-gradient(to right,#cdbf9c 0%,#f3ead2 45%,#fbf5e4 100%)'
      : 'linear-gradient(to left,#cdbf9c 0%,#f3ead2 45%,#fbf5e4 100%)';
    flap.style.boxShadow = `${8 * dirSign}px 0 22px rgba(0,0,0,0.35)`;
    under.style.width = '60px';
    under.style.left = `${forward ? f - 60 : W - f}px`;
    under.style.background = forward
      ? 'linear-gradient(to right,rgba(0,0,0,0),rgba(0,0,0,0.38))'
      : 'linear-gradient(to left,rgba(0,0,0,0),rgba(0,0,0,0.38))';
    under.style.display = f < 1 ? 'none' : 'block';
  }

  function animateTo(target, ms, done) {
    cancelAnimationFrame(raf);
    const start = progress;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      set(start + (target - start) * e);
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
  return { set, animateTo, destroy, get progress() { return progress; }, width: W };
}
