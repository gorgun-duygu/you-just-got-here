import { useEffect, useRef, type PointerEvent } from 'react';
import type { RoomState } from '@yjgh/shared';
import { spectate, useSpectate } from '../net/spectate';
import { t } from '../i18n/t';
import { useLatestSnapshot } from './Hud';

// FR-30: a Guest who escaped on a phone watches the others. The camera follows one player still in
// the house ("Watching <name>", ‹ › to switch); a finger drag looks around freely, and ‹ › goes
// back to following. When the watched player escapes or leaves, the next one is picked.
// Phones only (the follow camera); on a computer the whole house is on screen anyway.

interface Props {
    room: RoomState;
    me: string;
    hostId: string;
}

export function SpectateBar({ room, me, hostId }: Props) {
    const snap = useLatestSnapshot();
    const { targetId, free } = useSpectate();
    // Players still in the house (they have an avatar), in join order.
    const inHouse = new Set((snap?.avatars ?? []).map((a) => a.id));
    const order = room.players.map((p) => p.id).filter((id) => id !== me && inHouse.has(id));
    const orderKey = order.join(',');
    const lastOrder = useRef<string[]>([]);

    // Pick someone to watch: at first a Guest (the Host if no Guest is left); when the watched player
    // escapes or leaves, the one after them.
    useEffect(() => {
        const ids = orderKey ? orderKey.split(',') : [];
        if (ids.length > 0 && (targetId === null || !ids.includes(targetId))) {
            let next: string | undefined;
            if (targetId !== null) {
                const prev = lastOrder.current;
                const from = prev.indexOf(targetId);
                for (let k = 1; k <= prev.length && !next; k++) {
                    const id = prev[(from + k) % prev.length];
                    if (id && ids.includes(id)) next = id;
                }
            }
            next ??= ids.find((id) => id !== hostId) ?? ids[0];
            spectate.follow(next ?? null);
        }
        lastOrder.current = ids;
    }, [orderKey, targetId, hostId]);

    useEffect(() => () => spectate.reset(), []);

    const step = (d: number) => {
        if (order.length === 0) return;
        const i = targetId ? order.indexOf(targetId) : -1;
        spectate.follow(order[(i + d + order.length) % order.length] ?? null);
    };

    // Free look: drag anywhere on the map.
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
    const onDown = (e: PointerEvent<HTMLDivElement>) => {
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (dx === 0 && dy === 0) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        spectate.pan(dx, dy);
    };
    const onUp = (e: PointerEvent<HTMLDivElement>) => {
        if (drag.current?.id === e.pointerId) drag.current = null;
    };

    const name = room.players.find((p) => p.id === targetId)?.nickname ?? '';
    const label = free ? t('watch.free') : name ? t('watch.watching', { name }) : '';
    return (
        <>
            <div
                className="spectate-drag"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                aria-hidden
            />
            {order.length > 0 && (
                <div className="spectate-bar" data-cam-avoid="bottom">
                    <button className="spectate-step" onClick={() => step(-1)} aria-label={t('watch.prev')}>‹</button>
                    <span className="spectate-name" aria-live="polite">{label}</span>
                    <button className="spectate-step" onClick={() => step(1)} aria-label={t('watch.next')}>›</button>
                </div>
            )}
        </>
    );
}
