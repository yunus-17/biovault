import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';
import RouteSeoSync from '../../components/common/RouteSeoSync.jsx';

export default function AdminLoginPage() {
  const { isAuthenticated, login, loading: authChecking } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const redirectPath = location.state?.from?.pathname || '/admin/dashboard';

  useEffect(() => {
    if (isAuthenticated) {
      navigate(redirectPath, { replace: true });
    }
  }, [isAuthenticated, navigate, redirectPath]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!username.trim()) {
      setErrorMessage('Please enter your username.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate(redirectPath, { replace: true });
    } catch (err) {
      const serverMsg =
        err?.response?.data?.error?.message ||
        'Unable to sign in. Please verify your credentials and try again.';
      setErrorMessage(serverMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authChecking) {
    return (
      <main className="min-h-screen bg-[#060409] flex flex-col items-center justify-center text-[#F5F2F8]">
        <RouteSeoSync />
        <div className="w-10 h-10 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-sans text-xs tracking-widest uppercase text-[#AE9ABB]">Loading portal...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060409] text-[#F5F2F8] font-sans flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <RouteSeoSync />
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-[#51375b]/15 rounded-full blur-[140px] pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <Link to="/" className="inline-block group">
            <h1 className="font-serif text-3xl sm:text-4xl tracking-widest text-[#F5F2F8] group-hover:text-[#AE9ABB] transition-colors">
              BIOVAULT
            </h1>
          </Link>
          <div className="inline-block">
            <span className="text-[11px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-[#51375b]/60 text-[#AE9ABB] border border-[#AE9ABB]/30">
              Admin Portal
            </span>
          </div>
          <p className="text-xs text-[#AE9ABB]/80 pt-1">
            Restricted access. Authorized BIOVAULT personnel only.
          </p>
        </div>

        {/* Login Card */}
        <div className="mt-8 bg-[#120B18]/90 backdrop-blur-xl border border-[#352440] py-8 px-6 sm:px-10 rounded-2xl shadow-2xl space-y-6">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-950/40 border border-red-800/60 text-red-200 text-xs flex items-start gap-2.5"
            >
              <svg className="w-4 h-4 shrink-0 mt-0.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="username" className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-2">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter admin username"
                className="w-full px-4 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 text-sm focus:outline-none focus:border-[#5A3798] focus:ring-1 focus:ring-[#5A3798] transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-4 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 text-sm focus:outline-none focus:border-[#5A3798] focus:ring-1 focus:ring-[#5A3798] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3 px-4 rounded-lg bg-[#51375b] hover:bg-[#5A3798] text-[#F5F2F8] text-sm font-semibold tracking-wide transition-all shadow-lg hover:shadow-[#5A3798]/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Sign In to Dashboard</span>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-[#352440]/60 text-center">
            <Link
              to="/"
              className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors inline-flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              <span>Back to public website</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
