import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // custom domain on github pages, so keep '/'
  base: '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        home: page('./index.html'),
        minecraft: page('./minecraft/index.html'),
        giveaways: page('./giveaways/index.html'),
        events: page('./events/index.html'),
        nun: page('./nun/index.html'),
        santa: page('./santa/index.html'),
        apply: page('./apply/index.html'),
        appeals: page('./appeals/index.html'),
        rules: page('./rules/index.html'),
        team: page('./team/index.html'),
      },
    },
  },
});
