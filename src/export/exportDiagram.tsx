import { renderToStaticMarkup } from 'react-dom/server';
import { FILE_EXTENSION, serializeDiagram } from '../model/fileFormat';
import { DIAGRAM_TYPES } from '../model/registry';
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

type JsPdf = import('jspdf').jsPDF;

async function loadPdfLibs() {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  return { jsPDF, svg2pdf };
}

/** Dessine un diagramme dans la page courante, mis à l'échelle dans le cadre donné. */
async function drawDiagram(doc: JsPdf, diagram: Diagram, frame: { x: number; y: number; w: number; h: number }, maxScale = Infinity): Promise<void> {
  const { svg2pdf } = await loadPdfLibs();
  const { svg, width, height } = diagramToSvg(diagram);
  const scale = Math.min(frame.w / width, frame.h / height, maxScale);
  const w = width * scale;
  const h = height * scale;
  const x = frame.x + (frame.w - w) / 2;
  const y = frame.y + (frame.h - h) / 2;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden';
  holder.innerHTML = svg.replace(/^<\?xml[^>]*>\s*/, '');
  document.body.appendChild(holder);
  try {
    // PDF vectoriel (texte sélectionnable)
    await svg2pdf(holder.querySelector('svg')!, doc, { x, y, width: w, height: h });
  } catch {
    // Repli : image haute résolution
    const canvas = await svgToCanvas(svg, width, height, 3);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, w, h);
  } finally {
    holder.remove();
  }
}

export async function exportPdf(diagram: Diagram): Promise<void> {
  const { jsPDF } = await loadPdfLibs();
  const { width, height } = diagramToSvg(diagram);
  const doc = new jsPDF({ orientation: width >= height ? 'landscape' : 'portrait', unit: 'pt', format: [width, height], compress: true });
  doc.setProperties({ title: diagram.name, creator: 'UML Maker' });
  await drawDiagram(doc, diagram, { x: 0, y: 0, w: width, h: height });
  doc.save(`${safeFileName(diagram.name)}.pdf`);
}

export interface PdfBookOptions {
  title: string;
  /** Page de garde avec sommaire cliquable. */
  cover: boolean;
  /** a4 : chaque diagramme est ajusté à une page A4 ; fit : page à la taille du diagramme. */
  pageFormat: 'a4' | 'fit';
  /** En-tête (nom, type) et numéro de page. */
  headers: boolean;
  onProgress?: (done: number, total: number) => void;
}

const A4 = { w: 595.28, h: 841.89 };
/** Marge des pages du PDF groupé. */
const PM = 36;
const HEADER = 30;
const FOOTER = 22;

/** Regroupe plusieurs diagrammes dans un seul PDF (une page par diagramme). */
export async function exportPdfBook(diagrams: Diagram[], options: PdfBookOptions): Promise<void> {
  if (!diagrams.length) throw new Error('Aucun diagramme à exporter.');
  const { jsPDF } = await loadPdfLibs();
  const title = options.title.trim() || 'Diagrammes UML';
  const firstDiagramPage = options.cover ? 2 : 1;
  const total = diagrams.length + (options.cover ? 1 : 0);

  // Format de chaque page
  const pages = diagrams.map((d) => {
    const { width, height } = diagramToSvg(d);
    if (options.pageFormat === 'a4') return width >= height ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
    return { w: width + PM * 2, h: height + PM * 2 + (options.headers ? HEADER + FOOTER : 0) };
  });
  const orientation = (p: { w: number; h: number }) => (p.w > p.h ? 'landscape' : 'portrait');
  const firstFormat = options.cover ? { w: A4.w, h: A4.h } : pages[0];
  const doc = new jsPDF({ unit: 'pt', format: [firstFormat.w, firstFormat.h], orientation: orientation(firstFormat), compress: true });
  doc.setProperties({ title, creator: 'UML Maker' });
  // Signets du PDF : sommaire puis un signet par diagramme
  if (options.cover) doc.outline.add(null, 'Sommaire', { pageNumber: 1 });

  for (let i = 0; i < diagrams.length; i++) {
    const d = diagrams[i];
    const { w: pageW, h: pageH } = pages[i];
    if (options.cover || i > 0) doc.addPage([pageW, pageH], orientation(pages[i]));

    const top = PM + (options.headers ? HEADER : 0);
    const bottom = PM + (options.headers ? FOOTER : 0);
    if (options.headers) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(17, 24, 39);
      doc.text(d.name, PM, PM + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(107, 114, 128);
      doc.text(`Diagramme de ${DIAGRAM_TYPES[d.type].label.toLowerCase()}`, pageW - PM, PM + 10, { align: 'right' });
      doc.setDrawColor(226, 230, 238);
      doc.setLineWidth(0.8);
      doc.line(PM, PM + 18, pageW - PM, PM + 18);
      doc.text(`${firstDiagramPage + i} / ${total}`, pageW / 2, pageH - PM + 6, { align: 'center' });
    }
    await drawDiagram(doc, d, { x: PM, y: top, w: pageW - PM * 2, h: pageH - top - bottom }, options.pageFormat === 'a4' ? 1.6 : 1);
    doc.outline.add(null, d.name, { pageNumber: firstDiagramPage + i });
    options.onProgress?.(i + 1, diagrams.length);
  }

  if (options.cover) {
    doc.setPage(1);
    drawCover(doc, title, diagrams, firstDiagramPage);
  }

  doc.save(`${safeFileName(title)}.pdf`);
}

function drawCover(doc: JsPdf, title: string, diagrams: Diagram[], firstPage: number): void {
  const w = A4.w;
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, w, 8, 'F');
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  const titleLines: string[] = doc.splitTextToSize(title, w - PM * 3);
  doc.text(titleLines, PM * 1.5, 120);
  let y = 120 + titleLines.length * 30;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(107, 114, 128);
  const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date());
  doc.text(`${diagrams.length} diagramme${diagrams.length > 1 ? 's' : ''} UML · ${date}`, PM * 1.5, y);
  y += 50;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(17, 24, 39);
  doc.text('Sommaire', PM * 1.5, y);
  y += 12;
  doc.setDrawColor(226, 230, 238);
  doc.line(PM * 1.5, y, w - PM * 1.5, y);
  y += 22;

  doc.setFontSize(11);
  diagrams.forEach((d, i) => {
    if (y > A4.h - PM * 2) return;
    const page = firstPage + i;
    const label = `${i + 1}. ${d.name}`;
    const type = DIAGRAM_TYPES[d.type].label;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(17, 24, 39);
    const text = (doc.splitTextToSize(label, w - PM * 3 - 150) as string[])[0];
    doc.textWithLink(text, PM * 1.5, y, { pageNumber: page });
    doc.setTextColor(107, 114, 128);
    doc.setFontSize(9.5);
    doc.text(type, w - PM * 1.5 - 40, y, { align: 'right' });
    doc.setFontSize(11);
    doc.setTextColor(37, 99, 235);
    const num = String(page);
    doc.textWithLink(num, w - PM * 1.5 - doc.getTextWidth(num), y, { pageNumber: page });
    y += 24;
  });
}
