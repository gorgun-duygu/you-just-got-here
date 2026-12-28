import { useCallback, useEffect, useState } from 'react';
import {
    RECONNECT_GIVE_UP_MARGIN_MS,
    RECONNECT_GUEST_MS,
    S2C,
    type AfkPromptMsg,
    type ErrorMsg,
    type GuestEscapedMsg,
    type JoinResult,
    type KickedMsg,
    type RoomClosedMsg,
    type RoomIdleMsg,
    type RoomState,
    type RoundEndMsg,
    type RoundStartMsg,
} from '@yjgh/shared';
import { onOutdated, rejoinSaved, socket } from '../net/socket';
import { setMe } from '../net/session';
import { syncVoice } from '../net/voice';
import { clearResume, loadResume } from '../net/resume';
import { noteKicked, rememberKick } from '../net/kicked';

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
    /** The last round:end (FR-15 results), and when it arrived (local ms) for the 5 s minimum. */
    result: RoundEndMsg | null;
    resultAt: number;
    /** FR-17: the connection dropped while in a room (local ms); we keep the view and rejoin. */
    reconnectingSince: number | null;
    /** FR-17: the server let us go for being idle; a key press reconnects. */
    idleDropped: boolean;
    /** FR-17: "Still there?" is up until this local ms (then the server drops us), or null. */
    afkUntil: number | null;
    /** The room closes for being idle at this local ms ("Still here?"), or null. */
    idleClosesAt: number | null;
}

const LEFT = {
    me: null, room: null, round: null, escapedMe: false, result: null,
    reconnectingSince: null, idleDropped: false, afkUntil: null, idleClosesAt: null,
} as const;

/** Holds the room state the server broadcasts. The server is the only source of truth. */
export function useRoom() {
    const [view, setView] = useState<RoomView>({
        me: null,
        room: null,
        round: null,
        error: null,
        connected: socket.connected,
        escapedMe: false,
        result: null,
        resultAt: 0,
        reconnectingSince: null,
        idleDropped: false,
        afkUntil: null,
        idleClosesAt: null,
    });

    /** Applies a create/join answer. */
    const applyJoin = useCallback((res: JoinResult) => {
        if (res.ok) {
            setMe(res.playerId);
            syncVoice(res.state, res.playerId); // the room state may have come before our id (FR-16)
        }
        setView((v) =>
            res.ok
                ? { ...v, ...LEFT, me: res.playerId, room: res.state, error: null }
                : { ...v, error: res.error },
        );
    }, []);

    useEffect(() => {
        const onState = (room: RoomState) => setView((v) => ({ ...v, room, error: null }));
        const onRoundStart = (round: RoundStartMsg) => setView((v) => ({ ...v, round, escapedMe: false, result: null }));
        const onRoundEnd = (result: RoundEndMsg) => setView((v) => ({ ...v, result, resultAt: performance.now(), afkUntil: null }));
        const onEscaped = (msg: GuestEscapedMsg) =>
            setView((v) => (msg.guestId === v.me ? { ...v, escapedMe: true } : v));
        const onError = (error: ErrorMsg) => setView((v) => ({ ...v, error }));
        // Kick: the room creator removed us. Remember it in this browser (any tab, any nickname),
        // forget the place, and go back to Home with the message.
        const onKicked = (msg: KickedMsg) => {
            rememberKick(msg.code, msg.banMs);
            noteKicked(msg.code);
            clearResume();
            setMe(null);
            setView((v) => ({ ...v, ...LEFT, error: { code: 'KICKED' } }));
            socket.disconnect(); // as after Leave (voice and snapshots stop); Home reconnects when needed
        };
        // The server closed the room (nobody did anything for a long time, or an error in it).
        const onClosed = (msg: RoomClosedMsg) => {
            clearResume();
            setMe(null);
            setView((v) => ({ ...v, ...LEFT, error: { code: msg.reason === 'idle' ? 'ROOM_CLOSED_IDLE' : 'ROOM_ERROR' } }));
            socket.disconnect();
        };
        // "Still here?" in an idle room, until anyone answers (closesInMs null).
        const onIdle = (msg: RoomIdleMsg) =>
            setView((v) => ({ ...v, idleClosesAt: msg.closesInMs === null ? null : performance.now() + msg.closesInMs }));
        const onAfk = (msg: AfkPromptMsg) => setView((v) => ({ ...v, afkUntil: performance.now() + msg.dropInMs }));
        // FR-17: on every (re)connect, take back the place this tab had, if any.
        const onConnect = () => {
            setView((v) => ({ ...v, connected: true }));
            void rejoinSaved().then((res) => {
                if (!res) return;
                if (res.ok) return applyJoin(res);
                clearResume(); // the place is gone (too late, or the room closed)
                setView((v) => ({ ...v, ...LEFT, error: v.room ? res.error : null }));
            });
        };
        // FR-17: with a place to go back to, keep the view and show "Reconnecting…"; else we left.
        const onDisconnect = (reason: string) =>
            setView((v) => (v.room && loadResume()
                ? {
                    ...v,
                    connected: false,
                    reconnectingSince: performance.now(),
                    idleDropped: reason === 'io server disconnect',
                    afkUntil: null,
                }
                : { ...v, ...LEFT, connected: false }));

        socket.on(S2C.RoomState, onState);
        socket.on(S2C.RoundStart, onRoundStart);
        socket.on(S2C.RoundEnd, onRoundEnd);
        socket.on(S2C.GuestEscaped, onEscaped);
        socket.on(S2C.Error, onError);
        socket.on(S2C.AfkPrompt, onAfk);
        socket.on(S2C.Kicked, onKicked);
        socket.on(S2C.RoomClosed, onClosed);
        socket.on(S2C.RoomIdle, onIdle);
        // The server speaks another wire format (it was updated, or this page is older): ask to refresh.
        const offOutdated = onOutdated(() => {
            clearResume();
            setMe(null);
            setView((v) => ({ ...v, ...LEFT, connected: false, error: { code: 'PROTOCOL_MISMATCH' } }));
        });
        socket.on('connect', onConnect);
        if (socket.connected) onConnect();
        socket.on('disconnect', onDisconnect);
        return () => {
            socket.off(S2C.RoomState, onState);
            socket.off(S2C.RoundStart, onRoundStart);
            socket.off(S2C.RoundEnd, onRoundEnd);
            socket.off(S2C.GuestEscaped, onEscaped);
            socket.off(S2C.Error, onError);
            socket.off(S2C.AfkPrompt, onAfk);
            socket.off(S2C.Kicked, onKicked);
            socket.off(S2C.RoomClosed, onClosed);
            socket.off(S2C.RoomIdle, onIdle);
            offOutdated();
            socket.off('connect', onConnect);
            socket.off('disconnect', onDisconnect);
        };
    }, [applyJoin]);

    // FR-17: once the server has surely let our place go, stop retrying (each retry would also wake
    // a sleeping server) and go back to Home.
    useEffect(() => {
        if (view.reconnectingSince === null || view.connected) return;
        const left = view.reconnectingSince + RECONNECT_GUEST_MS + RECONNECT_GIVE_UP_MARGIN_MS - performance.now();
        const id = setTimeout(() => {
            if (socket.connected) return;
            socket.disconnect();
            clearResume();
            setMe(null);
            setView((v) => ({ ...v, ...LEFT, error: { code: 'NO_ANSWER' } }));
        }, Math.max(0, left));
        return () => clearTimeout(id);
    }, [view.reconnectingSince, view.connected]);

    /** Hide "Still there?" (the caller tells the server we're here). */
    const dismissAfk = useCallback(() => setView((v) => ({ ...v, afkUntil: null })), []);

    return { ...view, applyJoin, dismissAfk };
}
