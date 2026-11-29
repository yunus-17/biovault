import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';

export default function RequireAdmin() {
  const { isAuthenticated, loading } = useAdminAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060409] flex flex-col items-center justify-center text-[#F5F2F8]">
        <div className="w-10 h-10 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-sans text-sm tracking-widest uppercase text-[#AE9ABB]">Verifying session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
