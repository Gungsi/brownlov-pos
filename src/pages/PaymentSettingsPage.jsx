import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Landmark,
  Plus,
  QrCode,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PosLayout from '../layouts/PosLayout';

const PAYMENT_STORAGE_KEY = 'brownlov_payment_settings';

const PROVIDER_OPTIONS = [
  'BCA',
  'BNI',
  'BRI',
  'Mandiri',
  'BSI',
  'CIMB Niaga',
  'Permata',
  'GoPay',
  'OVO',
  'DANA',
  'ShopeePay',
  'LinkAja',
  'Lainnya (Ketik Manual)',
];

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

export default function PaymentSettingsPage() {
  const { user } = useAuth();

  const [paymentData, setPaymentData] = useState(() => readPaymentSettings());
  const [selectedProvider, setSelectedProvider] = useState('BCA');
  const [customProvider, setCustomProvider] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');

  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const persistData = (nextData, msg) => {
    setPaymentData(nextData);
    try {
      localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(nextData));
      setErrorMsg('');
      if (msg) setSuccessMsg(msg);
    } catch {
      setErrorMsg('Data terlalu besar untuk disimpan di browser.');
    }
  };

  useEffect(() => {
    setPaymentData(readPaymentSettings());
  }, []);

  const isManualProvider = selectedProvider === 'Lainnya (Ketik Manual)';

  const handleAddAccount = (e) => {
    e.preventDefault();
    const providerName = isManualProvider
      ? customProvider.trim()
      : selectedProvider.trim();
    const cleanNumber = accountNumber.trim();
    const cleanHolder = accountHolder.trim();

    if (!providerName || !cleanNumber) {
      setErrorMsg('Pilih/ketik bank atau e-wallet dan isi nomor rekening/tujuan.');
      return;
    }

    const newItem = {
      id: Date.now(),
      provider: providerName,
      number: cleanNumber,
      holder: cleanHolder,
    };

    const nextData = {
      ...paymentData,
      accounts: [...paymentData.accounts, newItem],
    };

    persistData(nextData, `Rekening/Wallet ${providerName} berhasil disimpan.`);
    setCustomProvider('');
    setAccountNumber('');
    setAccountHolder('');
  };

  const handleRemoveAccount = (id) => {
    const nextData = {
      ...paymentData,
      accounts: paymentData.accounts.filter((item) => item.id !== id),
    };
    persistData(nextData, 'Data rekening/wallet dihapus.');
  };

  const handleUploadQris = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const dataUrl = await fileToDataUrl(file);
      const nextData = {
        ...paymentData,
        qrisImage: dataUrl,
      };
      persistData(nextData, 'Gambar QRIS berhasil diupload.');
    } catch {
      setErrorMsg('Gagal membaca gambar QRIS.');
    }
  };

  const handleRemoveQris = () => {
    const nextData = {
      ...paymentData,
      qrisImage: '',
    };
    persistData(nextData, 'Gambar QRIS dihapus.');
  };

  return (
    <PosLayout
      title="Setting Pembayaran"
      breadcrumbCurrent="Setting Pembayaran"
      subtitle={
        <>
          Admin: <span className="font-semibold">{user?.name || 'Owner Brownlov'}</span>
        </>
      }
      onRefresh={() => setPaymentData(readPaymentSettings())}
      backTo="/pos"
      backLabel="← Menu"
    >
      <main className="p-3 sm:p-6 space-y-5 max-w-6xl mx-auto">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#3E2314] dark:text-[#FFF8F1]">
            Setting Pembayaran TF, E-Wallet &amp; QRIS
          </h1>
          <p className="text-xs sm:text-sm text-[#7A5842] dark:text-[#C7AC92]">
            Atur rekening bank &amp; e-wallet secara manual, serta upload gambar QRIS.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="font-bold underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg('')}
              className="font-bold underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Kolom Kiri: Input Manual Bank & E-Wallet */}
          <section className="lg:col-span-7 bg-white dark:bg-[#1E120B] rounded-2xl border border-[#EFE2D3] dark:border-[#3E2314] p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2.5 border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFF2E2] dark:bg-[#2B170C] text-[#9C6400] dark:text-[#F5B700] flex items-center justify-center shrink-0">
                <Landmark size={18} />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                  Transfer Bank &amp; E-Wallet
                </h2>
                <p className="text-[11px] text-[#7A5842] dark:text-[#C7AC92]">
                  Pilih bank/e-wallet atau ketik manual nomor tujuan &amp; nama penerima
                </p>
              </div>
            </div>

            <form onSubmit={handleAddAccount} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                    Bank / E-Wallet
                  </label>
                  <select
                    value={selectedProvider}
                    onChange={(e) => setSelectedProvider(e.target.value)}
                    className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3 py-2 text-xs font-semibold"
                  >
                    {PROVIDER_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                    No. Rekening / No. HP
                  </label>
                  <input
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="Contoh: 1234567890 / 0812..."
                    className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
                  />
                </div>
              </div>

              {isManualProvider && (
                <div>
                  <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                    Nama Bank / E-Wallet Manual
                  </label>
                  <input
                    type="text"
                    required
                    value={customProvider}
                    onChange={(e) => setCustomProvider(e.target.value)}
                    placeholder="Ketik nama bank atau e-wallet..."
                    className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-[#6E4730] dark:text-[#C7AC92] mb-1">
                    Atas Nama
                  </label>
                  <input
                    type="text"
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                    placeholder="Contoh: Brownlov Bakery"
                    className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] text-[#2B170C] dark:text-[#FFF8F1] px-3.5 py-2 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] px-4 py-2 text-xs font-extrabold cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>Simpan</span>
                </button>
              </div>
            </form>

            {/* Daftar Rekening & E-Wallet Tersimpan */}
            <div className="pt-2 space-y-2">
              <div className="text-xs font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Daftar Tersimpan ({paymentData.accounts.length})
              </div>

              {paymentData.accounts.length === 0 ? (
                <div className="rounded-xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-dashed border-[#DFCBB6] dark:border-[#4A2B18] p-4 text-center text-xs text-[#7A5842] dark:text-[#C7AC92]">
                  Belum ada rekening bank atau e-wallet yang ditambahkan.
                </div>
              ) : (
                <div className="divide-y divide-[#F2E6D8] dark:divide-[#2B170C] rounded-xl border border-[#EFE2D3] dark:border-[#3E2314] bg-[#FFFDF9] dark:bg-[#2B170C] px-3.5">
                  {paymentData.accounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-[#FFF1DC] dark:bg-[#3E2314] text-[#6E4730] dark:text-[#F5B700] px-2 py-0.5 text-[10px] font-extrabold">
                            {acc.provider}
                          </span>
                          <span className="font-extrabold text-[#3E2314] dark:text-[#FFF8F1] truncate">
                            {acc.number}
                          </span>
                        </div>
                        {acc.holder && (
                          <div className="text-[11px] text-[#7A5842] dark:text-[#C7AC92] mt-0.5 truncate">
                            a.n. {acc.holder}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveAccount(acc.id)}
                        aria-label={`Hapus ${acc.provider}`}
                        className="p-1.5 rounded-lg text-[#7A5842] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Kolom Kanan: Upload Gambar QRIS Saja */}
          <section className="lg:col-span-5 bg-white dark:bg-[#1E120B] rounded-2xl border border-[#EFE2D3] dark:border-[#3E2314] p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#F2E6D8] dark:border-[#3E2314] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFF2E2] dark:bg-[#2B170C] text-[#9C6400] dark:text-[#F5B700] flex items-center justify-center shrink-0">
                  <QrCode size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                    QRIS
                  </h2>
                  <p className="text-[11px] text-[#7A5842] dark:text-[#C7AC92]">
                    Upload gambar kode QRIS saja
                  </p>
                </div>
              </div>

              {paymentData.qrisImage && (
                <button
                  type="button"
                  onClick={handleRemoveQris}
                  aria-label="Hapus gambar QRIS"
                  className="p-1.5 rounded-lg text-[#7A5842] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>

            <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-dashed border-[#DFCBB6] dark:border-[#4A2B18] min-h-56 flex items-center justify-center p-3 overflow-hidden">
              {paymentData.qrisImage ? (
                <img
                  src={paymentData.qrisImage}
                  alt="Gambar QRIS"
                  className="max-h-64 w-auto rounded-xl object-contain"
                />
              ) : (
                <div className="text-center space-y-1.5 text-[#7A5842] dark:text-[#C7AC92]">
                  <ImagePlus size={28} className="mx-auto opacity-70" />
                  <p className="text-xs font-bold">Belum ada gambar QRIS</p>
                </div>
              )}
            </div>

            <label className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C] py-2.5 px-4 text-xs font-extrabold cursor-pointer hover:opacity-95 transition">
              <ImagePlus size={15} />
              <span>Upload Gambar QRIS</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadQris}
                className="hidden"
              />
            </label>
          </section>
        </div>
      </main>
    </PosLayout>
  );
}