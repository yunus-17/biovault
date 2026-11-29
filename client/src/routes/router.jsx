import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import AboutPage from '../pages/AboutPage.jsx';
import HomePage from '../pages/HomePage.jsx';
import NotFound from '../pages/NotFound.jsx';
import OrderPage from '../pages/OrderPage.jsx';
import ContactPage from '../pages/ContactPage.jsx';
import OrderReceiptPage from '../pages/OrderReceiptPage.jsx';
import ServicesPage from '../pages/ServicesPage.jsx';
import GalleryPage from '../pages/GalleryPage.jsx';
import AdminLoginPage from '../pages/admin/AdminLoginPage.jsx';
import AdminDashboardPage from '../pages/admin/AdminDashboardPage.jsx';
import AdminBookingsPage from '../pages/admin/AdminBookingsPage.jsx';
import AdminEnquiriesPage from '../pages/admin/AdminEnquiriesPage.jsx';
import AdminServicesPage from '../pages/admin/AdminServicesPage.jsx';
import AdminCustomersPage from '../pages/admin/AdminCustomersPage.jsx';
import AdminGalleryPage from '../pages/admin/AdminGalleryPage.jsx';
import AdminSettingsPage from '../pages/admin/AdminSettingsPage.jsx';
import AdminAuditLogsPage from '../pages/admin/AdminAuditLogsPage.jsx';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import RequireAdmin from '../components/admin/RequireAdmin.jsx';
import { AdminAuthProvider } from '../context/AdminAuthContext.jsx';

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
        element: <AdminLoginPage />,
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
                element: <AdminDashboardPage />,
              },
              {
                path: 'bookings',
                element: <AdminBookingsPage />,
              },
              {
                path: 'enquiries',
                element: <AdminEnquiriesPage />,
              },
              {
                path: 'services',
                element: <AdminServicesPage />,
              },
              {
                path: 'customers',
                element: <AdminCustomersPage />,
              },
              {
                path: 'gallery',
                element: <AdminGalleryPage />,
              },
              {
                path: 'audit-logs',
                element: <AdminAuditLogsPage />,
              },
              {
                path: 'settings',
                element: <AdminSettingsPage />,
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
        element: <AboutPage />,
      },
      {
        path: 'services',
        element: <ServicesPage />,
      },
      {
        path: 'gallery',
        element: <GalleryPage />,
      },
      {
        path: 'contact',
        element: <ContactPage />,
      },
      {
        path: 'order',
        element: <OrderPage />,
      },
      {
        path: 'order/receipt/:bookingId',
        element: <OrderReceiptPage />,
      },
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
]);
