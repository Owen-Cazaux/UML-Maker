import { renderToStaticMarkup } from 'react-dom/server';
import { FILE_EXTENSION, serializeDiagram } from '../model/fileFormat';
import type { Diagram } from '../model/types';
import { DiagramContent } from '../render/DiagramContent';
import { Markers } from '../render/Markers';
import { contentBounds } from './bounds';

const MARGIN = 40;

export function safeFileName(name: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').slice(0, 100) || 'diagramme';
}

export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** SVG autonome du diagramme (sans éléments d'interface). */
export function diagramToSvg(diagram: Diagram): { svg: string; width: number; height: number } {
  const b = contentBounds(diagram) ?? { x: 0, y: 0, w: 200, h: 100 };
  const x = Math.floor(b.x - MARGIN);
  const y = Math.floor(b.y - MARGIN);
  const width = Math.ceil(b.w + MARGIN * 2);
  const height = Math.ceil(b.h + MARGIN * 2);
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`${x} ${y} ${width} ${height}`}>
      <rect x={x} y={y} width={width} height={height} fill="#ffffff" />
      <Markers />
      <DiagramContent diagram={diagram} />
    </svg>,
  );
  // Les attributs data-* ne servent qu'à l'éditeur
  const svg = markup.replace(/\sdata-[a-z-]+="[^"]*"/g, '');
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`, width, height };
}

export function exportNative(diagram: Diagram): void {
  download(new Blob([serializeDiagram(diagram)], { type: 'application/json' }), `${safeFileName(diagram.name)}${FILE_EXTENSION}`);
}

export function exportSvg(diagram: Diagram): void {
  const { svg } = diagramToSvg(diagram);
  download(new Blob([svg], { type: 'image/svg+xml' }), `${safeFileName(diagram.name)}.svg`);
}

async function svgToCanvas(svg: string, width: number, height: number, scale: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Impossible de générer l\'image du diagramme.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.scale(scale, scale);
    c.drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportPng(diagram: Diagram, scale = 2): Promise<void> {
  const { svg, width, height } = diagramToSvg(diagram);
  const canvas = await svgToCanvas(svg, width, height, scale);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('La génération du PNG a échoué.');
  download(blob, `${safeFileName(diagram.name)}.png`);
}

export async function exportPdf(diagram: Diagram): Promise<void> {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const { svg, width, height } = diagramToSvg(diagram);
  const doc = new jsPDF({ orientation: width >= height ? 'landscape' : 'portrait', unit: 'pt', format: [width, height], compress: true });
  doc.setProperties({ title: diagram.name, creator: 'UML Maker' });

  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden';
  holder.innerHTML = svg.replace(/^<\?xml[^>]*>\s*/, '');
  document.body.appendChild(holder);
  try {
    const el = holder.querySelector('svg')!;
    // PDF vectoriel (texte sélectionnable)
    await svg2pdf(el, doc, { x: 0, y: 0, width, height });
  } catch {
    // Repli : image haute résolution
    const canvas = await svgToCanvas(svg, width, height, 3);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height);
  } finally {
    holder.remove();
  }
  doc.save(`${safeFileName(diagram.name)}.pdf`);
}
