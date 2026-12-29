import express from 'express';
import { STATUS_CODES } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeHome, listSessions } from './lib/claude/index.js';
import { listSources } from './lib/sources.js';
import { layout } from './views/layout.js';
import { renderSessionIndex } from './views/session-index.js';

const here = dirname(fileURLToPath(import.meta.url));
export const app = express();

// Binding to 127.0.0.1 does not stop DNS rebinding: a foreign name can resolve to it.
const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;

export function isLocalHost(host) {
  return LOCAL_HOST.test(host ?? '');
}

// Registered before the static files, so the check covers every route.
app.use((req, res, next) => {
  if (isLocalHost(req.headers.host)) return next();
  res.status(403).type('text/plain').send('Forbidden');
});

app.use(express.static(join(here, 'public')));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, sources: listSources(), claudeHome: claudeHome() });
});

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 1000;

// Only plain digits count; a repeated parameter arrives as an array and is refused too.
function parseLimit(value) {
  if (value === undefined) return { limit: DEFAULT_LIMIT, invalidLimit: false };
  const n = typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : 0;
  const invalidLimit = n < 1 || n > MAX_LIMIT;
  return { limit: invalidLimit ? DEFAULT_LIMIT : n, invalidLimit };
}

app.get('/', (req, res) => {
  const { limit, invalidLimit } = parseLimit(req.query.limit);
  const model = { ...listSessions({ limit }), claudeHome: claudeHome(), invalidLimit };
  res.type('html').send(layout({ title: 'agent-ops', body: renderSessionIndex(model) }));
});

// Replaces Express's default handler, which prints the stack and can send it to the client.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return res.destroy();
  const status = err?.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).type('text/plain').send(status === 500 ? 'Internal error' : STATUS_CODES[status]);
}

app.use(errorHandler);

const PORT = Number(process.env.PORT || 4180);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Express 5 calls this on a failed listen too, with the error.
  app.listen(PORT, '127.0.0.1', (err) => {
    if (err) {
      console.error(`agent-ops: cannot listen on 127.0.0.1:${PORT}: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    console.log(`agent-ops on http://127.0.0.1:${PORT}  (CLAUDE_HOME=${claudeHome()})`);
  });
}
