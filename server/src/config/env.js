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

const rawSessionSecret = (process.env.SESSION_SECRET ?? '').trim();
if (nodeEnv === 'production' && !rawSessionSecret) {
  throw new Error('SESSION_SECRET environment variable is required in production.');
}
const sessionSecret = rawSessionSecret || 'biovault_dev_default_session_secret_32chars_long';

// Cookie SameSite and Secure configuration based on deployment topology
// - 'none': Required when frontend and backend are on different domains in production (cross-site)
// - 'lax': Recommended when frontend and backend are on same site or during local dev
// - 'strict': Suitable when frontend and backend are on identical domain without third-party embeds
const rawSameSite = (process.env.COOKIE_SAME_SITE ?? '').trim().toLowerCase();
const cookieSameSite = ['none', 'lax', 'strict'].includes(rawSameSite)
  ? rawSameSite
  : nodeEnv === 'production'
    ? 'none' // Default to 'none' in production to support decoupled frontend/backend hosting
    : 'lax';

// Browsers strictly reject SameSite=None unless Secure=true
const cookieSecure = cookieSameSite === 'none' || nodeEnv === 'production' || process.env.COOKIE_SECURE === 'true';

const trustProxy = nodeEnv === 'production' || process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1';

const rawGalleryStorageProvider = (process.env.GALLERY_STORAGE_PROVIDER ?? 'local').trim().toLowerCase();
const galleryStorageProvider = ['supabase', 'local'].includes(rawGalleryStorageProvider)
  ? rawGalleryStorageProvider
  : 'local';

const rawSupabaseUrl = (process.env.SUPABASE_URL ?? '').trim().replace(/^SUPABASE_URL=/i, '').trim();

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
  sessionSecret,
  cookieSameSite,
  cookieSecure,
  trustProxy,
  galleryStorageProvider,
  supabaseUrl: rawSupabaseUrl,
  supabaseSecretKey: (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
  supabaseGalleryBucket: (process.env.SUPABASE_GALLERY_BUCKET ?? 'biovault-gallery').trim(),
});
