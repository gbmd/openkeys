// Asks the browser to keep saved data permanently (navigator.storage.persist).
export async function persistStorage(ask) {
  const el = document.getElementById('persistStat'),
    btn = document.getElementById('sPersist');
  if (!navigator.storage || !navigator.storage.persist) {
    el.textContent = "This browser can't protect saved data. Download a save file now and then.";
    btn.hidden = true;
    return false;
  }
  let ok = false;
  try {
    ok = await navigator.storage.persisted();
    if (!ok && ask) ok = await navigator.storage.persist();
  } catch (e) {}
  el.textContent = ok
    ? "Protected ✓ The browser won't clear your progress to free up space."
    : 'Not protected yet. The browser may clear it if storage runs low or you stay away for a long time.';
  btn.hidden = ok;
  return ok;
}
