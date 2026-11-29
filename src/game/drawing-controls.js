export function drawingControls(container, root, apply) {
  const timer = document.createElement('div');
  timer.className = 'pin-progress';
  timer.setAttribute('role', 'progressbar');
  timer.setAttribute('aria-label', 'Pin hold progress');
  timer.hidden = true;
  container.append(timer);

  const button = container.closest('#stage')?.querySelector('#touch-pin');
  const events = new AbortController();
  const listen = (type, callback) => button?.addEventListener(type, callback, { signal: events.signal });
  listen('pointerdown', event => {
    // A second finger can pin while the first keeps the drawing in midair.
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    apply('pin-start');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    listen(type, () => apply('pin-end'));
  }
  listen('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) apply('pin-start');
  });
  listen('keyup', event => {
    if (event.key === ' ' || event.key === 'Enter') apply('pin-end');
  });

  let lastFixed;
  return {
    pinState(fixed, progress = 0) {
      if (button && lastFixed !== fixed) {
        lastFixed = fixed;
        button.setAttribute('aria-pressed', String(fixed));
        button.setAttribute('aria-label', fixed ? 'Hold to release drawing' : 'Hold to pin drawing');
      }
      timer.hidden = progress <= 0 || progress >= 1;
      if (timer.hidden) return;
      timer.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
      timer.style.setProperty('--elapsed', (progress * 360).toFixed(1) + 'deg');
    },
    anchor(bounds) {
      if (button && button.disabled !== !bounds) button.disabled = !bounds;
      if (!bounds || timer.hidden) return;
      const matrix = root.getScreenCTM();
      if (!matrix) return;
      const {x, y} = new DOMPoint((bounds.min.x + bounds.max.x) / 2, bounds.min.y).matrixTransform(matrix);
      const frame = container.getBoundingClientRect();
      const margin = 6;
      const cx = Math.max(margin, Math.min(frame.width - timer.offsetWidth - margin, x - frame.left - timer.offsetWidth / 2));
      const cy = Math.max(margin, Math.min(frame.height - timer.offsetHeight - margin, y - frame.top - timer.offsetHeight - margin));
      timer.style.transform = `translate(${Math.round(cx)}px, ${Math.round(cy)}px)`;
    },
    destroy() { events.abort(); timer.remove(); },
  };
}
