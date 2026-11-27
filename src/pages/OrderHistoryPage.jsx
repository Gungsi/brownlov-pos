import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { db } from '../firebase/config';
import PosLayout from '../layouts/PosLayout';

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const toMillis = (rawDate) => {
  if (!rawDate) return 0;
  if (typeof rawDate?.toMillis === 'function') return rawDate.toMillis();
  if (typeof rawDate?.toDate === 'function') return rawDate.toDate().getTime();
  const ms = new Date(rawDate).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const formatDateTime = (rawDate) => {
  const ms = toMillis(rawDate);
  if (!ms) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
};

export default function OrderHistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    setLoading(true);
    setErrorMsg('');

    const q = query(collection(db, 'orders'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort(
            (a, b) =>
              toMillis(b.createdAt || b.created_at) -
              toMillis(a.createdAt || a.created_at)
          );
        setOrders(list);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(
          err?.message || 'Gagal memuat riwayat pesanan dari Firebase Firestore.'
        );
        setLoading(false);
      }
    );

    return () => unsub();
  }, [refreshTick]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const status = o.status || 'paid';
      const matchStatus = statusFilter === 'all' || status === statusFilter;
      const matchSearch =
        !q ||
        String(o.invoice_number || '')
          .toLowerCase()
          .includes(q) ||
        String(o.payment_method || '')
          .toLowerCase()
          .includes(q) ||
        String(o.order_type || '')
          .toLowerCase()
          .includes(q) ||
        String(o.cashier_name || '')
          .toLowerCase()
          .includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, search, statusFilter]);

  return (
    <PosLayout
      title="Riwayat Transaksi"
      breadcrumbCurrent="Riwayat"
      backTo="/pos"
      backLabel="Kasir"
      onRefresh={() => setRefreshTick((t) => t + 1)}
    >
      <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="bg-white dark:bg-[#1E120B] rounded-3xl border border-[#EFE2D3] dark:border-[#3E2314] p-4 sm:p-6 space-y-4 transition-colors duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                Daftar Pesanan
              </h2>
              <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                {filteredOrders.length} transaksi tercatat di Firebase
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {['all', 'paid', 'failed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                    statusFilter === st
                      ? 'bg-[#3E2314] dark:bg-[#F5B700] text-[#FFF8F1] dark:text-[#2B170C]'
                      : 'bg-[#FFF5E8] dark:bg-[#2B170C] text-[#6E4730] dark:text-[#EAD8C5]'
                  }`}
                >
                  {st === 'all' ? 'Semua' : st === 'paid' ? 'Berhasil' : 'Gagal'}
                </button>
              ))}
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari invoice / metode..."
                className="rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] px-3 py-1.5 text-xs text-[#2B170C] dark:text-[#FFF8F1]"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-3 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
              Memuat riwayat dari Firebase...
            </p>
          ) : filteredOrders.length === 0 ? (
            <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
              Belum ada transaksi.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const isFailed = order.status === 'failed';
                return (
                  <div
                    key={order.id}
                    className="rounded-2xl bg-[#FFFDF9] dark:bg-[#2B170C] border border-[#EFE2D3] dark:border-[#3E2314] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[#3E2314] dark:text-[#FFF8F1]">
                          {order.invoice_number || order.id}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isFailed
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isFailed ? 'Gagal / Belum Bayar' : 'Lunas'}
                        </span>
                        <span className="text-xs font-semibold text-[#9C6400] dark:text-[#F5B700]">
                          {order.payment_method}
                        </span>
                      </div>
                      <p className="text-xs text-[#7A5842] dark:text-[#C7AC92]">
                        {formatDateTime(order.createdAt || order.created_at)} •{' '}
                        {order.order_type} • Kasir: {order.cashier_name || '-'}
                      </p>
                      {order.note && (
                        <p className="text-xs text-red-600">{order.note}</p>
                      )}
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="text-base font-extrabold text-[#3E2314] dark:text-[#F5B700]">
                        {formatRupiah(order.total_amount)}
                      </p>
                      <p className="text-[11px] text-[#7A5842] dark:text-[#C7AC92]">
                        {Array.isArray(order.items) ? order.items.length : 0}{' '}
                        item
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </PosLayout>
  );
}