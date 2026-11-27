import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import PosLayout from '../layouts/PosLayout';

const DRAFT_STORAGE_KEY = 'brownlov_checkout_draft';
const TOPPING_CATEGORIES_KEY = 'brownlov_custom_topping_categories';
const TOPPINGS_STORAGE_KEY = 'brownlov_custom_toppings';
const DEFAULT_TOPPINGS = ['Keju', 'Almond', 'Chocochips'];

const readToppingConfig = () => {
  try {
    const rawCats = localStorage.getItem(TOPPING_CATEGORIES_KEY);
    const rawToppings = localStorage.getItem(TOPPINGS_STORAGE_KEY);
    const catIds = rawCats ? JSON.parse(rawCats) : [];
    const toppings = rawToppings ? JSON.parse(rawToppings) : DEFAULT_TOPPINGS;
    return {
      categoryIds: Array.isArray(catIds) ? catIds.map(String) : [],
      toppings:
        Array.isArray(toppings) && toppings.length > 0
          ? toppings
          : DEFAULT_TOPPINGS,
    };
  } catch {
    return { categoryIds: [], toppings: DEFAULT_TOPPINGS };
  }
};

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const getEffectiveUnitPrice = (product) => {
  const unitPrice = Number(product?.price || 0);
  const discount = Number(product?.discount_percent || 0);
  if (discount > 0 && discount < 100) {
    return Math.round(unitPrice * (1 - discount / 100));
  }
  return unitPrice;
};

const formatFirestoreError = (err) => {
  const msg = String(err?.message || '');
  if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('(default)')) {
    return "Database '(default)' belum ditemukan di Firestore. Buat database Firestore '(default)' di Firebase Console lalu refresh.";
  }
  if (msg.toLowerCase().includes('permission')) {
    return 'Akses Firestore ditolak (Missing or insufficient permissions). Cek Rules Firestore dan pastikan akun kasir sudah login.';
  }
  return msg || 'Gagal memuat data dari Firebase Firestore.';
};

export default function CashierPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const initialDraft = useMemo(() => {
    const stateData = location.state || {};
    if (Array.isArray(stateData.cart) && stateData.cart.length > 0) {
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
          cart: Array.isArray(parsed.cart) ? parsed.cart : [],
          tableCode: parsed.tableCode || '',
        };
      }
    } catch {
      // Abaikan error parse sessionStorage
    }
    return { cart: [], tableCode: '' };
  }, [location.state]);

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [toppingConfig, setToppingConfig] = useState(() => readToppingConfig());

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState(6);
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [productQuantities, setProductQuantities] = useState({});

  const [selectedTableCode, setSelectedTableCode] = useState(
    initialDraft.tableCode
  );
  const [cart, setCart] = useState(initialDraft.cart);

  const [toppingTarget, setToppingTarget] = useState(null);
  const [selectedTopping, setSelectedTopping] = useState('');

  const syncToppingConfig = () => {
    setToppingConfig(readToppingConfig());
  };

  const hasCustomToppingCategory = (product, config = toppingConfig) => {
    if (!config.categoryIds.length) return false;
    const catId = product?.category_id ?? product?.category?.id ?? '';
    if (catId === '' || catId === null || catId === undefined) return false;
    return config.categoryIds.includes(String(catId));
  };

  const handleRefresh = () => {
    syncToppingConfig();
    setErrorMsg('');
    setLoadingCategories(true);
    setLoadingProducts(true);
    setRefreshTick((t) => t + 1);
  };

  // Listener realtime koleksi categories di Firestore
  useEffect(() => {
    setLoadingCategories(true);
    const qCats = query(collection(db, 'categories'), orderBy('name', 'asc'));
    const unsubCats = onSnapshot(
      qCats,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setCategories(list);
        setLoadingCategories(false);
      },
      (err) => {
        setErrorMsg((prev) => prev || formatFirestoreError(err));
        setLoadingCategories(false);
      }
    );

    return () => unsubCats();
  }, [refreshTick]);

  // Listener realtime koleksi products di Firestore
  useEffect(() => {
    setLoadingProducts(true);
    const qProds = query(collection(db, 'products'));
    const unsubProds = onSnapshot(
      qProds,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setProducts(list);
        setLoadingProducts(false);
      },
      (err) => {
        setErrorMsg((prev) => prev || formatFirestoreError(err));
        setLoadingProducts(false);
      }
    );

    return () => unsubProds();
  }, [refreshTick]);

  // Opsional: baca kode meja aktif jika koleksi tables ada di Firestore
  useEffect(() => {
    if (selectedTableCode) return;
    let unsubTables = () => {};
    try {
      unsubTables = onSnapshot(
        collection(db, 'tables'),
        (snap) => {
          const activeTable = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .find((t) => t.is_active !== false && t.code);
          if (activeTable?.code) {
            setSelectedTableCode((prev) => prev || activeTable.code);
          }
        },
        () => {
          // Abaikan jika koleksi tables belum dibuat atau belum diizinkan
        }
      );
    } catch {
      // Abaikan error inisialisasi tables
    }
    return () => unsubTables();
  }, [selectedTableCode, refreshTick]);

  const loadingData = loadingCategories || loadingProducts;

  useEffect(() => {
    syncToppingConfig();
    const onFocus = () => syncToppingConfig();
    const onStorage = (e) => {
      if (
        e.key === TOPPING_CATEGORIES_KEY ||
        e.key === TOPPINGS_STORAGE_KEY
      ) {
        syncToppingConfig();
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
    };
  }, [location.pathname]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, searchQuery, pageSize]);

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

  const categoryMap = useMemo(() => {
    const map = new Map();
    categories.forEach((cat) => {
      map.set(String(cat.id), cat);
    });
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    return products.filter((item) => {
      const itemCatId = String(item?.category_id ?? item?.category?.id ?? '');
      const itemCatSlug = String(
        item?.category?.slug || categoryMap.get(itemCatId)?.slug || ''
      ).toLowerCase();

      const matchCategory =
        selectedCategory === 'all' ||
        itemCatId === String(selectedCategory) ||
        (itemCatSlug && itemCatSlug === String(selectedCategory).toLowerCase());

      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        String(item?.name || '')
          .toLowerCase()
          .includes(q) ||
        String(item?.sku || '')
          .toLowerCase()
          .includes(q) ||
        String(item?.topping || '')
          .toLowerCase()
          .includes(q) ||
        String(item?.diet_label || '')
          .toLowerCase()
          .includes(q);

      return matchCategory && matchSearch;
    });
  }, [products, categoryMap, selectedCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedProducts = filteredProducts.slice(
    startIndex,
    startIndex + pageSize
  );

  const toggleProductSelection = (product) => {
    if (product?.is_available === false) return;
    const id = product.id;

    setSelectedProductIds((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        return prev.filter((itemId) => itemId !== id);
      }
      setProductQuantities((qtyPrev) => ({
        ...qtyPrev,
        [id]: Math.max(1, Number(qtyPrev[id] || 1)),
      }));
      return [...prev, id];
    });
  };

  const changeSelectedQty = (e, productId, delta) => {
    e.stopPropagation();
    setProductQuantities((prev) => {
      const current = Math.max(1, Number(prev[productId] || 1));
      const next = Math.max(1, current + delta);
      return { ...prev, [productId]: next };
    });
  };

  const appendItemsToCart = (itemsToAdd, toppingValue) => {
    if (!Array.isArray(itemsToAdd) || itemsToAdd.length === 0) return;

    const cleanTopping = String(toppingValue || '').trim();
    const toppingKeyPart = cleanTopping || 'polosan';

    setCart((prev) => {
      const nextCart = [...prev];

      itemsToAdd.forEach(({ product, qty }) => {
        const cleanQty = Math.max(1, Number(qty || 1));
        const finalUnitPrice = getEffectiveUnitPrice(product);
        const lineKey = `${product.id}__${toppingKeyPart}`;

        const existingIndex = nextCart.findIndex(
          (item) => item.lineKey === lineKey
        );

        if (existingIndex > -1) {
          nextCart[existingIndex] = {
            ...nextCart[existingIndex],
            quantity:
              Number(nextCart[existingIndex].quantity || 0) + cleanQty,
          };
        } else {
          nextCart.push({
            lineKey,
            product_id: product.id,
            name: product.name,
            topping: cleanTopping,
            unit_price: finalUnitPrice,
            quantity: cleanQty,
            image_url: product.image_url || '',
          });
        }
      });

      return nextCart;
    });
  };

  const handleSingleAction = (e, product) => {
    e.stopPropagation();
    if (product?.is_available === false) return;

    const latestConfig = readToppingConfig();
    setToppingConfig(latestConfig);

    const qty = Math.max(1, Number(productQuantities[product.id] || 1));
    const presetTopping = String(product?.topping || '').trim();

    if (presetTopping) {
      appendItemsToCart([{ product, qty }], presetTopping);
      return;
    }

    if (hasCustomToppingCategory(product, latestConfig)) {
      setSelectedTopping('');
      setToppingTarget({
        mode: 'single',
        items: [{ product, qty }],
      });
      return;
    }

    appendItemsToCart([{ product, qty }], '');
  };

  const handleBatchAction = () => {
    if (selectedProductIds.length === 0) return;

    const latestConfig = readToppingConfig();
    setToppingConfig(latestConfig);

    const chosen = selectedProductIds
      .map((id) => {
        const product = products.find((p) => p.id === id);
        if (!product || product.is_available === false) return null;
        return {
          product,
          qty: Math.max(1, Number(productQuantities[id] || 1)),
        };
      })
      .filter(Boolean);

    if (chosen.length === 0) return;

    const needsTopping = chosen.some(
      ({ product }) =>
        !String(product?.topping || '').trim() &&
        hasCustomToppingCategory(product, latestConfig)
    );

    if (needsTopping) {
      setSelectedTopping('');
      setToppingTarget({
        mode: 'batch',
        items: chosen,
      });
      return;
    }

    chosen.forEach(({ product, qty }) => {
      appendItemsToCart(
        [{ product, qty }],
        String(product?.topping || '').trim()
      );
    });
    setSelectedProductIds([]);
    setProductQuantities({});
  };

  const toggleToppingChoice = (topping) => {
    setSelectedTopping((prev) => (prev === topping ? '' : topping));
  };

  const handleConfirmTopping = (e) => {
    e.preventDefault();
    if (!toppingTarget) return;

    appendItemsToCart(toppingTarget.items, selectedTopping);

    if (toppingTarget.mode === 'batch') {
      setSelectedProductIds([]);
      setProductQuantities({});
    }
    setToppingTarget(null);
    setSelectedTopping('');
  };

  const clearSelection = () => {
    setSelectedProductIds([]);
    setProductQuantities({});
  };

  const selectedSummary = useMemo(() => {
    let totalQty = 0;
    let totalPrice = 0;

    selectedProductIds.forEach((id) => {
      const product = products.find((p) => p.id === id);
      if (!product || product.is_available === false) return;
      const qty = Math.max(1, Number(productQuantities[id] || 1));
      totalQty += qty;
      totalPrice += getEffectiveUnitPrice(product) * qty;
    });

    return {
      count: selectedProductIds.length,
      totalQty,
      totalPrice,
    };
  }, [selectedProductIds, productQuantities, products]);

  const updateQty = (lineKey, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.lineKey === lineKey
            ? { ...item, quantity: Number(item.quantity || 0) + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeItem = (lineKey) => {
    setCart((prev) => prev.filter((item) => item.lineKey !== lineKey));
  };

  const clearCart = () => {
    setCart([]);
  };

  const totalAmount = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );

  const handleGoToCheckout = () => {
    if (cart.length === 0) return;
    navigate('/pos/checkout', {
      state: {
        tableCode: selectedTableCode,
        cart,
        totalAmount,
      },
    });
  };

  const totalItemsCount = useMemo(
    () => cart.reduce((sum, i) => sum + Number(i.quantity || 0), 0),
    [cart]
  );

  return (
    <PosLayout
      title="Kasir POS"
      breadcrumbCurrent="Kasir POS"
      subtitle={
        <>
          Kasir: <span className="font-semibold">{user?.name}</span>{' '}
          {user?.role ? `(${user.role})` : ''}
        </>
      }
      onRefresh={handleRefresh}
    >
      {errorMsg && (
        <div className="px-3 sm:px-6 pt-3.5">
          <div className="max-w-7xl mx-auto rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="text-xs font-bold underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Layout Utama Kasir: KIRI = Keranjang | KANAN = Katalog Menu */}
      <main className="max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 px-3 sm:px-6 py-4 sm:py-6 items-start">
        {/* PANEL KIRI (col-span-5): Keranjang */}
        <section className="lg:col-span-5 bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-5 flex flex-col gap-3.5 sm:gap-4 lg:sticky lg:top-20 transition-colors duration-200">
          <div className="flex items-center justify-between border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Keranjang Pesanan
              </h2>
              <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                {totalItemsCount} item dipilih
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>

          <div className="max-h-60 sm:max-h-80 overflow-y-auto space-y-2 pr-0.5">
            {cart.length === 0 ? (
              <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-dashed border-[#DFCBB6] dark:border-[#4A2B18] py-6 sm:py-8 px-4 text-center">
                <p className="text-xs sm:text-sm font-semibold text-[#6E4730] dark:text-[#EAD8C5]">
                  Keranjang masih kosong
                </p>
                <p className="text-[11px] sm:text-xs text-[#8E6B53] dark:text-[#A58972] mt-1">
                  Klik menu di sebelah kanan untuk memilih 1 atau lebih item.
                </p>
              </div>
            ) : (
              cart.map((item) => {
                const lineSubtotal =
                  Number(item.unit_price || 0) * Number(item.quantity || 0);
                return (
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
                          {item.topping || 'Polosan'}
                        </span>{' '}
- {formatRupiah(item.unit_price)} × {item.quantity} ={' '}
                        <span className="font-bold text-[#9C6400] dark:text-[#F5B700]">
                          {formatRupiah(lineSubtotal)}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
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
                );
              })
            )}
          </div>

          <div className="border-t border-[#F2E6D8] dark:border-[#3E2314] pt-3.5 space-y-3">
            <div className="flex items-center justify-between text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
              <span>Total Sementara</span>
              <span className="text-base sm:text-lg text-[#9C6400] dark:text-[#F5B700]">
                {formatRupiah(totalAmount)}
              </span>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleGoToCheckout}
              className="w-full rounded-2xl bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] disabled:opacity-50 text-[#FFF8F1] dark:text-[#2B170C] font-extrabold py-3 sm:py-3.5 text-xs sm:text-sm transition cursor-pointer shadow"
            >
              Lanjut ke Halaman Pembayaran →
            </button>
          </div>
        </section>

        {/* PANEL KANAN (col-span-7): Katalog Menu Rapih & Mudah Digunakan */}
        <section className="lg:col-span-7 bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-5 space-y-4 transition-colors duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3.5">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Daftar Menu
              </h2>
              <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                {filteredProducts.length} menu tersedia
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[#8E6B53] dark:text-[#C7AC92]">
                <Search size={14} />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu atau topping..."
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] placeholder:text-[#A58972] pl-9 pr-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#F5B700] transition"
              />
            </div>
          </div>

          {/* Filter Kategori Bersih */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                  : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#5A3825] dark:text-[#EAD8C5] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314]'
              }`}
            >
              Semua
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
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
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

          {/* Bar Aksi Saat 1 atau Lebih Menu Dipilih */}
          {selectedSummary.count > 0 && (
            <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#DFCBB6] dark:border-[#F5B700] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] text-xs font-extrabold flex items-center justify-center shrink-0">
                  {selectedSummary.totalQty}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="text-xs sm:text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1] truncate">
                    {selectedSummary.count} menu dipilih
                  </p>
                  <p className="text-[11px] font-bold text-[#9C6400] dark:text-[#F5B700]">
                    Subtotal: {formatRupiah(selectedSummary.totalPrice)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-white dark:bg-[#1E120B] text-[#6E4730] dark:text-[#EAD8C5] px-3 py-1.5 text-xs font-bold hover:bg-[#FFF5E8] cursor-pointer transition"
                >
                  <X size={13} />
                  <span>Batal</span>
                </button>
                <button
                  type="button"
                  onClick={handleBatchAction}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-[#FFF8F1] dark:text-[#2B170C] px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition"
                >
                  <ShoppingCart size={13} />
                  <span>Masukkan ke Keranjang</span>
                </button>
              </div>
            </div>
          )}

          {/* Grid Kartu Menu */}
          {loadingData ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5 py-1">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-32 rounded-2xl bg-[#FFF5E8] dark:bg-[#2B170C] animate-pulse"
                />
              ))}
            </div>
          ) : paginatedProducts.length === 0 ? (
            <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-8 text-center text-xs sm:text-sm text-[#7A5842] dark:text-[#C7AC92]">
              Menu tidak ditemukan.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                {paginatedProducts.map((product) => {
                  const unavailable = product.is_available === false;
                  const isSelected = selectedProductIds.includes(product.id);
                  const qty = Math.max(
                    1,
                    Number(productQuantities[product.id] || 1)
                  );
                  const effectivePrice = getEffectiveUnitPrice(product);
                  const presetTopping = String(product?.topping || '').trim();
                  const catId = String(
                    product?.category_id ?? product?.category?.id ?? ''
                  );
                  const categoryLabel =
                    product?.category?.name ||
                    categoryMap.get(catId)?.name ||
                    'Brownies';

                  return (
                    <div
                      key={product.id}
                      role="button"
                      tabIndex={unavailable ? -1 : 0}
                      aria-pressed={isSelected}
                      aria-disabled={unavailable}
                      onClick={() => toggleProductSelection(product)}
                      onKeyDown={(e) => {
                        if (unavailable) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleProductSelection(product);
                        }
                      }}
                      className={`text-left rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 select-none ${
                        unavailable
                          ? 'bg-gray-50 dark:bg-[#23140B] border-gray-200 dark:border-[#3E2314] opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#FFFDF9] dark:bg-[#2B170C] border-[#F5B700] ring-2 ring-[#F5B700]/50 cursor-pointer'
                          : 'bg-[#FFFDF9] dark:bg-[#2B170C] border-[#EFE2D3] dark:border-[#3E2314] hover:border-[#DFCBB6] dark:hover:border-[#52301C] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="inline-block rounded-md bg-[#FFF5E8] dark:bg-[#3E2314] text-[#6E4730] dark:text-[#C7AC92] text-[10px] sm:text-[11px] font-bold px-2 py-0.5">
                              {categoryLabel}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-[#F5B700] text-[#2B170C] text-[10px] font-extrabold px-1.5 py-0.5">
                                <Check size={10} />
                                <span>Dipilih</span>
                              </span>
                            )}
                          </div>

                          <h3 className="text-xs sm:text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1] leading-snug line-clamp-1">
                            {product.name}
                          </h3>

                          <p className="text-[11px] text-[#7A5842] dark:text-[#C7AC92] mt-0.5 line-clamp-1">
                            {presetTopping
                              ? `Topping: ${presetTopping}`
                              : product.diet_label || 'Polosan'}
                          </p>
                        </div>

                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0 border border-[#EFE2D3] dark:border-[#3E2314]"
                          />
                        ) : (
                          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#3E2314] dark:bg-[#1A0F09] text-[#F5B700] font-extrabold text-sm sm:text-base flex items-center justify-center shrink-0">
                            {product.name?.slice(0, 1)?.toUpperCase() || 'B'}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-[#F2E6D8] dark:border-[#3E2314] gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-[#9C6400] dark:text-[#F5B700]">
                          {formatRupiah(effectivePrice)}
                        </span>

                        {unavailable ? (
                          <span className="text-[11px] font-bold text-[#8E6B53] bg-[#F4EAE0] dark:bg-[#3E2314] px-2.5 py-1 rounded-lg shrink-0">
                            Habis
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSelected && (
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={(e) =>
                                    changeSelectedQty(e, product.id, -1)
                                  }
                                  aria-label={`Kurangi jumlah ${product.name}`}
                                  className="w-6 h-6 rounded-lg bg-[#F3E5D6] dark:bg-[#3E2314] text-[#3E2314] dark:text-[#FFF8F1] font-bold text-xs flex items-center justify-center cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="w-4 text-center text-xs font-extrabold text-[#2B170C] dark:text-[#FFF8F1]">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) =>
                                    changeSelectedQty(e, product.id, 1)
                                  }
                                  aria-label={`Tambah jumlah ${product.name}`}
                                  className="w-6 h-6 rounded-lg bg-[#F3E5D6] dark:bg-[#3E2314] text-[#3E2314] dark:text-[#FFF8F1] font-bold text-xs flex items-center justify-center cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={(e) => handleSingleAction(e, product)}
                              aria-label={`Tambahkan ${product.name}`}
                              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-[#3E2314] dark:text-[#2B170C] bg-[#F5B700] hover:bg-[#E0A800] px-2.5 py-1 rounded-lg transition cursor-pointer"
                            >
                              <Plus size={13} />
                              <span>Tambah</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer Pagination Katalog */}
              <div className="pt-2 border-t border-[#F2E6D8] dark:border-[#3E2314] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#7A5842] dark:text-[#C7AC92]">
                <div className="flex items-center gap-2">
                  <span>Tampil</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Jumlah menu per halaman"
                    className="rounded-lg border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#FFF8F1] px-2 py-1 text-xs font-bold cursor-pointer"
                  >
                    <option value={6}>6</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                  <span>dari {filteredProducts.length} menu</span>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                    className="p-1.5 rounded-lg border border-[#EFE2D3] dark:border-[#3E2314] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#FFF8F1] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="px-2 font-bold text-[#3E2314] dark:text-[#FFF8F1]">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    aria-label="Halaman berikutnya"
                    className="p-1.5 rounded-lg border border-[#EFE2D3] dark:border-[#3E2314] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#FFF8F1] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Modal Pilih Topping */}
      {toppingTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleConfirmTopping}
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-xl border border-[#EFE2D3] dark:border-[#3E2314] space-y-4 transition-colors"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1] truncate">
                  {toppingTarget.mode === 'single'
                    ? toppingTarget.items[0]?.product?.name
                    : `${toppingTarget.items.length} Menu Terpilih`}
                </h3>
                <p className="text-xs text-[#7A5842] dark:text-[#C7AC92] mt-0.5">
                  Pilih topping atau <span className="font-bold">Polosan</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setToppingTarget(null);
                  setSelectedTopping('');
                }}
                aria-label="Tutup modal topping"
                className="p-1.5 rounded-lg text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setSelectedTopping('')}
                aria-pressed={selectedTopping === ''}
                className={`w-full flex items-center justify-between rounded-xl border p-3 text-xs sm:text-sm font-semibold cursor-pointer transition ${
                  selectedTopping === ''
                    ? 'border-[#3E2314] dark:border-[#F5B700] bg-[#FFF5E8] dark:bg-[#3A2312] text-[#3E2314] dark:text-[#FFF8F1]'
                    : 'border-[#EAD9C6] dark:border-[#4A2B18] bg-white dark:bg-[#2B170C] text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFFDF9]'
                }`}
              >
                <span>Polosan</span>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                    selectedTopping === ''
                      ? 'border-[#3E2314] dark:border-[#F5B700] bg-[#3E2314] dark:bg-[#F5B700]'
                      : 'border-[#C7AC92]'
                  }`}
                >
                  {selectedTopping === '' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#2B170C]" />
                  )}
                </span>
              </button>

              {toppingConfig.toppings.map((topping) => {
                const isChecked = selectedTopping === topping;
                return (
                  <button
                    key={topping}
                    type="button"
                    onClick={() => toggleToppingChoice(topping)}
                    aria-pressed={isChecked}
                    className={`w-full flex items-center justify-between rounded-xl border p-3 text-xs sm:text-sm font-semibold cursor-pointer transition ${
                      isChecked
                        ? 'border-[#3E2314] dark:border-[#F5B700] bg-[#FFF5E8] dark:bg-[#3A2312] text-[#3E2314] dark:text-[#FFF8F1]'
                        : 'border-[#EAD9C6] dark:border-[#4A2B18] bg-white dark:bg-[#2B170C] text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFFDF9]'
                    }`}
                  >
                    <span>{topping}</span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        isChecked
                          ? 'border-[#3E2314] dark:border-[#F5B700] bg-[#3E2314] dark:bg-[#F5B700]'
                          : 'border-[#C7AC92]'
                      }`}
                    >
                      {isChecked && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#2B170C]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setToppingTarget(null);
                  setSelectedTopping('');
                }}
                className="flex-1 rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] text-[#6E4730] dark:text-[#EAD8C5] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] py-2.5 text-xs font-bold cursor-pointer transition"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-[#FFF8F1] dark:text-[#2B170C] py-2.5 text-xs font-extrabold cursor-pointer transition"
              >
                {selectedTopping
                  ? `Tambah (${selectedTopping})`
                  : 'Tambah Polosan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PosLayout>
  );
}