import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import AdminUser from '../models/AdminUser.js';

/**
 * Prompts for sensitive input without echoing characters to stdout.
 * Guarantees password is not displayed on screen, logged, or recorded in shell history.
 */
function promptHidden(promptText) {
  return new Promise((resolve) => {
    process.stdout.write(promptText);
    let buffer = '';

    const wasRaw = process.stdin.isRaw;
    if (process.stdin.setRawMode) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\n' || char === '\r' || char === '\u0004') {
          cleanup();
          process.stdout.write('\n');
          resolve(buffer);
          return;
        }
        if (char === '\u0003') {
          cleanup();
          process.stdout.write('\n[ABORTED] Operation cancelled by user.\n');
          process.exit(1);
        }
        if (char === '\b' || char === '\x7f') {
          if (buffer.length > 0) {
            buffer = buffer.slice(0, -1);
          }
        } else if (char.charCodeAt(0) >= 32) {
          buffer += char;
        }
      }
    };

    function cleanup() {
      process.stdin.removeListener('data', onData);
      if (process.stdin.setRawMode) {
        process.stdin.setRawMode(wasRaw || false);
      }
      process.stdin.pause();
    }

    process.stdin.on('data', onData);
  });
}

async function promptCredentials() {
  const rl = readline.createInterface({ input, output });

  try {
    const usernameInput = await rl.question('Admin username (default: admin): ');
    const username = (usernameInput.trim() || 'admin').toLowerCase();

    // Close readline before switching to raw-mode for hidden password entry
    rl.close();

    const password = await promptHidden('Admin password (hidden, min 8 characters): ');
    if (!password || password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }

    const confirmPassword = await promptHidden('Confirm password (hidden): ');
    if (password !== confirmPassword) {
      throw new Error('Passwords do not match.');
    }

    // Reopen readline for non-sensitive role selection
    const rlRole = readline.createInterface({ input, output });
    try {
      const roleInput = await rlRole.question('Role [superadmin / admin] (default: superadmin): ');
      const role = roleInput.trim().toLowerCase() === 'admin' ? 'admin' : 'superadmin';
      return { username, password, role };
    } finally {
      rlRole.close();
    }
  } catch (err) {
    if (rl) rl.close();
    throw err;
  }
}

async function run() {
  console.log('====================================================');
  console.log('       BIOVAULT Admin Provisioning (Interactive)    ');
  console.log('====================================================');

  // Enforce security rule: CLI argument provisioning is completely disabled
  if (process.argv.slice(2).length > 0) {
    console.error('[SECURITY ERROR] Passing credentials via command-line arguments is disabled.');
    console.error('To prevent credential leakage in shell history and logs, please run interactively:');
    console.error('  npm run seed:admin');
    process.exit(1);
  }

  let creds;
  try {
    creds = await promptCredentials();
  } catch (error) {
    console.error(`[ERROR] ${error.message}`);
    process.exit(1);
  }

  const { username, password, role } = creds;

  if (!username || username.length < 3) {
    console.error('[ERROR] Username must be at least 3 characters.');
    process.exit(1);
  }

  const connected = await connectDatabase();
  if (!connected) {
    console.error('[ERROR] Failed to connect to database.');
    process.exit(1);
  }

  try {
    const passwordHash = await AdminUser.hashPassword(password);

    const existing = await AdminUser.findOne({ username });
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.role = role;
      existing.isActive = true;
      await existing.save();
      console.log(`[SUCCESS] Admin user "${username}" was updated with a new password and role "${role}".`);
    } else {
      const newAdmin = new AdminUser({
        username,
        passwordHash,
        role,
        isActive: true,
      });
      await newAdmin.save();
      console.log(`[SUCCESS] Admin user "${username}" created successfully with role "${role}".`);
    }
  } catch (error) {
    console.error('[ERROR] Failed to provision admin user:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

run();
