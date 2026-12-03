import { isValidMultiplicity, multiplicityUpper, parseAttribute, parseOperation } from '../model/classSyntax';
import { lines } from '../model/text';
import { checkDuplicateNames } from './common';
import { label, type ValidationContext } from './context';

const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;

export function validateClass(ctx: ValidationContext): void {
  for (const n of ctx.ofKind('class', 'interface', 'enumeration')) {
    const name = n.name.trim();
    if (name && /\s/.test(name)) {
      ctx.warn('class.name.spaces', `${label(n)} : un nom de classe ne contient pas d'espace (ex. « BonDeCommande »).`, n.id);
    } else if (name && /^\p{Ll}/u.test(name)) {
      ctx.warn('class.name.case', `${label(n)} : par convention, un nom de classe commence par une majuscule.`, n.id);
    }

    const attrNames = new Map<string, number>();
    lines(n.attributes).forEach((line, i) => {
      const p = parseAttribute(line);
      if (!p.ok) {
        ctx.error('class.attribute.syntax', `${label(n)}, attribut ${i + 1} « ${line.trim()} » : ${p.error}.`, n.id);
        return;
      }
      const key = p.name!.toLowerCase();
      attrNames.set(key, (attrNames.get(key) ?? 0) + 1);
      if (attrNames.get(key) === 2) ctx.error('class.attribute.duplicate', `${label(n)} : l'attribut « ${p.name} » est déclaré plusieurs fois.`, n.id);
      if (n.kind === 'interface' && p.visibility && p.visibility !== '+') {
        ctx.warn('class.interface.visibility', `${label(n)} : les membres d'une interface sont publics (+).`, n.id);
      }
    });

    const signatures = new Set<string>();
    let hasAbstractOp = false;
    lines(n.operations).forEach((line, i) => {
      const p = parseOperation(line);
      if (!p.ok) {
        ctx.error('class.operation.syntax', `${label(n)}, opération ${i + 1} « ${line.trim()} » : ${p.error}.`, n.id);
        return;
      }
      if (p.isAbstract) hasAbstractOp = true;
      const sig = line.replace(/\s+/g, '').replace(/^[+\-#~]/, '').replace(/\{.*\}$/, '').toLowerCase();
      if (signatures.has(sig)) ctx.error('class.operation.duplicate', `${label(n)} : l'opération « ${p.name} » est déclarée deux fois avec la même signature.`, n.id);
      signatures.add(sig);
      if (n.kind === 'interface' && p.visibility && p.visibility !== '+') {
        ctx.warn('class.interface.visibility', `${label(n)} : les opérations d'une interface sont publiques (+).`, n.id);
      }
    });
    if (n.kind === 'class' && hasAbstractOp && !n.isAbstract) {
      ctx.error('class.abstract.operation', `${label(n)} possède une opération {abstract} : la classe doit être abstraite.`, n.id);
    }

    if (n.kind === 'enumeration') {
      const lits = lines(n.literals);
      if (!lits.length) ctx.warn('class.enum.empty', `${label(n)} ne définit aucun littéral.`, n.id);
      for (const l of lits) {
        if (!IDENT.test(l.trim())) ctx.error('class.enum.literal', `${label(n)} : littéral « ${l.trim()} » invalide (un identifiant par ligne).`, n.id);
      }
    }
  }

  for (const e of ctx.diagram.edges) {
    const s = ctx.nodes.get(e.source);
    const t = ctx.nodes.get(e.target);
    if (!s || !t) continue;

    for (const [mult, end] of [
      [e.sourceMultiplicity, label(s)],
      [e.targetMultiplicity, label(t)],
    ] as const) {
      if (mult?.trim() && !isValidMultiplicity(mult)) {
        ctx.error('class.multiplicity', `Multiplicité « ${mult} » invalide côté ${end} (ex. 1, 0..1, *, 1..*, 2..5).`, e.id);
      }
    }

    if (e.kind === 'generalization') {
      if ((s.kind === 'class' || s.kind === 'enumeration') && t.kind === 'interface') {
        ctx.error('class.generalization.interface', `${label(s)} ne peut pas hériter d'une interface : utilisez une réalisation (pointillés ▷).`, e.id);
      } else if (s.kind === 'interface' && t.kind !== 'interface') {
        ctx.error('class.generalization.fromInterface', `${label(s)} : une interface ne peut hériter que d'une autre interface.`, e.id);
      } else if (s.kind !== t.kind && (s.kind === 'enumeration' || t.kind === 'enumeration')) {
        ctx.error('class.generalization.enum', 'Une énumération ne peut hériter que d\'une énumération.', e.id);
      }
    }

    if (e.kind === 'composition') {
      const upper = e.sourceMultiplicity?.trim() ? multiplicityUpper(e.sourceMultiplicity) : 1;
      if (upper !== null && upper > 1) {
        ctx.error('class.composition.multiplicity', `Composition : un composant appartient à un seul composite à la fois, la multiplicité côté ${label(s)} doit être 1 ou 0..1.`, e.id);
      }
    }
  }

  // Une partie ne peut avoir qu'un seul propriétaire composite obligatoire
  for (const n of ctx.ofKind('class')) {
    const owners = ctx.in(n.id, ['composition']).filter((e) => e.source !== n.id);
    const mandatory = owners.filter((e) => !e.sourceMultiplicity?.trim() || e.sourceMultiplicity.trim() === '1' || e.sourceMultiplicity.trim() === '1..1');
    if (mandatory.length > 1) {
      ctx.error('class.composition.owners', `${label(n)} est un composant obligatoire de plusieurs composites : il ne peut appartenir qu'à un seul (utilisez 0..1).`, n.id, ...mandatory.map((e) => e.id));
    }
  }

  checkDuplicateNames(ctx, ['class', 'interface', 'enumeration'], 'classificateurs', 'error', true);
  checkDuplicateNames(ctx, ['package'], 'paquetages', 'error', true);
}
