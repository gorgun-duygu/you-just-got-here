import React from 'react';
import ReactDOM from 'react-dom/client';
// FR-31 fonts, self-hosted from npm (bundled by Vite): no font CDN, nothing leaves the page.
import '@fontsource/gluten/600.css';
import '@fontsource/gluten/800.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import App from './App.tsx';
import './net/socket';  // opens the single server connection on load
import { loadKit } from './art/kit';
import { installAudio } from './audio/sfx';
import { installViewportHeight } from './ui/viewportHeight';
import { installSamsungColorScheme } from './ui/samsungDark';
import { installFrameKeys } from './net/frame';
import { pruneTokens } from './net/resume';
import { pruneKicks } from './net/kicked';

void loadKit(); // the art kit SVGs, for the role card, results and the Phaser textures
installAudio(); // FR-28: sounds start after the first click or key press
installViewportHeight(); // panels fit the visible height (phone browser bars)
installSamsungColorScheme(); // FR-37 extra: Samsung Internet's dark mode
installFrameKeys(); // inside itch.io's frame: keys reach the game and never scroll the site around it
pruneTokens(); // privacy notice: expired rejoin tokens and ended bans leave this browser at start-up
pruneKicks();

// Dev only: ?sheet=1 shows the FR-36 character sheet instead of the game (left out of production builds).
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('sheet') === '1')
{
    void import('./ui/CharacterSheet').then(({ CharacterSheet }) => {
        ReactDOM.createRoot(document.getElementById('root')!).render(<CharacterSheet />);
    });
}
else
{
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>,
    );
}
