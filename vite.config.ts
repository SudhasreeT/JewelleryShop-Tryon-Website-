import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { uploadStoragePlugin } from './vite.uploads.mjs';

// `npm run dev:phone` uses --mode https so phones on the LAN get a secure
// context (required for camera access on anything other than localhost).
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), uploadStoragePlugin(), ...(mode === 'https' ? [basicSsl()] : [])],
  optimizeDeps: {
    exclude: ['@imgly/background-removal', 'onnxruntime-web'],
  },
}));
