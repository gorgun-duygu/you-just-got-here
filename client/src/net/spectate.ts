// After escaping on a phone (FR-30 follow camera), a Guest watches the others: the camera follows
// one player still in the house, or looks around freely after a finger drag. React (the "Watching"
// bar) chooses who; the Phaser scene moves the camera and reports where it is. View only: nothing
// here goes to the server.
import { useSyncExternalStore } from 'react';
import { HOUSE_MAP } from '@yjgh/shared';

export interface SpectateState {
    /** The player the camera follows, or null before one is picked. */
    targetId: string | null;
    /** Free look: the camera centre (m) after a drag, or null while following. */
    free: { x: number; y: number } | null;
}

let state: SpectateState = { targetId: null, free: null };
const listeners = new Set<() => void>();
/** Written by the scene every frame: the camera centre (m) and CSS px per metre. */
const view = { x: HOUSE_MAP.width / 2, y: HOUSE_MAP.height / 2, cssPerM: 1 };

function set(next: SpectateState): void {
    state = next;
    for (const l of listeners) l();
}

export const spectate = {
    get: (): SpectateState => state,
    subscribe(l: () => void): () => void {
        listeners.add(l);
        return () => listeners.delete(l);
    },
    /** Follow this player (also ends free look). */
    follow(targetId: string | null): void {
        set({ targetId, free: null });
    },
    /** A finger drag of (dx, dy) CSS px: the view moves with the finger, the camera the other way. */
    pan(dx: number, dy: number): void {
        const from = state.free ?? { x: view.x, y: view.y };
        const k = view.cssPerM || 1;
        const x = Math.min(HOUSE_MAP.width, Math.max(0, from.x - dx / k));
        const y = Math.min(HOUSE_MAP.height, Math.max(0, from.y - dy / k));
        set({ ...state, free: { x, y } });
    },
    reset(): void {
        if (state.targetId !== null || state.free !== null) set({ targetId: null, free: null });
    },
    /** Scene → store, every frame (no re-render). */
    reportView(x: number, y: number, cssPerM: number): void {
        view.x = x;
        view.y = y;
        view.cssPerM = cssPerM;
    },
};

export function useSpectate(): SpectateState {
    return useSyncExternalStore(spectate.subscribe, spectate.get);
}
