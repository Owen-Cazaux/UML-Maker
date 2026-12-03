export const COLORS = {
  stroke: '#1f2937',
  fill: '#ffffff',
  containerFill: '#fbfcfe',
  shade: '#e5e7eb',
  text: '#111827',
  muted: '#4b5563',
  selected: '#2563eb',
  error: '#dc2626',
  warning: '#d97706',
};

export type MarkerColor = 'default' | 'selected' | 'error' | 'warning';

export const MARKER_COLOR: Record<MarkerColor, string> = {
  default: COLORS.stroke,
  selected: COLORS.selected,
  error: COLORS.error,
  warning: COLORS.warning,
};
