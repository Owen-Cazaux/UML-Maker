import { checkDuplicateNames } from './common';
import { findCycles, label, type ValidationContext } from './context';

export function validateUseCase(ctx: ValidationContext): void {
  const actors = ctx.ofKind('actor');
  const useCases = ctx.ofKind('useCase');
  const boundaries = ctx.ofKind('systemBoundary');

  // Un acteur hérite des associations de ses parents
  const hasAssociation = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (ctx.links(id, ['association']).length) return true;
    return ctx.out(id, ['generalization']).some((g) => hasAssociation(g.target, seen));
  };

  for (const actor of actors) {
    if (!hasAssociation(actor.id)) {
      ctx.warn('useCase.actor.isolated', `${label(actor)} n'est associé à aucun cas d'utilisation.`, actor.id);
    }
    if (ctx.ancestors(actor).some((a) => a.kind === 'systemBoundary')) {
      ctx.error('useCase.actor.inside', `${label(actor)} est placé dans la frontière du système : un acteur est toujours externe au système.`, actor.id);
    }
  }

  for (const uc of useCases) {
    if (ctx.links(uc.id).length === 0) {
      ctx.warn('useCase.useCase.isolated', `${label(uc)} n'est relié à rien (ni acteur, ni inclusion, ni extension).`, uc.id);
    }
    if (boundaries.length && !ctx.ancestors(uc).some((a) => a.kind === 'systemBoundary')) {
      ctx.warn('useCase.useCase.outside', `${label(uc)} est en dehors de la frontière du système.`, uc.id);
    }
  }

  for (const b of boundaries) {
    if (!b.name.trim()) continue;
    if (!ctx.diagram.nodes.some((n) => n.parentId === b.id && n.kind === 'useCase')) {
      ctx.warn('useCase.boundary.empty', `La frontière ${label(b)} ne contient aucun cas d'utilisation.`, b.id);
    }
  }

  for (const cycle of findCycles(ctx, ['include'])) {
    ctx.error('useCase.include.cycle', 'Inclusions circulaires : un cas d\'utilisation finit par s\'inclure lui-même.', ...cycle);
  }

  // include et extend dans les deux sens entre les mêmes cas
  for (const e of ctx.diagram.edges) {
    if (e.kind !== 'include' && e.kind !== 'extend') continue;
    const both = ctx.diagram.edges.find((o) => o.id !== e.id && (o.kind === 'include' || o.kind === 'extend') && o.source === e.source && o.target === e.target && o.kind !== e.kind);
    if (both && e.kind === 'include') {
      ctx.error('useCase.include.extend', 'Un cas d\'utilisation ne peut pas à la fois inclure et étendre le même cas.', e.id, both.id);
    }
  }

  checkDuplicateNames(ctx, ['actor'], 'acteurs', 'warning');
  checkDuplicateNames(ctx, ['useCase'], 'cas d\'utilisation', 'warning');
}
