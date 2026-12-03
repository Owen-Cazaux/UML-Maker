import type { Diagram, Issue } from '../model/types';
import { validateActivity } from './activity';
import { validateClass } from './classDiagram';
import { validateCommon } from './common';
import { ValidationContext } from './context';
import { validateDeployment } from './deployment';
import { validateSequence } from './sequence';
import { validateUseCase } from './useCase';

const BY_TYPE: Record<Diagram['type'], (ctx: ValidationContext) => void> = {
  useCase: validateUseCase,
  activity: validateActivity,
  sequence: validateSequence,
  class: validateClass,
  deployment: validateDeployment,
};

/** Vérifie la conformité du diagramme aux règles UML. Les erreurs passent avant les avertissements. */
export function validateDiagram(diagram: Diagram): Issue[] {
  const ctx = new ValidationContext(diagram);
  validateCommon(ctx);
  BY_TYPE[diagram.type](ctx);
  return ctx.issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}

export type { Issue };
