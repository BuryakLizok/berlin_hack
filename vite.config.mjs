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
      name: 'dream-knight-api',
      async configureServer(server) {
        loadEnvironment();
        const { handleApi, attachVoiceStream } = await import('./server/index.mjs');
        if (server.httpServer) attachVoiceStream(server.httpServer);
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next();
          Promise.resolve(handleApi(req, res)).catch(next);
        });
      },
    },
  ],
});
