import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // also listen on the Wi-Fi network, so a phone on the same Wi-Fi can open the app while developing
    host: true,
    // calls to /api, uploaded files and the live socket go to the Express server while developing
    proxy: { '/api': 'http://localhost:5000', '/uploads': 'http://localhost:5000', '/socket.io': { target: 'http://localhost:5000', ws: true } },
  },
});
