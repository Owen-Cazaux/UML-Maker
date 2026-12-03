import { sanitizeDiagram } from '../model/fileFormat';
import type { Diagram, DiagramSummary } from '../model/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  } catch {
    throw new Error('Le serveur local UML Maker ne répond pas. Lancez-le avec « npm start ».');
  }
  if (!res.ok) {
    let message = `Erreur ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* corps non JSON */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  list: () => request<DiagramSummary[]>('/api/diagrams'),
  get: async (id: string) => sanitizeDiagram(await request<unknown>(`/api/diagrams/${encodeURIComponent(id)}`)),
  save: (diagram: Diagram) => request<DiagramSummary>(`/api/diagrams/${encodeURIComponent(diagram.id)}`, { method: 'PUT', body: JSON.stringify(diagram) }),
  remove: (id: string) => request<void>(`/api/diagrams/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  info: () => request<{ dataDir: string }>('/api/info'),
};
