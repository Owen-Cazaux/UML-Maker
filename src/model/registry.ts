import type { DiagramType, EdgeKind, NodeKind } from './types';

export type MarkerKind = 'none' | 'arrowOpen' | 'arrowFilled' | 'triangle' | 'diamondHollow' | 'diamondFilled';

export interface NodeKindMeta {
  label: string;
  description: string;
  w: number;
  h: number;
  defaultName: string;
  /** Peut contenir d'autres éléments (frontière, partition, paquetage, nœud…). */
  container?: boolean;
  /** Taille non redimensionnable (nœud initial, final…). */
  fixedSize?: boolean;
  /** Le nom est facultatif (nœuds de contrôle). */
  unnamed?: boolean;
  defaultStereotype?: string;
}

export interface EdgeKindMeta {
  label: string;
  description: string;
  dashed: boolean;
  start: MarkerKind;
  end: MarkerKind;
  /** Mot-clé affiché au milieu (ex. «include»). */
  keyword?: string;
  /** Types d'éléments autorisés aux extrémités (UML). */
  sources: NodeKind[] | '*';
  targets: NodeKind[] | '*';
  /** Lien autorisé d'un élément vers lui-même. */
  allowSelf?: boolean;
}

export const NODE_KINDS: Record<NodeKind, NodeKindMeta> = {
  note: { label: 'Note', description: 'Commentaire libre, sans valeur sémantique', w: 160, h: 70, defaultName: '', unnamed: true },

  actor: { label: 'Acteur', description: 'Rôle joué par un utilisateur ou un système externe', w: 60, h: 90, defaultName: 'Acteur' },
  useCase: { label: 'Cas d\'utilisation', description: 'Service rendu par le système à un acteur', w: 160, h: 70, defaultName: 'Cas d\'utilisation' },
  systemBoundary: { label: 'Système', description: 'Frontière du système (sujet)', w: 360, h: 300, defaultName: 'Système', container: true },

  initial: { label: 'Nœud initial', description: 'Début de l\'activité', w: 26, h: 26, defaultName: '', fixedSize: true, unnamed: true },
  activityFinal: { label: 'Fin d\'activité', description: 'Termine toute l\'activité', w: 30, h: 30, defaultName: '', fixedSize: true, unnamed: true },
  flowFinal: { label: 'Fin de flot', description: 'Termine un seul flot', w: 28, h: 28, defaultName: '', fixedSize: true, unnamed: true },
  action: { label: 'Action', description: 'Étape élémentaire de l\'activité', w: 150, h: 50, defaultName: 'Action' },
  decision: { label: 'Décision', description: '1 flot entrant, plusieurs sortants gardés', w: 40, h: 40, defaultName: '', unnamed: true },
  merge: { label: 'Fusion', description: 'Plusieurs flots entrants, 1 sortant', w: 40, h: 40, defaultName: '', unnamed: true },
  fork: { label: 'Bifurcation (fork)', description: 'Démarre des flots parallèles', w: 120, h: 8, defaultName: '', unnamed: true },
  join: { label: 'Jonction (join)', description: 'Synchronise des flots parallèles', w: 120, h: 8, defaultName: '', unnamed: true },
  objectNode: { label: 'Nœud d\'objet', description: 'Objet ou donnée circulant dans l\'activité', w: 130, h: 45, defaultName: 'Objet' },
  sendSignal: { label: 'Envoi de signal', description: 'Action d\'envoi d\'un signal', w: 140, h: 45, defaultName: 'Envoyer signal' },
  acceptEvent: { label: 'Réception d\'événement', description: 'Attente d\'un événement', w: 140, h: 45, defaultName: 'Événement' },
  partition: { label: 'Partition (couloir)', description: 'Regroupe les actions d\'un même acteur', w: 240, h: 420, defaultName: 'Partition', container: true },

  lifeline: { label: 'Ligne de vie', description: 'Participant à l\'interaction (objet)', w: 120, h: 400, defaultName: 'objet' },
  actorLifeline: { label: 'Acteur', description: 'Ligne de vie d\'un acteur', w: 80, h: 400, defaultName: 'Acteur' },
  fragment: { label: 'Fragment combiné', description: 'alt, opt, loop, par…', w: 300, h: 140, defaultName: '', unnamed: true },

  class: { label: 'Classe', description: 'Nom, attributs et opérations', w: 180, h: 90, defaultName: 'Classe' },
  interface: { label: 'Interface', description: 'Ensemble d\'opérations à réaliser', w: 180, h: 80, defaultName: 'Interface', defaultStereotype: 'interface' },
  enumeration: { label: 'Énumération', description: 'Liste de valeurs littérales', w: 160, h: 90, defaultName: 'Enumeration', defaultStereotype: 'enumeration' },
  package: { label: 'Paquetage', description: 'Regroupe des éléments', w: 360, h: 260, defaultName: 'paquetage', container: true },

  node: { label: 'Nœud', description: 'Ressource d\'exécution', w: 240, h: 160, defaultName: 'Nœud', container: true },
  device: { label: 'Équipement', description: 'Ressource matérielle «device»', w: 260, h: 180, defaultName: 'Serveur', container: true, defaultStereotype: 'device' },
  executionEnvironment: { label: 'Environnement d\'exécution', description: 'Logiciel hébergeant des artefacts', w: 200, h: 120, defaultName: 'Environnement', container: true, defaultStereotype: 'executionEnvironment' },
  artifact: { label: 'Artefact', description: 'Fichier déployé (jar, exe, script…)', w: 150, h: 55, defaultName: 'app.jar', defaultStereotype: 'artifact' },
  component: { label: 'Composant', description: 'Unité logicielle', w: 150, h: 60, defaultName: 'Composant' },
  deploymentSpec: { label: 'Spécification de déploiement', description: 'Paramètres de déploiement', w: 170, h: 60, defaultName: 'config.xml', defaultStereotype: 'deployment spec' },
};

const ALL_NODES = '*' as const;
const LIFELINES: NodeKind[] = ['lifeline', 'actorLifeline'];
const CLASSIFIERS: NodeKind[] = ['class', 'interface', 'enumeration'];
const DEPLOY_NODES: NodeKind[] = ['node', 'device', 'executionEnvironment'];
const ACTIVITY_NODES: NodeKind[] = [
  'initial', 'activityFinal', 'flowFinal', 'action', 'decision', 'merge', 'fork', 'join', 'objectNode', 'sendSignal', 'acceptEvent',
];

export const EDGE_KINDS: Record<EdgeKind, EdgeKindMeta> = {
  noteLink: { label: 'Lien de note', description: 'Rattache une note à un élément', dashed: true, start: 'none', end: 'none', sources: ALL_NODES, targets: ALL_NODES },

  association: {
    label: 'Association', description: 'Relation structurelle (acteur ↔ cas, classe ↔ classe)', dashed: false, start: 'none', end: 'none',
    sources: ['actor', 'useCase', ...CLASSIFIERS], targets: ['actor', 'useCase', ...CLASSIFIERS], allowSelf: true,
  },
  include: { label: 'Inclusion', description: 'Le cas de base inclut toujours le cas cible', dashed: true, start: 'none', end: 'arrowOpen', keyword: 'include', sources: ['useCase'], targets: ['useCase'] },
  extend: { label: 'Extension', description: 'Le cas source étend (optionnellement) le cas cible', dashed: true, start: 'none', end: 'arrowOpen', keyword: 'extend', sources: ['useCase'], targets: ['useCase'] },
  generalization: {
    label: 'Généralisation', description: 'Héritage : de l\'enfant vers le parent', dashed: false, start: 'none', end: 'triangle',
    sources: ['actor', 'useCase', ...CLASSIFIERS, 'node', 'device', 'executionEnvironment'],
    targets: ['actor', 'useCase', ...CLASSIFIERS, 'node', 'device', 'executionEnvironment'],
  },

  controlFlow: { label: 'Flot de contrôle', description: 'Enchaînement des nœuds, garde [condition] possible', dashed: false, start: 'none', end: 'arrowOpen', sources: ACTIVITY_NODES, targets: ACTIVITY_NODES, allowSelf: true },
  objectFlow: { label: 'Flot d\'objet', description: 'Transmet un objet ou une donnée', dashed: false, start: 'none', end: 'arrowOpen', sources: ACTIVITY_NODES, targets: ACTIVITY_NODES },

  syncMessage: { label: 'Message synchrone', description: 'Appel : l\'émetteur attend la réponse', dashed: false, start: 'none', end: 'arrowFilled', sources: LIFELINES, targets: LIFELINES, allowSelf: true },
  asyncMessage: { label: 'Message asynchrone', description: 'L\'émetteur n\'attend pas', dashed: false, start: 'none', end: 'arrowOpen', sources: LIFELINES, targets: LIFELINES, allowSelf: true },
  replyMessage: { label: 'Message de retour', description: 'Réponse à un appel synchrone', dashed: true, start: 'none', end: 'arrowOpen', sources: LIFELINES, targets: LIFELINES },
  createMessage: { label: 'Création', description: 'Crée la ligne de vie cible', dashed: true, start: 'none', end: 'arrowOpen', keyword: 'create', sources: LIFELINES, targets: ['lifeline'] },
  destroyMessage: { label: 'Destruction', description: 'Détruit la ligne de vie cible', dashed: false, start: 'none', end: 'arrowFilled', keyword: 'destroy', sources: LIFELINES, targets: LIFELINES, allowSelf: true },

  aggregation: { label: 'Agrégation', description: 'Du tout (◇) vers la partie', dashed: false, start: 'diamondHollow', end: 'none', sources: ['class'], targets: ['class', 'interface'], allowSelf: true },
  composition: { label: 'Composition', description: 'Du composite (◆) vers le composant', dashed: false, start: 'diamondFilled', end: 'none', sources: ['class'], targets: ['class'], allowSelf: true },
  realization: { label: 'Réalisation', description: 'De la classe vers l\'interface réalisée', dashed: true, start: 'none', end: 'triangle', sources: ['class', 'component'], targets: ['interface'] },
  dependency: {
    label: 'Dépendance', description: 'Du client vers le fournisseur', dashed: true, start: 'none', end: 'arrowOpen',
    sources: [...CLASSIFIERS, 'package', 'component', 'artifact', 'deploymentSpec'],
    targets: [...CLASSIFIERS, 'package', 'component', 'artifact', 'deploymentSpec'],
  },

  communicationPath: { label: 'Chemin de communication', description: 'Liaison entre nœuds (protocole)', dashed: false, start: 'none', end: 'none', sources: DEPLOY_NODES, targets: DEPLOY_NODES },
  deploy: { label: 'Déploiement', description: 'De l\'artefact vers le nœud cible', dashed: true, start: 'none', end: 'arrowOpen', keyword: 'deploy', sources: ['artifact', 'deploymentSpec'], targets: DEPLOY_NODES },
  manifest: { label: 'Manifestation', description: 'L\'artefact matérialise un composant', dashed: true, start: 'none', end: 'arrowOpen', keyword: 'manifest', sources: ['artifact'], targets: ['component'] },
};

export interface DiagramTypeMeta {
  label: string;
  description: string;
  nodes: NodeKind[];
  edges: EdgeKind[];
  /** Élément créé par double-clic sur le fond. */
  primaryNode: NodeKind;
}

export const DIAGRAM_TYPES: Record<DiagramType, DiagramTypeMeta> = {
  useCase: {
    label: 'Cas d\'utilisation',
    description: 'Acteurs, cas d\'utilisation et frontière du système',
    nodes: ['actor', 'useCase', 'systemBoundary', 'note'],
    edges: ['association', 'include', 'extend', 'generalization', 'noteLink'],
    primaryNode: 'useCase',
  },
  activity: {
    label: 'Activité',
    description: 'Actions, décisions, parallélisme et couloirs',
    nodes: ['initial', 'action', 'decision', 'merge', 'fork', 'join', 'activityFinal', 'flowFinal', 'objectNode', 'sendSignal', 'acceptEvent', 'partition', 'note'],
    edges: ['controlFlow', 'objectFlow', 'noteLink'],
    primaryNode: 'action',
  },
  sequence: {
    label: 'Séquence',
    description: 'Lignes de vie, messages et fragments combinés',
    nodes: ['lifeline', 'actorLifeline', 'fragment', 'note'],
    edges: ['syncMessage', 'asyncMessage', 'replyMessage', 'createMessage', 'destroyMessage', 'noteLink'],
    primaryNode: 'lifeline',
  },
  class: {
    label: 'Classe',
    description: 'Classes, interfaces, associations et héritage',
    nodes: ['class', 'interface', 'enumeration', 'package', 'note'],
    edges: ['association', 'aggregation', 'composition', 'generalization', 'realization', 'dependency', 'noteLink'],
    primaryNode: 'class',
  },
  deployment: {
    label: 'Déploiement',
    description: 'Nœuds, équipements, artefacts et liaisons',
    nodes: ['device', 'node', 'executionEnvironment', 'artifact', 'component', 'deploymentSpec', 'note'],
    edges: ['communicationPath', 'deploy', 'manifest', 'dependency', 'noteLink'],
    primaryNode: 'device',
  },
};

export const SEQUENCE_MESSAGE_KINDS: EdgeKind[] = ['syncMessage', 'asyncMessage', 'replyMessage', 'createMessage', 'destroyMessage'];

export function isMessage(kind: EdgeKind): boolean {
  return SEQUENCE_MESSAGE_KINDS.includes(kind);
}

export function kindAllowed(list: NodeKind[] | '*', kind: NodeKind): boolean {
  return list === '*' || list.includes(kind);
}

/** Vérifie si un lien de ce type est permis entre ces deux types d'éléments. */
export function edgeAllowed(edge: EdgeKind, source: NodeKind, target: NodeKind, sameNode: boolean): boolean {
  const meta = EDGE_KINDS[edge];
  if (sameNode && !meta.allowSelf) return false;
  if (edge === 'noteLink') return source === 'note' || target === 'note';
  if (source === 'note' || target === 'note') return false;
  if (!kindAllowed(meta.sources, source) || !kindAllowed(meta.targets, target)) return false;
  if (edge === 'association') {
    // Acteur ↔ cas d'utilisation, ou classificateur ↔ classificateur
    const uc = (k: NodeKind) => k === 'actor' || k === 'useCase';
    if (uc(source) || uc(target)) return (source === 'actor' && target === 'useCase') || (source === 'useCase' && target === 'actor');
  }
  if (edge === 'generalization') {
    // Même famille d'éléments
    const family = (k: NodeKind) => (CLASSIFIERS.includes(k) ? 'classifier' : DEPLOY_NODES.includes(k) ? 'node' : k);
    return family(source) === family(target);
  }
  return true;
}

/** Choisit automatiquement le type de lien le plus adapté. */
export function suggestEdgeKind(type: DiagramType, source: NodeKind, target: NodeKind, sameNode: boolean): EdgeKind {
  const candidates = DIAGRAM_TYPES[type].edges;
  if (source === 'note' || target === 'note') return 'noteLink';
  if (type === 'useCase' && source === 'useCase' && target === 'useCase') return 'include';
  if (type === 'class' && source === 'class' && target === 'interface') return 'realization';
  if (type === 'activity' && (source === 'objectNode' || target === 'objectNode')) return 'objectFlow';
  if (type === 'deployment' && source === 'artifact' && DEPLOY_NODES.includes(target)) return 'deploy';
  for (const kind of candidates) {
    if (edgeAllowed(kind, source, target, sameNode)) return kind;
  }
  return candidates[0];
}

export const FRAGMENT_OPERATORS: { value: string; label: string }[] = [
  { value: 'alt', label: 'alt — alternative' },
  { value: 'opt', label: 'opt — optionnel' },
  { value: 'loop', label: 'loop — boucle' },
  { value: 'par', label: 'par — parallèle' },
  { value: 'break', label: 'break — interruption' },
  { value: 'critical', label: 'critical — section critique' },
  { value: 'neg', label: 'neg — interaction invalide' },
  { value: 'ref', label: 'ref — référence' },
  { value: 'seq', label: 'seq — séquencement faible' },
  { value: 'strict', label: 'strict — séquencement strict' },
  { value: 'assert', label: 'assert — assertion' },
  { value: 'ignore', label: 'ignore' },
  { value: 'consider', label: 'consider' },
];

export const DEPLOY_NODE_KINDS = DEPLOY_NODES;
export const CLASSIFIER_KINDS = CLASSIFIERS;
