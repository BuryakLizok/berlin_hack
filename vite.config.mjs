import { defineConfig } from 'vite';
import { loadEnvironment } from './scripts/environment.mjs';

export default defineConfig({
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/private-event-materials/**',
      ],
    },
  },
  plugins: [
    {
      name: 'imagine-it-api',
      async configureServer(server) {
        loadEnvironment();
        const { handleApi } = await import('./server/index.mjs');
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next();
          Promise.resolve(handleApi(req, res)).catch(next);
        });
      },
    },
  ],
});
