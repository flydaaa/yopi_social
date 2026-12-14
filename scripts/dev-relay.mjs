#!/usr/bin/env node
/**
 * local relay for the two forms.
 *
 * it accepts a POST with json, prints the payload to this terminal, and answers
 * with cors headers so the dev server on 127.0.0.1 can post to it. nothing is
 * sent to discord and the live worker is never touched.
 *
 * usage:
 *   npm run forms:relay
 *   then put this line in .env.local and restart `npm run dev`:
 *   VITE_FORMS_ENDPOINT=http://127.0.0.1:8787
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.FORMS_RELAY_PORT || 8787);
const MAX_BODY = 64 * 1024;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'only POST is accepted' }));
    return;
  }

  const chunks = [];
  let size = 0;

  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) {
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      res.writeHead(400, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'body is not json' }));
      return;
    }

    const type = typeof payload?.type === 'string' ? payload.type : 'unknown';
    console.log(`\n--- ${new Date().toISOString()} · ${type} ---`);
    console.log(JSON.stringify(payload, null, 2));

    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`forms relay listening on http://127.0.0.1:${PORT}`);
  console.log(`set VITE_FORMS_ENDPOINT=http://127.0.0.1:${PORT} in .env.local`);
});
