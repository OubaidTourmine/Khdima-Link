import 'dotenv/config';
import app from './app.js';
import { startMembershipOutbox } from './modules/memberships/outbox-worker.js';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const stopOutbox = startMembershipOutbox();
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Jobs API listening on port ${port}`);
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  const outboxStopped = stopOutbox();
  server.close(async (error) => {
    await outboxStopped;
    clearTimeout(timeout);
    process.exitCode = error ? 1 : 0;
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
