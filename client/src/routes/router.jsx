import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import HomePage from '../pages/HomePage.jsx';
import NotFound from '../pages/NotFound.jsx';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import RequireAdmin from '../components/admin/RequireAdmin.jsx';
import { AdminAuthProvider } from '../context/AdminAuthContext.jsx';

const AboutPage = lazy(() => import('../pages/AboutPage.jsx'));
const ServicesPage = lazy(() => import('../pages/ServicesPage.jsx'));
const GalleryPage = lazy(() => import('../pages/GalleryPage.jsx'));
const ContactPage = lazy(() => import('../pages/ContactPage.jsx'));
const OrderPage = lazy(() => import('../pages/OrderPage.jsx'));
const OrderReceiptPage = lazy(() => import('../pages/OrderReceiptPage.jsx'));

const AdminLoginPage = lazy(() => import('../pages/admin/AdminLoginPage.jsx'));
const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage.jsx'));
const AdminBookingsPage = lazy(() => import('../pages/admin/AdminBookingsPage.jsx'));
const AdminEnquiriesPage = lazy(() => import('../pages/admin/AdminEnquiriesPage.jsx'));
const AdminServicesPage = lazy(() => import('../pages/admin/AdminServicesPage.jsx'));
const AdminCustomersPage = lazy(() => import('../pages/admin/AdminCustomersPage.jsx'));
const AdminGalleryPage = lazy(() => import('../pages/admin/AdminGalleryPage.jsx'));
const AdminAuditLogsPage = lazy(() => import('../pages/admin/AdminAuditLogsPage.jsx'));
const AdminSettingsPage = lazy(() => import('../pages/admin/AdminSettingsPage.jsx'));

function RouteLoadingFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center bg-[#060409] text-[#AE9ABB]">
      <div className="w-7 h-7 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function LazyPage({ children }) {
  return <Suspense fallback={<RouteLoadingFallback />}>{children}</Suspense>;
}

function AdminRoot() {
  return (
    <AdminAuthProvider>
      <Outlet />
    </AdminAuthProvider>
  );
}

export const router = createBrowserRouter([
  // Admin Portal Routes
  {
    path: '/admin',
    element: <AdminRoot />,
    errorElement: <NotFound />,
    children: [
      {
        path: 'login',
        element: (
          <LazyPage>
            <AdminLoginPage />
          </LazyPage>
        ),
      },
      {
        element: <RequireAdmin />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                index: true,
                element: <Navigate to="/admin/dashboard" replace />,
              },
              {
                path: 'dashboard',
                element: (
                  <LazyPage>
                    <AdminDashboardPage />
                  </LazyPage>
                ),
              },
              {
                path: 'bookings',
                element: (
                  <LazyPage>
                    <AdminBookingsPage />
                  </LazyPage>
                ),
              },
              {
                path: 'enquiries',
                element: (
                  <LazyPage>
                    <AdminEnquiriesPage />
                  </LazyPage>
                ),
              },
              {
                path: 'services',
                element: (
                  <LazyPage>
                    <AdminServicesPage />
                  </LazyPage>
                ),
              },
              {
                path: 'customers',
                element: (
                  <LazyPage>
                    <AdminCustomersPage />
                  </LazyPage>
                ),
              },
              {
                path: 'gallery',
                element: (
                  <LazyPage>
                    <AdminGalleryPage />
                  </LazyPage>
                ),
              },
              {
                path: 'audit-logs',
                element: (
                  <LazyPage>
                    <AdminAuditLogsPage />
                  </LazyPage>
                ),
              },
              {
                path: 'settings',
                element: (
                  <LazyPage>
                    <AdminSettingsPage />
                  </LazyPage>
                ),
              },
            ],
          },
        ],
      },
    ],
  },
  // Public Website Routes
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <NotFound />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: 'about',
        element: (
          <LazyPage>
            <AboutPage />
          </LazyPage>
        ),
      },
      {
        path: 'services',
        element: (
          <LazyPage>
            <ServicesPage />
          </LazyPage>
        ),
      },
      {
        path: 'gallery',
        element: (
          <LazyPage>
            <GalleryPage />
          </LazyPage>
        ),
      },
      {
        path: 'contact',
        element: (
          <LazyPage>
            <ContactPage />
          </LazyPage>
        ),
      },
      {
        path: 'order',
        element: (
          <LazyPage>
            <OrderPage />
          </LazyPage>
        ),
      },
      {
        path: 'order/receipt/:bookingId',
        element: (
          <LazyPage>
            <OrderReceiptPage />
          </LazyPage>
        ),
      },
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
]);
