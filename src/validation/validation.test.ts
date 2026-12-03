import { describe, expect, it } from 'vitest';
import { isValidMultiplicity, parseAttribute, parseOperation } from '../model/classSyntax';
import { createDiagram, createEdge, createNode } from '../model/factory';
import { parseDiagramFile, serializeDiagram } from '../model/fileFormat';
import type { Diagram, DiagramType, EdgeKind, NodeKind, UmlEdge, UmlNode } from '../model/types';
import { EXAMPLES } from '../model/examples';
import { validateDiagram } from './index';

/** Petit constructeur de diagrammes pour les tests. */
function build(type: DiagramType) {
  const d: Diagram = createDiagram(type);
  const api = {
    d,
    node(kind: NodeKind, name?: string, patch: Partial<UmlNode> = {}): UmlNode {
      const n = { ...createNode(kind, 0, 0, name), ...patch };
      d.nodes.push(n);
      return n;
    },
    edge(kind: EdgeKind, s: UmlNode, t: UmlNode, patch: Partial<UmlEdge> = {}): UmlEdge {
      const e = { ...createEdge(kind, s.id, t.id), ...patch };
      d.edges.push(e);
      return e;
    },
    rules: () => validateDiagram(d).map((i) => i.rule),
    errors: () => validateDiagram(d).filter((i) => i.severity === 'error'),
  };
  return api;
}

describe('syntaxe des membres de classe', () => {
  it('accepte les attributs UML', () => {
    for (const a of ['+ nom : String', '-age: int', '# /total : Real', 'items : Item [0..*]', '+ MAX : int = 10 {static}', 'id']) {
      expect(parseAttribute(a).ok, a).toBe(true);
    }
    expect(parseAttribute('+ MAX : int = 10 {static}').isStatic).toBe(true);
  });

  it('refuse la syntaxe façon Java et les erreurs', () => {
    expect(parseAttribute('String nom').ok).toBe(false);
    expect(parseAttribute('nom :').ok).toBe(false);
    expect(parseAttribute('items : Item [2..1]').ok).toBe(false);
    expect(parseAttribute('calculer()').error).toMatch(/opération/);
  });

  it('analyse les opérations', () => {
    expect(parseOperation('+ calculer(a : int, b : int) : int').ok).toBe(true);
    expect(parseOperation('- reset()').ok).toBe(true);
    expect(parseOperation('dessiner() {abstract}').isAbstract).toBe(true);
    expect(parseOperation('calculer(int a)').ok).toBe(false);
    expect(parseOperation('int calculer()').ok).toBe(false);
    expect(parseOperation('calculer').ok).toBe(false);
  });

  it('valide les multiplicités', () => {
    for (const m of ['1', '*', '0..1', '1..*', '2..5', '1, 3..4']) expect(isValidMultiplicity(m), m).toBe(true);
    for (const m of ['', '..', '5..2', 'a', '1..', '-1']) expect(isValidMultiplicity(m), m).toBe(false);
  });
});

describe('diagramme de cas d\'utilisation', () => {
  it('un diagramme correct ne produit pas d\'erreur', () => {
    const b = build('useCase');
    const sys = b.node('systemBoundary', 'Boutique', { x: 100, y: 0, w: 400, h: 400 });
    const client = b.node('actor', 'Client', { x: 0, y: 50 });
    const commander = b.node('useCase', 'Commander', { x: 150, y: 50, parentId: sys.id });
    const payer = b.node('useCase', 'Payer', { x: 150, y: 200, parentId: sys.id });
    b.edge('association', client, commander);
    b.edge('include', commander, payer);
    expect(validateDiagram(b.d)).toEqual([]);
  });

  it('interdit une association entre deux acteurs et un acteur dans le système', () => {
    const b = build('useCase');
    const sys = b.node('systemBoundary', 'S');
    const a1 = b.node('actor', 'A', { parentId: sys.id });
    const a2 = b.node('actor', 'B');
    b.edge('association', a1, a2);
    expect(b.rules()).toContain('common.edge.kinds');
    expect(b.rules()).toContain('useCase.actor.inside');
  });

  it('interdit les inclusions circulaires et l\'include vers un acteur', () => {
    const b = build('useCase');
    const u1 = b.node('useCase', 'U1');
    const u2 = b.node('useCase', 'U2');
    const a = b.node('actor', 'A');
    b.edge('include', u1, u2);
    b.edge('include', u2, u1);
    b.edge('include', u1, a);
    expect(b.rules()).toContain('useCase.include.cycle');
    expect(b.rules()).toContain('common.edge.kinds');
  });
});

describe('diagramme d\'activité', () => {
  it('un flot correct avec décision gardée ne produit aucun problème', () => {
    const b = build('activity');
    const i = b.node('initial');
    const a = b.node('action', 'Saisir');
    const d = b.node('decision');
    const ok = b.node('action', 'Valider');
    const ko = b.node('action', 'Refuser');
    const m = b.node('merge');
    const f = b.node('activityFinal');
    b.edge('controlFlow', i, a);
    b.edge('controlFlow', a, d);
    b.edge('controlFlow', d, ok, { guard: 'valide' });
    b.edge('controlFlow', d, ko, { guard: 'else' });
    b.edge('controlFlow', ok, m);
    b.edge('controlFlow', ko, m);
    b.edge('controlFlow', m, f);
    expect(validateDiagram(b.d)).toEqual([]);
  });

  it('détecte l\'absence de nœud initial et les décisions mal formées', () => {
    const b = build('activity');
    const a = b.node('action', 'A');
    const d = b.node('decision');
    const x = b.node('action', 'X');
    b.edge('controlFlow', a, d);
    b.edge('controlFlow', d, x);
    expect(b.rules()).toEqual(expect.arrayContaining(['activity.initial.missing', 'activity.decision.outgoing']));
  });

  it('contrôle fork/join et nœuds finaux', () => {
    const b = build('activity');
    const i = b.node('initial');
    const fork = b.node('fork');
    const f = b.node('activityFinal');
    const a = b.node('action', 'A');
    b.edge('controlFlow', i, fork);
    b.edge('controlFlow', fork, f);
    b.edge('controlFlow', f, a);
    expect(b.rules()).toEqual(expect.arrayContaining(['activity.fork.outgoing', 'activity.final.outgoing']));
  });
});

describe('diagramme de séquence', () => {
  it('appel synchrone puis retour : aucun problème', () => {
    const b = build('sequence');
    const a = b.node('actorLifeline', 'Client', { x: 0, y: 40 });
    const s = b.node('lifeline', 'serveur', { x: 200, y: 40 });
    b.edge('syncMessage', a, s, { y: 150, name: 'demander()' });
    b.edge('replyMessage', s, a, { y: 200, name: 'réponse' });
    expect(validateDiagram(b.d)).toEqual([]);
  });

  it('détecte un retour orphelin et un message après destruction', () => {
    const b = build('sequence');
    const a = b.node('lifeline', 'a', { x: 0, y: 40 });
    const c = b.node('lifeline', 'c', { x: 200, y: 40 });
    b.edge('replyMessage', c, a, { y: 120 });
    b.edge('destroyMessage', a, c, { y: 160 });
    b.edge('asyncMessage', a, c, { y: 220, name: 'ping' });
    expect(b.rules()).toEqual(expect.arrayContaining(['sequence.reply.orphan', 'sequence.destroy.after']));
  });

  it('détecte un message reçu avant la création', () => {
    const b = build('sequence');
    const a = b.node('lifeline', 'a', { x: 0, y: 40 });
    const c = b.node('lifeline', 'c', { x: 200, y: 40 });
    b.edge('asyncMessage', a, c, { y: 120, name: 'ping' });
    b.edge('createMessage', a, c, { y: 200 });
    expect(b.rules()).toContain('sequence.create.before');
  });
});

describe('diagramme de classe', () => {
  it('détecte héritage circulaire, héritage d\'interface et erreurs de syntaxe', () => {
    const b = build('class');
    const a = b.node('class', 'A', { attributes: 'String nom' });
    const c = b.node('class', 'B');
    const i = b.node('interface', 'IAffichable');
    b.edge('generalization', a, c);
    b.edge('generalization', c, a);
    b.edge('generalization', a, i);
    expect(b.rules()).toEqual(
      expect.arrayContaining(['common.generalization.cycle', 'class.generalization.interface', 'class.attribute.syntax']),
    );
  });

  it('vérifie la multiplicité côté composite', () => {
    const b = build('class');
    const voiture = b.node('class', 'Voiture');
    const roue = b.node('class', 'Roue');
    b.edge('composition', voiture, roue, { sourceMultiplicity: '1..*', targetMultiplicity: '4' });
    expect(b.rules()).toContain('class.composition.multiplicity');
  });

  it('accepte une réalisation classe → interface', () => {
    const b = build('class');
    const c = b.node('class', 'Fichier', { attributes: '- chemin : String', operations: '+ lire() : String' });
    const i = b.node('interface', 'Lisible', { operations: '+ lire() : String' });
    b.edge('realization', c, i);
    expect(b.errors()).toEqual([]);
  });
});

describe('diagramme de déploiement', () => {
  it('interdit un chemin de communication entre artefacts', () => {
    const b = build('deployment');
    const a1 = b.node('artifact', 'a.jar');
    const a2 = b.node('artifact', 'b.jar');
    b.edge('communicationPath', a1, a2);
    expect(b.rules()).toEqual(expect.arrayContaining(['common.edge.kinds', 'deployment.artifact.undeployed']));
  });

  it('un artefact imbriqué dans un équipement est déployé', () => {
    const b = build('deployment');
    const srv = b.node('device', 'Serveur');
    b.node('artifact', 'app.jar', { parentId: srv.id });
    expect(validateDiagram(b.d)).toEqual([]);
  });
});

describe('format de fichier', () => {
  it('relit un fichier exporté à l\'identique', () => {
    const b = build('class');
    const a = b.node('class', 'A', { attributes: '- x : int' });
    const c = b.node('class', 'B');
    b.edge('association', a, c, { sourceMultiplicity: '1', targetMultiplicity: '*', name: 'possède' });
    const again = parseDiagramFile(serializeDiagram(b.d));
    expect(again).toEqual(b.d);
  });

  it('rejette un fichier invalide', () => {
    expect(() => parseDiagramFile('pas du json')).toThrow();
    expect(() => parseDiagramFile('{"format":"uml-maker","version":1,"diagram":{"type":"inconnu"}}')).toThrow(/inconnu/);
  });
});

describe('exemples fournis', () => {
  it.each(Object.entries(EXAMPLES))('l\'exemple « %s » est conforme UML', (_type, make) => {
    const issues = validateDiagram(make());
    expect(issues.map((i) => `${i.severity}: ${i.message}`)).toEqual([]);
  });
});
