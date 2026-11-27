import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import CashierPage from './pages/CashierPage';
import CheckoutPage from './pages/CheckoutPage';
import LoginPage from './pages/LoginPage';
import ProductManagementPage from './pages/ProductManagementPage';
import OrderHistoryPage from './pages/OrderHistoryPage';
import PaymentSettingsPage from './pages/PaymentSettingsPage';

function FullScreenLoader() {
  return (
    <div className="min-h-[100dvh] w-full bg-[#FFF8F1] dark:bg-[#120A06] flex items-center justify-center p-4">
      <div className="flex items-center gap-3 text-sm font-bold text-[#3E2314] dark:text-[#FFF8F1]">
        <span className="w-5 h-5 border-2 border-[#3E2314] dark:border-[#F5B700] border-t-transparent rounded-full animate-spin" />
        <span>Memeriksa sesi...</span>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading && !isAuthenticated) {
    return <FullScreenLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading && !isAuthenticated) {
    return <FullScreenLoader />;
  }

  if (isAuthenticated) {
    return <Navigate to="/pos" replace />;
  }

  return children;
}

export default function App() {
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('theme');
      const root = document.documentElement;
      if (savedTheme === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    } catch {
      // Abaikan jika akses storage dibatasi
    }
  }, []);

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/pos"
            element={
              <ProtectedRoute>
                <CashierPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pos/checkout"
            element={
              <ProtectedRoute>
                <CheckoutPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pos/orders"
            element={
              <ProtectedRoute>
                <OrderHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/products"
            element={
              <ProtectedRoute>
                <ProductManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/payment-settings"
            element={
              <ProtectedRoute>
                <PaymentSettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}