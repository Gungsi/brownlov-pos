import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Moon,
  Sun,
  ShoppingCart,
  ShoppingBag,
  PanelLeft,
  X,
  Receipt,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DRAFT_STORAGE_KEY = 'brownlov_checkout_draft';
const ROLE_LABEL = 'Kasir';

const getDefaultPageLabel = (pathname) => {
  if (pathname.startsWith('/pos/checkout')) return 'Pembayaran';
  if (pathname.startsWith('/pos/orders')) return 'Riwayat Pesanan';
  if (pathname.startsWith('/pos')) return 'Kasir POS';
  return 'Halaman';
};

const readCartDraft = (stateData) => {
  if (Array.isArray(stateData?.cart) && stateData.cart.length > 0) {
    return {
      cart: stateData.cart,
      tableCode: stateData.tableCode || '',
    };
  }
  try {
    const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        cart: Array.isArray(parsed?.cart) ? parsed.cart : [],
        tableCode: parsed?.tableCode || '',
      };
    }
  } catch {
    // Abaikan jika akses storage dibatasi
  }
  return { cart: [], tableCode: '' };
};

export default function Navbar({
  title,
  breadcrumbCurrent,
  badgeText,
  badgeSubtext,
  onToggleSidebar,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [cartDraft, setCartDraft] = useState(() =>
    readCartDraft(location.state)
  );

  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      try {
        localStorage.setItem('theme', 'dark');
      } catch {
        // Abaikan jika akses storage dibatasi
      }
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem('theme', 'light');
      } catch {
        // Abaikan jika akses storage dibatasi
      }
    }
  }, [darkMode]);

  useEffect(() => {
    setMobileNavOpen(false);
    setCartDraft(readCartDraft(location.state));
  }, [location.pathname, location.state]);

  useEffect(() => {
    const syncDraft = () => {
      setCartDraft(readCartDraft(location.state));
    };
    window.addEventListener('storage', syncDraft);
    const interval = setInterval(syncDraft, 500);
    return () => {
      window.removeEventListener('storage', syncDraft);
      clearInterval(interval);
    };
  }, [location.state]);

  const cartItemCount = useMemo(
    () =>
      cartDraft.cart.reduce(
        (sum, item) => sum + Number(item?.quantity ?? item?.qty ?? 0),
        0
      ),
    [cartDraft.cart]
  );

  const handleToggleDark = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDarkMode((prev) => !prev);
  };

  const handleMobileNavButton = () => {
    if (typeof onToggleSidebar === 'function') {
      onToggleSidebar();
    } else {
      setMobileNavOpen((prev) => !prev);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setMobileNavOpen(false);
    try {
      if (typeof auth?.logout === 'function') {
        await auth.logout();
      }
    } finally {
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  const displayName =
    badgeText || auth?.user?.name || auth?.user?.email || 'Kasir Brownlov';
  const displayRole = badgeSubtext || ROLE_LABEL;

  const pageLabel = getDefaultPageLabel(location.pathname);
  const headingTitle = title || pageLabel;
  const activeBreadcrumb = breadcrumbCurrent || headingTitle;

  const initials =
    String(displayName)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'K';

  const navLinks = [
    {
      to: '/pos',
      label: 'Kasir POS',
      icon: ShoppingBag,
      active: location.pathname === '/pos',
    },
    {
      to: '/pos/checkout',
      label: 'Pembayaran',
      icon: ShoppingCart,
      active: location.pathname.startsWith('/pos/checkout'),
      badge: cartItemCount > 0 ? cartItemCount : null,
    },
    {
      to: '/pos/orders',
      label: 'Riwayat Pesanan',
      icon: Receipt,
      active: location.pathname.startsWith('/pos/orders'),
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#1E120B]/95 backdrop-blur border-b border-[#EFE2D3] dark:border-[#3E2314] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 transition-colors duration-200 shrink-0 print:hidden">
        {/* Kiri: Tombol Navigasi HP + Judul Halaman + Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleMobileNavButton}
            title="Buka navigasi"
            aria-label="Buka navigasi"
            className="lg:hidden w-9 h-9 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#F5B700] border border-[#EAD9C6] dark:border-[#4A2B18] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft size={16} />
          </button>

          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg lg:text-xl font-extrabold text-[#2B170C] dark:text-[#FFF8F1] leading-tight truncate">
              {headingTitle}
            </h1>
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1 text-[10px] sm:text-xs text-[#8E6B53] dark:text-[#C7AC92] mt-0.5 truncate"
            >
              <Link
                to="/pos"
                className="hover:text-[#3E2314] dark:hover:text-[#F5B700] transition shrink-0"
              >
                Beranda
              </Link>
              <span className="text-[#C7AC92] shrink-0">&gt;</span>
              <span className="font-semibold text-[#9C6400] dark:text-[#F5B700] truncate">
                {activeBreadcrumb}
              </span>
            </nav>
          </div>
        </div>

        {/* Kanan: Ikon Keranjang, Toggle Tema & Kapsul Identitas */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <Link
            to="/pos/checkout"
            state={cartDraft.cart.length > 0 ? cartDraft : undefined}
            title={
              cartItemCount > 0
                ? `Keranjang (${cartItemCount} item)`
                : 'Keranjang & Pembayaran'
            }
            aria-label="Keranjang dan Pembayaran"
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] border border-[#EAD9C6] dark:border-[#4A2B18] flex items-center justify-center text-[#3E2314] dark:text-[#F5B700] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] transition-all shrink-0"
          >
            <ShoppingCart size={17} />
            {cartItemCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] text-[10px] font-extrabold flex items-center justify-center leading-none shadow-2xs">
                {cartItemCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={handleToggleDark}
            title={darkMode ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
            aria-label="Toggle Dark Mode"
            className="relative z-40 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] border border-[#EAD9C6] dark:border-[#4A2B18] flex items-center justify-center text-[#3E2314] dark:text-[#F5B700] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] transition-all cursor-pointer shrink-0"
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <span className="hidden sm:inline-block h-6 w-px bg-[#EFE2D3] dark:bg-[#3E2314]" />

          <div className="flex items-center gap-2 rounded-full bg-[#FFFDF9] dark:bg-[#23140B] border border-[#EFE2D3] dark:border-[#3E2314] px-1.5 py-1 sm:pr-3 min-w-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#3E2314] dark:bg-[#F5B700] text-[#F5B700] dark:text-[#2B170C] font-extrabold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="hidden md:block min-w-0 leading-tight">
              <p className="text-xs font-extrabold text-[#2B170C] dark:text-[#FFF8F1] truncate max-w-[130px]">
                {displayName}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#9C6400] dark:text-[#F5B700] truncate max-w-[130px]">
                {displayRole}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Drawer Navigasi Mode HP */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-white dark:bg-[#1E120B] border-r border-[#EFE2D3] dark:border-[#3E2314] p-4 flex flex-col justify-between shadow-2xl">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-full bg-[#FFFDF9] dark:bg-[#23140B] border border-[#EFE2D3] dark:border-[#3E2314] px-2.5 py-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#3E2314] dark:bg-[#F5B700] text-[#F5B700] dark:text-[#2B170C] font-extrabold text-xs flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="text-xs font-extrabold text-[#2B170C] dark:text-[#FFF8F1] truncate">
                      {displayName}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#9C6400] dark:text-[#F5B700] truncate">
                      {displayRole}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Tutup navigasi"
                  className="w-8 h-8 rounded-full text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <nav className="space-y-1.5">
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      state={
                        item.to === '/pos/checkout' && cartDraft.cart.length > 0
                          ? cartDraft
                          : undefined
                      }
                      onClick={() => setMobileNavOpen(false)}
                      className={`flex items-center justify-between rounded-full px-4 py-2.5 text-xs font-extrabold transition ${
                        item.active
                          ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                          : 'text-[#5A3825] dark:text-[#EAD8C5] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon size={16} className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="rounded-full bg-[#F5B700] dark:bg-[#3E2314] text-[#2B170C] dark:text-[#F5B700] px-2 py-0.5 text-[10px] font-extrabold shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="flex items-center justify-center gap-2 w-full rounded-full border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 py-2.5 text-xs font-extrabold hover:bg-red-100 dark:hover:bg-red-950/70 disabled:opacity-60 transition cursor-pointer"
            >
              <LogOut size={15} />
              <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
            </button>
          </aside>
        </div>
      )}
    </>
  );
}