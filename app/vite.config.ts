import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from any folder (Cloudflare Pages, GitHub Pages or a preview).
export default defineConfig({ plugins: [react()], base: './' });
