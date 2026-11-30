import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { FireAiRequest, handleFireAiRequest } from './server/fireAiCore';

function fireAiMiddlewarePlugin(env: Record<string, string>): Plugin {
  const attach = (middlewares: {
    use: (path: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use('/api/fire-ai', (req, res, next) => {
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }
      if (req.method !== 'POST') {
        next();
        return;
      }

      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size <= 32 * 1024) chunks.push(chunk);
      });
      req.on('end', () => {
        void (async () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as FireAiRequest;
            const result = await handleFireAiRequest(parsed, {
              apiKey: env.DASHSCOPE_API_KEY || process.env.DASHSCOPE_API_KEY,
              model: env.DASHSCOPE_MODEL || process.env.DASHSCOPE_MODEL || 'qwen-flash',
              baseUrl:
                env.DASHSCOPE_BASE_URL ||
                process.env.DASHSCOPE_BASE_URL ||
                'https://dashscope.aliyuncs.com/compatible-mode/v1',
            });
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result));
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'AI_ERROR';
            res.statusCode = msg === 'EMPTY_MESSAGE' ? 400 : msg === 'MISSING_API_KEY' ? 503 : 502;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: msg }));
          }
        })();
      });
    });
  };

  return {
    name: 'fire-ai-local-middleware',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), fireAiMiddlewarePlugin(env)],
    base: './',
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
