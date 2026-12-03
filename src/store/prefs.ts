import { create } from 'zustand';

/** Préférences d'interface, conservées dans le navigateur. */
interface Prefs {
  dark: boolean;
  minimap: boolean;
  setDark(v: boolean): void;
  setMinimap(v: boolean): void;
}

const KEY = 'uml-maker:prefs';

function load(): Pick<Prefs, 'dark' | 'minimap'> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const systemDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
    return { dark: typeof raw.dark === 'boolean' ? raw.dark : systemDark, minimap: raw.minimap !== false };
  } catch {
    return { dark: false, minimap: true };
  }
}

function save(p: Pick<Prefs, 'dark' | 'minimap'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Stockage indisponible : la préférence vaut pour la session
  }
}

function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export const usePrefs = create<Prefs>((set, get) => {
  const initial = load();
  applyTheme(initial.dark);
  return {
    ...initial,
    setDark(dark) {
      applyTheme(dark);
      set({ dark });
      save({ dark, minimap: get().minimap });
    },
    setMinimap(minimap) {
      set({ minimap });
      save({ dark: get().dark, minimap });
    },
  };
});
