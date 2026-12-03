import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DiagramFormatError, FILE_EXTENSION, parseDiagramFile, sanitizeDiagram, serializeDiagram } from '../src/model/fileFormat';
import type { DiagramSummary } from '../src/model/types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.UML_MAKER_DATA ?? path.join(root, 'diagrams'));
const DIST_DIR = path.join(root, 'dist');
const PORT = Number(process.env.UML_MAKER_PORT ?? 3001);
const HOST = process.env.UML_MAKER_HOST ?? '127.0.0.1';
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const fileOf = (id: string) => path.join(DATA_DIR, `${id}${FILE_EXTENSION}`);

function checkId(id: string): string {
  if (!ID.test(id)) throw new DiagramFormatError('Identifiant de diagramme invalide.');
  return id;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

app.get('/api/info', (_req, res) => {
  res.json({ dataDir: DATA_DIR });
});

/** Liste des diagrammes enregistrés dans le dossier local. */
app.get('/api/diagrams', async (_req, res) => {
  const files = (await readdir(DATA_DIR)).filter((f) => f.endsWith(FILE_EXTENSION));
  const list: DiagramSummary[] = [];
  for (const f of files) {
    try {
      const d = parseDiagramFile(await readFile(path.join(DATA_DIR, f), 'utf8'));
      list.push({ id: d.id, name: d.name, type: d.type, updatedAt: d.updatedAt });
    } catch {
      // fichier illisible : ignoré
    }
  }
  list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json(list);
});

app.get('/api/diagrams/:id', async (req, res) => {
  const file = fileOf(checkId(req.params.id));
  if (!existsSync(file)) {
    res.status(404).json({ error: 'Diagramme introuvable.' });
    return;
  }
  res.json(parseDiagramFile(await readFile(file, 'utf8')));
});

app.put('/api/diagrams/:id', async (req, res) => {
  const id = checkId(req.params.id);
  const diagram = sanitizeDiagram(req.body);
  if (diagram.id !== id) throw new DiagramFormatError('L\'identifiant ne correspond pas.');
  const file = fileOf(id);
  // Écriture atomique : fichier temporaire puis renommage
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, serializeDiagram(diagram), 'utf8');
  await rename(tmp, file);
  const summary: DiagramSummary = { id, name: diagram.name, type: diagram.type, updatedAt: diagram.updatedAt };
  res.json(summary);
});

app.delete('/api/diagrams/:id', async (req, res) => {
  await rm(fileOf(checkId(req.params.id)), { force: true });
  res.status(204).end();
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Route inconnue.' });
});

// Application compilée (npm start)
if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof DiagramFormatError) {
    res.status(400).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

await mkdir(DATA_DIR, { recursive: true });
app.listen(PORT, HOST, () => {
  console.log(`\n  UML Maker est prêt : http://localhost:${PORT}`);
  console.log(`  Diagrammes enregistrés dans : ${DATA_DIR}\n`);
});
