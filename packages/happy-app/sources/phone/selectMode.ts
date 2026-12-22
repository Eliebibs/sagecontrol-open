export interface SelectState {
    active: boolean;
    selected: string[];
}

export type SelectAction =
    | { type: 'enter'; seed?: string }
    | { type: 'exit' }
    | { type: 'toggle'; id: string }
    | { type: 'selectAll'; ids: string[] }
    | { type: 'clear' }
    | { type: 'prune'; ids: string[] };

export const initialSelectState: SelectState = { active: false, selected: [] };

export function selectReducer(state: SelectState, action: SelectAction): SelectState {
    switch (action.type) {
        case 'enter':
            return { active: true, selected: action.seed ? [action.seed] : [] };
        case 'exit':
            return state.active || state.selected.length ? initialSelectState : state;
        case 'toggle': {
            if (!state.active) return state;
            const has = state.selected.includes(action.id);
            return { active: true, selected: has ? state.selected.filter((id) => id !== action.id) : [...state.selected, action.id] };
        }
        case 'selectAll':
            return state.active ? { active: true, selected: [...new Set(action.ids)] } : state;
        case 'clear':
            return state.selected.length ? { ...state, selected: [] } : state;
        case 'prune': {
            const live = new Set(action.ids);
            const kept = state.selected.filter((id) => live.has(id));
            return kept.length === state.selected.length ? state : { ...state, selected: kept };
        }
    }
}

export function allSelected(state: SelectState, ids: string[]): boolean {
    return ids.length > 0 && ids.every((id) => state.selected.includes(id));
}
