import { createRoot } from 'react-dom/client';
import App from './App';
import './ui/styles.css';

async function loadFonts() {
  // The exported images draw text on a canvas, so the font must be loaded first.
  const faces = [
    new FontFace('Fragment Mono', 'url(./fonts/FragmentMono-latin.woff2)', {
      unicodeRange: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    }),
    new FontFace('Fragment Mono', 'url(./fonts/FragmentMono-latin-ext.woff2)', {
      unicodeRange: 'U+0100-02AF, U+1E00-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF',
    }),
  ];
  await Promise.all(faces.map(async (f) => document.fonts.add(await f.load())));
}

loadFonts()
  .catch((e) => console.warn('Font loading failed', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<App />));
