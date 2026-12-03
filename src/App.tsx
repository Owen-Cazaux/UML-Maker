import { useEffect, useState } from 'react';
import { Editor } from './editor/Editor';
import { Home } from './home/Home';

/** Route simple basée sur le hash : #/ (accueil) ou #/d/<id> (éditeur). */
function readRoute(): string | null {
  const m = window.location.hash.match(/^#\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

export function App() {
  const [diagramId, setDiagramId] = useState<string | null>(readRoute);

  useEffect(() => {
    const onHash = () => setDiagramId(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = diagramId ? 'UML Maker — éditeur' : 'UML Maker';
  }, [diagramId]);

  if (diagramId) return <Editor key={diagramId} id={diagramId} onHome={() => (window.location.hash = '#/')} />;
  return <Home onOpen={(id) => (window.location.hash = `#/d/${id}`)} />;
}
