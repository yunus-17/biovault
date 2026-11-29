import { createContext, useContext, useEffect, useState } from 'react';
import { adminLogin, adminLogout, getAdminSession } from '../services/adminAuthApi';
import { setCsrfToken } from '../services/apiClient';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const checkAuth = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getAdminSession();
      if (data?.authenticated && data?.admin) {
        setAdmin(data.admin);
        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
      } else {
        setAdmin(null);
        setCsrfToken(null);
      }
    } catch {
      setAdmin(null);
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  const login = async (username, password) => {
    setError(null);
    const data = await adminLogin(username, password);
    if (data?.admin) {
      setAdmin(data.admin);
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
    }
    return data;
  };

  const logout = async () => {
    try {
      await adminLogout();
    } finally {
      setAdmin(null);
      setCsrfToken(null);
    }
  };

  const value = {
    admin,
    loading,
    error,
    setError,
    login,
    logout,
    checkAuth,
    isAuthenticated: Boolean(admin),
  };

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  }
  return context;
}
