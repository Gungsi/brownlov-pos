import { useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';

const ROLE_LABEL = 'Kasir';

const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    if (raw && raw !== 'undefined') {
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Gagal membaca data user dari localStorage:', err);
  }
  return null;
};

export default function PosLayout({
  title,
  breadcrumbCurrent,
  subtitle,
  onRefresh,
  backTo,
  backLabel,
  children,
}) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeUser = useMemo(() => {
    const base = auth?.user || getStoredUser();
    if (!base) {
      return { name: 'Kasir Brownlov', role: ROLE_LABEL };
    }
    return {
      ...base,
      role: ROLE_LABEL,
    };
  }, [auth?.user]);

  const clearClientSession = () => {
    const currentTheme = localStorage.getItem('theme');
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      sessionStorage.clear();
      if (currentTheme) {
        localStorage.setItem('theme', currentTheme);
      }
    } catch {
      // Abaikan jika akses storage dibatasi
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      if (typeof auth?.logout === 'function') {
        await auth.logout();
      }
    } catch (error) {
      console.error('Gagal proses logout Firebase:', error);
    } finally {
      clearClientSession();
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="flex h-[100dvh] w-full bg-[#FFF8F1] dark:bg-[#120A06] text-[#2B170C] dark:text-[#FFF8F1] overflow-hidden transition-colors duration-200">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto bg-[#FFF8F1] dark:bg-[#120A06] transition-colors duration-200">
        <Navbar
          title={title}
          breadcrumbCurrent={breadcrumbCurrent}
          subtitle={subtitle}
          badgeText={activeUser?.name || activeUser?.email || 'Kasir Brownlov'}
          badgeSubtext={ROLE_LABEL}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          onMenuClick={() => setSidebarOpen(true)}
          onRefresh={onRefresh}
          onLogout={handleLogout}
          backTo={backTo}
          backLabel={backLabel}
        />

        <main className="flex-1 min-w-0">
          {children !== undefined ? children : <Outlet />}
        </main>
      </div>
    </div>
  );
}