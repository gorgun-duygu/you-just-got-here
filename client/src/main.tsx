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

void loadKit(); // the art kit SVGs, for the role card, results and the Phaser textures
installAudio(); // FR-28: sounds start after the first click or key press
installViewportHeight(); // panels fit the visible height (phone browser bars)

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
)
