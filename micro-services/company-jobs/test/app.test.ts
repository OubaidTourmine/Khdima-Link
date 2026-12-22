import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';
import { mapJobNotificationSummary } from '../src/modules/jobs/job-service.js';

const internalToken = randomUUID();
const previousInternalToken = process.env.COMPANY_JOBS_INTERNAL_TOKEN;
process.env.COMPANY_JOBS_INTERNAL_TOKEN = internalToken;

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

test('health works without a database or identity service', async () => {
  await withApp(async (url) => {
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', service: 'company-jobs' });
  });
});

test('notification summary requires the internal bearer token before validating the job ID', async () => {
  await withApp(async (url) => {
    for (const authorization of [undefined, `Bearer ${randomUUID()}`]) {
      const response = await fetch(`${url}/internal/jobs/1/notification-summary`, {
        headers: authorization ? { Authorization: authorization } : undefined,
      });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: 'Unauthorized' });
    }
  });
});

test('notification summary rejects malformed and out-of-range IDs', async () => {
  await withApp(async (url) => {
    for (const jobId of ['abc', '0', '2147483648']) {
      const response = await fetch(`${url}/internal/jobs/${jobId}/notification-summary`, {
        headers: { Authorization: `Bearer ${internalToken}` },
      });
      assert.equal(response.status, 400, jobId);
      assert.deepEqual(await response.json(), { error: 'Invalid job ID' });
    }
  });
});

test('notification summary mapping deduplicates and sorts member user IDs', () => {
  assert.deepEqual(mapJobNotificationSummary({
    id: 7,
    title: 'Backend Engineer',
    company: {
      name: 'Example Company',
      members: [
        { identityUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
        { identityUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
        { identityUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
      ],
    },
  }), {
    jobId: 7,
    title: 'Backend Engineer',
    companyName: 'Example Company',
    recruiterUserIds: [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    ],
  });
});

after(() => {
  if (previousInternalToken === undefined) delete process.env.COMPANY_JOBS_INTERNAL_TOKEN;
  else process.env.COMPANY_JOBS_INTERNAL_TOKEN = previousInternalToken;
});

test('removed scaffold assets return 404', async () => {
  await withApp(async (url) => {
    for (const path of ['/', '/index.html', '/style.css', '/api/company-jobs/status']) {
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

test('company creation requires authentication at the documented route', async () => {
  await withApp(async (url) => {
    for (const [path, status] of [['/companies', 404], ['/api/company-jobs/companies', 401]] as const) {
      const response = await fetch(`${url}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Example', userId: 'someone', role: 'OWNER' }),
      });
      assert.equal(response.status, status);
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
