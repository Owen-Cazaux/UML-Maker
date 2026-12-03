import { DEPLOY_NODE_KINDS } from '../model/registry';
import { label, type ValidationContext } from './context';

export function validateDeployment(ctx: ValidationContext): void {
  const isNode = (k: string) => (DEPLOY_NODE_KINDS as string[]).includes(k);

  for (const n of ctx.diagram.nodes) {
    const parent = ctx.parent(n);

    if (n.kind === 'artifact' || n.kind === 'deploymentSpec') {
      const nested = ctx.ancestors(n).some((a) => isNode(a.kind));
      const deployed = ctx.out(n.id, ['deploy']).length > 0;
      if (!nested && !deployed) {
        ctx.warn('deployment.artifact.undeployed', `${label(n)} n'est déployé sur aucun nœud (placez-le dans un nœud ou ajoutez une dépendance «deploy»).`, n.id);
      }
    }

    if (n.kind === 'executionEnvironment' && !ctx.ancestors(n).some((a) => a.kind === 'node' || a.kind === 'device')) {
      ctx.warn('deployment.ee.standalone', `${label(n)} : un environnement d'exécution s'imbrique normalement dans un nœud ou un équipement.`, n.id);
    }

    if (n.kind === 'device' && parent && parent.kind === 'executionEnvironment') {
      ctx.error('deployment.device.inEE', `${label(n)} : un équipement matériel ne peut pas être contenu dans un environnement d'exécution logiciel.`, n.id);
    }
  }

  for (const e of ctx.diagram.edges) {
    const s = ctx.nodes.get(e.source);
    const t = ctx.nodes.get(e.target);
    if (!s || !t) continue;
    if (e.kind === 'communicationPath') {
      if (ctx.ancestors(s).some((a) => a.id === t.id) || ctx.ancestors(t).some((a) => a.id === s.id)) {
        ctx.warn('deployment.path.nested', `Chemin de communication entre ${label(s)} et le nœud qui le contient : inutile, l'imbrication suffit.`, e.id);
      }
    }
    if (e.kind === 'deploy' && ctx.ancestors(s).some((a) => isNode(a.kind) && a.id !== t.id)) {
      ctx.warn('deployment.deploy.conflict', `${label(s)} est à la fois imbriqué dans un nœud et déployé sur ${label(t)}.`, e.id, s.id);
    }
  }
}
