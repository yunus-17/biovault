import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { env } from '../../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_UPLOADS_ROOT = path.resolve(__dirname, '../../../uploads');
const ALLOWED_FOLDERS = new Set(['gallery', 'gallery-videos', 'services']);

let cachedSupabaseClient = null;
let mockStorageClientOverride = null;

export function setMockSupabaseClient(client) {
  mockStorageClientOverride = client || null;
}

export function getSupabaseClient() {
  if (mockStorageClientOverride) {
    return mockStorageClientOverride;
  }
  if (!env.supabaseUrl || !env.supabaseSecretKey) {
    throw new Error('Supabase Storage credentials are not configured on the server.');
  }
  if (!cachedSupabaseClient) {
    cachedSupabaseClient = createClient(env.supabaseUrl, env.supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedSupabaseClient;
}

export function resolveStorageProvider(folder = 'gallery') {
  if (folder === 'services') {
    return env.serviceStorageProvider || env.galleryStorageProvider || 'local';
  }
  return env.galleryStorageProvider || 'local';
}

function validateFolder(folder) {
  if (!ALLOWED_FOLDERS.has(folder)) {
    throw new Error(`Unsupported storage folder: ${folder}`);
  }
  return folder;
}

/**
 * Upload validated image buffer to configured persistent storage ('supabase' or 'local' fallback).
 */
export async function uploadMediaBuffer({
  folder = 'gallery',
  buffer,
  filename,
  mimeType,
  providerOverride = null,
  supabaseClient = null,
}) {
  const safeFolder = validateFolder(folder);
  const provider = providerOverride || resolveStorageProvider(safeFolder);
  const safeFilename = path.basename(String(filename || ''));

  if (!safeFilename) {
    throw new Error('Valid filename is required for media upload.');
  }

  if (provider === 'supabase') {
    const supabase = supabaseClient || getSupabaseClient();
    const bucket = env.supabaseGalleryBucket || 'biovault-gallery';
    const storageKey = `${safeFolder}/${safeFilename}`;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(storageKey, buffer, {
        contentType: mimeType,
        upsert: false,
        cacheControl: '31536000',
      });

    if (uploadError) {
      const err = new Error(`Supabase storage upload failed: ${uploadError.message}`);
      err.code = 'SUPABASE_UPLOAD_ERROR';
      throw err;
    }

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(storageKey);
    if (!publicData?.publicUrl) {
      await removeMediaObject({
        storageProvider: 'supabase',
        storageKey,
        folder: safeFolder,
        supabaseClient: supabase,
      });
      const urlErr = new Error('Failed to resolve public URL from Supabase Storage.');
      urlErr.code = 'SUPABASE_PUBLIC_URL_ERROR';
      throw urlErr;
    }

    return {
      imageUrl: publicData.publicUrl,
      storageProvider: 'supabase',
      storageKey,
    };
  }

  // Local filesystem fallback (for local development without cloud storage)
  const localDir = path.join(LOCAL_UPLOADS_ROOT, safeFolder);
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }

  const filePath = path.join(localDir, safeFilename);
  await fs.promises.writeFile(filePath, buffer);

  return {
    imageUrl: `/uploads/${safeFolder}/${safeFilename}`,
    storageProvider: 'local',
    storageKey: safeFilename,
  };
}

/**
 * Safely remove a stored media object during rollback, post-update replacement, or deletion.
 * Never throws so callers can run best-effort cleanup safely.
 */
export async function removeMediaObject({
  storageProvider,
  storageKey,
  folder = 'gallery',
  supabaseClient = null,
}) {
  if (!storageKey || typeof storageKey !== 'string') return false;

  try {
    if (storageProvider === 'supabase') {
      const supabase = supabaseClient || getSupabaseClient();
      const bucket = env.supabaseGalleryBucket || 'biovault-gallery';
      const { error } = await supabase.storage.from(bucket).remove([storageKey]);
      if (error) {
        console.error(`[mediaStorage] Failed to clean up Supabase object (${storageKey}):`, error.message);
        return false;
      }
      return true;
    }

    if (storageProvider === 'local') {
      const safeFolder = validateFolder(folder);
      const safeName = path.basename(storageKey);
      const filePath = path.join(LOCAL_UPLOADS_ROOT, safeFolder, safeName);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        return true;
      }
    }
  } catch (cleanupErr) {
    console.error('[mediaStorage] Storage cleanup error:', cleanupErr?.message || cleanupErr);
  }

  return false;
}
