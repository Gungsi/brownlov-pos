import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  ClipboardList,
  Package,
  CreditCard,
  LogOut,
  ChevronRight,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ROLE_LABEL = 'kasir';

const NAV_ITEMS = [
  {
    to: '/pos',
    label: 'Kasir POS',
    end: true,
    icon: ShoppingBag,
  },
  {
    to: '/pos/orders',
    label: 'Riwayat Pesanan',
    icon: ClipboardList,
  },
  {
    to: '/admin/products',
    label: 'Kelola Produk',
    icon: Package,
  },
  {
    to: '/admin/payment-settings',
    label: 'Setting Pembayaran',
    icon: CreditCard,
  },
];

export default function Sidebar({
  isOpen = false,
  onClose,
  onLogout,
}) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (isOpen && typeof onClose === 'function') {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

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
      if (typeof onLogout === 'function') {
        await onLogout();
        clearClientSession();
        navigate('/login', { replace: true });
        return;
      }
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

  const renderBrandPill = (isMobileDrawer = false) => (
    <div className="flex items-center justify-between gap-2.5 rounded-full bg-[#FFFDF9] dark:bg-[#23140B] border border-[#EFE2D3] dark:border-[#3E2314] px-2.5 py-2 shadow-2xs shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-full bg-[#3E2314] dark:bg-[#F5B700] text-[#F5B700] dark:text-[#2B170C] font-extrabold text-sm flex items-center justify-center shrink-0">
          B
        </div>
        <div className="min-w-0 leading-tight">
          <p className="text-xs sm:text-sm font-extrabold tracking-tight truncate text-[#2B170C] dark:text-[#FFF8F1]">
            Brownlov POS
          </p>
          <p className="text-[10px] font-extrabold uppercase tracking-wider truncate text-[#9C6400] dark:text-[#F5B700]">
            ROLE: {ROLE_LABEL.toUpperCase()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDesktopExpanded((prev) => !prev)}
            title={desktopExpanded ? 'Ringkas navigasi' : 'Tampilkan navigasi'}
            aria-label={
              desktopExpanded ? 'Ringkas navigasi' : 'Tampilkan navigasi'
            }
            className="w-8 h-8 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#EAD8C5] border border-[#EAD9C6] dark:border-[#4A2B18] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] flex items-center justify-center transition cursor-pointer"
          >
            <ChevronRight
              size={15}
              className={`transition-transform duration-200 ${
                desktopExpanded ? 'rotate-90' : ''
              }`}
            />
          </button>
        )}

        {isMobileDrawer && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup sidebar"
            className="lg:hidden w-8 h-8 rounded-full bg-[#FFF2E2] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#EAD8C5] border border-[#EAD9C6] dark:border-[#4A2B18] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] flex items-center justify-center transition cursor-pointer"
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  );

  const renderContent = (isMobileDrawer = false) => {
    const showNav = isMobileDrawer || desktopExpanded;

    return (
      <div className="flex flex-col h-full justify-between px-4 py-5 select-none">
        <div className="space-y-4 min-h-0 flex-1 flex flex-col">
          {renderBrandPill(isMobileDrawer)}

          {showNav && (
            <nav className="flex-1 space-y-2 overflow-y-auto no-scrollbar pr-0.5 pt-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `flex items-center gap-3.5 rounded-full px-4 py-3 text-xs sm:text-sm transition-all duration-150 ${
                        isActive
                          ? 'bg-[#3E2314] text-[#FFF8F1] dark:bg-[#F5B700] dark:text-[#2B170C] font-extrabold shadow-sm'
                          : 'text-[#6E4730] font-semibold hover:bg-[#FFF5E8] hover:text-[#3E2314] dark:text-[#C7AC92] dark:hover:bg-[#2B170C] dark:hover:text-[#FFF8F1]'
                      }`
                    }
                  >
                    <Icon size={18} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          )}
        </div>

        <div className="mt-auto pt-4 border-t border-[#EFE2D3] dark:border-[#3E2314] shrink-0">
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 w-full rounded-full border border-[#EAD9C6] dark:border-[#3E2314] bg-[#FFFDF9] dark:bg-[#23140B] text-[#6E4730] dark:text-[#EAD8C5] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#FFF2E2] dark:hover:bg-[#2B170C] disabled:opacity-60 py-2.5 px-4 text-xs font-extrabold transition-colors cursor-pointer"
          >
            <LogOut size={16} className="shrink-0" />
            <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden transition-opacity print:hidden"
          onClick={onClose}
        />
      )}

      <aside className="hidden lg:block w-64 h-[100dvh] shrink-0 lg:sticky lg:top-0 transition-colors duration-200 print:hidden bg-white text-[#2B170C] border-r border-[#EFE2D3] dark:bg-[#1A0F09] dark:text-[#EAD8C5] dark:border-[#3E2314]">
        {renderContent(false)}
      </aside>

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 max-w-[82vw] h-[100dvh] lg:hidden shadow-xl transition-transform duration-300 ease-in-out print:hidden bg-white text-[#2B170C] border-r border-[#EFE2D3] dark:bg-[#1A0F09] dark:text-[#EAD8C5] dark:border-[#3E2314] ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderContent(true)}
      </aside>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            .no-scrollbar::-webkit-scrollbar {
              display: none;
            }
            .no-scrollbar {
              -ms-overflow-style: none;
              scrollbar-width: none;
            }
          `,
        }}
      />
    </>
  );
}