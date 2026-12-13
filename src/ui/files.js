// File download helpers.
export function fileName(s) {
  return (
    String(s)
      .replace(/[^\p{L}\p{N} ._-]+/gu, '')
      .trim()
      .slice(0, 60) || 'song'
  );
}
export function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}
export function download(name, text, type = 'text/plain') {
  return downloadBlob(name, new Blob([text], { type }));
}
