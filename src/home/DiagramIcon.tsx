import type { DiagramType } from '../model/types';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 };

/** Pictogramme simplifié de chaque type de diagramme. */
export function DiagramIcon({ type, small }: { type: DiagramType; small?: boolean }) {
  const size = small ? 22 : 56;
  return (
    <svg viewBox="0 0 56 40" width={size} height={(size * 40) / 56} className="diagram-icon" aria-hidden>
      {type === 'useCase' && (
        <g {...S}>
          <circle cx="9" cy="9" r="3.5" />
          <path d="M9 12.5v10M3.5 16h11M9 22.5l-4.5 7M9 22.5l4.5 7" />
          <line x1="15" y1="18" x2="27" y2="18" />
          <ellipse cx="40" cy="12" rx="13" ry="6" />
          <ellipse cx="40" cy="30" rx="13" ry="6" strokeDasharray="0" />
          <path d="M40 18v6" strokeDasharray="2 2" />
        </g>
      )}
      {type === 'activity' && (
        <g {...S}>
          <circle cx="28" cy="4" r="3" fill="currentColor" />
          <path d="M28 7v4" />
          <rect x="16" y="11" width="24" height="8" rx="4" />
          <path d="M28 19v3" />
          <path d="M28 22l5 5-5 5-5-5z" />
          <path d="M23 27h-10v6M33 27h10v6" />
          <circle cx="13" cy="36" r="3" />
          <circle cx="43" cy="36" r="3" />
        </g>
      )}
      {type === 'sequence' && (
        <g {...S}>
          <rect x="4" y="2" width="16" height="7" />
          <rect x="36" y="2" width="16" height="7" />
          <path d="M12 9v30M44 9v30" strokeDasharray="2 2" />
          <rect x="41.5" y="15" width="5" height="14" fill="#fff" />
          <path d="M12 16h28" />
          <path d="M37 13.5l3 2.5-3 2.5z" fill="currentColor" />
          <path d="M41 28H13" strokeDasharray="3 2" />
          <path d="M16 25.5l-3 2.5 3 2.5" />
        </g>
      )}
      {type === 'class' && (
        <g {...S}>
          <rect x="3" y="4" width="20" height="24" />
          <path d="M3 11h20M3 19h20" />
          <rect x="33" y="4" width="20" height="24" />
          <path d="M33 11h20M33 19h20" />
          <path d="M23 16h10" />
          <path d="M23 16l3-2 3 2-3 2z" fill="currentColor" />
          <path d="M13 28v8" />
        </g>
      )}
      {type === 'deployment' && (
        <g {...S}>
          <path d="M4 10l5-5h18v24l-5 5H4z" />
          <path d="M4 10h18v24M22 10l5-5" />
          <path d="M31 10l5-5h16v24l-5 5H31z" />
          <path d="M31 10h16v24M47 10l5-5" />
          <rect x="8" y="17" width="10" height="9" />
          <path d="M22 22h9" />
        </g>
      )}
    </svg>
  );
}
