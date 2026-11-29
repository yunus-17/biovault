import { useEffect, useState } from 'react';
import {
  fetchAdminSettings,
  revokeOtherSessions,
  updateAdminPassword,
} from '../../services/adminSettingsApi';

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState({ type: '', text: '' });

  // Session revocation state
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [sessionMessage, setSessionMessage] = useState({ type: '', text: '' });

  const loadSettings = async () => {
    try {
      setLoading(true);
      setLoadError('');
      const data = await fetchAdminSettings();
      setSettings(data);
    } catch (err) {
      setLoadError(err?.response?.data?.error?.message || 'Failed to load admin settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordMessage({ type: '', text: '' });

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'All password fields are required.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMessage({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordMessage({ type: 'error', text: 'New password must differ from current password.' });
      return;
    }

    try {
      setSavingPassword(true);
      const res = await updateAdminPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage({
        type: 'success',
        text: `${res.message || 'Password updated.'}${
          res.revokedOtherSessions > 0
            ? ` (${res.revokedOtherSessions} other session(s) signed out.)`
            : ''
        }`,
      });
      await loadSettings();
    } catch (err) {
      setPasswordMessage({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeOthers = async () => {
    setSessionMessage({ type: '', text: '' });
    try {
      setRevokingSessions(true);
      const res = await revokeOtherSessions();
      setSessionMessage({
        type: 'success',
        text: res.message || 'Other sessions signed out.',
      });
      await loadSettings();
    } catch (err) {
      setSessionMessage({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to revoke other sessions.',
      });
    } finally {
      setRevokingSessions(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 pt-2">
        <div className="h-8 w-56 bg-[#1a0f26] rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-[#120B18] border border-[#352440] rounded-xl animate-pulse" />
          <div className="h-64 bg-[#120B18] border border-[#352440] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  const profile = settings?.profile || {};
  const session = settings?.session || {};
  const system = settings?.system || {};

  return (
    <div className="space-y-6 pt-2 max-w-6xl">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl text-[#F5F2F8] tracking-wide">
          Admin Settings &amp; Security
        </h1>
        <p className="text-sm text-[#AE9ABB] mt-1">
          Manage your administrator credentials, active sessions, and security configuration.
        </p>
      </div>

      {loadError && (
        <div className="p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm">
          {loadError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Account Profile Card */}
        <section className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#352440]/70 pb-3">
            <div>
              <h2 className="font-serif text-lg text-[#F5F2F8]">Administrator Profile</h2>
              <p className="text-xs text-[#AE9ABB]">Read-only account identity &amp; activity</p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-[#768340]/20 text-[#b4c468] border border-[#768340]/40">
              {profile.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Username</dt>
              <dd className="mt-1 font-medium text-[#F5F2F8]">{profile.username || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Role</dt>
              <dd className="mt-1 font-medium text-[#F5F2F8] uppercase">{profile.role || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Last Sign In</dt>
              <dd className="mt-1 text-[#F5F2F8]">{formatDateTime(profile.lastLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Last Login IP</dt>
              <dd className="mt-1 font-mono text-xs text-[#F5F2F8]">{profile.lastLoginIp || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Account Created</dt>
              <dd className="mt-1 text-[#F5F2F8]">{formatDateTime(profile.createdAt)}</dd>
            </div>
          </dl>
        </section>

        {/* Active Sessions & Security Card */}
        <section className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-[#352440]/70 pb-3">
              <h2 className="font-serif text-lg text-[#F5F2F8]">Session Management</h2>
              <p className="text-xs text-[#AE9ABB]">
                Monitor active sessions and revoke access on other devices.
              </p>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">
                  Active Sessions
                </dt>
                <dd className="mt-1 text-2xl font-serif text-[#F5F2F8]">
                  {session.activeSessionCount ?? 1}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">
                  Other Sessions
                </dt>
                <dd className="mt-1 text-2xl font-serif text-[#F5F2F8]">
                  {session.otherSessionCount ?? 0}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">
                  Current Session Expires
                </dt>
                <dd className="mt-1 text-[#F5F2F8]">{formatDateTime(session.expiresAt)}</dd>
              </div>
            </dl>

            {sessionMessage.text && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  sessionMessage.type === 'success'
                    ? 'border-[#768340]/50 bg-[#768340]/15 text-[#d4e09b]'
                    : 'border-red-500/40 bg-red-500/10 text-red-200'
                }`}
              >
                {sessionMessage.text}
              </div>
            )}
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleRevokeOthers}
              disabled={revokingSessions}
              className="w-full sm:w-auto px-4 py-2.5 rounded-lg border border-[#5A3798] bg-[#5A3798]/25 hover:bg-[#5A3798]/45 text-sm font-medium text-[#F5F2F8] transition-colors disabled:opacity-50"
            >
              {revokingSessions ? 'Signing Out Other Sessions...' : 'Sign Out Other Sessions'}
            </button>
          </div>
        </section>

        {/* Change Password Card */}
        <section className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-6 space-y-5">
          <div className="border-b border-[#352440]/70 pb-3">
            <h2 className="font-serif text-lg text-[#F5F2F8]">Change Password</h2>
            <p className="text-xs text-[#AE9ABB]">
              Requires your current password. Automatically signs out other active sessions.
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="currentPassword"
                className="block text-xs font-medium uppercase tracking-wider text-[#AE9ABB] mb-1.5"
              >
                Current Password
              </label>
              <input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
                placeholder="Enter current password"
              />
            </div>

            <div>
              <label
                htmlFor="newPassword"
                className="block text-xs font-medium uppercase tracking-wider text-[#AE9ABB] mb-1.5"
              >
                New Password (min. 8 characters)
              </label>
              <input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
                placeholder="Enter new password"
              />
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-xs font-medium uppercase tracking-wider text-[#AE9ABB] mb-1.5"
              >
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
                placeholder="Re-enter new password"
              />
            </div>

            {passwordMessage.text && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  passwordMessage.type === 'success'
                    ? 'border-[#768340]/50 bg-[#768340]/15 text-[#d4e09b]'
                    : 'border-red-500/40 bg-red-500/10 text-red-200'
                }`}
              >
                {passwordMessage.text}
              </div>
            )}

            <button
              type="submit"
              disabled={savingPassword}
              className="px-5 py-2.5 rounded-lg bg-[#5A3798] hover:bg-[#6b44b0] text-sm font-medium text-[#F5F2F8] transition-colors disabled:opacity-50"
            >
              {savingPassword ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        </section>

        {/* Safe System Status Card */}
        <section className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-6 space-y-5">
          <div className="border-b border-[#352440]/70 pb-3">
            <h2 className="font-serif text-lg text-[#F5F2F8]">System Configuration</h2>
            <p className="text-xs text-[#AE9ABB]">
              Read-only runtime status (secrets and credentials are never exposed).
            </p>
          </div>

          <dl className="space-y-4 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-[#352440]/40">
              <dt className="text-[#AE9ABB]">Runtime Environment</dt>
              <dd className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-[#1f132b] text-[#F5F2F8]">
                {system.environment || 'development'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#352440]/40">
              <dt className="text-[#AE9ABB]">Gallery Storage Provider</dt>
              <dd className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-[#1f132b] text-[#F5F2F8]">
                {system.galleryStorageProvider || 'local'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#AE9ABB]">Audit Log Retention Policy</dt>
              <dd className="text-xs font-medium text-[#b4c468]">
                Retain &ge; 1 Year (No Auto-Delete TTL)
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
