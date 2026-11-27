import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  UserCheck,
} from 'lucide-react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { auth, db } from '../firebase/config';

const DEFAULT_ROLE = 'kasir';
const DEFAULT_REDIRECT = '/pos';

const isComEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.com$/i.test(String(value || '').trim());

const getFirebaseAuthErrorMessage = (code) => {
  switch (code) {
    case 'auth/invalid-email':
      return 'Format email tidak valid.';
    case 'auth/user-disabled':
      return 'Akun ini dinonaktifkan di Firebase Authentication.';
    case 'auth/user-not-found':
      return 'Email tersebut belum terdaftar di Firebase Authentication.';
    case 'auth/wrong-password':
      return 'Password yang dimasukkan salah.';
    case 'auth/invalid-credential':
      return 'Email belum terdaftar di Firebase atau password salah.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Tunggu sebentar lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Gagal terhubung ke server Firebase. Periksa koneksi internet Anda.';
    case 'auth/operation-not-allowed':
      return 'Login Email/Password belum diaktifkan di Firebase Console.';
    case 'auth/timeout':
      return 'Koneksi ke Firebase terlalu lama (timeout). Coba lagi.';
    default:
      return `Gagal masuk (${code || 'unknown-error'}). Periksa akun di Firebase Console.`;
  }
};

const withTimeout = (promise, ms = 8000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject({ code: 'auth/timeout' }), ms)
    ),
  ]);

export default function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [registeredAccounts, setRegisteredAccounts] = useState([]);

  useEffect(() => {
    const isDark = localStorage.getItem('theme') === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  useEffect(() => {
    let active = true;
    const loadRegisteredUsers = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'users'), limit(10)));
        if (!active) return;
        const list = snap.docs
          .map((d) => {
            const data = d.data() || {};
            return {
              id: d.id,
              email: data.email,
              name: data.name || '',
            };
          })
          .filter((u) => u.email);
        setRegisteredAccounts(list);
      } catch {
        // Jika Firestore rules membatasi baca sebelum login, abaikan secara halus
      }
    };
    loadRegisteredUsers();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg('');
    setSuccessMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!isComEmail(cleanEmail)) {
      setErrorMsg('Hanya email berakhiran .com yang diizinkan masuk.');
      return;
    }

    if (!password) {
      setErrorMsg('Password wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const cred = await withTimeout(
        signInWithEmailAndPassword(auth, cleanEmail, password),
        8000
      );

      let profileName =
        cred.user?.displayName || cleanEmail.split('@')[0] || 'Kasir';

      try {
        const userSnap = await withTimeout(
          getDoc(doc(db, 'users', cred.user.uid)),
          3000
        );
        if (userSnap.exists()) {
          const data = userSnap.data() || {};
          profileName = data.name || profileName;
        }
      } catch {
        // Tetap lanjut jika getDoc lambat atau belum ada
      }

      const cachedUser = {
        uid: cred.user.uid,
        email: cred.user.email || cleanEmail,
        name: profileName,
        role: DEFAULT_ROLE,
      };

      try {
        localStorage.setItem('user', JSON.stringify(cachedUser));
      } catch {
        // Abaikan error storage
      }

      setSuccessMsg(`Berhasil masuk sebagai ${profileName}. Membuka kasir...`);
      navigate(DEFAULT_REDIRECT, { replace: true });
    } catch (err) {
      setErrorMsg(getFirebaseAuthErrorMessage(err?.code));
    } finally {
      setSubmitting(false);
    }
  };

  const selectAccount = (targetEmail) => {
    setEmail(targetEmail);
    setPassword('password123');
    setErrorMsg('');
    setSuccessMsg(`Akun ${targetEmail} dipilih. Silakan klik Masuk ke Kasir.`);
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#FFF8F1] dark:bg-[#120A06] flex items-center justify-center p-4 sm:p-6 overflow-y-auto transition-colors duration-200">
      <div className="w-full max-w-md bg-white dark:bg-[#1E120B] rounded-2xl sm:rounded-3xl shadow-xl border border-[#EFE2D3] dark:border-[#3E2314] overflow-hidden my-auto">
        {/* Header Brand Brownlov */}
        <div className="bg-[#3E2314] text-[#FFF8F1] px-6 sm:px-8 py-6 sm:py-7 text-center">
          <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto mb-3 rounded-2xl bg-[#F5B700] text-[#3E2314] flex items-center justify-center font-extrabold text-xl sm:text-2xl shadow-sm">
            B
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide">
            Brownlov POS
          </h1>
          <p className="text-xs sm:text-sm text-[#EAD8C5] mt-1">
            Selamat datang! Silakan masuk untuk memulai transaksi.
          </p>
        </div>

        {/* Form Login */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-4 sm:space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 font-medium flex items-start gap-2"
            >
              <AlertCircle size={17} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 px-4 py-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-medium flex items-start gap-2"
            >
              <CheckCircle2 size={17} className="shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="block text-xs sm:text-sm font-semibold text-[#3E2314] dark:text-[#FFF8F1] mb-1.5"
            >
              Email Kasir (.com)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-[#8E6B53] dark:text-[#C7AC92]">
                <Mail size={18} />
              </span>
              <input
                id="email"
                type="email"
                required
                disabled={submitting}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kasir@brownlov.com"
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] pl-10 pr-4 py-2.5 sm:py-3 text-sm text-[#2B170C] dark:text-[#FFF8F1] placeholder:text-[#A58972] focus:outline-none focus:ring-2 focus:ring-[#F5B700] focus:border-[#3E2314] disabled:opacity-60 transition"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs sm:text-sm font-semibold text-[#3E2314] dark:text-[#FFF8F1] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-[#8E6B53] dark:text-[#C7AC92]">
                <Lock size={18} />
              </span>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                disabled={submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-[#DFCBB6] dark:border-[#4A2B18] bg-[#FFFDF9] dark:bg-[#2B170C] pl-10 pr-11 py-2.5 sm:py-3 text-sm text-[#2B170C] dark:text-[#FFF8F1] placeholder:text-[#A58972] focus:outline-none focus:ring-2 focus:ring-[#F5B700] focus:border-[#3E2314] disabled:opacity-60 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#6E4730] dark:text-[#C7AC92] hover:text-[#3E2314] dark:hover:text-[#F5B700] transition cursor-pointer"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#3E2314] hover:bg-[#52301C] disabled:opacity-60 text-[#FFF8F1] font-bold py-3 sm:py-3.5 text-sm transition cursor-pointer shadow-md active:scale-[0.99]"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-[#FFF8F1] border-t-transparent rounded-full animate-spin" />
                <span>Memverifikasi Firebase...</span>
              </>
            ) : (
              <>
                <LogIn size={18} />
                <span>Masuk ke Kasir</span>
              </>
            )}
          </button>

          {/* Info Akun Terdaftar di Firebase */}
          <div className="pt-3 border-t border-[#F1E5D8] dark:border-[#3E2314] space-y-2 text-xs text-[#7A5842] dark:text-[#C7AC92]">
            {registeredAccounts.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#3E2314] dark:text-[#FFF8F1]">
                  <UserCheck size={14} className="text-emerald-600" />
                  <span>Akun Terdaftar ({registeredAccounts.length}):</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {registeredAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => selectAccount(acc.email)}
                      className="rounded-lg bg-[#FFF5E8] dark:bg-[#2B170C] hover:bg-[#F7E5CE] dark:hover:bg-[#3E2314] border border-[#EAD9C6] dark:border-[#4A2B18] px-2.5 py-1 text-[11px] font-semibold text-[#3E2314] dark:text-[#F5B700] cursor-pointer transition"
                    >
                      {acc.email}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">Akun Firebase: kasir@brownlov.com</span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => selectAccount('kasir@brownlov.com')}
                  className="font-semibold text-[#B47B00] dark:text-[#F5B700] hover:underline disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Isi Otomatis
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}