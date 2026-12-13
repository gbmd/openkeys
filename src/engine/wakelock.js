// Keeps the screen on while practising.
export let wl = null;
export async function keepAwake(on) {
  try {
    if (on && !wl && navigator.wakeLock) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => (wl = null));
    } else if (!on && wl) {
      await wl.release();
      wl = null;
    }
  } catch (e) {}
}
