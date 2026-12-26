/**
 * Back on an iPhone returns to where the page was scrolled. The page below reloads its data, so
 * it may be short for a moment: keep scrolling towards the old place until the page is tall
 * enough, for at most about a second and a half. It stops as soon as the person touches the
 * page, and when they move to another page (cancelRestoreScroll).
 */
let cancel: (() => void) | null = null;

export function cancelRestoreScroll() {
  cancel?.();
}

export function restoreScroll(y: number) {
  cancelRestoreScroll();
  window.scrollTo(0, 0);
  if (y <= 0) return;
  let frames = 0;
  let raf = 0;
  const stop = () => {
    window.cancelAnimationFrame(raf);
    window.removeEventListener("pointerdown", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("wheel", stop);
    if (cancel === stop) cancel = null;
  };
  cancel = stop;
  window.addEventListener("pointerdown", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("wheel", stop, { passive: true });
  const step = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.min(y, Math.max(0, max)));
    if (max < y && frames++ < 90) raf = window.requestAnimationFrame(step);
    else stop();
  };
  raf = window.requestAnimationFrame(step);
}
