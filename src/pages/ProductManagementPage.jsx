import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  ImagePlus,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import PosLayout from '../layouts/PosLayout';

const TAX_KEY = 'brownlov_tax_rate';
const TOPPING_CATS_KEY = 'brownlov_custom_topping_categories';
const TOPPINGS_KEY = 'brownlov_custom_toppings';
const DEFAULT_TOPPINGS = [
  'Keju',
  'Almond',
  'Chocochips',
  'Chocochips White',
];

const DEFAULT_CATEGORIES = [
  { id: 'brownies-crispy', name: 'Brownies Crispy', slug: 'brownies-crispy' },
  { id: 'brownies-cake', name: 'Brownies Cake', slug: 'brownies-cake' },
];

const STATUS_OPTIONS = [
  { value: 'available', label: 'Tersedia', isAvailable: true },
  { value: 'preorder', label: 'Pre-Order', isAvailable: true },
  { value: 'sold_out', label: 'Habis', isAvailable: false },
];

const resolveStatus = (p) => {
  const s = String(p?.status || '').toLowerCase();
  if (s === 'preorder' || s === 'pre-order' || s === 'pre_order') return 'preorder';
  if (
    s === 'sold_out' ||
    s === 'out_of_stock' ||
    s === 'habis' ||
    s === 'unavailable' ||
    p?.is_available === false ||
    p?.is_available === 0
  ) {
    return 'sold_out';
  }
  return 'available';
};

const getStatusMeta = (key) =>
  STATUS_OPTIONS.find((o) => o.value === key) || STATUS_OPTIONS[0];

const getNextStatus = (key) => {
  const i = STATUS_OPTIONS.findIndex((o) => o.value === key);
  return STATUS_OPTIONS[(i + 1) % STATUS_OPTIONS.length].value;
};

const formatRupiah = (n) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const readToppings = () => {
  try {
    const raw = localStorage.getItem(TOPPINGS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    localStorage.setItem(TOPPINGS_KEY, JSON.stringify(DEFAULT_TOPPINGS));
    return DEFAULT_TOPPINGS;
  } catch {
    return DEFAULT_TOPPINGS;
  }
};

const getCatKind = (catId, categories) => {
  const cat = categories.find((c) => String(c.id) === String(catId));
  const text = `${cat?.name || ''} ${cat?.slug || ''}`.toLowerCase();
  if (text.includes('crispy')) return 'crispy';
  if (text.includes('cake')) return 'cake';
  return 'other';
};

const isCustomOnlyKind = (kind) => kind === 'cake';

const compressImageToDataUrl = (file, maxWidth = 640, quality = 0.72) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.width || maxWidth));
        const width = Math.max(1, Math.round((img.width || maxWidth) * scale));
        const height = Math.max(1, Math.round((img.height || maxWidth) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

const withTimeout = (promise, ms = 10000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('Koneksi lambat / timeout. Coba lagi.')),
        ms
      )
    ),
  ]);

const EMPTY_FORM = {
  id: null,
  category_id: '',
  name: '',
  price: '',
  discount_percent: '0',
  diet_label: '',
  selectedToppings: [],
  customTopping: '',
  imagePreview: '',
  status: 'available',
};

export default function ProductManagementPage() {
  const { user } = useAuth();

  const [products, setProducts] = useState([]);
  const [firestoreCategories, setFirestoreCategories] = useState([]);
  const [toppingList, setToppingList] = useState(() => readToppings());
  const [newTopping, setNewTopping] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [loadingCats, setLoadingCats] = useState(true);
  const [loadingProds, setLoadingProds] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [modalNotice, setModalNotice] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const [hikeCategory, setHikeCategory] = useState('all');
  const [hikePercent, setHikePercent] = useState('10');
  const [applyingHike, setApplyingHike] = useState(false);

  const [taxPercent, setTaxPercent] = useState(() => {
    try {
      const saved = localStorage.getItem(TAX_KEY);
      if (saved !== null && saved !== '') {
        const n = Number(saved);
        if (!Number.isNaN(n) && n >= 0) return String(n <= 1 ? n * 100 : n);
      }
    } catch {
      // Abaikan error storage
    }
    return '5';
  });

  const categories =
    firestoreCategories.length > 0 ? firestoreCategories : DEFAULT_CATEGORIES;

  const notifySuccess = (msg) => {
    setErrorMsg('');
    setSuccessMsg(msg);
  };

  const notifyError = (msg) => {
    setSuccessMsg('');
    setErrorMsg(msg);
  };

  const syncCashierToppings = (cats, toppings) => {
    try {
      const customCatIds = cats
        .filter((c) => isCustomOnlyKind(getCatKind(c.id, cats)))
        .map((c) => String(c.id));
      localStorage.setItem(TOPPING_CATS_KEY, JSON.stringify(customCatIds));
      localStorage.setItem(TOPPINGS_KEY, JSON.stringify(toppings));
    } catch {
      // Abaikan error storage
    }
  };

  useEffect(() => {
    setLoadingCats(true);
    const qCats = query(collection(db, 'categories'));
    const unsubCats = onSnapshot(
      qCats,
      (snap) => {
        const cats = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) =>
            String(a.name || '').localeCompare(String(b.name || ''))
          );
        setFirestoreCategories(cats);
        syncCashierToppings(
          cats.length > 0 ? cats : DEFAULT_CATEGORIES,
          readToppings()
        );
        setLoadingCats(false);
      },
      (err) => {
        notifyError(err?.message || 'Gagal memuat kategori dari Firebase.');
        setLoadingCats(false);
      }
    );
    return () => unsubCats();
  }, [refreshTick]);

  useEffect(() => {
    setLoadingProds(true);
    const qProds = query(collection(db, 'products'));
    const unsubProds = onSnapshot(
      qProds,
      (snap) => {
        const prods = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setProducts(prods);
        setLoadingProds(false);
      },
      (err) => {
        notifyError(err?.message || 'Gagal memuat produk dari Firebase.');
        setLoadingProds(false);
      }
    );
    return () => unsubProds();
  }, [refreshTick]);

  const loading = loadingCats || loadingProds;

  const handleRefresh = () => {
    const currentToppings = readToppings();
    setToppingList(currentToppings);
    syncCashierToppings(categories, currentToppings);
    setRefreshTick((t) => t + 1);
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterCategory, pageSize]);

  const categoryMap = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      const catId = String(item?.category_id ?? item?.category?.id ?? '');
      const catSlug = String(
        item?.category?.slug || categoryMap.get(catId)?.slug || ''
      ).toLowerCase();
      const catName = String(
        item?.category?.name || categoryMap.get(catId)?.name || ''
      ).toLowerCase();

      const matchCat =
        filterCategory === 'all' ||
        catId === String(filterCategory) ||
        (catSlug && catSlug === String(filterCategory).toLowerCase());

      const matchQ =
        !q ||
        String(item?.name || '').toLowerCase().includes(q) ||
        String(item?.topping || '').toLowerCase().includes(q) ||
        catName.includes(q) ||
        String(item?.diet_label || '').toLowerCase().includes(q);

      return matchCat && matchQ;
    });
  }, [products, categoryMap, filterCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedProducts = filteredProducts.slice(
    startIndex,
    startIndex + pageSize
  );

  const handleAddCategory = async (e) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) {
      setModalNotice({ type: 'error', text: 'Nama kategori tidak boleh kosong.' });
      return;
    }
    try {
      const slug = clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const ref = await withTimeout(
        addDoc(collection(db, 'categories'), {
          name: clean,
          slug,
          createdAt: serverTimestamp(),
        })
      );
      setNewCategoryName('');
      setFormData((prev) => ({ ...prev, category_id: ref.id }));
      setModalNotice({
        type: 'success',
        text: `Kategori "${clean}" berhasil ditambahkan.`,
      });
    } catch (err) {
      setModalNotice({
        type: 'error',
        text: err?.message || 'Gagal menambah kategori.',
      });
    }
  };

  const handleAddTopping = (e) => {
    e.preventDefault();
    const clean = newTopping.trim();
    if (!clean) return;
    if (toppingList.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewTopping('');
      return;
    }
    const next = [...toppingList, clean];
    setToppingList(next);
    setNewTopping('');
    syncCashierToppings(categories, next);
    notifySuccess(`Topping "${clean}" ditambahkan.`);
  };

  const handleRemoveTopping = (t) => {
    const next = toppingList.filter((item) => item !== t);
    setToppingList(next);
    syncCashierToppings(categories, next);
    notifySuccess(`Topping "${t}" dihapus.`);
  };

  const openCreateModal = () => {
    setModalNotice(null);
    setFormData({
      ...EMPTY_FORM,
      category_id: categories[0]?.id ? String(categories[0].id) : '',
    });
    setIsFormOpen(true);
  };

  const openEditModal = (p) => {
    setModalNotice(null);
    const catId = String(p?.category_id ?? p?.category?.id ?? '');
    const kind = getCatKind(catId, categories);
    const parts = String(p.topping || '')
      .split(/[,+]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (isCustomOnlyKind(kind)) {
      setFormData({
        id: p.id,
        category_id:
          catId || (categories[0]?.id ? String(categories[0].id) : ''),
        name: p.name || '',
        price: p.price !== undefined ? String(p.price) : '',
        discount_percent:
          p.discount_percent !== undefined && p.discount_percent !== null
            ? String(p.discount_percent)
            : '0',
        diet_label: p.diet_label || '',
        selectedToppings: [],
        customTopping: parts.join(', '),
        imagePreview: p.image_url || '',
        status: resolveStatus(p),
      });
      setIsFormOpen(true);
      return;
    }

    const matched = parts
      .filter((part) =>
        toppingList.some((t) => t.toLowerCase() === part.toLowerCase())
      )
      .slice(0, 3);

    setFormData({
      id: p.id,
      category_id:
        catId || (categories[0]?.id ? String(categories[0].id) : ''),
      name: p.name || '',
      price: p.price !== undefined ? String(p.price) : '',
      discount_percent:
        p.discount_percent !== undefined && p.discount_percent !== null
          ? String(p.discount_percent)
          : '0',
      diet_label: p.diet_label || '',
      selectedToppings: matched,
      customTopping: '',
      imagePreview: p.image_url || '',
      status: resolveStatus(p),
    });
    setIsFormOpen(true);
  };

  const handleDeleteProduct = async (p) => {
    setBusyId(p.id);
    try {
      await withTimeout(deleteDoc(doc(db, 'products', String(p.id))));
      notifySuccess(`Produk "${p.name}" berhasil dihapus.`);
    } catch (err) {
      notifyError(err?.message || 'Gagal menghapus produk.');
    } finally {
      setBusyId(null);
    }
  };

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModalNotice(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 640, 0.72);
      setFormData((prev) => ({
        ...prev,
        imagePreview: dataUrl,
      }));
    } catch (err) {
      setModalNotice({
        type: 'error',
        text: err?.message || 'Gagal memproses file gambar.',
      });
    }
  };

  const togglePresetTopping = (t) => {
    setFormData((prev) => {
      const exists = prev.selectedToppings.includes(t);
      if (exists) {
        return {
          ...prev,
          selectedToppings: prev.selectedToppings.filter((item) => item !== t),
        };
      }
      if (prev.selectedToppings.length >= 3) return prev;
      return {
        ...prev,
        selectedToppings: [...prev.selectedToppings, t],
      };
    });
  };

  const getToppingVariants = () => {
    const kind = getCatKind(formData.category_id, categories);
    if (isCustomOnlyKind(kind)) {
      const customVal = formData.customTopping.trim();
      return [customVal || null];
    }
    const chosen = formData.selectedToppings.slice(0, 3);
    return chosen.length > 0 ? chosen : [null];
  };

  const handleQuickStatus = async (p, nextKey) => {
    const meta = getStatusMeta(nextKey || getNextStatus(resolveStatus(p)));
    setBusyId(p.id);
    try {
      await withTimeout(
        updateDoc(doc(db, 'products', String(p.id)), {
          is_available: meta.isAvailable,
          status: meta.value,
          updatedAt: serverTimestamp(),
        })
      );
      notifySuccess(`Status "${p.name}" diubah menjadi ${meta.label}.`);
    } catch (err) {
      notifyError(err?.message || 'Gagal mengubah status.');
    } finally {
      setBusyId(null);
    }
  };

  const buildDocumentData = (toppingVal) => {
    const meta = getStatusMeta(formData.status);
    const catId = formData.category_id
      ? String(formData.category_id)
      : categories[0]?.id
        ? String(categories[0].id)
        : '';
    const matchedCat = categories.find((c) => String(c.id) === catId);
    const cleanName = formData.name.trim();
    const cleanPrice = Number(formData.price || 0);
    const cleanDiscount = Number(formData.discount_percent || 0);
    const cleanDiet = formData.diet_label.trim() || '';

    return {
      category_id: catId || null,
      category: matchedCat
        ? {
            id: String(matchedCat.id),
            name: matchedCat.name || 'Brownies Crispy',
            slug: matchedCat.slug || '',
          }
        : null,
      name: cleanName,
      price: cleanPrice,
      discount_percent: cleanDiscount,
      diet_label: cleanDiet,
      topping: toppingVal || '',
      image_url: formData.imagePreview || '',
      is_available: meta.isAvailable,
      status: meta.value,
    };
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (saving) return;

    const cleanName = formData.name.trim();
    const numericPrice = Number(formData.price);
    if (!cleanName) {
      setModalNotice({ type: 'error', text: 'Nama produk wajib diisi.' });
      return;
    }
    if (Number.isNaN(numericPrice) || numericPrice <= 0) {
      setModalNotice({
        type: 'error',
        text: 'Harga produk harus lebih dari 0.',
      });
      return;
    }

    setSaving(true);
    setModalNotice(null);

    const variants = getToppingVariants();
    syncCashierToppings(categories, toppingList);

    try {
      if (formData.id) {
        const firstTop = variants[0] || '';
        const docPayload = buildDocumentData(firstTop);
        await withTimeout(
          updateDoc(doc(db, 'products', String(formData.id)), {
            ...docPayload,
            updatedAt: serverTimestamp(),
          })
        );

        for (let i = 1; i < variants.length; i++) {
          const extraPayload = buildDocumentData(variants[i]);
          await withTimeout(
            addDoc(collection(db, 'products'), {
              ...extraPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }

        const msg = `Produk "${docPayload.name}" berhasil diperbarui.`;
        notifySuccess(msg);
        setIsFormOpen(false);
      } else {
        const writes = variants.map((variant) =>
          addDoc(collection(db, 'products'), {
            ...buildDocumentData(variant),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await withTimeout(Promise.all(writes));

        const msg =
          variants.length > 1
            ? `${variants.length} menu "${cleanName}" berhasil ditambahkan.`
            : `Produk "${cleanName}" berhasil ditambahkan.`;
        notifySuccess(msg);
        setIsFormOpen(false);
      }
    } catch (err) {
      const errText = err?.message || 'Gagal menyimpan produk ke Firebase.';
      setModalNotice({ type: 'error', text: errText });
      notifyError(errText);
    } finally {
      setSaving(false);
    }
  };

  const handleApplyHike = async (e) => {
    e.preventDefault();
    const pct = Number(hikePercent);
    if (Number.isNaN(pct) || pct === 0) {
      notifyError('Masukkan persentase perubahan harga selain 0.');
      return;
    }
    setApplyingHike(true);
    try {
      const targets = products.filter((it) => {
        const catId = String(it?.category_id ?? it?.category?.id ?? '');
        const catSlug = String(
          it?.category?.slug || categoryMap.get(catId)?.slug || ''
        ).toLowerCase();
        return (
          hikeCategory === 'all' ||
          catId === String(hikeCategory) ||
          (catSlug && catSlug === String(hikeCategory).toLowerCase())
        );
      });

      const factor = 1 + pct / 100;
      const batch = writeBatch(db);
      targets.forEach((it) => {
        const nextPrice = Math.max(
          0,
          Math.round(Number(it.price || 0) * factor)
        );
        batch.update(doc(db, 'products', String(it.id)), {
          price: nextPrice,
          updatedAt: serverTimestamp(),
        });
      });

      await withTimeout(batch.commit());
      notifySuccess(
        `Harga ${targets.length} produk disesuaikan (${pct > 0 ? `+${pct}%` : `${pct}%`}).`
      );
    } catch (err) {
      notifyError(err?.message || 'Gagal menyesuaikan harga.');
    } finally {
      setApplyingHike(false);
    }
  };

  const handleSaveTax = (e) => {
    e.preventDefault();
    const n = Number(taxPercent);
    if (Number.isNaN(n) || n < 0 || n > 100) {
      notifyError('Tarif pajak harus antara 0% sampai 100%.');
      return;
    }
    try {
      localStorage.setItem(TAX_KEY, String(n));
    } catch {
      // Abaikan error storage
    }
    notifySuccess(`Tarif pajak disimpan (${n}%).`);
  };

  const activeKind = getCatKind(formData.category_id, categories);
  const customOnly = isCustomOnlyKind(activeKind);

  return (
    <PosLayout
      title="Kelola Produk & Tarif"
      breadcrumbCurrent="Kelola Produk"
      subtitle={
        <>
          Kasir:{' '}
          <span className="font-semibold">{user?.name || 'Kasir Brownlov'}</span>
        </>
      }
      onRefresh={handleRefresh}
    >
      <main className="p-3 sm:p-6 space-y-5 max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#3E2314] dark:text-[#FFF8F1]">
              Kelola Produk &amp; Tarif
            </h1>
            <p className="text-xs sm:text-sm text-[#7A5842] dark:text-[#C7AC92]">
              Pantau dan kelola seluruh menu produk, kategori, harga, pajak, dan topping.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] hover:opacity-95 text-[#FFF8F1] dark:text-[#2B170C] px-4 py-2.5 text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer shrink-0"
          >
            <Plus size={16} />
            <span>Tambah Produk</span>
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg('')}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Bar Pengaturan Ringkas */}
        <div className="bg-white dark:bg-[#1E120B] rounded-2xl border border-[#EFE2D3] dark:border-[#3E2314] p-3.5 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <form
            onSubmit={handleApplyHike}
            className="lg:col-span-5 flex flex-wrap sm:flex-nowrap items-end gap-2"
          >
            <div className="flex-1 min-w-28">
              <label className="block text-[11px] font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                Ubah Harga
              </label>
              <select
                value={hikeCategory}
                onChange={(e) => setHikeCategory(e.target.value)}
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-2.5 py-2 text-xs font-semibold"
              >
                <option value="all">Semua Kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-20 shrink-0">
              <label className="block text-[11px] font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                Persen (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={hikePercent}
                onChange={(e) => setHikePercent(e.target.value)}
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <button
              type="submit"
              disabled={applyingHike}
              className="rounded-xl bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] px-3.5 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {applyingHike ? '...' : 'Terapkan'}
            </button>
          </form>

          <form
            onSubmit={handleSaveTax}
            className="lg:col-span-3 flex items-end gap-2"
          >
            <div className="flex-1">
              <label
                htmlFor="taxInput"
                className="block text-[11px] font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1"
              >
                Pajak (%)
              </label>
              <input
                id="taxInput"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={taxPercent}
                onChange={(e) => setTaxPercent(e.target.value)}
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-[#F5B700] hover:bg-[#E0A800] text-[#3E2314] px-3 py-2 text-xs font-extrabold cursor-pointer shrink-0"
            >
              Simpan
            </button>
          </form>

          <div className="lg:col-span-4 space-y-1.5">
            <form onSubmit={handleAddTopping} className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Topping (Crispy &amp; Cake)
                </label>
                <input
                  type="text"
                  value={newTopping}
                  onChange={(e) => setNewTopping(e.target.value)}
                  placeholder="Tambah topping..."
                  className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] px-3 py-1.5 text-xs font-extrabold cursor-pointer shrink-0"
              >
                +
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {toppingList.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] border border-[#EAD9C6] dark:border-[#4A2B18] text-[#3E2314] dark:text-[#FFF8F1] px-2.5 py-0.5 text-[11px] font-bold"
                >
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTopping(t)}
                    aria-label={`Hapus ${t}`}
                    className="text-[#8E6B53] hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Kartu Daftar Produk */}
        <section className="bg-white dark:bg-[#1E120B] rounded-2xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-xs overflow-hidden">
          <div className="p-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F2E6D8] dark:border-[#3E2314]">
            <h2 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
              Daftar Produk
            </h2>

            <div className="relative w-full sm:w-72">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[#8E6B53]">
                <Search size={15} />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari produk, kategori, atau topping..."
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] pl-10 pr-3.5 py-2 text-xs"
              />
            </div>
          </div>

          {/* Filter Kategori */}
          <div className="px-4 sm:px-6 py-3 bg-[#FFFDF9] dark:bg-[#24150C] border-b border-[#F2E6D8] dark:border-[#3E2314] flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`rounded-full px-3.5 py-1 text-xs font-bold cursor-pointer whitespace-nowrap ${
                filterCategory === 'all'
                  ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                  : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#5A3825] dark:text-[#EAD8C5]'
              }`}
            >
              Semua
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilterCategory(c.id)}
                className={`rounded-full px-3.5 py-1 text-xs font-bold cursor-pointer whitespace-nowrap ${
                  String(filterCategory) === String(c.id)
                    ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                    : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#5A3825] dark:text-[#EAD8C5]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="p-5 space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-14 rounded-xl bg-[#FFF5E8] dark:bg-[#2B170C] animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="p-8 text-center text-xs sm:text-sm text-[#7A5842] dark:text-[#C7AC92]">
              Belum ada data produk.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#FFFDF9] dark:bg-[#24150C] border-b border-[#EFE2D3] dark:border-[#3E2314] text-[11px] font-bold uppercase tracking-wider text-[#7A5842] dark:text-[#C7AC92]">
                      <th className="py-3.5 px-4 sm:px-6 w-14">NO</th>
                      <th className="py-3.5 px-4">PRODUK</th>
                      <th className="py-3.5 px-4">KATEGORI</th>
                      <th className="py-3.5 px-4">TOPPING</th>
                      <th className="py-3.5 px-4">HARGA</th>
                      <th className="py-3.5 px-4">STATUS</th>
                      <th className="py-3.5 px-4 sm:px-6 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2E6D8] dark:divide-[#2B170C]">
                    {paginatedProducts.map((p, idx) => {
                      const stKey = resolveStatus(p);
                      const stMeta = getStatusMeta(stKey);
                      const disc = Number(p.discount_percent || 0);
                      const catId = String(
                        p?.category_id ?? p?.category?.id ?? ''
                      );
                      const categoryName =
                        p?.category?.name ||
                        categoryMap.get(catId)?.name ||
                        'Brownies Crispy';

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-[#FFFDF9] dark:hover:bg-[#26160D] transition-colors"
                        >
                          <td className="py-4 px-4 sm:px-6 text-[#7A5842] dark:text-[#C7AC92] font-medium">
                            {startIndex + idx + 1}
                          </td>
                          <td className="py-4 px-4 font-bold text-[#3E2314] dark:text-[#FFF8F1]">
                            <div className="flex items-center gap-3">
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  className="w-10 h-10 rounded-lg object-cover shrink-0 border border-[#EFE2D3] dark:border-[#3E2314]"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-[#3E2314] text-[#F5B700] font-extrabold flex items-center justify-center shrink-0">
                                  {p.name?.slice(0, 1) || 'B'}
                                </div>
                              )}
                              <div>
                                <div className="leading-snug">{p.name}</div>
                                {disc > 0 && (
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                    Diskon {disc}%
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 text-[#6E4730] dark:text-[#C7AC92] whitespace-nowrap">
                            <span className="inline-flex items-center rounded-lg border border-[#E5D5C3] dark:border-[#4A2B18] bg-[#FFF5E8] dark:bg-[#2B170C] px-2.5 py-1 text-xs font-semibold text-[#3E2314] dark:text-[#FFF8F1]">
                              {categoryName}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-[#6E4730] dark:text-[#C7AC92]">
                            {p.topping || 'Polosan'}
                          </td>
                          <td className="py-4 px-4 font-extrabold text-[#9C6400] dark:text-[#F5B700] whitespace-nowrap">
                            {formatRupiah(p.price)}
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleQuickStatus(p)}
                              className="rounded-full border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFF5E8] dark:bg-[#2B170C] text-[#3E2314] dark:text-[#FFF8F1] px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              {busyId === p.id ? '...' : stMeta.label}
                            </button>
                          </td>
                          <td className="py-4 px-4 sm:px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                aria-label={`Edit ${p.name}`}
                                className="p-1.5 rounded-lg text-[#6E4730] dark:text-[#C7AC92] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] hover:text-[#3E2314] dark:hover:text-[#FFF8F1] cursor-pointer"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleDeleteProduct(p)}
                                aria-label={`Hapus ${p.name}`}
                                className="p-1.5 rounded-lg text-[#6E4730] dark:text-[#C7AC92] hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Footer Pagination */}
              <div className="px-4 sm:px-6 py-3.5 bg-[#FFFDF9] dark:bg-[#24150C] border-t border-[#EFE2D3] dark:border-[#3E2314] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#7A5842] dark:text-[#C7AC92]">
                <div className="flex items-center gap-2">
                  <span>Menampilkan</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Jumlah data per halaman"
                    className="rounded-lg border border-[#DFCBB6] dark:border-[#4A2B18] bg-white dark:bg-[#1E120B] text-[#3E2314] dark:text-[#FFF8F1] px-2 py-1 text-xs font-bold cursor-pointer"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                  <span>Data dari total {filteredProducts.length} data</span>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                    className="p-1.5 rounded-lg border border-[#EFE2D3] dark:border-[#3E2314] bg-white dark:bg-[#1E120B] text-[#3E2314] dark:text-[#FFF8F1] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft size={15} />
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
                    className="p-1.5 rounded-lg border border-[#EFE2D3] dark:border-[#3E2314] bg-white dark:bg-[#1E120B] text-[#3E2314] dark:text-[#FFF8F1] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Modal Tambah / Edit Produk */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/55 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-xl border border-[#EFE2D3] dark:border-[#3E2314] space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                {formData.id ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg text-[#6E4730] dark:text-[#C7AC92] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {modalNotice && (
              <div
                className={`rounded-xl px-3.5 py-2 text-xs font-bold flex items-center justify-between gap-2 border ${
                  modalNotice.type === 'error'
                    ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {modalNotice.type === 'error' ? (
                    <AlertCircle size={14} className="shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="shrink-0" />
                  )}
                  <span>{modalNotice.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setModalNotice(null)}
                  className="underline cursor-pointer shrink-0"
                >
                  OK
                </button>
              </div>
            )}

            <div className="flex items-center gap-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3">
              {formData.imagePreview ? (
                <img
                  src={formData.imagePreview}
                  alt="Preview"
                  className="w-14 h-14 rounded-xl object-cover shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl bg-[#3E2314] text-[#F5B700] flex items-center justify-center shrink-0">
                  <ImagePlus size={20} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Gambar Produk
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="block w-full text-[11px] text-[#6E4730] dark:text-[#C7AC92] cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                Nama Produk
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="Contoh: Original Brownies Crispy / Brownies Box Mix"
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Kategori
                </label>
                <select
                  value={formData.category_id}
                  onChange={(e) => {
                    const nextCatId = e.target.value;
                    const nextKind = getCatKind(nextCatId, categories);
                    setFormData((p) => ({
                      ...p,
                      category_id: nextCatId,
                      selectedToppings: isCustomOnlyKind(nextKind)
                        ? []
                        : p.selectedToppings,
                      customTopping: isCustomOnlyKind(nextKind)
                        ? p.customTopping
                        : '',
                    }));
                  }}
                  className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Harga
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  required
                  value={formData.price}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, price: e.target.value }))
                  }
                  placeholder="20000"
                  className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Kategori baru (opsional)..."
                className="flex-1 rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="rounded-xl bg-[#FFF5E8] dark:bg-[#2B170C] border border-[#DFCBB6] dark:border-[#4A2B18] text-[#3E2314] dark:text-[#F5B700] px-3 py-1.5 text-xs font-bold cursor-pointer shrink-0"
              >
                + Kategori
              </button>
            </div>

            <div className="space-y-2 rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3">
              {customOnly ? (
                <div>
                  <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                    Custom Topping / Varian Cake
                  </label>
                  <input
                    type="text"
                    value={formData.customTopping}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        customTopping: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Keju, Almond atau Custom tanpa buah"
                    className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-white dark:bg-[#1E120B] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-2 text-xs"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92]">
                      Pilih Topping Tersedia (Maks. 3)
                    </label>
                    <span className="text-[10px] font-bold text-[#9C6400] dark:text-[#F5B700]">
                      {formData.selectedToppings.length}/3 dipilih
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {toppingList.map((t) => {
                      const active = formData.selectedToppings.includes(t);
                      const disabled =
                        !active && formData.selectedToppings.length >= 3;
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={disabled}
                          onClick={() => togglePresetTopping(t)}
                          className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer disabled:opacity-40 ${
                            active
                              ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] border-[#3E2314]'
                              : 'bg-white dark:bg-[#1E120B] text-[#5A3825] dark:text-[#EAD8C5] border-[#DFCBB6] dark:border-[#4A2B18]'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Diskon (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.discount_percent}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      discount_percent: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                  Status
                </label>
                <select
                  value={formData.status}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, status: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-2 text-xs"
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                Keterangan / Ukuran
              </label>
              <input
                type="text"
                value={formData.diet_label}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, diet_label: e.target.value }))
                }
                placeholder="Contoh: Isi 100 gr / Ukuran 21x10 cm / 10cm / 20cm"
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="flex-1 rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] text-[#6E4730] dark:text-[#EAD8C5] py-2.5 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PosLayout>
  );
}