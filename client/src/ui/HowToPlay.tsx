import { useEffect, useRef } from 'react';
import { ROUND_MS } from '@yjgh/shared';
import { t } from '../i18n/t';
import { KitArt } from './KitArt';
import { KeyLegend } from './KeyLegend';

// "How to play": both roles side by side (Guest left, Auntie right) and the three round rules.
// Local only: opening it changes nothing on the server (Ready stays as it is).
export function HowToPlay({ onClose }: { onClose: () => void }) {
    // Focus "Got it" for the keyboard, without scrolling a tall panel (phones) to its bottom.
    const closeBtn = useRef<HTMLButtonElement>(null);
    useEffect(() => { closeBtn.current?.focus({ preventScroll: true }); }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="panel how-to" role="dialog" aria-modal="true" aria-labelledby="how-title" onClick={(e) => e.stopPropagation()}>
                <h1 id="how-title">{t('how.title')}</h1>
                <div className="how-roles">
                    <section className="how-role guest">
                        <KitArt name="guest" className="how-art" />
                        <h2>{t('how.guest')}</h2>
                        <p className="how-goal">{t('how.guestGoal')}</p>
                        <KeyLegend role="guest" />
                        {/* FR-38: Guests read about the watermelon here only (their role card stays short). */}
                        <p className="how-note"><KitArt name="watermelon" className="how-note-icon" /> {t('how.guestWatermelon')}</p>
                        <p className="warn-strip">{t('role.warnEyes')}</p>
                    </section>
                    <section className="how-role host">
                        <KitArt name="auntie" className="how-art" />
                        <h2>{t('how.host')}</h2>
                        <p className="how-goal">{t('how.hostGoal')}</p>
                        <KeyLegend role="host" />
                    </section>
                </div>
                <ul className="how-rules">
                    <li>{t('how.ruleTime', { min: Math.round(ROUND_MS / 60_000) })}</li>
                    <li>{t('how.ruleGuests')}</li>
                    <li>{t('how.ruleHost')}</li>
                </ul>
                <button ref={closeBtn} className="button primary" onClick={onClose}>{t('how.close')}</button>
            </div>
        </div>
    );
}
