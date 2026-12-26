import React, { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { api } from './lib/api';
import {
  auth,
  googleProvider,
  loadCloudPreferences,
  saveCloudPreferences,
  testConnection,
} from './lib/firebase';
import { LeftProfilePane } from './components/LeftProfilePane';
import { GenieChatPane } from './components/GenieChatPane';
import { CartOrderPane } from './components/CartOrderPane';
import { CartCheckoutView } from './components/CartCheckoutView';
import { BrowseMenuView } from './components/BrowseMenuView';
import { OrdersView } from './components/OrdersView';
import { McpEvalsView } from './components/McpEvalsView';
import type {
  ChatMessage,
  Diet,
  HydratedCart,
  MetaInfo,
  OrderPreviewView,
  OrderView,
  PublicUser,
} from './types';

type NavTab = 'chat' | 'browse' | 'cart' | 'orders' | 'mcp';
type MobilePane = 'profile' | 'chat' | 'cart';

const DEMO_EMAIL = 'demo@twiggygenie.app';
const DEMO_PW = 'TwiggyDemo!2026';

export default function App() {
  const [tab, setTab] = useState<NavTab>('chat');
  const [mobilePane, setMobilePane] = useState<MobilePane>('chat');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [cart, setCart] = useState<HydratedCart | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [commerceBusy, setCommerceBusy] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatLanguage, setChatLanguage] = useState<'en' | 'hinglish'>('en');
  const [activePreview, setActivePreview] = useState<OrderPreviewView | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const [toast, setToast] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const sseAbortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<{ token: string; user: PublicUser } | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const chatBusyRef = useRef(false);
  const chatLanguageRef = useRef<'en' | 'hinglish'>('en');

  useEffect(() => {
    chatLanguageRef.current = chatLanguage;
  }, [chatLanguage]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const showToast = useCallback((type: 'ok' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  }, []);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Boot metadata + Firestore connection probe
  useEffect(() => {
    void api.getMeta().then(setMeta).catch(() => {});
    void testConnection();
  }, []);

  const refreshCommerce = useCallback(async (authToken: string) => {
    const [cartRes, ordersRes] = await Promise.all([
      api.getCart(authToken),
      api.listOrders(authToken),
    ]);
    setCart(cartRes.cart);
    setOrders(ordersRes.orders);
  }, []);

  // Support ?autostart=1 to sign into demo workspace automatically
  const autostartDone = useRef(false);
  useEffect(() => {
    if (autostartDone.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartDone.current = true;
      void handleDemoLogin();
    }
  });

  // Live SSE streaming for the active in-flight order using fetch() + Bearer header
  const activeStreamOrderId =
    orders.find((o) => o.id === selectedOrderId && !['DELIVERED', 'CANCELLED'].includes(o.status))?.id ??
    orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status))?.id ??
    null;

  useEffect(() => {
    if (!token || !activeStreamOrderId) {
      sseAbortRef.current?.abort();
      sseAbortRef.current = null;
      return;
    }

    const controller = new AbortController();
    sseAbortRef.current?.abort();
    sseAbortRef.current = controller;

    (async () => {
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(activeStreamOrderId)}/stream`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          },
        );
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const line = frame.split('\n').find((l) => l.startsWith('data:'));
            if (!line) continue;
            try {
              const parsed = JSON.parse(line.slice(5).trim()) as {
                type?: string;
                order?: OrderView;
              };
              if (parsed.type === 'order_update' && parsed.order) {
                const updated = parsed.order;
                setOrders((prev) =>
                  prev.some((o) => o.id === updated.id)
                    ? prev.map((o) => (o.id === updated.id ? updated : o))
                    : [updated, ...prev],
                );
              }
            } catch {
              // ignore malformed SSE packet
            }
          }
        }
      } catch {
        // aborted on unmount or order completion
      }
    })();

    return () => {
      controller.abort();
    };
  }, [token, activeStreamOrderId]);

  const establishSession = async (nextToken: string, nextUser: PublicUser) => {
    sessionRef.current = { token: nextToken, user: nextUser };
    setToken(nextToken);
    setUser(nextUser);
    setAuthError(null);
    await refreshCommerce(nextToken);
  };

  const handleLogin = async (email: string, password: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await api.login(email, password);
      await establishSession(res.token, res.user);
      showToast('ok', `Signed in as ${res.user.name}.`);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed.');
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignup = async (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await api.signup(payload);
      await establishSession(res.token, res.user);
      showToast('ok', `Welcome, ${res.user.name}!`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoLogin = async (): Promise<boolean> => {
    return handleLogin(DEMO_EMAIL, DEMO_PW);
  };

  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (!auth) {
        throw new Error('Firebase is not configured. Set VITE_FIREBASE_* env vars to enable Google sign-in.');
      }
      const cred = await signInWithPopup(auth, googleProvider);
      const cloudPrefs = await loadCloudPreferences().catch(() => null);
      if (!token) {
        const res = await api.login(DEMO_EMAIL, DEMO_PW);
        const synced = cloudPrefs
          ? (await api.updateProfile(res.token, {
              name: cloudPrefs.displayName,
              city: cloudPrefs.city,
              address: cloudPrefs.address,
              diet: cloudPrefs.diet,
              allergens: cloudPrefs.allergens,
              default_budget: cloudPrefs.defaultBudget,
            })).user
          : res.user;
        await establishSession(res.token, synced);
      }
      showToast('ok', `Google preferences linked (${cred.user.email ?? 'signed in'}).`);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in popup was cancelled.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    sseAbortRef.current?.abort();
    sessionRef.current = null;
    messagesRef.current = [];
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setSelectedOrderId(null);
    setMessages([]);
    setActivePreview(null);
  };

  const handleSaveProfile = async (
    patch: Partial<Pick<PublicUser, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'default_budget'>>,
  ) => {
    if (!token) return;
    const res = await api.updateProfile(token, patch);
    if (sessionRef.current) {
      sessionRef.current = { token: sessionRef.current.token, user: res.user };
    }
    setUser(res.user);
    if (auth?.currentUser) {
      void saveCloudPreferences({
        userId: auth.currentUser.uid,
        displayName: res.user.name,
        city: res.user.city as 'Bengaluru' | 'Mumbai' | 'Delhi' | 'Hyderabad' | 'Chennai' | 'Pune',
        address: res.user.address,
        diet: res.user.diet,
        allergens: res.user.allergens,
        defaultBudget: res.user.default_budget,
      }).catch(() => {});
    }
    await refreshCommerce(token);
  };

  const handleSendMessage = async (text: string) => {
    const active = sessionRef.current ?? (token && user ? { token, user } : null);
    if (!active || chatBusyRef.current) return;
    const activeToken = active.token;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      traces: [],
      timestamp: new Date().toISOString(),
      isStreaming: true,
    };

    const history = messagesRef.current
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    messagesRef.current = [...messagesRef.current, userMsg, assistantMsg];
    setMessages(messagesRef.current);
    chatBusyRef.current = true;
    setChatBusy(true);

    try {
      await api.streamAgentChat({
        token: activeToken,
        message: text,
        history,
        language: chatLanguageRef.current,
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: `${m.content}${delta}` } : m,
            ),
          );
        },
        onToolEvent: (ev) => {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantId) return m;
              const existing = m.traces ?? [];
              if (ev.phase === 'start') {
                return {
                  ...m,
                  traces: [
                    ...existing,
                    { id: ev.id, name: ev.name, args: ev.args, status: 'running' },
                  ],
                };
              }
              return {
                ...m,
                traces: existing.map((t) =>
                  t.id === ev.id
                    ? {
                        ...t,
                        status: ev.status,
                        duration_ms: ev.duration_ms,
                        summary: ev.summary,
                      }
                    : t,
                ),
              };
            }),
          );
        },
        onPreview: (preview) => {
          setActivePreview(preview);
        },
        onCartUpdated: (nextCart) => {
          setCart(nextCart);
        },
        onOrderPlaced: (order) => {
          setActivePreview(null);
          setSelectedOrderId(order.id);
          setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
          void refreshCommerce(activeToken);
          showToast('ok', `Order placed at ${order.restaurant_name} (₹${order.total_amount}).`);
        },
        onDone: (finalReply) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: m.content || finalReply,
                    isStreaming: false,
                  }
                : m,
            ),
          );
        },
        onError: (err) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, error: err, isStreaming: false } : m,
            ),
          );
        },
      });
    } finally {
      chatBusyRef.current = false;
      setChatBusy(false);
    }
  };

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.updateCartItem(token, itemId, { quantity });
      setCart(res.cart);
      setActivePreview(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update cart.');
    } finally {
      setCommerceBusy(false);
    }
  };

  const handleUpdateNotes = async (itemId: string, notes: string) => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.updateCartItem(token, itemId, { notes });
      setCart(res.cart);
      setActivePreview(null);
      showToast('ok', notes ? 'Cooking note saved.' : 'Cooking note removed.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save cooking note.');
    } finally {
      setCommerceBusy(false);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.removeCartItem(token, itemId);
      setCart(res.cart);
      setActivePreview(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to remove item.');
    } finally {
      setCommerceBusy(false);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.clearCart(token);
      setCart(res.cart);
      setActivePreview(null);
    } finally {
      setCommerceBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.previewOrder(token);
      setActivePreview(res.preview);
      setTab('cart');
      showToast('ok', `Order preview ready (₹${res.preview.total_amount}). Confirm to place.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not preview order.');
    } finally {
      setCommerceBusy(false);
    }
  };

  const handleConfirmPreview = async (
    preview: OrderPreviewView,
    confirmHighValue: boolean,
  ) => {
    if (!token) return;
    setPreviewBusy(true);
    try {
      const res = await api.placeOrder(token, {
        confirmation_id: preview.confirmation_id,
        confirm_high_value: confirmHighValue || undefined,
      });
      setActivePreview(null);
      setSelectedOrderId(res.order.id);
      await refreshCommerce(token);
      setMessages((prev) => [
        ...prev,
        {
          id: `ord-${Date.now()}`,
          role: 'assistant',
          content: `Confirmed! Your order **#${res.order.id.slice(0, 8)}** from **${res.order.restaurant_name}** (₹${res.order.total_amount}) is **PLACED** with an estimated ETA of **${res.order.eta_mins} mins**. Watch live status updates in the Order Tracker on the right.`,
          timestamp: new Date().toISOString(),
        },
      ]);
      setTab('chat');
      setMobilePane('cart');
      showToast('ok', `Order #${res.order.id.slice(0, 8)} placed!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to place order.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    setCommerceBusy(true);
    try {
      const res = await api.cancelOrder(token, orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      showToast('ok', `Order #${orderId.slice(0, 8)} cancelled.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setCommerceBusy(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100 overflow-hidden">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 px-5 flex items-center justify-between gap-8 border-b border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] shrink-0">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => setTab('chat')}
          className="font-display text-lg font-bold tracking-tight text-stone-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          Twiggy Genie
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'chat', label: 'Genie Chat' },
              { id: 'browse', label: 'Browse Menu' },
              { id: 'cart', label: cart?.item_count ? `Cart (${cart.item_count})` : 'Cart' },
              { id: 'orders', label: 'Orders' },
              { id: 'mcp', label: 'MCP & Evals' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-[#D9480F] dark:border-orange-500 text-stone-900 dark:text-slate-100'
                  : 'border-transparent text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => {
                setTab('chat');
                setMobilePane('profile');
              }}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-700 text-stone-800 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {user.name.split(' ')[0]} · {user.diet}
            </button>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={handleDemoLogin}
              className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              Try demo
            </button>
          )}
        </div>
      </header>

      {/* Mobile navigation strip */}
      <div className="md:hidden flex items-center justify-around border-b border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] px-2 py-1.5 shrink-0">
        {(
          [
            { id: 'chat', label: 'Genie' },
            { id: 'browse', label: 'Menu' },
            { id: 'cart', label: cart?.item_count ? `Cart (${cart.item_count})` : 'Cart' },
            { id: 'orders', label: 'Orders' },
            { id: 'mcp', label: 'MCP' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === item.id
                ? 'bg-stone-900 dark:bg-slate-100 text-white dark:text-stone-900'
                : 'text-stone-600 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      {tab === 'chat' ? (
        <main className="flex-1 flex flex-col min-h-0">
          {/* Mobile 3-pane switcher */}
          <div className="lg:hidden flex items-center border-b border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-[#0C0F14] px-3 py-1.5 gap-1 shrink-0">
            {(
              [
                { id: 'profile', label: 'Profile' },
                { id: 'chat', label: 'Genie Chat' },
                { id: 'cart', label: `Cart${cart?.item_count ? ` (${cart.item_count})` : ''}` },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setMobilePane(p.id)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  mobilePane === p.id
                    ? 'bg-white dark:bg-[#141922] text-stone-900 dark:text-slate-100 shadow-xs'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex-1 grid lg:grid-cols-[276px_minmax(0,1fr)_320px] min-h-0">
            <div className={`${mobilePane === 'profile' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
              <LeftProfilePane
                user={user}
                theme={theme}
                timeOfDay={meta?.time_of_day ?? null}
                authBusy={authBusy}
                authError={authError}
                onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                onLogin={async (email, password) => {
                  await handleLogin(email, password);
                }}
                onSignup={handleSignup}
                onDemoLogin={async () => {
                  await handleDemoLogin();
                }}
                onGoogleLogin={handleGoogleLogin}
                onLogout={handleLogout}
                onSaveProfile={handleSaveProfile}
              />
            </div>

            <div className={`${mobilePane === 'chat' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
              <GenieChatPane
                user={user}
                messages={messages}
                busy={chatBusy}
                authBusy={authBusy}
                language={chatLanguage}
                onChangeLanguage={(next) => {
                  chatLanguageRef.current = next;
                  setChatLanguage(next);
                }}
                timeOfDay={meta?.time_of_day ?? null}
                activePreview={activePreview}
                previewBusy={previewBusy}
                onSendMessage={handleSendMessage}
                onResetChat={() => {
                  messagesRef.current = [];
                  setMessages([]);
                  setActivePreview(null);
                }}
                onConfirmPreview={handleConfirmPreview}
                onDismissPreview={() => setActivePreview(null)}
                onRequestDemoSignIn={handleDemoLogin}
              />
            </div>

            <div className={`${mobilePane === 'cart' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
              <CartOrderPane
                signedIn={Boolean(user)}
                cart={cart}
                orders={orders}
                selectedOrderId={selectedOrderId}
                userBudget={user?.default_budget ?? 500}
                busy={commerceBusy}
                onSelectOrder={setSelectedOrderId}
                onUpdateQty={handleUpdateQty}
                onRemoveItem={handleRemoveItem}
                onClearCart={handleClearCart}
                onPreviewOrder={handlePreviewOrder}
                onCancelOrder={handleCancelOrder}
                onOpenCartTab={() => setTab('cart')}
              />
            </div>
          </div>
        </main>
      ) : tab === 'browse' ? (
        <main className="flex-1 flex min-h-0">
          <BrowseMenuView
            token={token}
            user={user}
            cuisines={meta?.cuisines ?? []}
            onAddedToCart={async () => {
              if (token) await refreshCommerce(token);
            }}
            onRequireAuth={() => {
              void handleDemoLogin();
            }}
          />
        </main>
      ) : tab === 'cart' ? (
        <main className="flex-1 flex min-h-0">
          <CartCheckoutView
            user={user}
            cart={cart}
            activePreview={activePreview}
            busy={commerceBusy}
            previewBusy={previewBusy}
            onUpdateQty={handleUpdateQty}
            onUpdateNotes={handleUpdateNotes}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onPreviewOrder={handlePreviewOrder}
            onConfirmPreview={handleConfirmPreview}
            onDismissPreview={() => setActivePreview(null)}
            onBrowseMenu={() => setTab('browse')}
            onOpenChat={() => setTab('chat')}
            onRequireAuth={() => {
              void handleDemoLogin();
            }}
          />
        </main>
      ) : tab === 'orders' ? (
        <main className="flex-1 flex min-h-0">
          <OrdersView
            orders={orders}
            busy={commerceBusy}
            onCancelOrder={handleCancelOrder}
            onSelectForTracking={(orderId) => {
              setSelectedOrderId(orderId);
              setTab('chat');
              setMobilePane('cart');
            }}
          />
        </main>
      ) : (
        <main className="flex-1 flex min-h-0">
          <McpEvalsView meta={meta} />
        </main>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-md ${
            toast.type === 'ok'
              ? 'bg-white dark:bg-[#141922] border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-white dark:bg-[#141922] border-red-300 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
