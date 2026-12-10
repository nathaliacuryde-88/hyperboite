// Saving files. Inside a Claude artifact page, normal downloads are blocked,
// so we use the page's `downloads` capability (the viewer confirms each save).
// Anywhere else (local dev, any web host) we fall back to a plain download link.

interface DownloadsNs {
  save(req: { filename: string; data: Blob }): Promise<{ status: string }>;
}
type ClaudeWindow = Window & { claude?: { use?: (name: string) => Promise<unknown> } };

let nsPromise: Promise<DownloadsNs | null> | null = null;
function downloadsNs(): Promise<DownloadsNs | null> {
  if (!nsPromise) {
    const use = (window as ClaudeWindow).claude?.use;
    nsPromise = use
      ? Promise.race([
          use('downloads').then((ns) => (ns as DownloadsNs) ?? null).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 8000)),
        ])
      : Promise.resolve(null);
  }
  return nsPromise;
}
// Start resolving early so the first export isn't delayed.
if ((window as ClaudeWindow).claude?.use) void downloadsNs();

function anchorDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Save a file. Resolves false if the viewer declined; throws with a readable message on failure. */
export async function download(blob: Blob, filename: string): Promise<boolean> {
  const ns = await downloadsNs();
  if (!ns) {
    anchorDownload(blob, filename);
    return true;
  }
  try {
    await ns.save({ filename, data: blob });
    return true;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'declined') return false;
    if (code === 'rate_limited') throw new Error('A save is already waiting for confirmation. Try again in a moment.');
    if (code === 'too_large') throw new Error('The file is too large to save here. Try a shorter video.');
    throw new Error('Saving files is not available in this view. Open the tool in a browser on a computer to save.');
  }
}

export function fileName(format: string, ext: string) {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `hyperboite_${format}_${stamp}.${ext}`;
}
