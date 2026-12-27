import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { licenses } from './licenses.mjs';

export default defineConfig({
    base: './',
    plugins: [
        react(),
        licenses(), // licenses.txt, linked from Credits
    ],
    logLevel: 'warning',
    build: {
        // No source maps: neither on Fly.io nor in the itch.io ZIP.
        sourcemap: false,
        rollupOptions: {
            output: {
                manualChunks: {
                    phaser: ['phaser']
                }
            }
        },
        minify: 'terser',
        terserOptions: {
            compress: {
                passes: 2
            },
            mangle: true,
            format: {
                comments: false
            }
        }
    }
});
