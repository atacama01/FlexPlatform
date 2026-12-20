// Mascot switcher. Usage: const m = createMascot(imgElement, '/mascots/fennec/svg/');
// Same API for every mascot: set(pose) = stay, flash(pose, ms) = show briefly then go back.
function createMascot(img, path) {
  const src = n => typeof path === 'function' ? path(n) : path + n + '.svg';
  let rest = 'idle', timer, lastY = window.scrollY;
  const show = n => { img.src = src(n); };
  const set = n => { clearTimeout(timer); rest = n; show(n); };
  const flash = (n, ms = 1500) => { clearTimeout(timer); show(n); timer = setTimeout(() => show(rest), ms); };
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!t.matches('input, textarea')) return;
    set(t.type === 'password' ? 'eyes-closed' : t.type === 'search' ? 'search' : 'typing');
  });
  document.addEventListener('focusout', e => { if (e.target.matches('input, textarea')) set('idle'); });
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (rest === 'idle' && y !== lastY) flash(y > lastY ? 'look-right' : 'look-left', 400);
    lastY = y;
  }, { passive: true });
  show(rest);
  return { set, flash };
}
