import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { HydratedCart, OrderPreviewView, PublicUser } from '../types';

interface Props {
  user: PublicUser | null;
  cart: HydratedCart | null;
  activePreview: OrderPreviewView | null;
  busy: boolean;
  previewBusy: boolean;
  onUpdateQty: (itemId: string, quantity: number) => Promise<void>;
  onUpdateNotes: (itemId: string, notes: string) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPreviewOrder: () => Promise<void>;
  onConfirmPreview: (preview: OrderPreviewView, confirmHighValue: boolean) => Promise<void>;
  onDismissPreview: () => void;
  onBrowseMenu: () => void;
  onOpenChat: () => void;
  onRequireAuth: () => void;
}

export function CartCheckoutView({
  user,
  cart,
  activePreview,
  busy,
  previewBusy,
  onUpdateQty,
  onUpdateNotes,
  onRemoveItem,
  onClearCart,
  onPreviewOrder,
  onConfirmPreview,
  onDismissPreview,
  onBrowseMenu,
  onOpenChat,
  onRequireAuth,
}: Props) {
  const [hvConfirmed, setHvConfirmed] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-[#F8F7F4] dark:bg-[#0C0F14]">
        <div className="max-w-md w-full text-center space-y-4 p-8 rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922]">
          <ShoppingBag className="w-8 h-8 mx-auto text-[#D9480F] dark:text-orange-400" />
          <h1 className="text-xl font-semibold text-stone-900 dark:text-slate-100">
            Manage Cart &amp; Checkout
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-400">
            Sign in to edit quantities, preview totals, and confirm orders securely.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors"
          >
            Continue with demo account
          </button>
        </div>
      </div>
    );
  }

  const hasItems = Boolean(cart && cart.items.length > 0);
  const cartRestaurants =
    cart?.restaurants && cart.restaurants.length > 0
      ? cart.restaurants
      : cart?.restaurant
        ? [cart.restaurant]
        : [];
  const shopCount = cartRestaurants.length;
  const anyClosed = cartRestaurants.some((r) => !r.is_open);
  const mismatchedRestaurants = cartRestaurants.filter(
    (r) => r.city.trim().toLowerCase() !== user.city.trim().toLowerCase(),
  );
  const hasCityMismatch = mismatchedRestaurants.length > 0;

  const groupedItems = cart
    ? cartRestaurants.map((rest) => ({
        restaurant: rest,
        items: cart.items.filter(
          (item) => (item.restaurant_id ?? cart.restaurant?.id) === rest.id,
        ),
      }))
    : [];

  const budgetRatio =
    cart && user.default_budget > 0
      ? Math.round((cart.total_amount / user.default_budget) * 100)
      : 0;
  const overBudget = Boolean(cart && cart.total_amount > user.default_budget);
  const highValue = Boolean(cart && cart.total_amount > 2000);
  const previewNeedsHv = Boolean(activePreview?.requires_high_value_confirm);

  const startEditNote = (itemId: string, current: string) => {
    setEditingNoteId(itemId);
    setNoteDraft(current);
  };

  const saveNote = async (itemId: string) => {
    await onUpdateNotes(itemId, noteDraft.trim());
    setEditingNoteId(null);
    setNoteDraft('');
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 lg:p-6 bg-[#F8F7F4] dark:bg-[#0C0F14]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 dark:text-slate-100">
              Cart &amp; Checkout
            </h1>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
              Review items, adjust quantities or notes, preview your locked total, and confirm to place your order.
            </p>
          </div>
          {hasItems && (
            <button
              type="button"
              disabled={busy}
              onClick={onClearCart}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:border-red-300 hover:text-red-700 dark:hover:border-red-800 dark:hover:text-red-400 transition-colors"
            >
              Clear cart
            </button>
          )}
        </div>

        {!hasItems ? (
          <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] p-10 text-center space-y-4">
            <ShoppingBag className="w-8 h-8 mx-auto text-stone-400 dark:text-slate-500" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-stone-900 dark:text-slate-100">
                Your cart is empty
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400 max-w-sm mx-auto">
                Add safe dishes from Browse Menu or ask Genie to build a meal matching your {user.diet} profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onBrowseMenu}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors"
              >
                Browse Menu
              </button>
              <button
                type="button"
                onClick={onOpenChat}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-700 text-stone-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors"
              >
                Ask Genie
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {hasCityMismatch && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    City mismatch: {mismatchedRestaurants.map((r) => `${r.name} (${r.city})`).join(', ')} does not deliver to your current city ({user.city}). Remove those items or clear your cart before ordering.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClearCart}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-400 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
                >
                  Clear cart
                </button>
              </div>
            )}

            <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
              {/* Left: Manage Cart Items grouped by shop */}
              <div className="space-y-4">
                {groupedItems.map(({ restaurant, items }) => {
                  const isMismatch =
                    restaurant.city.trim().toLowerCase() !== user.city.trim().toLowerCase();
                  return (
                    <div
                      key={restaurant.id}
                      className={`rounded-xl border bg-white dark:bg-[#141922] overflow-hidden ${
                        isMismatch
                          ? 'border-amber-400 dark:border-amber-700'
                          : 'border-stone-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="px-5 py-4 border-b border-stone-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-stone-900 dark:text-slate-100">
                            {restaurant.name}
                          </h2>
                          <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {restaurant.cuisine} ·{' '}
                            <span className={isMismatch ? 'text-amber-700 dark:text-amber-400 font-medium' : ''}>
                              {restaurant.city}
                              {isMismatch ? ' (outside delivery city)' : ''}
                            </span>{' '}
                            · {restaurant.delivery_eta} min ETA · ₹{restaurant.delivery_fee} delivery ·{' '}
                            <span
                              className={
                                restaurant.is_open
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : 'text-red-700 dark:text-red-400 font-medium'
                              }
                            >
                              {restaurant.is_open ? 'Open' : 'Closed'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onBrowseMenu}
                          className="text-xs font-medium text-[#D9480F] dark:text-orange-400 hover:underline whitespace-nowrap"
                        >
                          Add more items
                        </button>
                      </div>

                  <div className="divide-y divide-stone-100 dark:divide-slate-800">
                    {items.map((item) => {
                      const isEditingNote = editingNoteId === item.id;
                      return (
                        <div key={item.id} className="p-5 space-y-3">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 space-y-1">
                              <h3 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                                {item.name}
                              </h3>
                              <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                                {item.dish_id} · {item.is_jain ? 'Jain Veg' : item.veg_type} · Spice {item.spice_level}/5 · {item.prep_time_mins} min prep · ₹{item.price} each
                              </p>
                              {item.allergens.length > 0 && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                  Allergens: {item.allergens.join(', ')}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Remove ${item.name} from cart`}
                              onClick={() => onRemoveItem(item.id)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center border border-stone-200 dark:border-slate-700 rounded-lg">
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Decrease quantity of ${item.name}`}
                                onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                                className="px-3 py-1.5 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-3.5 text-xs font-mono tabular-nums font-medium text-stone-900 dark:text-slate-100">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Increase quantity of ${item.name}`}
                                onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                                className="px-3 py-1.5 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <span className="font-mono tabular-nums text-sm font-semibold text-stone-900 dark:text-slate-100">
                              ₹{item.line_total}
                            </span>
                          </div>

                          {isEditingNote ? (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                maxLength={200}
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder="Cooking note (e.g. less spicy, extra chutney)"
                                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void saveNote(item.id)}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-900 dark:bg-slate-100 text-white dark:text-stone-900"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-slate-100"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between text-xs pt-0.5">
                              <span className="text-stone-500 dark:text-slate-400 truncate">
                                {item.notes ? `Note: ${item.notes}` : 'No cooking instructions'}
                              </span>
                              <button
                                type="button"
                                onClick={() => startEditNote(item.id, item.notes)}
                                className="text-stone-600 dark:text-slate-300 hover:text-[#D9480F] dark:hover:text-orange-400 whitespace-nowrap shrink-0 ml-2"
                              >
                                {item.notes ? 'Edit note' : 'Add note'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                  );
                })}
            </div>

            {/* Right: Bill Summary & Confirm to Place Order */}
            <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                  {activePreview ? 'Confirm & Place Order' : 'Order Summary'}
                </h2>
                {cart && (
                  <span className="flex items-center gap-1 text-xs font-mono tabular-nums text-stone-500 dark:text-slate-400">
                    <Clock className="w-3.5 h-3.5" />
                    {cart.eta_mins} min
                  </span>
                )}
              </div>

              <div className="space-y-2 text-xs border-y border-stone-200 dark:border-slate-800 py-3.5">
                <div className="flex justify-between text-stone-600 dark:text-slate-300">
                  <span>Items ({cart?.item_count ?? 0})</span>
                  <span className="font-mono tabular-nums">₹{cart?.subtotal ?? 0}</span>
                </div>
                <div className="flex justify-between text-stone-600 dark:text-slate-300">
                  <span>
                    {shopCount > 1 ? `Delivery fees (${shopCount} shops)` : 'Delivery fee'}
                  </span>
                  <span className="font-mono tabular-nums">₹{cart?.delivery_fee ?? 0}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-stone-900 dark:text-slate-100 pt-2">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">₹{cart?.total_amount ?? 0}</span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <p className="font-medium text-stone-700 dark:text-slate-300">Deliver to</p>
                <p className="text-stone-600 dark:text-slate-400 leading-relaxed">{user.address}</p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-stone-500 dark:text-slate-400">
                  <span>Budget check (₹{user.default_budget})</span>
                  <span className={overBudget ? 'text-amber-700 dark:text-amber-400 font-medium' : ''}>
                    {budgetRatio}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-transform origin-left ${
                      highValue
                        ? 'bg-red-600'
                        : overBudget
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ transform: `scaleX(${Math.min(1, budgetRatio / 100)})` }}
                  />
                </div>
              </div>

              {!activePreview ? (
                <div className="space-y-2.5 pt-1">
                  {highValue && (
                    <p className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>Total exceeds ₹2,000. You will be asked for explicit double confirmation after preview.</span>
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy || anyClosed || hasCityMismatch || shopCount === 0}
                    onClick={() => {
                      setHvConfirmed(false);
                      void onPreviewOrder();
                    }}
                    className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50"
                  >
                    {busy ? 'Generating preview...' : 'Review & preview order'}
                  </button>
                  <p className="text-[11px] text-stone-500 dark:text-slate-400 leading-relaxed">
                    Generates a time-limited confirmation ID locked to your current cart before placing the order.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#0C0F14] border border-stone-200 dark:border-slate-800 space-y-1 text-[11px]">
                    <p className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Preview locked &amp; verified</span>
                    </p>
                    <p className="font-mono text-stone-600 dark:text-slate-300 break-all">
                      Confirmation ID: {activePreview.confirmation_id}
                    </p>
                    <p className="text-stone-500 dark:text-slate-400">
                      Expires at {new Date(activePreview.expires_at).toLocaleTimeString()}
                    </p>
                  </div>

                  {previewNeedsHv && (
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hvConfirmed}
                        onChange={(e) => setHvConfirmed(e.target.checked)}
                        className="mt-0.5 accent-amber-600"
                      />
                      <span>
                        I confirm placing this high-value order totaling ₹{activePreview.total_amount} (above ₹{activePreview.high_value_threshold}).
                      </span>
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={previewBusy || (previewNeedsHv && !hvConfirmed)}
                    onClick={() => onConfirmPreview(activePreview, hvConfirmed)}
                    className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50"
                  >
                    {previewBusy ? 'Placing order...' : 'Confirm & place order'}
                  </button>

                  <button
                    type="button"
                    disabled={previewBusy}
                    onClick={() => {
                      setHvConfirmed(false);
                      onDismissPreview();
                    }}
                    className="w-full py-2 px-4 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel preview
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        )}
      </div>
    </div>
  );
}
