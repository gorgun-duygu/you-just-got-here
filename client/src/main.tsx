import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './net/socket';  // opens the single server connection on load

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
)
