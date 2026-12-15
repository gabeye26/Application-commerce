import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const StoreContext = createContext(null);
const CART_KEY = 'kandrevo_cart_v1';

function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function StoreProvider({ children }) {
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [ready, setReady] = useState(false);
  const [cart, setCart] = useState(readCart);

  useEffect(() => {
    let alive = true;
    api('/auth/me')
      .then((data) => {
        if (!alive) return;
        setUser(data.user || null);
        setShop(data.shop || null);
      })
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      /* quota / mode privé */
    }
  }, [cart]);

  const refreshSession = useCallback(async () => {
    const data = await api('/auth/me');
    setUser(data.user || null);
    setShop(data.shop || null);
    return data;
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(data.user);
    await refreshSession().catch(() => {});
    return data.user;
  }, [refreshSession]);

  const register = useCallback(async (payload) => {
    const data = await api('/auth/register', { method: 'POST', body: payload });
    setUser(data.user);
    await refreshSession().catch(() => {});
    return data.user;
  }, [refreshSession]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setShop(null);
  }, []);

  const addToCart = useCallback((item, quantity = 1) => {
    setCart((current) => {
      const existing = current.find((l) => l.listingId === item.id);
      if (existing) {
        return current.map((l) =>
          l.listingId === item.id ? { ...l, quantity: Math.min(99, l.quantity + quantity) } : l,
        );
      }
      return [
        ...current,
        {
          listingId: item.id,
          title: item.title,
          price: item.price,
          type: item.type,
          shopName: item.shop_name || '',
          stock: item.stock ?? 0,
          quantity: Math.min(99, quantity),
        },
      ];
    });
  }, []);

  const setQuantity = useCallback((listingId, quantity) => {
    setCart((current) =>
      quantity <= 0
        ? current.filter((l) => l.listingId !== listingId)
        : current.map((l) => (l.listingId === listingId ? { ...l, quantity: Math.min(99, quantity) } : l)),
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = cart.reduce((sum, l) => sum + l.quantity, 0);
  const cartTotal = cart.reduce((sum, l) => sum + l.price * l.quantity, 0);

  const value = useMemo(
    () => ({
      ready,
      user,
      shop,
      login,
      register,
      logout,
      refreshSession,
      setShop,
      cart,
      addToCart,
      setQuantity,
      clearCart,
      cartCount,
      cartTotal,
    }),
    [ready, user, shop, login, register, logout, refreshSession, cart, addToCart, setQuantity, clearCart, cartCount, cartTotal],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore doit être utilisé dans StoreProvider');
  return ctx;
}
