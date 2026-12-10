import { renderFrame } from '../render/renderFrame';
import { LAYOUTS } from '../render/layouts';
import type { Design, Format } from '../state';
import { download, fileName } from './download';

export async function renderPng(format: Format, design: Design): Promise<Blob> {
  const L = LAYOUTS[format];
  const canvas = document.createElement('canvas');
  canvas.width = L.w;
  canvas.height = L.h;
  renderFrame(canvas.getContext('2d')!, format, design);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'),
  );
}

export async function exportPng(format: Format, design: Design, name: string = format): Promise<boolean> {
  return download(await renderPng(format, design), fileName(name, 'png'));
}
