import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../model/examples';
import { createDiagram, createEdge, createNode } from '../model/factory';
import { autoLayout } from '../model/layout';
import { nodeBounds, rectsIntersect } from '../model/geometry';
import type { DiagramType } from '../model/types';
import { validateDiagram } from '../validation';
import { fixAll, fixFor } from './fixes';

const rules = (d: Parameters<typeof validateDiagram>[0]) => validateDiagram(d).map((i) => i.rule);

describe('corrections automatiques', () => {
  it('ajoute les nœuds initial et final d\'une activité', () => {
    const d = createDiagram('activity');
    const a = createNode('action', 100, 100, 'Commander');
    const b = createNode('action', 100, 200, 'Payer');
    d.nodes.push(a, b);
    d.edges.push(createEdge('controlFlow', a.id, b.id));
    expect(rules(d)).toContain('activity.initial.missing');
    expect(rules(d)).toContain('activity.final.missing');
    expect(fixAll(d)).toBeGreaterThan(0);
    expect(validateDiagram(d)).toEqual([]);
  });

  it('corrige le nom d\'une classe et une généralisation vers une interface', () => {
    const d = createDiagram('class');
    const c = createNode('class', 0, 0, 'bon de commande');
    const i = createNode('interface', 300, 0, 'Payable');
    d.nodes.push(c, i);
    d.edges.push(createEdge('generalization', c.id, i.id));
    fixAll(d);
    expect(c.name).toBe('BonDeCommande');
    expect(d.edges[0].kind).toBe('realization');
    expect(rules(d)).not.toContain('class.generalization.interface');
  });

  it('propose une saisie pour un élément sans nom', () => {
    const d = createDiagram('useCase');
    const uc = createNode('useCase', 0, 0, '');
    d.nodes.push(uc);
    const issue = validateDiagram(d).find((x) => x.rule === 'common.name.missing')!;
    expect(fixFor(issue, d)?.edit).toEqual({ id: uc.id, field: 'name' });
  });
});

describe('mise en page automatique', () => {
  for (const type of Object.keys(EXAMPLES) as DiagramType[]) {
    it(`${type} : sans chevauchement et toujours conforme`, () => {
      const d = EXAMPLES[type]();
      const before = rules(d);
      autoLayout(d);
      expect(rules(d)).toEqual(before);
      // Les éléments de même niveau ne se chevauchent pas
      const top = d.nodes.filter((n) => !n.parentId && n.kind !== 'fragment' && n.kind !== 'note');
      for (let i = 0; i < top.length; i++) {
        for (let j = i + 1; j < top.length; j++) {
          const a = nodeBounds(top[i]);
          const b = nodeBounds(top[j]);
          if (type === 'activity' && (top[i].kind === 'partition' || top[j].kind === 'partition')) continue;
          expect(rectsIntersect(a, b), `${top[i].name} / ${top[j].name}`).toBe(false);
        }
      }
    });
  }
});
