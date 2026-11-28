import 'dotenv/config';

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const rawClientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

const configuredOrigins = rawClientOrigin
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

if (configuredOrigins.length === 0) {
  throw new Error('CLIENT_ORIGIN must contain at least one valid absolute URL.');
}

for (const originUrl of configuredOrigins) {
  try {
    new URL(originUrl);
  } catch {
    throw new Error(`CLIENT_ORIGIN contains an invalid absolute URL: ${originUrl}`);
  }
}

const devDefaultOrigins =
  nodeEnv !== 'production'
    ? ['http://localhost:5173', 'http://127.0.0.1:5173']
    : [];

const allowedOrigins = Object.freeze(
  Array.from(new Set([...configuredOrigins, ...devDefaultOrigins])),
);

const rawWhatsapp = (process.env.BIOVAULT_WHATSAPP_NUMBER ?? '').trim();
const validWhatsapp = /^\d{8,15}$/.test(rawWhatsapp) ? rawWhatsapp : '';

export const env = Object.freeze({
  nodeEnv,
  port,
  clientOrigin: configuredOrigins[0],
  allowedOrigins,
  mongodbUri: process.env.MONGODB_URI?.trim() || '',
  resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
  emailFrom: process.env.EMAIL_FROM?.trim() || '',
  emailReplyTo: process.env.EMAIL_REPLY_TO?.trim() || '',
  bookingNotificationEmail: process.env.BOOKING_NOTIFICATION_EMAIL?.trim() || '',
  whatsappNumber: validWhatsapp,
});
