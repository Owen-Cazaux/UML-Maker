import { createDiagram, createEdge, createNode } from './factory';
import type { Diagram, DiagramType, EdgeKind, NodeKind, UmlEdge, UmlNode } from './types';

/** Petit assistant pour composer les exemples. */
function builder(type: DiagramType, name: string) {
  const d = createDiagram(type, name);
  return {
    d,
    n(kind: NodeKind, name: string, x: number, y: number, patch: Partial<UmlNode> = {}): UmlNode {
      const node = { ...createNode(kind, x, y, name), ...patch };
      d.nodes.push(node);
      return node;
    },
    e(kind: EdgeKind, s: UmlNode, t: UmlNode, patch: Partial<UmlEdge> = {}): UmlEdge {
      const edge = { ...createEdge(kind, s.id, t.id), ...patch };
      d.edges.push(edge);
      return edge;
    },
  };
}

function useCaseExample(): Diagram {
  const b = builder('useCase', 'Exemple — Distributeur de billets');
  const sys = b.n('systemBoundary', 'Distributeur de billets', 200, 40, { w: 440, h: 400 });
  const client = b.n('actor', 'Client', 60, 110);
  const premium = b.n('actor', 'Client premium', 60, 320);
  const banque = b.n('actor', 'Banque', 730, 150);
  const retirer = b.n('useCase', 'Retirer de l\'argent', 230, 90, { parentId: sys.id });
  const recu = b.n('useCase', 'Imprimer un reçu', 440, 90, { parentId: sys.id });
  const auth = b.n('useCase', 'S\'authentifier', 440, 230, { parentId: sys.id });
  const solde = b.n('useCase', 'Consulter le solde', 230, 330, { parentId: sys.id });
  b.e('association', client, retirer);
  b.e('association', client, solde);
  b.e('association', auth, banque);
  b.e('include', retirer, auth);
  b.e('include', solde, auth);
  b.e('extend', recu, retirer);
  b.e('generalization', premium, client);
  return b.d;
}

function activityExample(): Diagram {
  const b = builder('activity', 'Exemple — Traiter une commande');
  const pc = b.n('partition', 'Client', 40, 20, { w: 260, h: 680 });
  const pb = b.n('partition', 'Boutique', 300, 20, { w: 420, h: 680 });
  const init = b.n('initial', '', 157, 70, { parentId: pc.id });
  const passer = b.n('action', 'Passer commande', 95, 120, { parentId: pc.id });
  const verifier = b.n('action', 'Vérifier le stock', 375, 120, { parentId: pb.id });
  const dec = b.n('decision', '', 430, 200, { parentId: pb.id });
  const annuler = b.n('action', 'Annuler la commande', 560, 195, { w: 140, parentId: pb.id });
  const fork = b.n('fork', '', 390, 280, { parentId: pb.id });
  const preparer = b.n('action', 'Préparer le colis', 315, 320, { w: 130, parentId: pb.id });
  const facturer = b.n('action', 'Facturer le client', 465, 320, { w: 130, parentId: pb.id });
  const join = b.n('join', '', 390, 410, { parentId: pb.id });
  const expedier = b.n('action', 'Expédier', 375, 450, { parentId: pb.id });
  const recevoir = b.n('action', 'Recevoir le colis', 95, 450, { parentId: pc.id });
  const merge = b.n('merge', '', 150, 550, { parentId: pc.id });
  const fin = b.n('activityFinal', '', 155, 625, { parentId: pc.id });
  b.e('controlFlow', init, passer);
  b.e('controlFlow', passer, verifier);
  b.e('controlFlow', verifier, dec);
  b.e('controlFlow', dec, fork, { guard: 'en stock' });
  b.e('controlFlow', dec, annuler, { guard: 'else' });
  b.e('controlFlow', fork, preparer);
  b.e('controlFlow', fork, facturer);
  b.e('controlFlow', preparer, join);
  b.e('controlFlow', facturer, join);
  b.e('controlFlow', join, expedier);
  b.e('controlFlow', expedier, recevoir);
  b.e('controlFlow', recevoir, merge);
  b.e('controlFlow', annuler, merge, { waypoints: [{ x: 630, y: 570 }] });
  b.e('controlFlow', merge, fin);
  return b.d;
}

function sequenceExample(): Diagram {
  const b = builder('sequence', 'Exemple — Paiement en ligne');
  const h = 460;
  const client = b.n('actorLifeline', 'Client', 40, 40, { h });
  const boutique = b.n('lifeline', '', 230, 40, { w: 130, h, typeName: 'Boutique' });
  const banque = b.n('lifeline', 'banque', 440, 40, { w: 170, h, typeName: 'ServiceBancaire' });
  const facture = b.n('lifeline', 'f', 670, 40, { w: 130, h, typeName: 'Facture' });
  b.n('fragment', '', 25, 285, { w: 810, h: 150, operator: 'alt', guards: ['résultat = accepté', 'else'], dividers: [0.55] });
  b.e('syncMessage', client, boutique, { y: 130, name: 'commander(panier)' });
  b.e('syncMessage', boutique, boutique, { y: 160, name: 'vérifierPanier()' });
  b.e('syncMessage', boutique, banque, { y: 230, name: 'payer(montant)' });
  b.e('replyMessage', banque, boutique, { y: 260, name: 'résultat' });
  b.e('createMessage', boutique, facture, { y: 320, name: 'créer()' });
  b.e('asyncMessage', boutique, facture, { y: 360, name: 'imprimer()' });
  b.e('asyncMessage', boutique, client, { y: 405, name: 'signalerRefus()' });
  b.e('replyMessage', boutique, client, { y: 465, name: 'confirmation' });
  return b.d;
}

function classExample(): Diagram {
  const b = builder('class', 'Exemple — Gestion des commandes');
  const personne = b.n('class', 'Personne', 40, 40, { w: 190, isAbstract: true, attributes: '# nom : String\n# email : String', operations: '+ contacter(message : String)' });
  const client = b.n('class', 'Client', 40, 250, { w: 190, attributes: '- numeroClient : int', operations: '+ passerCommande() : Commande' });
  const payable = b.n('interface', 'Payable', 360, 40, { w: 220, operations: '+ payer(montant : Real) : Boolean' });
  const commande = b.n('class', 'Commande', 360, 230, { w: 220, attributes: '- numero : int\n- date : Date\n- statut : StatutCommande', operations: '+ total() : Real\n+ valider()' });
  const statut = b.n('enumeration', 'StatutCommande', 700, 40, { w: 180, literals: 'EN_COURS\nVALIDEE\nEXPEDIEE' });
  const ligne = b.n('class', 'LigneCommande', 700, 250, { w: 180, attributes: '- quantite : int', operations: '+ sousTotal() : Real' });
  const produit = b.n('class', 'Produit', 700, 440, { w: 180, attributes: '- reference : String\n- prix : Real\n+ TVA : Real = 0.2 {static}' });
  b.e('generalization', client, personne);
  b.e('association', client, commande, { name: 'passe', sourceMultiplicity: '1', targetMultiplicity: '0..*' });
  b.e('realization', commande, payable);
  b.e('composition', commande, ligne, { sourceMultiplicity: '1', targetMultiplicity: '1..*', targetRole: 'lignes' });
  b.e('association', ligne, produit, { sourceMultiplicity: '*', targetMultiplicity: '1', navigability: 'target' });
  b.e('dependency', commande, statut);
  return b.d;
}

function deploymentExample(): Diagram {
  const b = builder('deployment', 'Exemple — Application web');
  const poste = b.n('device', 'Poste client', 40, 60, { w: 240, h: 180 });
  const nav = b.n('executionEnvironment', 'Navigateur web', 60, 110, { w: 190, h: 110, parentId: poste.id });
  b.n('artifact', 'app.js', 80, 160, { parentId: nav.id });
  const serveur = b.n('device', 'Serveur d\'application', 380, 40, { w: 300, h: 220 });
  const node = b.n('executionEnvironment', 'Node.js', 400, 100, { w: 250, h: 140, parentId: serveur.id });
  b.n('artifact', 'api.js', 420, 160, { parentId: node.id });
  const bd = b.n('device', 'Serveur de base de données', 780, 60, { w: 260, h: 180 });
  b.n('artifact', 'commandes.db', 810, 140, { w: 170, parentId: bd.id });
  b.e('communicationPath', poste, serveur, { name: 'HTTPS', sourceMultiplicity: '*', targetMultiplicity: '1' });
  b.e('communicationPath', serveur, bd, { name: 'TCP/IP' });
  return b.d;
}

export const EXAMPLES: Record<DiagramType, () => Diagram> = {
  useCase: useCaseExample,
  activity: activityExample,
  sequence: sequenceExample,
  class: classExample,
  deployment: deploymentExample,
};
