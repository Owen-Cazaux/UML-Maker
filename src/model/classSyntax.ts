/**
 * Analyse de la syntaxe UML des membres de classe :
 *   attribut  : [visibilité] [/] nom [: Type] [[multiplicité]] [= défaut] [{modificateurs}]
 *   opération : [visibilité] nom([param, …]) [: TypeRetour] [{modificateurs}]
 *   paramètre : [in|out|inout] nom [: Type] [[multiplicité]] [= défaut]
 */

export type Visibility = '+' | '-' | '#' | '~';

export interface ParsedMember {
  ok: boolean;
  error?: string;
  visibility?: Visibility;
  name?: string;
  type?: string;
  isStatic: boolean;
  isAbstract: boolean;
}

const IDENT = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;

function stripModifiers(src: string): { body: string; modifiers: string[]; error?: string } {
  const modifiers: string[] = [];
  let body = src.trim();
  const m = body.match(/\{([^{}]*)\}\s*$/);
  if (m) {
    modifiers.push(...m[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
    body = body.slice(0, m.index).trim();
  }
  if (/[{}]/.test(body)) return { body, modifiers, error: 'accolades mal placées : les modificateurs {…} se mettent en fin de ligne' };
  return { body, modifiers };
}

function takeVisibility(body: string): { visibility?: Visibility; rest: string } {
  const c = body[0];
  if (c === '+' || c === '-' || c === '#' || c === '~') return { visibility: c, rest: body.slice(1).trim() };
  return { rest: body };
}

/** Multiplicité UML : 1, *, 0..1, 1..*, 2..5, ou liste "1, 3..4". */
export function isValidMultiplicity(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return value.split(',').every((part) => {
    const p = part.trim();
    if (p === '*') return true;
    if (/^\d+$/.test(p)) return true;
    const range = p.match(/^(\d+)\s*\.\.\s*(\d+|\*)$/);
    if (!range) return false;
    if (range[2] === '*') return true;
    return Number(range[1]) <= Number(range[2]) && Number(range[2]) > 0;
  });
}

/** Borne supérieure d'une multiplicité (Infinity pour *), ou null si invalide. */
export function multiplicityUpper(text: string): number | null {
  if (!isValidMultiplicity(text)) return null;
  let max = 0;
  for (const part of text.split(',')) {
    const p = part.trim();
    if (p === '*') return Infinity;
    const range = p.match(/^(\d+)\s*\.\.\s*(\d+|\*)$/);
    if (range) {
      if (range[2] === '*') return Infinity;
      max = Math.max(max, Number(range[2]));
    } else {
      max = Math.max(max, Number(p));
    }
  }
  return max;
}

function checkTypeAndRest(rest: string, what: string): { type?: string; error?: string } {
  // rest commence après le nom
  let r = rest.trim();
  let type: string | undefined;
  if (!r) return {};
  if (r.startsWith(':')) {
    r = r.slice(1).trim();
    const m = r.match(/^([^[=]+)(.*)$/);
    if (!m || !m[1].trim()) return { error: `type manquant après « : » (${what})` };
    type = m[1].trim();
    r = m[2].trim();
  }
  if (r.startsWith('[')) {
    const end = r.indexOf(']');
    if (end < 0) return { error: 'crochet de multiplicité non fermé' };
    const mult = r.slice(1, end);
    if (!isValidMultiplicity(mult)) return { error: `multiplicité « ${mult} » invalide (ex. 1, 0..1, *, 1..*)` };
    r = r.slice(end + 1).trim();
  }
  if (r.startsWith('=')) {
    if (!r.slice(1).trim()) return { error: 'valeur par défaut manquante après « = »' };
    return { type };
  }
  if (r) return { error: `texte inattendu « ${r} » (syntaxe attendue : nom : Type)` };
  return { type };
}

export function parseAttribute(line: string): ParsedMember {
  const base: ParsedMember = { ok: false, isStatic: false, isAbstract: false };
  const { body, modifiers, error } = stripModifiers(line);
  base.isStatic = modifiers.includes('static');
  if (error) return { ...base, error };
  const { visibility, rest } = takeVisibility(body);
  base.visibility = visibility;
  let r = rest.startsWith('/') ? rest.slice(1).trim() : rest;
  const nameMatch = r.match(/^([^\s:[=]+)/);
  if (!nameMatch) return { ...base, error: 'nom d\'attribut manquant' };
  const name = nameMatch[1];
  if (!IDENT.test(name)) {
    if (/[()]/.test(r)) return { ...base, error: 'contient des parenthèses : c\'est une opération, placez-la dans le compartiment des opérations' };
    return { ...base, error: `nom « ${name} » invalide` };
  }
  r = r.slice(name.length).trim();
  if (r && !/^[:[=]/.test(r)) {
    return { ...base, name, error: `syntaxe « Type nom » non UML : écrivez « nom : Type »` };
  }
  const t = checkTypeAndRest(r, 'attribut');
  if (t.error) return { ...base, name, error: t.error };
  return { ...base, ok: true, name, type: t.type };
}

function parseParameter(param: string): string | undefined {
  let p = param.trim();
  if (!p) return 'paramètre vide';
  p = p.replace(/^(in|out|inout)\s+/, '');
  const nameMatch = p.match(/^([^\s:[=]+)/);
  if (!nameMatch || !IDENT.test(nameMatch[1])) return `paramètre « ${param.trim()} » invalide`;
  const rest = p.slice(nameMatch[1].length).trim();
  if (rest && !/^[:[=]/.test(rest)) return `paramètre « ${param.trim()} » : la syntaxe UML est « nom : Type »`;
  return checkTypeAndRest(rest, 'paramètre').error;
}

export function parseOperation(line: string): ParsedMember {
  const base: ParsedMember = { ok: false, isStatic: false, isAbstract: false };
  const { body, modifiers, error } = stripModifiers(line);
  base.isStatic = modifiers.includes('static');
  base.isAbstract = modifiers.includes('abstract');
  if (error) return { ...base, error };
  const { visibility, rest } = takeVisibility(body);
  base.visibility = visibility;
  const open = rest.indexOf('(');
  const close = rest.lastIndexOf(')');
  if (open < 0 || close < 0 || close < open) return { ...base, error: 'parenthèses manquantes : une opération s\'écrit nom(paramètres) : Type' };
  const name = rest.slice(0, open).trim();
  if (!name) return { ...base, error: 'nom d\'opération manquant' };
  if (!IDENT.test(name)) {
    if (/\s/.test(name)) return { ...base, error: `« ${name} » : le type de retour se place après les parenthèses (nom() : Type)` };
    return { ...base, error: `nom « ${name} » invalide` };
  }
  const params = rest.slice(open + 1, close).trim();
  if (params) {
    for (const p of params.split(',')) {
      const err = parseParameter(p);
      if (err) return { ...base, name, error: err };
    }
  }
  const after = rest.slice(close + 1).trim();
  let type: string | undefined;
  if (after) {
    if (!after.startsWith(':')) return { ...base, name, error: `texte inattendu « ${after} » après les parenthèses` };
    type = after.slice(1).trim();
    if (!type) return { ...base, name, error: 'type de retour manquant après « : »' };
  }
  return { ...base, ok: true, name, type };
}
