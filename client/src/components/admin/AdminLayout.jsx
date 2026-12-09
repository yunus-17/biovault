import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';
import RouteSeoSync from '../common/RouteSeoSync.jsx';

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/admin/login', { replace: true });
    } catch (err) {
      console.error('Logout failed:', err);
    } finally {
      setLoggingOut(false);
    }
  };

  const navItems = [
    { name: 'Dashboard', path: '/admin/dashboard', active: true, stage: 'Active' },
    { name: 'Bookings', path: '/admin/bookings', active: true, stage: 'Active' },
    { name: 'Enquiries', path: '/admin/enquiries', active: true, stage: 'Active' },
    { name: 'Services', path: '/admin/services', active: true, stage: 'Active' },
    { name: 'Customers', path: '/admin/customers', active: true, stage: 'Active' },
    { name: 'Gallery', path: '/admin/gallery', active: true, stage: 'Active' },
    { name: 'Audit Logs', path: '/admin/audit-logs', active: true, stage: 'Active' },
    { name: 'Settings', path: '/admin/settings', active: true, stage: 'Active' },
  ];

  return (
    <div className="min-h-screen bg-[#060409] text-[#F5F2F8] font-sans flex flex-col">
      <RouteSeoSync />
      <a className="skip-link" href="#admin-main-content">
        Skip to admin content
      </a>
      {/* Top Bar Header */}
      <header className="h-16 border-b border-[#352440] bg-[#120B18]/90 backdrop-blur-md px-3 sm:px-8 flex items-center justify-between gap-2 sticky top-0 z-40">
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-lg text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b] transition-colors shrink-0"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="admin-navigation-drawer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>

          {/* Logo & Portal title */}
          <Link to="/admin/dashboard" className="flex items-center gap-2 sm:gap-3 group min-w-0">
            <span className="font-serif text-lg sm:text-xl tracking-wider text-[#F5F2F8] group-hover:text-[#AE9ABB] transition-colors shrink-0">
              BIOVAULT
            </span>
            <span className="text-[10px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-[#51375b] text-[#AE9ABB] tracking-wide uppercase whitespace-nowrap">
              Admin Portal
            </span>
          </Link>
        </div>

        {/* Right admin profile & logout */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="hidden sm:flex flex-col text-right">
            <span className="text-sm font-medium text-[#F5F2F8]">{admin?.username || 'Admin'}</span>
            <span className="text-xs text-[#768340] font-semibold uppercase tracking-wider">
              {admin?.role || 'superadmin'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="px-3 sm:px-3.5 py-1.5 rounded-lg border border-[#5A3798]/60 bg-[#5A3798]/20 hover:bg-[#5A3798]/40 text-[#F5F2F8] text-xs font-medium tracking-wide transition-all disabled:opacity-50 whitespace-nowrap"
          >
            {loggingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative min-w-0">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-16 z-20 bg-black/60 backdrop-blur-[1px] md:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <aside
          id="admin-navigation-drawer"
          aria-label="Admin navigation"
          className={`
            fixed inset-y-16 left-0 z-30 w-64 bg-[#0B0710] border-r border-[#352440] p-4 flex flex-col justify-between overflow-y-auto
            transform transition-transform duration-200 ease-in-out md:relative md:inset-0 md:translate-x-0 shrink-0
            ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
          `}
        >
          <div className="space-y-1.5">
            <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-[#AE9ABB]/70">
              Navigation
            </div>
            {navItems.map((item) => (
              item.active ? (
                <NavLink
                  key={item.name}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => `
                    flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors
                    ${isActive ? 'bg-[#51375b] text-[#F5F2F8] font-semibold' : 'text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1a0f26]'}
                  `}
                >
                  <span>{item.name}</span>
                  <span className="text-[10px] text-[#768340] bg-[#768340]/20 px-1.5 py-0.5 rounded">Active</span>
                </NavLink>
              ) : (
                <div
                  key={item.name}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm text-[#AE9ABB]/40 cursor-not-allowed select-none"
                  title={`${item.name} will be implemented in ${item.stage}`}
                >
                  <span>{item.name}</span>
                  <span className="text-[10px] text-[#AE9ABB]/50 bg-[#120B18] px-1.5 py-0.5 rounded border border-[#352440]/50">
                    {item.stage}
                  </span>
                </div>
              )
            ))}
          </div>

          <div className="pt-4 border-t border-[#352440]/60 px-3">
            <Link
              to="/"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] flex items-center gap-1.5 transition-colors"
            >
              <span>View Public Website</span>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </Link>
          </div>
        </aside>

        {/* Main Content Area */}
        <main id="admin-main-content" className="flex-1 min-w-0 p-4 sm:p-8 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
