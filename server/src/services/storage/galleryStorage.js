import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { env } from '../../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_GALLERY_UPLOADS_DIR = path.resolve(__dirname, '../../../uploads/gallery');

let cachedSupabaseClient = null;

function getSupabaseClient() {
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

/**
 * Upload validated image buffer to configured gallery storage provider ('supabase' or 'local').
 */
export async function uploadGalleryBuffer({ buffer, filename, mimeType }) {
  if (env.galleryStorageProvider === 'supabase') {
    const supabase = getSupabaseClient();
    const bucket = env.supabaseGalleryBucket || 'biovault-gallery';
    const storageKey = `gallery/${filename}`;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(storageKey, buffer, {
        contentType: mimeType,
        upsert: false,
        cacheControl: '3600',
      });

    if (uploadError) {
      const err = new Error(`Supabase storage upload failed: ${uploadError.message}`);
      err.code = 'SUPABASE_UPLOAD_ERROR';
      throw err;
    }

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(storageKey);
    if (!publicData?.publicUrl) {
      // Attempt cleanup if public URL resolution unexpectedly fails
      await removeGalleryObject({ storageProvider: 'supabase', storageKey });
      throw new Error('Failed to resolve public URL from Supabase Storage.');
    }

    return {
      imageUrl: publicData.publicUrl,
      storageProvider: 'supabase',
      storageKey,
    };
  }

  // Local filesystem fallback (for local development without cloud storage)
  if (!fs.existsSync(LOCAL_GALLERY_UPLOADS_DIR)) {
    fs.mkdirSync(LOCAL_GALLERY_UPLOADS_DIR, { recursive: true });
  }

  const filePath = path.join(LOCAL_GALLERY_UPLOADS_DIR, filename);
  await fs.promises.writeFile(filePath, buffer);

  return {
    imageUrl: `/uploads/gallery/${filename}`,
    storageProvider: 'local',
    storageKey: filename,
  };
}

/**
 * Safely remove a stored gallery image object during rollback or post-update replacement cleanup.
 * Never throws so callers can run best-effort cleanup cleanly.
 */
export async function removeGalleryObject({ storageProvider, storageKey }) {
  if (!storageKey || typeof storageKey !== 'string') return false;

  try {
    if (storageProvider === 'supabase') {
      const supabase = getSupabaseClient();
      const bucket = env.supabaseGalleryBucket || 'biovault-gallery';
      const { error } = await supabase.storage.from(bucket).remove([storageKey]);
      if (error) {
        console.error('[galleryStorage] Failed to clean up Supabase object:', error.message);
        return false;
      }
      return true;
    }

    if (storageProvider === 'local') {
      // Prevent path traversal
      const safeName = path.basename(storageKey);
      const filePath = path.join(LOCAL_GALLERY_UPLOADS_DIR, safeName);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        return true;
      }
    }
  } catch (cleanupErr) {
    console.error('[galleryStorage] Storage cleanup error:', cleanupErr?.message || cleanupErr);
  }

  return false;
}
