import { createServer, Server } from 'http';
import app from './index';
import { config } from './config/env';
import { resolve } from 'path';

let server: Server | undefined = undefined;

export function startServer(): Server {
  if (server) return server;
  server = createServer(app);
  server.listen(config.port, () => {
    console.log(`🚀 Server running on http://localhost:${config.port}`);
    console.log(`📦 CORS allowed from: ${config.clientUrl}`);
  });
  return server;
}

export function getServer(): Server | undefined {
  return server;
}

export function closeServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!server) { resolve(); return; }
    server.close(() => {
      console.log('Server closed.');
      server = undefined;
      resolve();
    });
  });
}

// Graceful shutdown
const shutdown = (signal: string) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  process.off('SIGTERM', shutdown);
  process.off('SIGINT', shutdown);
  if (server) {
    server.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Start server only when run directly (not when imported by tests or other modules)
const isEntry = process.argv[1] && resolve(process.argv[1]) === resolve(__filename);
if (isEntry) {
  startServer();
}
