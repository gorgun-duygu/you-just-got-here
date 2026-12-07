import { useCallback, useEffect, useState } from 'react';
import {
    S2C,
    type ErrorMsg,
    type GuestEscapedMsg,
    type JoinResult,
    type RoomState,
    type RoundStartMsg,
} from '@yjgh/shared';
import { socket } from '../net/socket';
import { setMe } from '../net/session';

export interface RoomView {
    /** My player id in the room, or null before create/join. */
    me: string | null;
    room: RoomState | null;
    /** Latest round:start (role card info), or null before the first round. */
    round: RoundStartMsg | null;
    /** Last error from the server (create/join ack or an `error` event). */
    error: ErrorMsg | null;
    connected: boolean;
    /** I escaped this round (FR-07): show the banner and keep watching. */
    escapedMe: boolean;
}

/** Holds the room state the server broadcasts. The server is the only source of truth. */
export function useRoom() {
    const [view, setView] = useState<RoomView>({
        me: null,
        room: null,
        round: null,
        error: null,
        connected: socket.connected,
        escapedMe: false,
    });

    useEffect(() => {
        const onState = (room: RoomState) => setView((v) => ({ ...v, room, error: null }));
        const onRoundStart = (round: RoundStartMsg) => setView((v) => ({ ...v, round, escapedMe: false }));
        const onEscaped = (msg: GuestEscapedMsg) =>
            setView((v) => (msg.guestId === v.me ? { ...v, escapedMe: true } : v));
        const onError = (error: ErrorMsg) => setView((v) => ({ ...v, error }));
        const onConnect = () => setView((v) => ({ ...v, connected: true }));
        // Day 1 has no reconnect (FR-17 is Day 3): a dropped socket means we left the room.
        const onDisconnect = () =>
            setView((v) => ({ ...v, connected: false, me: null, room: null, round: null, escapedMe: false }));

        socket.on(S2C.RoomState, onState);
        socket.on(S2C.RoundStart, onRoundStart);
        socket.on(S2C.GuestEscaped, onEscaped);
        socket.on(S2C.Error, onError);
        socket.on('connect', onConnect);
        socket.on('disconnect', onDisconnect);
        return () => {
            socket.off(S2C.RoomState, onState);
            socket.off(S2C.RoundStart, onRoundStart);
            socket.off(S2C.GuestEscaped, onEscaped);
            socket.off(S2C.Error, onError);
            socket.off('connect', onConnect);
            socket.off('disconnect', onDisconnect);
        };
    }, []);

    /** Applies a create/join answer. */
    const applyJoin = useCallback((res: JoinResult) => {
        if (res.ok) setMe(res.playerId);
        setView((v) =>
            res.ok
                ? { ...v, me: res.playerId, room: res.state, round: null, error: null, escapedMe: false }
                : { ...v, error: res.error },
        );
    }, []);

    return { ...view, applyJoin };
}
