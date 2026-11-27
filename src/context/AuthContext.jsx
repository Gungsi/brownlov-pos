import { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/config';

const AuthContext = createContext(null);

const readCachedUser = () => {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && (parsed.uid || parsed.email) ? parsed : null;
  } catch {
    return null;
  }
};

const withTimeout = (promise, ms = 2500) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)
    ),
  ]);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readCachedUser());
  // Jika sudah ada cache user saat refresh/restart, tidak perlu menahan layar penuh
  const [loading, setLoading] = useState(() => !readCachedUser());

  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 3500);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        try {
          localStorage.removeItem('user');
        } catch {
          // Abaikan error storage
        }
        setLoading(false);
        clearTimeout(safetyTimer);
        return;
      }

      const baseUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Kasir',
        role: 'kasir',
      };

      // Langsung set user dasar agar navigasi tidak tertahan
      setUser((prev) => ({
        ...baseUser,
        role: prev?.uid === fbUser.uid && prev?.role ? prev.role : 'kasir',
      }));
      setLoading(false);

      try {
        const snap = await withTimeout(
          getDoc(doc(db, 'users', fbUser.uid)),
          2500
        );
        if (snap.exists()) {
          const profile = snap.data();
          const mergedUser = {
            uid: fbUser.uid,
            email: fbUser.email,
            name: profile.name || baseUser.name,
            role: profile.role || 'kasir',
          };
          setUser(mergedUser);
          try {
            localStorage.setItem('user', JSON.stringify(mergedUser));
          } catch {
            // Abaikan error storage
          }
        }
      } catch {
        // Jika getDoc lambat/gagal, tetap pakai data yang sudah ada
      } finally {
        clearTimeout(safetyTimer);
      }
    });

    return () => {
      clearTimeout(safetyTimer);
      unsub();
    };
  }, []);

  const login = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  };

  const logout = async () => {
    try {
      localStorage.removeItem('user');
    } catch {
      // Abaikan error storage
    }
    setUser(null);
    await signOut(auth);
  };

  const isAuthenticated = Boolean(user);

  return (
    <AuthContext.Provider
      value={{ user, loading, isAuthenticated, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);