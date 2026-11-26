import 'dotenv/config';

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

try {
  new URL(clientOrigin);
} catch {
  throw new Error('CLIENT_ORIGIN must be a valid absolute URL.');
}

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port,
  clientOrigin,
  mongodbUri: process.env.MONGODB_URI?.trim() || '',
});
