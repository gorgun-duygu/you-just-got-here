import { useState } from 'react';
import { inviteUrl } from '../net/invite';
import { isTouchMode } from './touchMode';
import { t } from '../i18n/t';

/** Copying the room code and sharing the invite link (the lobby panel and the phone's code chip share it). */
export interface Invite {
    copied: boolean;
    linkCopied: boolean;
    /** Shown only if the clipboard is blocked: the link in a field, selected, to copy by hand. */
    linkShown: boolean;
    copyCode: () => Promise<void>;
    shareLink: () => Promise<void>;
}

export function useInvite(code: string): Invite {
    const [copied, setCopied] = useState(false);
    const [linkCopied, setLinkCopied] = useState(false);
    const [linkShown, setLinkShown] = useState(false);

    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard can be blocked (e.g. insecure context); the code is still on screen.
        }
    };

    // Phones: the system share menu (WhatsApp, Messages…). Desktop: copy the full link.
    const shareLink = async () => {
        const url = inviteUrl(code);
        if (isTouchMode() && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: t('share.title'), text: t('share.text', { code }), url });
                return;
            } catch (e) {
                if ((e as Error)?.name === 'AbortError') return; // the player closed the menu
                // share failed for another reason: fall back to copying
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        } catch {
            setLinkShown(true);
        }
    };

    return { copied, linkCopied, linkShown, copyCode, shareLink };
}
