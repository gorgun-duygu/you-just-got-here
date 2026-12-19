import { useState } from 'react';
import { t } from '../i18n/t';
import { KitArt } from './KitArt';
import { Credits } from './Credits';
import { HowToPlay } from './HowToPlay';

// FR-29: shown instead of every screen on phones and tablets (Home, a rejoined lobby, a room
// link). "Continue anyway" shows the normal game for edge cases. Touch play is FR-30.
export function PhoneNotice({ onContinue }: { onContinue: () => void }) {
    const [howTo, setHowTo] = useState(false);
    const [credits, setCredits] = useState(false);
    if (credits) return <Credits onClose={() => setCredits(false)} />;
    return (
        <div className="panel phone-notice">
            <KitArt name="auntie" className="phone-art" />
            <div className="phone-text">
                <h1>{t('app.title')}</h1>
                <p className="phone-msg">{t('home.touchOnly')}</p>
                <div className="home-links">
                    <button className="link-btn" onClick={() => setHowTo(true)}>{t('how.open')}</button>
                    <button className="link-btn" onClick={() => setCredits(true)}>{t('home.credits')}</button>
                </div>
                <button className="link-btn small" onClick={onContinue}>{t('home.continueAnyway')}</button>
            </div>
            {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </div>
    );
}
