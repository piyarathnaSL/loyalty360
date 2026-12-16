import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Libraries the app loads up front go into their own chunks, so the browser fetches them in
// parallel and keeps them cached across deploys. three.js and the 3D scenes are left alone:
// they're only reached through lazy imports, so they stay in the lazy chunks.
const GROUPS = [
  ['react', /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run)\//],
  ['charts', /node_modules\/(recharts|recharts-scale|d3-[a-z-]+|victory-vendor|internmap|decimal\.js-light|eventemitter3|lodash)\//],
  ['motion', /node_modules\/(framer-motion|motion-dom|motion-utils|gsap|lenis)\//],
  ['maps', /node_modules\/leaflet\//],
];

export default defineConfig({
  plugins: [react()],
  build: {
    // The one chunk over Vite's 500 kB default is three.js + React Three Fiber (~840 kB,
    // ~230 kB gzipped). It's only fetched lazily, for the 3D backgrounds, and three's core
    // alone is ~600 kB, so it can't usefully be split further. Anything bigger still warns.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          return GROUPS.find(([, re]) => re.test(path))?.[0];
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
