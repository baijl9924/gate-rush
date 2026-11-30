import { FireAiRequest, handleFireAiRequest } from '../server/fireAiCore';

type NodeEnv = {
  DASHSCOPE_API_KEY?: string;
  DASHSCOPE_MODEL?: string;
  DASHSCOPE_BASE_URL?: string;
};

interface MinimalReq extends AsyncIterable<Uint8Array | string> {
  method?: string;
  body?: unknown;
}

interface MinimalRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

type RuntimeEnvArg = NodeEnv | { env?: NodeEnv } | undefined;

function extractArgEnv(arg: RuntimeEnvArg): NodeEnv | undefined {
  if (!arg || typeof arg !== 'object') return undefined;
  if ('env' in arg && arg.env && typeof arg.env === 'object') return arg.env;
  return arg as NodeEnv;
}

function readEnvVar(name: keyof NodeEnv, argEnv?: NodeEnv): string | undefined {
  const g = globalThis as unknown as {
    process?: { env?: NodeEnv };
    Deno?: { env?: { get?: (key: string) => string | undefined } };
  };
  return argEnv?.[name] || g.process?.env?.[name] || g.Deno?.env?.get?.(name) || undefined;
}

function getEnv(argEnv?: NodeEnv) {
  return {
    apiKey: readEnvVar('DASHSCOPE_API_KEY', argEnv),
    model: readEnvVar('DASHSCOPE_MODEL', argEnv) || 'qwen-flash',
    baseUrl: readEnvVar('DASHSCOPE_BASE_URL', argEnv) || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  };
}

function buildErrorBody(msg: string, argEnv?: NodeEnv) {
  if (msg !== 'MISSING_API_KEY') return { error: msg };
  const g = globalThis as unknown as { process?: unknown; Deno?: unknown };
  return {
    error: msg,
    hint: 'Configure DASHSCOPE_API_KEY in site Secrets / environment variables and redeploy.',
    runtime: {
      hasProcess: typeof g.process !== 'undefined',
      hasDeno: typeof g.Deno !== 'undefined',
      hasArgEnv: Boolean(argEnv),
    },
  };
}

/** Web Standard Fetch handler (Qoder Sites / Deno / Cloudflare / Edge Fetch runtime) */
export async function POST(request: Request, envOrCtx?: RuntimeEnvArg): Promise<Response> {
  const argEnv = extractArgEnv(envOrCtx);
  try {
    const body = (await request.json()) as FireAiRequest;
    const result = await handleFireAiRequest(body, getEnv(argEnv));
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI_ERROR';
    const status = msg === 'EMPTY_MESSAGE' ? 400 : msg === 'MISSING_API_KEY' ? 503 : 502;
    return new Response(JSON.stringify(buildErrorBody(msg, argEnv)), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

/** Node.js (req, res) handler compatibility (Qoder Sites Node Server Functions / Vercel-style) */
export default async function handler(req: MinimalReq, res: MinimalRes): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }));
    return;
  }

  try {
    let payload = req.body as FireAiRequest | undefined;
    if (!payload || typeof payload !== 'object') {
      const decoder = new TextDecoder();
      let raw = '';
      for await (const chunk of req) {
        raw += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
        if (raw.length > 32 * 1024) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: 'PAYLOAD_TOO_LARGE' }));
          return;
        }
      }
      raw += decoder.decode();
      payload = JSON.parse(raw) as FireAiRequest;
    }

    const result = await handleFireAiRequest(payload, getEnv());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(result));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI_ERROR';
    res.statusCode = msg === 'EMPTY_MESSAGE' ? 400 : msg === 'MISSING_API_KEY' ? 503 : 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(buildErrorBody(msg)));
  }
}
