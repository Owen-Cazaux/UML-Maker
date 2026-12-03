import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { contentBounds } from '../export/bounds';
import type { Diagram, DiagramSummary } from '../model/types';
import { DiagramContent } from '../render/DiagramContent';
import { Markers } from '../render/Markers';
import { DiagramIcon } from './DiagramIcon';

/** Diagrammes déjà chargés (clé : id + date de modification). */
const cache = new Map<string, Promise<Diagram>>();

function load(s: DiagramSummary): Promise<Diagram> {
  const key = `${s.id}|${s.updatedAt}`;
  let p = cache.get(key);
  if (!p) {
    p = api.get(s.id);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

/** Aperçu du diagramme, chargé quand la ligne devient visible. */
export function Thumbnail({ summary }: { summary: DiagramSummary }) {
  const ref = useRef<HTMLDivElement>(null);
  const [diagram, setDiagram] = useState<Diagram | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      load(summary)
        .then((d) => !cancelled && setDiagram(d))
        .catch(() => {});
    });
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [summary]);

  const b = diagram && diagram.nodes.length ? contentBounds(diagram) : null;
  return (
    <div className="thumb" ref={ref}>
      {diagram && b ? (
        <svg viewBox={`${b.x - 10} ${b.y - 10} ${b.w + 20} ${b.h + 20}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
          <Markers />
          <DiagramContent diagram={diagram} />
        </svg>
      ) : (
        <DiagramIcon type={summary.type} small />
      )}
    </div>
  );
}
