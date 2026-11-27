import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Trash2, X } from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import PosLayout from '../layouts/PosLayout';

const DRAFT_STORAGE_KEY = 'brownlov_checkout_draft';

const TABLE_QUEUES = [
  { code: 'P1', label: 'Antrean 1' },
  { code: 'P2', label: 'Antrean 2' },
  { code: 'P3', label: 'Antrean 3' },
  { code: 'P4', label: 'Antrean 4' },
];

const TOPPING_OPTIONS = ['Tanpa Topping', 'Keju', 'Almond', 'Chocochips'];

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const extractProducts = (resData) => {
  if (Array.isArray(resData)) return resData;
  if (Array.isArray(resData?.data)) return resData.data;
  if (Array.isArray(resData?.products)) return resData.products;
  if (Array.isArray(resData?.data?.products)) return resData.data.products;
  return [];
};

const extractCategories = (resData) => {
  if (Array.isArray(resData)) return resData;
  if (Array.isArray(resData?.data)) return resData.data;
  if (Array.isArray(resData?.categories)) return resData.categories;
  if (Array.isArray(resData?.data?.categories)) return resData.data.categories;
  return [];
};

const getEffectivePrice = (product) => {
  const basePrice = Number(product?.price || 0);
  const disc = Number(product?.discount_percent || 0);
  if (disc > 0 && disc < 100) {
    return Math.round(basePrice * (1 - disc / 100));
  }
  return basePrice;
};

export default function PosPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const initialDraft = useMemo(() => {
    const stateData = location.state || {};
    if (Array.isArray(stateData.cart) && stateData.cart.length > 0) {
      return {
        cart: stateData.cart,
        tableCode: stateData.tableCode || 'P1',
      };
    }
    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          cart: Array.isArray(parsed.cart) ? parsed.cart : [],
          tableCode: parsed.tableCode || 'P1',
        };
      }
    } catch {
      // Abaikan error parse sessionStorage
    }
    return { cart: [], tableCode: 'P1' };
  }, [location.state]);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedTableCode, setSelectedTableCode] = useState(
    initialDraft.tableCode
  );
  const [cart, setCart] = useState(initialDraft.cart);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const [toppingModalProduct, setToppingModalProduct] = useState(null);
  const [selectedTopping, setSelectedTopping] = useState('Tanpa Topping');
  const [modalQty, setModalQty] = useState(1);

  const handleAuthError = (err) => {
    if (err?.response?.status === 401) {
      logout();
      navigate('/login', { replace: true });
      return true;
    }
    return false;
  };

  const fetchPosData = async () => {
    setLoadingData(true);
    setErrorMsg('');
    try {
      const [prodRes, catRes] = await Promise.allSettled([
        api.get('/products'),
        api.get('/categories'),
      ]);

      if (prodRes.status === 'fulfilled') {
        setProducts(extractProducts(prodRes.value.data));
      } else if (!handleAuthError(prodRes.reason)) {
        setErrorMsg(
          prodRes.reason?.response?.data?.message ||
            'Gagal memuat daftar menu brownies.'
        );
      }

      if (catRes.status === 'fulfilled') {
        setCategories(extractCategories(catRes.value.data));
      } else if (
        prodRes.status === 'fulfilled' &&
        Array.isArray(prodRes.value.data?.categories)
      ) {
        setCategories(prodRes.value.data.categories);
      }
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    fetchPosData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      if (cart.length > 0) {
        sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ cart, tableCode: selectedTableCode })
        );
      } else {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // Abaikan error storage
    }
  }, [cart, selectedTableCode]);

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'all' ||
        String(product?.category_id ?? product?.category?.id ?? '') ===
          String(selectedCategory) ||
        String(product?.category?.slug || '').toLowerCase() ===
          String(selectedCategory).toLowerCase();

      if (!matchesCategory) return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;

      const name = String(product?.name || '').toLowerCase();
      const diet = String(product?.diet_label || '').toLowerCase();
      const catName = String(product?.category?.name || '').toLowerCase();

      return name.includes(q) || diet.includes(q) || catName.includes(q);
    });
  }, [products, selectedCategory, searchQuery]);

  const totalAmount = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );

  const totalItemsCount = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [cart]
  );

  const openToppingModal = (product) => {
    if (product?.is_available === false) return;
    setToppingModalProduct(product);
    setSelectedTopping('Tanpa Topping');
    setModalQty(1);
  };

  const handleConfirmAddToCart = (e) => {
    e.preventDefault();
    if (!toppingModalProduct) return;

    const toppingClean =
      selectedTopping === 'Tanpa Topping' ? '' : selectedTopping;
    const lineKey = `${toppingModalProduct.id}__${toppingClean || 'default'}`;
    const unitPrice = getEffectivePrice(toppingModalProduct);
    const qtyToAdd = Math.max(1, Number(modalQty || 1));

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.lineKey === lineKey);
      if (idx !== -1) {
        return prev.map((item, i) =>
          i === idx
            ? { ...item, quantity: Number(item.quantity || 0) + qtyToAdd }
            : item
        );
      }
      return [
        ...prev,
        {
          lineKey,
          product_id: toppingModalProduct.id,
          name: toppingModalProduct.name,
          unit_price: unitPrice,
          quantity: qtyToAdd,
          topping: toppingClean,
          image_url: toppingModalProduct.image_url || '',
        },
      ];
    });

    setToppingModalProduct(null);
  };

  const updateQty = (lineKey, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.lineKey !== lineKey) return item;
          const nextQty = Number(item.quantity || 0) + delta;
          return nextQty > 0 ? { ...item, quantity: nextQty } : null;
        })
        .filter(Boolean)
    );
  };

  const removeItem = (lineKey) => {
    setCart((prev) => prev.filter((item) => item.lineKey !== lineKey));
  };

  const handleGoToCheckout = () => {
    if (cart.length === 0 || !selectedTableCode) return;
    navigate('/pos/checkout', {
      state: {
        cart,
        tableCode: selectedTableCode,
      },
    });
  };

  return (
    <PosLayout
      title="Brownlov POS"
      breadcrumbCurrent="Kasir POS"
    >
      <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {errorMsg && (
          <div className="lg:col-span-12 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="text-xs font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* PANEL KIRI (col-span-5): Keranjang & Nomor Antrean */}
        <section className="lg:col-span-5 bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-5 space-y-4 lg:sticky lg:top-20 transition-colors duration-200">
          <div className="border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Keranjang Pesanan
              </h2>
              <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                {totalItemsCount} item dipilih
              </p>
            </div>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>

          {/* Pilihan Nomor Antrean */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A5842] dark:text-[#C7AC92]">
              NOMOR ANTREAN
            </p>
            <div className="grid grid-cols-4 gap-2">
              {TABLE_QUEUES.map((q) => {
                const active = selectedTableCode === q.code;
                return (
                  <button
                    key={q.code}
                    type="button"
                    onClick={() => setSelectedTableCode(q.code)}
                    className={`rounded-2xl py-2 px-2 text-center border transition cursor-pointer ${
                      active
                        ? 'bg-[#F5B700] text-[#2B170C] border-[#E0A800] shadow-2xs'
                        : 'bg-[#FFFDF9] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#EAD8C5] border-[#DFCBB6] dark:border-[#4A2B18] hover:bg-[#FFF5E8] dark:hover:bg-[#3E2314]'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-extrabold leading-tight">
                      {q.code}
                    </div>
                    <div className="text-[10px] opacity-80 truncate">
                      {q.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daftar Item Keranjang */}
          <div className="max-h-52 sm:max-h-72 overflow-y-auto space-y-2 pr-0.5">
            {cart.length === 0 ? (
              <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-dashed border-[#DFCBB6] dark:border-[#4A2B18] py-6 sm:py-8 px-4 text-center">
                <p className="text-xs sm:text-sm font-semibold text-[#6E4730] dark:text-[#EAD8C5]">
                  Keranjang masih kosong
                </p>
                <p className="text-[11px] sm:text-xs text-[#8E6B53] dark:text-[#A58972] mt-1">
                  Klik menu brownies di sebelah kanan untuk menambahkan pesanan.
                </p>
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.lineKey}
                  className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-2.5 sm:p-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#3E2314] dark:text-[#FFF8F1] truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] sm:text-xs text-[#7A5842] dark:text-[#C7AC92]">
                      Topping:{' '}
                      <span className="font-semibold">
                        {item.topping || 'Tanpa Topping'}
                      </span>{' '}
                      • {formatRupiah(item.unit_price)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.lineKey, -1)}
                      aria-label={`Kurangi ${item.name}`}
                      className="w-7 h-7 rounded-lg bg-[#F3E5D6] dark:bg-[#3E2314] hover:bg-[#E6D1BA] dark:hover:bg-[#52301C] text-[#3E2314] dark:text-[#FFF8F1] font-bold text-sm cursor-pointer transition"
                    >
                      -
                    </button>
                    <span className="w-5 sm:w-6 text-center text-xs sm:text-sm font-bold text-[#2B170C] dark:text-[#FFF8F1]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.lineKey, 1)}
                      aria-label={`Tambah ${item.name}`}
                      className="w-7 h-7 rounded-lg bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-white dark:text-[#2B170C] font-bold text-sm cursor-pointer transition"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.lineKey)}
                      title="Hapus item"
                      aria-label={`Hapus ${item.name}`}
                      className="w-7 h-7 rounded-lg text-[#8E6B53] hover:text-red-600 dark:text-[#C7AC92] dark:hover:text-red-400 flex items-center justify-center cursor-pointer transition"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Ringkasan & Navigasi ke Halaman Pembayaran */}
          <div className="border-t border-[#F2E6D8] dark:border-[#3E2314] pt-3.5 space-y-3">
            <div className="flex items-center justify-between text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
              <span>Total Sementara</span>
              <span className="text-base sm:text-lg text-[#9C6400] dark:text-[#F5B700]">
                {formatRupiah(totalAmount)}
              </span>
            </div>

            <button
              type="button"
              disabled={cart.length === 0 || !selectedTableCode}
              onClick={handleGoToCheckout}
              className="w-full rounded-2xl bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] disabled:opacity-50 text-[#FFF8F1] dark:text-[#2B170C] font-extrabold py-3 sm:py-3.5 text-xs sm:text-sm transition cursor-pointer shadow"
            >
              Lanjut ke Halaman Pembayaran →
            </button>
          </div>
        </section>

        {/* PANEL KANAN (col-span-7): Katalog Menu Brownies */}
        <section className="lg:col-span-7 bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-5 space-y-4 transition-colors duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Menu Brownies Brownlov
              </h2>
              <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                Varian Topping: Keju, Almond, Chocochips
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[#8E6B53] dark:text-[#C7AC92]">
                <Search size={14} />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari brownies (Crispy, Mini, Box, Bites)..."
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] placeholder:text-[#A58972] pl-9 pr-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#F5B700] transition"
              />
            </div>
          </div>

          {/* Filter Kategori */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-full px-3.5 sm:px-4 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                  : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#5A3825] dark:text-[#EAD8C5] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314]'
              }`}
            >
              Semua Menu
            </button>

            {categories.map((cat) => {
              const isSelected =
                String(selectedCategory) === String(cat.id) ||
                selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`rounded-full px-3.5 sm:px-4 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                      : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#5A3825] dark:text-[#EAD8C5] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314]'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {/* Grid Kartu Produk Brownies */}
          {loadingData ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 py-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-32 sm:h-36 rounded-2xl bg-[#FFF5E8] dark:bg-[#2B170C] animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-8 text-center text-xs sm:text-sm text-[#7A5842] dark:text-[#C7AC92]">
              Menu brownies tidak ditemukan.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {filteredProducts.map((product) => {
                const unavailable = product.is_available === false;
                const effectivePrice = getEffectivePrice(product);
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={unavailable}
                    onClick={() => openToppingModal(product)}
                    className={`text-left rounded-2xl border p-3.5 sm:p-4 transition flex flex-col justify-between gap-3 ${
                      unavailable
                        ? 'bg-gray-50 dark:bg-[#23140B] border-gray-200 dark:border-[#3E2314] opacity-60 cursor-not-allowed'
                        : 'bg-[#FFFDF9] dark:bg-[#2B170C] border-[#EAD9C6] dark:border-[#3E2314] hover:border-[#F5B700] dark:hover:border-[#F5B700] hover:shadow-md cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="inline-block rounded-md bg-[#FFF1DC] dark:bg-[#3E2314] text-[#6E4730] dark:text-[#F5B700] text-[10px] sm:text-[11px] font-bold px-2 py-0.5 mb-1">
                          {product.category?.name || 'Brownies'}
                        </span>
                        <h3 className="text-xs sm:text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1] leading-snug">
                          {product.name}
                        </h3>
                        {product.diet_label && (
                          <p className="text-[11px] sm:text-xs text-[#7A5842] dark:text-[#C7AC92] mt-1 line-clamp-2">
                            {product.diet_label}
                          </p>
                        )}
                      </div>

                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover shrink-0 border border-[#EAD9C6] dark:border-[#4A2B18]"
                        />
                      ) : (
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#3E2314] dark:bg-[#1A0F09] text-[#F5B700] font-extrabold text-base sm:text-lg flex items-center justify-center shrink-0 border border-[#4A2B18]">
                          {product.name?.slice(0, 1) || 'B'}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#F4EAE0] dark:border-[#3E2314] gap-2">
                      <span className="text-sm sm:text-base font-extrabold text-[#9C6400] dark:text-[#F5B700]">
                        {formatRupiah(effectivePrice)}
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-[#3E2314] dark:text-[#FFF8F1] bg-[#F5B700]/25 dark:bg-[#F5B700]/20 px-2.5 py-1 rounded-lg shrink-0">
                        {unavailable ? 'Habis' : '+ Pilih Topping'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Modal Pilih Topping & Jumlah */}
      {toppingModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAddToCart}
            className="w-full max-w-sm bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                  {toppingModalProduct.name}
                </h3>
                <p className="text-xs font-bold text-[#9C6400] dark:text-[#F5B700]">
                  {formatRupiah(getEffectivePrice(toppingModalProduct))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToppingModalProduct(null)}
                aria-label="Tutup modal topping"
                className="p-1.5 rounded-lg text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92]">
                Pilih Topping
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TOPPING_OPTIONS.map((top) => (
                  <button
                    key={top}
                    type="button"
                    onClick={() => setSelectedTopping(top)}
                    className={`rounded-xl py-2 px-3 text-xs font-bold border transition cursor-pointer ${
                      selectedTopping === top
                        ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] border-[#3E2314] dark:border-[#F5B700]'
                        : 'bg-[#FFFDF9] dark:bg-[#2B170C] text-[#6E4730] dark:text-[#EAD8C5] border-[#DFCBB6] dark:border-[#4A2B18]'
                    }`}
                  >
                    {top}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-[#6E4730] dark:text-[#C7AC92]">
                Jumlah
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg bg-[#F3E5D6] dark:bg-[#3E2314] text-[#3E2314] dark:text-[#FFF8F1] font-bold cursor-pointer"
                >
                  -
                </button>
                <span className="w-7 text-center text-sm font-extrabold text-[#2B170C] dark:text-[#FFF8F1]">
                  {modalQty}
                </span>
                <button
                  type="button"
                  onClick={() => setModalQty((q) => q + 1)}
                  className="w-8 h-8 rounded-lg bg-[#3E2314] dark:bg-[#F5B700] text-white dark:text-[#2B170C] font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-[#FFF8F1] dark:text-[#2B170C] font-extrabold py-3 text-xs sm:text-sm transition cursor-pointer"
            >
              Tambahkan ke Keranjang —{' '}
              {formatRupiah(getEffectivePrice(toppingModalProduct) * modalQty)}
            </button>
          </form>
        </div>
      )}
    </PosLayout>
  );
}