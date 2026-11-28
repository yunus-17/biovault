import { createBrowserRouter } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import AboutPage from '../pages/AboutPage.jsx';
import HomePage from '../pages/HomePage.jsx';
import NotFound from '../pages/NotFound.jsx';
import OrderPage from '../pages/OrderPage.jsx';
import OrderReceiptPage from '../pages/OrderReceiptPage.jsx';
import ServicesPage from '../pages/ServicesPage.jsx';

export const router = createBrowserRouter([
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
