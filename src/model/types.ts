/** Types de diagrammes UML pris en charge. */
export type DiagramType = 'useCase' | 'activity' | 'sequence' | 'class' | 'deployment';

export type NodeKind =
  // commun
  | 'note'
  // cas d'utilisation
  | 'actor'
  | 'useCase'
  | 'systemBoundary'
  // activité
  | 'initial'
  | 'activityFinal'
  | 'flowFinal'
  | 'action'
  | 'decision'
  | 'merge'
  | 'fork'
  | 'join'
  | 'objectNode'
  | 'sendSignal'
  | 'acceptEvent'
  | 'partition'
  // séquence
  | 'lifeline'
  | 'actorLifeline'
  | 'fragment'
  // classe
  | 'class'
  | 'interface'
  | 'enumeration'
  | 'package'
  // déploiement
  | 'node'
  | 'device'
  | 'executionEnvironment'
  | 'artifact'
  | 'component'
  | 'deploymentSpec';

export type EdgeKind =
  | 'noteLink'
  // cas d'utilisation
  | 'association'
  | 'include'
  | 'extend'
  | 'generalization'
  // activité
  | 'controlFlow'
  | 'objectFlow'
  // séquence
  | 'syncMessage'
  | 'asyncMessage'
  | 'replyMessage'
  | 'createMessage'
  | 'destroyMessage'
  // classe
  | 'aggregation'
  | 'composition'
  | 'realization'
  | 'dependency'
  // déploiement
  | 'communicationPath'
  | 'deploy'
  | 'manifest';

export type FragmentOperator =
  | 'alt'
  | 'opt'
  | 'loop'
  | 'par'
  | 'break'
  | 'critical'
  | 'neg'
  | 'ref'
  | 'seq'
  | 'strict'
  | 'assert'
  | 'ignore'
  | 'consider';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UmlNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  /** Stéréotype libre, sans les guillemets « » (ex. "entity"). */
  stereotype?: string;
  /** Conteneur (frontière du système, partition, paquetage, nœud…). */
  parentId?: string;

  // --- Classe / interface / énumération (une ligne par membre) ---
  attributes?: string;
  operations?: string;
  literals?: string;
  isAbstract?: boolean;

  // --- Activité ---
  /** Barres de fork/join. */
  orientation?: 'horizontal' | 'vertical';

  // --- Séquence ---
  /** Type de la ligne de vie : "nom : Type". */
  typeName?: string;
  operator?: FragmentOperator;
  /** Gardes des opérandes d'un fragment combiné (une par opérande). */
  guards?: string[];
  /** Position relative (0..1) des séparateurs d'opérandes. */
  dividers?: number[];

  // --- Note ---
  text?: string;

  // --- Apparence (facultative) ---
  /** Couleur de fond (#rrggbb). */
  fill?: string;
  /** Couleur de bordure (#rrggbb). */
  stroke?: string;
}

export type Navigability = 'none' | 'target' | 'source' | 'both';

export interface UmlEdge {
  id: string;
  kind: EdgeKind;
  source: string;
  target: string;
  /** Nom (association, message) ou étiquette libre. */
  name?: string;
  /** Garde [condition] des flots d'activité. */
  guard?: string;
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  navigability?: Navigability;
  /** Ordonnée des messages (diagramme de séquence). */
  y?: number;
  /** Points de passage intermédiaires. */
  waypoints?: Point[];
}

export interface Diagram {
  id: string;
  name: string;
  type: DiagramType;
  nodes: UmlNode[];
  edges: UmlEdge[];
  createdAt: string;
  updatedAt: string;
}

export interface DiagramSummary {
  id: string;
  name: string;
  type: DiagramType;
  updatedAt: string;
}

export type Severity = 'error' | 'warning';

export interface Issue {
  /** Identifiant stable de la règle (ex. "activity.initial.outgoing"). */
  rule: string;
  severity: Severity;
  message: string;
  elementIds: string[];
}
