import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { LegalPageName } from '@yjgh/shared';
import { t, useLanguage } from '../i18n/t';
import { legalMarkdown } from '../legal/content';
import { CreditsBody } from './Credits';
import { Markdown } from './Markdown';
import { closeLegal, openLegal, useLegalPage } from './legalPages';

// Privacy, House rules and Credits: a readable page over any screen, with a ✕ and Esc to close.
// Only the page's own body scrolls, so it works on a phone held sideways (568×320) and upright.

const TITLE: Record<LegalPageName, string> = { privacy: 'legal.privacyTitle', rules: 'legal.rules', credits: 'credits.title' };

export function LegalPageHost() {
    const page = useLegalPage();
    const lang = useLanguage();
    const closeBtn = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!page) return;
        closeBtn.current?.focus({ preventScroll: true });
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            closeLegal();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [page]);
    if (!page) return null;
    return createPortal(
        <div className="modal-backdrop legal-backdrop" onClick={closeLegal}>
            <div className="panel legal-page" role="dialog" aria-modal="true" aria-labelledby="legal-title" onClick={(e) => e.stopPropagation()}>
                <header className="legal-head">
                    <h1 id="legal-title">{t(TITLE[page])}</h1>
                    <button ref={closeBtn} className="legal-close" aria-label={t('legal.close')} title={t('legal.close')} onClick={closeLegal}>✕</button>
                </header>
                <div className="legal-body" tabIndex={0}>
                    {page === 'credits' ? <CreditsBody /> : <Markdown text={legalMarkdown(page, lang)} skipTitle />}
                </div>
            </div>
        </div>,
        document.body,
    );
}

/** "Privacy · House rules · Credits" as small links. */
export function LegalLinks({ className = 'legal-links' }: { className?: string }) {
    return (
        <nav className={className}>
            <button className="link-btn" onClick={() => openLegal('privacy')}>{t('legal.privacy')}</button>
            <span aria-hidden>·</span>
            <button className="link-btn" onClick={() => openLegal('rules')}>{t('legal.rules')}</button>
            <span aria-hidden>·</span>
            <button className="link-btn" onClick={() => openLegal('credits')}>{t('credits.title')}</button>
        </nav>
    );
}
