import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  X,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import PosLayout from '../layouts/PosLayout';

const DRAFT_STORAGE_KEY = 'brownlov_checkout_draft';
const TAX_STORAGE_KEY = 'brownlov_tax_rate';
const PAYMENT_STORAGE_KEY = 'brownlov_payment_settings';

const ORDER_TYPES = [
  { id: 'Take away', label: 'Take Away' },
  { id: 'Dine in', label: 'Dine In' },
];

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const getTaxRate = () => {
  try {
    const saved = localStorage.getItem(TAX_STORAGE_KEY);
    if (saved !== null && saved !== '') {
      const parsed = Number(saved);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        return parsed > 1 ? parsed / 100 : parsed;
      }
    }
  } catch {
    // Abaikan error storage
  }
  return 0.05;
};

const readPaymentSettings = () => {
  try {
    const raw = localStorage.getItem(PAYMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
        qrisImage: parsed?.qrisImage || '',
      };
    }
  } catch {
    // Abaikan error storage
  }
  return { accounts: [], qrisImage: '' };
};

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

export default function CheckoutPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [cart, setCart] = useState(() => {
    const stateData = location.state || {};
    if (Array.isArray(stateData.cart) && stateData.cart.length > 0) {
      return stateData.cart;
    }
    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed.cart) ? parsed.cart : [];
      }
    } catch {
      // Abaikan error parse sessionStorage
    }
    return [];
  });

  const [tableCode] = useState(() => {
    const stateData = location.state || {};
    if (Array.isArray(stateData.cart) && stateData.cart.length > 0) {
      return stateData.tableCode || '';
    }
    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed.tableCode || '';
      }
    } catch {
      // Abaikan error parse sessionStorage
    }
    return '';
  });

  const [paymentSettings, setPaymentSettings] = useState(() =>
    readPaymentSettings()
  );

  useEffect(() => {
    const syncPayments = () => setPaymentSettings(readPaymentSettings());
    syncPayments();
    window.addEventListener('focus', syncPayments);
    window.addEventListener('storage', syncPayments);
    return () => {
      window.removeEventListener('focus', syncPayments);
      window.removeEventListener('storage', syncPayments);
    };
  }, [location.pathname]);

  useEffect(() => {
    try {
      if (cart.length > 0) {
        sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ cart, tableCode })
        );
      } else {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // Abaikan error storage
    }
  }, [cart, tableCode]);

  const availableMethods = useMemo(() => {
    const list = [{ id: 'Cash', label: 'Tunai' }];
    if (paymentSettings.qrisImage) {
      list.push({ id: 'QRIS', label: 'QRIS' });
    }
    if (paymentSettings.accounts.length > 0) {
      list.push({ id: 'Transfer', label: 'Transfer' });
    }
    return list;
  }, [paymentSettings]);

  const taxRate = useMemo(() => getTaxRate(), []);
  const taxPercentLabel = Math.round(taxRate * 100);

  const subtotalAmount = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );

  const taxAmount = useMemo(
    () => Math.round(subtotalAmount * taxRate),
    [subtotalAmount, taxRate]
  );

  const totalAmount = useMemo(
    () => subtotalAmount + taxAmount,
    [subtotalAmount, taxAmount]
  );

  const [orderType, setOrderType] = useState(ORDER_TYPES[0].id);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('verified');
  const [proofImage, setProofImage] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedOrder, setCompletedOrder] = useState(null);

  useEffect(() => {
    const isStillAvailable = availableMethods.some(
      (m) => m.id === paymentMethod
    );
    if (!isStillAvailable) {
      setPaymentMethod('Cash');
    }
  }, [availableMethods, paymentMethod]);

  useEffect(() => {
    if (paymentSettings.accounts.length === 0) {
      setSelectedAccountId('');
      return;
    }
    const exists = paymentSettings.accounts.some(
      (a) => String(a.id) === String(selectedAccountId)
    );
    if (!exists) {
      setSelectedAccountId(String(paymentSettings.accounts[0].id));
    }
  }, [paymentSettings.accounts, selectedAccountId]);

  useEffect(() => {
    setVerificationStatus('verified');
    setProofImage('');
    setVerificationNote('');
    setErrorMsg('');
  }, [paymentMethod, selectedAccountId]);

  const selectedAccount = useMemo(
    () =>
      paymentSettings.accounts.find(
        (a) => String(a.id) === String(selectedAccountId)
      ) ||
      paymentSettings.accounts[0] ||
      null,
    [paymentSettings.accounts, selectedAccountId]
  );

  const handleUpdateQty = (lineKey, delta) => {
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

  const handleRemoveItem = (lineKey) => {
    setCart((prev) => prev.filter((item) => item.lineKey !== lineKey));
  };

  const handleProofUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setProofImage(dataUrl);
    } catch {
      setErrorMsg('Gagal membaca file bukti.');
    }
  };

  const numericPaid = Number(paidAmount || 0);
  const changeAmount =
    paymentMethod === 'Cash' ? Math.max(0, numericPaid - totalAmount) : 0;

  const isDigitalMethod =
    paymentMethod === 'QRIS' || paymentMethod === 'Transfer';

  const canPay =
    cart.length > 0 &&
    !submitting &&
    (paymentMethod !== 'Cash' || numericPaid >= totalAmount);

  const handlePayOrder = async (e) => {
    e.preventDefault();
    if (!canPay) return;

    const resolvedPaymentLabel =
      paymentMethod === 'Transfer' && selectedAccount
        ? `Transfer (${selectedAccount.provider} - ${selectedAccount.number})`
        : paymentMethod;

    const invoiceNumber = `ORD-${Date.now().toString().slice(-6)}`;
    const normalizedItems = cart.map((item) => ({
      product_id: item.product_id,
      name: item.name,
      quantity: Number(item.quantity || 1),
      qty: Number(item.quantity || 1),
      topping: item.topping || '',
      unit_price: Number(item.unit_price || 0),
      line_total: Number(item.unit_price || 0) * Number(item.quantity || 1),
    }));

    setSubmitting(true);
    setErrorMsg('');

    try {
      if (isDigitalMethod && verificationStatus === 'failed') {
        await addDoc(collection(db, 'orders'), {
          invoice_number: invoiceNumber,
          status: 'failed',
          order_type: orderType,
          table_code: tableCode || '-',
          payment_method: resolvedPaymentLabel,
          subtotal: subtotalAmount,
          tax: taxAmount,
          total_amount: totalAmount,
          paid_amount: 0,
          change_amount: 0,
          note:
            verificationNote.trim() ||
            `Pembayaran ${resolvedPaymentLabel} gagal / tidak sesuai / belum dibayar`,
          proof_image: proofImage || '',
          cashier_uid: user?.uid || '',
          cashier_name: user?.name || 'Kasir',
          items: normalizedItems,
          created_at: new Date().toISOString(),
          createdAt: serverTimestamp(),
        });

        setErrorMsg(
          `Transaksi GAGAL (${resolvedPaymentLabel}): dicatat ke riwayat Firebase sebagai belum bayar.`
        );
        return;
      }

      const finalPaid = paymentMethod === 'Cash' ? numericPaid : totalAmount;

      const docRef = await addDoc(collection(db, 'orders'), {
        invoice_number: invoiceNumber,
        status: 'paid',
        order_type: orderType,
        table_code: tableCode || '-',
        payment_method: resolvedPaymentLabel,
        subtotal: subtotalAmount,
        tax: taxAmount,
        total_amount: totalAmount,
        paid_amount: finalPaid,
        change_amount: changeAmount,
        cashier_uid: user?.uid || '',
        cashier_name: user?.name || 'Kasir',
        items: normalizedItems,
        created_at: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });

      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      setCart([]);

      setCompletedOrder({
        id: docRef.id,
        invoiceNumber,
        orderType,
        tableCode: tableCode || '-',
        paymentMethod: resolvedPaymentLabel,
        subtotalAmount,
        taxAmount,
        totalAmount,
        paidAmount: finalPaid,
        changeAmount,
        items: normalizedItems,
      });
    } catch (err) {
      setErrorMsg(
        err?.message || 'Gagal menyimpan transaksi ke Firebase Firestore.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewOrder = () => {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    navigate('/pos', { replace: true });
  };

  return (
    <PosLayout
      title="Pembayaran"
      breadcrumbCurrent="Pembayaran"
      backTo="/pos"
      backLabel="Menu"
    >
      <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {completedOrder ? (
          <div className="max-w-2xl mx-auto bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-7 space-y-5 transition-colors duration-200">
            <div className="border-b border-[#F2E6D8] dark:border-[#3E2314] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold px-3 py-1 mb-1.5 print:hidden">
                  <CheckCircle2 size={13} />
                  <span>Pembayaran Berhasil</span>
                </span>
                <h2 className="text-lg sm:text-xl font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                  Struk Transaksi
                </h2>
                <p className="text-xs text-[#7A5842] dark:text-[#C7AC92] mt-0.5">
                  No:{' '}
                  <span className="font-semibold text-[#2B170C] dark:text-[#FFF8F1]">
                    {completedOrder.invoiceNumber}
                  </span>{' '}
                  - Antrean:{' '}
                  <span className="font-semibold text-[#2B170C] dark:text-[#FFF8F1]">
                    {completedOrder.tableCode}
                  </span>{' '}
                  - Tipe:{' '}
                  <span className="font-semibold text-[#2B170C] dark:text-[#FFF8F1]">
                    {completedOrder.orderType}
                  </span>
                </p>
              </div>
              <span className="self-start sm:self-center rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] border border-[#EAD9C6] dark:border-[#4A2B18] px-3.5 py-1.5 text-xs font-extrabold text-[#3E2314] dark:text-[#F5B700] uppercase">
                {completedOrder.paymentMethod}
              </span>
            </div>

            <div className="space-y-2">
              {completedOrder.items.map((item, idx) => (
                <div
                  key={item.product_id || idx}
                  className="flex items-start justify-between gap-3 text-sm py-2.5 border-b border-[#FAF2E8] dark:border-[#2B170C]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#3E2314] dark:text-[#FFF8F1] leading-snug">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                      {item.topping ? `Topping: ${item.topping} • ` : ''}
                      {item.qty}x @ {formatRupiah(item.unit_price)}
                    </p>
                  </div>
                  <span className="font-bold text-[#3E2314] dark:text-[#FFF8F1] shrink-0">
                    {formatRupiah(item.line_total)}
                  </span>
                </div>
              ))}
            </div>

            <div className="bg-[#FFFDF9] dark:bg-[#2B170C] rounded-2xl border border-[#EFE2D3] dark:border-[#3E2314] p-4 space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between text-[#6E4730] dark:text-[#C7AC92]">
                <span>Subtotal</span>
                <span>{formatRupiah(completedOrder.subtotalAmount)}</span>
              </div>
              <div className="flex justify-between text-[#6E4730] dark:text-[#C7AC92]">
                <span>Pajak ({taxPercentLabel}%)</span>
                <span>{formatRupiah(completedOrder.taxAmount)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#3E2314] dark:text-[#FFF8F1] pt-1.5 border-t border-[#EFE2D3] dark:border-[#3E2314]">
                <span>Total Bayar</span>
                <span>{formatRupiah(completedOrder.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-[#6E4730] dark:text-[#C7AC92]">
                <span>Uang Diterima</span>
                <span>{formatRupiah(completedOrder.paidAmount)}</span>
              </div>
              <div className="flex justify-between font-extrabold text-emerald-700 dark:text-emerald-400 pt-2 border-t border-[#EFE2D3] dark:border-[#3E2314]">
                <span>Kembalian</span>
                <span>{formatRupiah(completedOrder.changeAmount)}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-[#3E2314] dark:border-[#F5B700] text-[#3E2314] dark:text-[#F5B700] hover:bg-[#FFF5E8] dark:hover:bg-[#2B170C] font-extrabold py-3 text-xs sm:text-sm transition cursor-pointer"
              >
                <Printer size={16} />
                <span>Cetak Struk</span>
              </button>
              <button
                type="button"
                onClick={handleNewOrder}
                className="flex-1 rounded-full bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-[#FFF8F1] dark:text-[#2B170C] font-extrabold py-3 text-xs sm:text-sm transition cursor-pointer"
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        ) : cart.length === 0 ? (
          <div className="max-w-md mx-auto bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] p-6 sm:p-8 text-center space-y-3 shadow-sm transition-colors duration-200">
            <h2 className="text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
              Keranjang masih kosong
            </h2>
            <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
              Silakan pilih menu di halaman Kasir POS terlebih dahulu.
            </p>
            <Link
              to="/pos"
              state={{ cart, tableCode }}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] text-[#FFF8F1] dark:text-[#2B170C] px-5 py-2.5 text-xs font-extrabold transition"
            >
              <ShoppingBag size={14} />
              <span>Tambah Menu di Kasir POS</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Kolom Kiri: Keranjang */}
            <section className="lg:col-span-7 bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-6 space-y-4 transition-colors duration-200">
              <div className="flex items-center justify-between gap-2 pb-1">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                    Keranjang Pesanan
                  </h2>
                  <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                    {cart.reduce((sum, i) => sum + Number(i.quantity || 0), 0)}{' '}
                    item
                    {tableCode ? (
                      <>
                        {' '}
                        - Antrean{' '}
                        <span className="font-bold text-[#9C6400] dark:text-[#F5B700]">
                          {tableCode}
                        </span>
                      </>
                    ) : null}
                  </p>
                </div>

                <Link
                  to="/pos"
                  state={{ cart, tableCode }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5E8] dark:bg-[#2B170C] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] text-[#3E2314] dark:text-[#F5B700] border border-[#EAD9C6] dark:border-[#4A2B18] px-3.5 py-1.5 text-xs font-extrabold transition shrink-0 whitespace-nowrap"
                >
                  <Plus size={14} />
                  <span>Tambah Menu di Kasir POS</span>
                </Link>
              </div>

              <div className="space-y-3">
                {cart.map((item) => {
                  const lineTotal =
                    Number(item.unit_price || 0) * Number(item.quantity || 0);
                  const initial =
                    String(item.name || 'B')
                      .trim()
                      .charAt(0)
                      .toUpperCase() || 'B';

                  return (
                    <div
                      key={item.lineKey}
                      className="flex items-center gap-3 sm:gap-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3 sm:p-3.5 shadow-2xs transition"
                    >
                      <div className="flex flex-col items-center justify-between rounded-xl border border-[#E5D3BF] dark:border-[#4A2B18] bg-white dark:bg-[#1E120B] py-1 px-1.5 shrink-0 select-none">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.lineKey, 1)}
                          aria-label={`Tambah jumlah ${item.name}`}
                          className="p-0.5 text-[#6E4730] dark:text-[#C7AC92] hover:text-[#3E2314] dark:hover:text-[#F5B700] cursor-pointer"
                        >
                          <Plus size={12} />
                        </button>
                        <span className="text-xs font-extrabold text-[#2B170C] dark:text-[#FFF8F1] py-0.5 leading-none">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.lineKey, -1)}
                          aria-label={`Kurangi jumlah ${item.name}`}
                          className="p-0.5 text-[#6E4730] dark:text-[#C7AC92] hover:text-[#3E2314] dark:hover:text-[#F5B700] cursor-pointer"
                        >
                          <Minus size={12} />
                        </button>
                      </div>

                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover shrink-0 border border-[#EAD9C6] dark:border-[#4A2B18]"
                        />
                      ) : (
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#3E2314] dark:bg-[#1E120B] text-[#F5B700] border border-[#4A2B18] font-extrabold text-lg flex items-center justify-center shrink-0">
                          {initial}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm sm:text-base font-extrabold text-[#2B170C] dark:text-[#FFF8F1] leading-snug truncate">
                            {item.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.lineKey)}
                            title="Hapus item"
                            aria-label={`Hapus ${item.name}`}
                            className="w-6 h-6 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80 flex items-center justify-center shrink-0 cursor-pointer transition"
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs sm:text-sm font-extrabold text-[#9C6400] dark:text-[#F5B700]">
                            {formatRupiah(lineTotal)}
                          </span>
                          <span className="text-[11px] text-[#7A5842] dark:text-[#C7AC92]">
                            @{formatRupiah(item.unit_price)}
                          </span>
                        </div>

                        {item.topping && (
                          <div className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF2E2] dark:bg-[#1E120B] border border-[#EAD9C6] dark:border-[#4A2B18] px-2 py-0.5 text-[11px] font-semibold text-[#6E4730] dark:text-[#C7AC92]">
                              <span>Topping: {item.topping}</span>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#EFE2D3] dark:border-[#3E2314] space-y-2 text-xs sm:text-sm">
                <div className="flex items-center justify-between text-[#6E4730] dark:text-[#C7AC92]">
                  <span>Subtotal Item</span>
                  <span className="font-semibold text-[#2B170C] dark:text-[#FFF8F1]">
                    {formatRupiah(subtotalAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#6E4730] dark:text-[#C7AC92]">
                  <span>Pajak ({taxPercentLabel}%)</span>
                  <span className="font-semibold text-[#2B170C] dark:text-[#FFF8F1]">
                    {formatRupiah(taxAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-[#EFE2D3] dark:border-[#3E2314]">
                  <span className="text-sm sm:text-base font-extrabold text-[#2B170C] dark:text-[#FFF8F1]">
                    Total Tagihan
                  </span>
                  <span className="text-base sm:text-xl font-extrabold text-[#9C6400] dark:text-[#F5B700]">
                    {formatRupiah(totalAmount)}
                  </span>
                </div>
              </div>
            </section>

            {/* Kolom Kanan: Form Pembayaran */}
            <form
              onSubmit={handlePayOrder}
              className="lg:col-span-5 bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] shadow-sm p-4 sm:p-6 space-y-4 lg:sticky lg:top-20 transition-colors duration-200"
            >
              <h2 className="text-base font-extrabold text-[#3E2314] dark:text-[#FFF8F1] border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
                Detail Pembayaran
              </h2>

              {errorMsg && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 font-medium flex items-start gap-2">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1.5">
                  Tipe Pesanan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ORDER_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setOrderType(t.id)}
                      className={`rounded-full py-2 px-3 text-xs font-extrabold border transition cursor-pointer ${
                        orderType === t.id
                          ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] border-[#3E2314] dark:border-[#F5B700]'
                          : 'bg-[#FFFDF9] dark:bg-[#2B170C] text-[#6E4730] dark:text-[#EAD8C5] border-[#DFCBB6] dark:border-[#4A2B18] hover:bg-[#FFF5E8] dark:hover:bg-[#3E2314]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1.5">
                  Metode Pembayaran
                </label>
                <div
                  className={`grid gap-2 ${
                    availableMethods.length === 1
                      ? 'grid-cols-1'
                      : availableMethods.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                  }`}
                >
                  {availableMethods.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`rounded-full py-2 px-2 text-xs font-extrabold border transition cursor-pointer ${
                        paymentMethod === m.id
                          ? 'bg-[#F5B700] text-[#3E2314] border-[#E0A800] shadow-2xs'
                          : 'bg-[#FFFDF9] dark:bg-[#2B170C] text-[#6E4730] dark:text-[#EAD8C5] border-[#DFCBB6] dark:border-[#4A2B18] hover:bg-[#FFF5E8] dark:hover:bg-[#3E2314]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === 'Cash' && (
                <div className="space-y-2.5">
                  <label
                    htmlFor="paidInput"
                    className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92]"
                  >
                    Uang Diterima (Rp)
                  </label>
                  <input
                    id="paidInput"
                    type="number"
                    min="0"
                    step="500"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="Contoh: 50000"
                    className="w-full rounded-2xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] placeholder:text-[#A58972] px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#F5B700] transition"
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {[20000, 50000, 100000].map((nominal) => (
                      <button
                        key={nominal}
                        type="button"
                        onClick={() => setPaidAmount(String(nominal))}
                        className="rounded-full bg-[#FFF2E2] dark:bg-[#2B170C] hover:bg-[#F8E2C8] dark:hover:bg-[#3E2314] text-[#3E2314] dark:text-[#EAD8C5] border border-transparent dark:border-[#4A2B18] px-2 py-1.5 text-[11px] font-bold cursor-pointer transition"
                      >
                        {formatRupiah(nominal)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPaidAmount(String(totalAmount))}
                      className="rounded-full bg-[#FFF2E2] dark:bg-[#2B170C] hover:bg-[#F8E2C8] dark:hover:bg-[#3E2314] text-[#3E2314] dark:text-[#EAD8C5] border border-transparent dark:border-[#4A2B18] px-2 py-1.5 text-[11px] font-bold cursor-pointer transition"
                    >
                      Uang Pas
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs sm:text-sm font-bold pt-2 px-3.5 py-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314]">
                    <span className="text-[#6E4730] dark:text-[#C7AC92]">
                      Kembalian
                    </span>
                    <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(changeAmount)}
                    </span>
                  </div>
                </div>
              )}

              {paymentMethod === 'QRIS' && paymentSettings.qrisImage && (
                <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3.5 text-center space-y-2.5">
                  <p className="text-xs font-bold text-[#3E2314] dark:text-[#FFF8F1]">
                    Scan QRIS Resmi ({formatRupiah(totalAmount)})
                  </p>
                  <img
                    src={paymentSettings.qrisImage}
                    alt="Kode QRIS Pembayaran"
                    className="max-h-52 w-auto mx-auto rounded-xl object-contain"
                  />
                </div>
              )}

              {paymentMethod === 'Transfer' && paymentSettings.accounts.length > 0 && (
                <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3.5 space-y-2.5 text-xs">
                  <div className="font-bold text-[#3E2314] dark:text-[#FFF8F1]">
                    Tujuan Transfer / E-Wallet
                  </div>

                  {paymentSettings.accounts.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {paymentSettings.accounts.map((acc) => {
                        const active = String(acc.id) === String(selectedAccount?.id);
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => setSelectedAccountId(String(acc.id))}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer transition ${
                              active
                                ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] border-transparent'
                                : 'bg-white dark:bg-[#1E120B] text-[#6E4730] dark:text-[#C7AC92] border-[#DFCBB6] dark:border-[#4A2B18]'
                            }`}
                          >
                            {acc.provider}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedAccount && (
                    <div className="rounded-xl bg-white dark:bg-[#1E120B] border border-[#EFE2D3] dark:border-[#3E2314] p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#9C6400] dark:text-[#F5B700]">
                        {selectedAccount.provider}
                      </div>
                      <div className="text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                        {selectedAccount.number}
                      </div>
                      {selectedAccount.holder && (
                        <div className="text-[11px] text-[#7A5842] dark:text-[#C7AC92]">
                          a.n. {selectedAccount.holder}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isDigitalMethod && (
                <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-3.5 space-y-2.5 text-xs">
                  <div className="font-bold text-[#3E2314] dark:text-[#FFF8F1]">
                    Status Verifikasi {paymentMethod}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVerificationStatus('verified')}
                      className={`rounded-xl py-2 px-2.5 text-[11px] font-extrabold border cursor-pointer transition ${
                        verificationStatus === 'verified'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-[#1E120B] text-[#6E4730] dark:text-[#C7AC92] border-[#DFCBB6] dark:border-[#4A2B18]'
                      }`}
                    >
                      Berhasil / Sesuai
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationStatus('failed')}
                      className={`rounded-xl py-2 px-2.5 text-[11px] font-extrabold border cursor-pointer transition ${
                        verificationStatus === 'failed'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white dark:bg-[#1E120B] text-[#6E4730] dark:text-[#C7AC92] border-[#DFCBB6] dark:border-[#4A2B18]'
                      }`}
                    >
                      Gagal / Belum Bayar
                    </button>
                  </div>

                  {verificationStatus === 'failed' && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={verificationNote}
                        onChange={(e) => setVerificationNote(e.target.value)}
                        placeholder="Catatan (misal: kode tidak sesuai / belum masuk)"
                        className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-white dark:bg-[#1E120B] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-2 text-xs"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#6E4730] dark:text-[#C7AC92] cursor-pointer underline">
                        <span>{proofImage ? 'Ganti Bukti Gagal' : 'Lampiran Bukti Tidak Bayar'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleProofUpload}
                          className="hidden"
                        />
                      </label>
                      {proofImage && (
                        <img
                          src={proofImage}
                          alt="Bukti tidak bayar"
                          className="max-h-32 w-auto rounded-xl object-contain border border-[#EFE2D3] dark:border-[#3E2314]"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={!canPay}
                  className="w-full rounded-full bg-[#3E2314] dark:bg-[#F5B700] hover:bg-[#52301C] dark:hover:bg-[#E0A800] disabled:opacity-50 text-[#FFF8F1] dark:text-[#2B170C] font-extrabold py-3.5 px-5 text-xs sm:text-sm transition cursor-pointer shadow-md"
                >
                  {submitting
                    ? 'Memproses Pembayaran...'
                    : isDigitalMethod && verificationStatus === 'failed'
                    ? `Catat Gagal Bayar (${formatRupiah(totalAmount)})`
                    : `Konfirmasi Bayar (${formatRupiah(totalAmount)})`}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </PosLayout>
  );
}