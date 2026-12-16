import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app.js';

async function withApp(run: (url: string) => Promise<void>) {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}

test('health and the existing status contract work without a database or identity service', async () => {
  await withApp(async (url) => {
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', service: 'company-jobs' });
    const status = await fetch(`${url}/api/company-jobs/status`);
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), {
      service: 'company-jobs', status: 'starter-ready',
      message: 'Replace this endpoint with the first real service contract.',
    });
  });
});

test('removed scaffold assets return 404', async () => {
  await withApp(async (url) => {
    for (const path of ['/', '/index.html', '/style.css']) {
      const response = await fetch(`${url}${path}`);
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { error: 'not_found' });
    }
  });
});

test('unknown routes, source files, and secrets return JSON 404 responses', async () => {
  await withApp(async (url) => {
    for (const path of ['/missing', '/.env', '/package.json', '/src/server.ts']) {
      const response = await fetch(`${url}${path}`);
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { error: 'not_found' });
    }
  });
});

test('company creation is not implemented, even with client-supplied identity and role', async () => {
  await withApp(async (url) => {
    for (const path of ['/companies', '/api/company-jobs/companies']) {
      const response = await fetch(`${url}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Example', userId: 'someone', role: 'OWNER' }),
      });
      assert.equal(response.status, 404);
    }
  });
});

test('malformed JSON returns a sanitized JSON error', async () => {
  await withApp(async (url) => {
    const response = await fetch(`${url}/companies`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_json' });
  });
});

test('oversized JSON bodies are rejected', async () => {
  await withApp(async (url) => {
    const response = await fetch(`${url}/companies`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'x'.repeat(110_000) }),
    });
    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), { error: 'payload_too_large' });
  });
});

test('unsupported JSON charsets and content encodings return 415', async () => {
  await withApp(async (url) => {
    const headersList: Record<string, string>[] = [
      { 'Content-Type': 'application/json; charset=iso-8859-1' },
      { 'Content-Type': 'application/json', 'Content-Encoding': 'unsupported' },
    ];
    for (const headers of headersList) {
      const response = await fetch(`${url}/companies`, {
        method: 'POST', headers, body: '{}',
      });
      assert.equal(response.status, 415);
      assert.deepEqual(await response.json(), { error: 'unsupported_media_type' });
    }
  });
});
