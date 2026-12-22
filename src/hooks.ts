/**
 * Lightweight app-state selector for Gridfinity components.
 * Placeholder store until a shared state library is introduced.
 */
export interface GridfinityItem {
  id: number | string;
  name: string;
  description: string;
  category: string;
}

export interface AppState {
  gridfinity: { items: GridfinityItem[] };
}

const appState: AppState = { gridfinity: { items: [] } };

export function useAppSelector<T>(selector: (state: AppState) => T): T {
  return selector(appState);
}
