import 'dotenv/config';

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const rawClientOriginInput = (process.env.CLIENT_ORIGIN ?? '').trim();
if (nodeEnv === 'production' && !rawClientOriginInput) {
  throw new Error('CLIENT_ORIGIN environment variable is required in production.');
}
const rawClientOrigin = rawClientOriginInput || 'http://localhost:5173';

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

const rawReceiptSecret = (process.env.RECEIPT_DERIVATION_SECRET ?? '').trim();
if (nodeEnv === 'production' && !rawReceiptSecret) {
  throw new Error('RECEIPT_DERIVATION_SECRET environment variable is required in production.');
}
const receiptDerivationSecret = rawReceiptSecret || 'biovault_dev_receipt_derivation_secret_32chars_min';
const receiptDerivationKeyVersion = (process.env.RECEIPT_DERIVATION_KEY_VERSION ?? 'v1').trim() || 'v1';
const receiptDerivationSecretPrevious = (process.env.RECEIPT_DERIVATION_SECRET_PREVIOUS ?? '').trim();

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

const rawMongodbUri = (process.env.MONGODB_URI ?? '').trim();
if (nodeEnv === 'production' && !rawMongodbUri) {
  throw new Error('MONGODB_URI environment variable is required in production.');
}

const rawGalleryStorageProvider = (
  process.env.GALLERY_STORAGE_PROVIDER ?? (nodeEnv === 'production' ? 'supabase' : 'local')
)
  .trim()
  .toLowerCase();
const galleryStorageProvider = ['supabase', 'local'].includes(rawGalleryStorageProvider)
  ? rawGalleryStorageProvider
  : nodeEnv === 'production'
    ? 'supabase'
    : 'local';

const rawServiceStorageProvider = (process.env.SERVICE_STORAGE_PROVIDER ?? '').trim().toLowerCase();
const serviceStorageProvider = ['supabase', 'local'].includes(rawServiceStorageProvider)
  ? rawServiceStorageProvider
  : galleryStorageProvider;

const rawSupabaseUrl = (process.env.SUPABASE_URL ?? '').trim().replace(/^SUPABASE_URL=/i, '').trim();
const rawSupabaseSecretKey = (
  process.env.SUPABASE_SECRET_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  ''
).trim();

if (
  nodeEnv === 'production' &&
  (galleryStorageProvider === 'supabase' || serviceStorageProvider === 'supabase') &&
  (!rawSupabaseUrl || !rawSupabaseSecretKey)
) {
  throw new Error(
    'SUPABASE_URL and SUPABASE_SECRET_KEY are required in production when Supabase media storage is active.',
  );
}

const rawEmailProvider = (process.env.EMAIL_PROVIDER ?? '').trim().toLowerCase();
const emailProvider = ['apps_script', 'gas', 'google_apps_script', 'gmail', 'resend', 'smtp'].includes(rawEmailProvider)
  ? (['apps_script', 'gas', 'google_apps_script'].includes(rawEmailProvider) ? 'apps_script' : (rawEmailProvider === 'smtp' ? 'gmail' : rawEmailProvider))
  : rawEmailProvider;

const emailUser = (process.env.EMAIL_USER ?? '').trim();
const emailAppPassword = (process.env.EMAIL_APP_PASSWORD ?? '').trim();
const appsScriptUrl = (process.env.APPS_SCRIPT_URL ?? '').trim();
const appsScriptApiToken = (process.env.APPS_SCRIPT_API_TOKEN ?? '').trim();

const rawQuotaDelayMs = Number.parseInt(process.env.OUTBOX_QUOTA_RETRY_DELAY_MS ?? '', 10);
const outboxQuotaRetryDelayMs =
  Number.isInteger(rawQuotaDelayMs) && rawQuotaDelayMs >= 60000
    ? rawQuotaDelayMs
    : 6 * 60 * 60 * 1000; // Default 6 hours deferral on consumer Gmail daily quota exhaustion

export const env = Object.freeze({
  nodeEnv,
  port,
  clientOrigin: configuredOrigins[0],
  allowedOrigins,
  mongodbUri: rawMongodbUri,
  emailProvider,
  emailUser,
  emailAppPassword,
  appsScriptUrl,
  appsScriptApiToken,
  resendApiKey: (process.env.RESEND_API_KEY ?? process.env['RESEND_API_KEY '] ?? '').trim(),
  emailFrom: process.env.EMAIL_FROM?.trim() || '',
  emailReplyTo: process.env.EMAIL_REPLY_TO?.trim() || '',
  bookingNotificationEmail: process.env.BOOKING_NOTIFICATION_EMAIL?.trim() || '',
  whatsappNumber: validWhatsapp,
  outboxQuotaRetryDelayMs,
  sessionSecret,
  receiptDerivationSecret,
  receiptDerivationKeyVersion,
  receiptDerivationSecretPrevious,
  cookieSameSite,
  cookieSecure,
  trustProxy,
  galleryStorageProvider,
  serviceStorageProvider,
  supabaseUrl: rawSupabaseUrl,
  supabaseSecretKey: rawSupabaseSecretKey,
  supabaseGalleryBucket: (process.env.SUPABASE_GALLERY_BUCKET ?? 'biovault-gallery').trim(),
});
