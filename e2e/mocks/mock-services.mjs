import http from 'node:http';
import fs from 'node:fs';

const PORT = Number(process.env.MOCK_PORT || 11434);
const LOG_FILE = process.env.MOCK_LOG || '/tmp/dv-mock-services.log';

function logEvent(type, payload) {
  const line = JSON.stringify({ ts: new Date().toISOString(), type, payload }) + '\n';
  fs.appendFileSync(LOG_FILE, line);
}

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const rawBody = Buffer.concat(chunks).toString('utf8');
    const url = req.url || '/';

    if (req.method === 'GET' && url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'GET' && url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        object: 'list',
        data: [{ id: 'mock-legal-7b', object: 'model' }],
      }));
      return;
    }

    if (req.method === 'POST' && url.startsWith('/v1/chat/completions')) {
      logEvent('ai_chat', rawBody.slice(0, 500));
      let model = 'mock-legal-7b';
      try {
        const parsed = JSON.parse(rawBody || '{}');
        if (parsed.model) model = parsed.model;
      } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl-mock-1',
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: 'Resumen simulado E2E: Se ha analizado la documentación del expediente correctamente sin incidencias.',
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 42, completion_tokens: 21, total_tokens: 63 },
      }));
      return;
    }

    if (req.method === 'POST' && url.startsWith('/webhook')) {
      logEvent('archive_webhook', rawBody);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true, status: 'sealed' }));
      return;
    }

    if (req.method === 'GET' && url === '/logs') {
      const content = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : '';
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(content);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found', url }));
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mock AI + Webhook server listening on http://127.0.0.1:${PORT}`);
});
