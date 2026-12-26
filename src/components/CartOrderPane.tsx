import React from 'react';
import { Minus, Plus, ShoppingBag, Trash2, Clock, XCircle } from 'lucide-react';
import type { HydratedCart, OrderStatus, OrderView } from '../types';

const STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STEP_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

interface Props {
  signedIn: boolean;
  cart: HydratedCart | null;
  orders: OrderView[];
  selectedOrderId: string | null;
  userBudget: number;
  busy: boolean;
  onSelectOrder: (orderId: string) => void;
  onUpdateQty: (itemId: string, quantity: number) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPreviewOrder: () => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
  onOpenCartTab?: () => void;
}

export function CartOrderPane({
  signedIn,
  cart,
  orders,
  selectedOrderId,
  userBudget,
  busy,
  onSelectOrder,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onPreviewOrder,
  onCancelOrder,
  onOpenCartTab,
}: Props) {
  const activeOrder =
    orders.find((o) => o.id === selectedOrderId) ??
    orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') ??
    orders[0] ??
    null;

  const isStreamingActive =
    activeOrder !== null &&
    activeOrder.status !== 'DELIVERED' &&
    activeOrder.status !== 'CANCELLED';

  const currentStepIdx = activeOrder ? STEPS.indexOf(activeOrder.status) : -1;
  const budgetRatio =
    cart && userBudget > 0 ? Math.round((cart.total_amount / userBudget) * 100) : 0;
  const overBudget = Boolean(cart && cart.total_amount > userBudget);
  const highValue = Boolean(cart && cart.total_amount > 2000);
  const cartRestaurants =
    cart?.restaurants && cart.restaurants.length > 0
      ? cart.restaurants
      : cart?.restaurant
        ? [cart.restaurant]
        : [];
  const shopCount = cartRestaurants.length;
  const shopsLabel =
    shopCount === 1
      ? cartRestaurants[0].name
      : shopCount === 2
        ? `${cartRestaurants[0].name} + ${cartRestaurants[1].name}`
        : `${cartRestaurants[0]?.name ?? 'Shops'} + ${shopCount - 1} more`;

  return (
    <aside className="flex flex-col h-full bg-white dark:bg-[#141922] border-l border-stone-200 dark:border-slate-800 overflow-y-auto">
      {/* Live Cart Section */}
      <div className="p-4 border-b border-stone-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#D9480F] dark:text-orange-400" />
            <span>Cart</span>
          </h2>
          {cart && cart.items.length > 0 && (
            <div className="flex items-center gap-3">
              {onOpenCartTab && (
                <button
                  type="button"
                  onClick={onOpenCartTab}
                  className="text-xs font-medium text-[#D9480F] dark:text-orange-400 hover:underline transition-colors"
                >
                  Manage
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={onClearCart}
                className="text-xs text-stone-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {!signedIn ? (
          <p className="text-xs text-stone-500 dark:text-slate-400 py-6 text-center">
            Sign in to view your live cart and place orders.
          </p>
        ) : !cart || cart.items.length === 0 ? (
          <div className="py-6 text-center space-y-1">
            <p className="text-xs font-medium text-stone-700 dark:text-slate-300">Your cart is empty</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Ask Genie or browse menus to add safe dishes.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {shopCount > 0 && (
              <div className="text-xs text-stone-600 dark:text-slate-400 flex items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-slate-800">
                <span className="font-medium text-stone-900 dark:text-slate-100 truncate">
                  {shopsLabel}
                </span>
                <span className="font-mono tabular-nums shrink-0">{cart.eta_mins} min</span>
              </div>
            )}

            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {cart.items.map((item) => (
                <div key={item.id} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-stone-900 dark:text-slate-100 leading-snug">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                        {shopCount > 1 && item.restaurant_name ? `${item.restaurant_name} · ` : ''}
                        {item.is_jain ? 'Jain' : item.veg_type} · ₹{item.price}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      disabled={busy}
                      onClick={() => onRemoveItem(item.id)}
                      className="text-stone-400 hover:text-red-600 dark:hover:text-red-400 p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center border border-stone-200 dark:border-slate-700 rounded-md">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        disabled={busy}
                        onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                        className="px-2 py-1 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2.5 text-xs font-mono tabular-nums text-stone-900 dark:text-slate-100">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        disabled={busy}
                        onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                        className="px-2 py-1 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-medium text-stone-900 dark:text-slate-100">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-stone-200 dark:border-slate-800 space-y-1 text-xs">
              <div className="flex justify-between text-stone-500 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-500 dark:text-slate-400">
                <span>
                  {shopCount > 1 ? `Delivery (${shopCount} shops)` : 'Delivery fee'}
                </span>
                <span className="font-mono tabular-nums">₹{cart.delivery_fee}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-stone-900 dark:text-slate-100 pt-1">
                <span>Total</span>
                <span className="font-mono tabular-nums">₹{cart.total_amount}</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-stone-500 dark:text-slate-400">
                <span>Budget (₹{userBudget})</span>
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
              {highValue && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Exceeds ₹2,000 — double confirmation required.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onPreviewOrder}
              className="w-full py-2.5 px-4 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50"
            >
              Preview order
            </button>
          </div>
        )}
      </div>

      {/* Live Order Tracker Section */}
      <div className="p-4 space-y-3 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-stone-500 dark:text-slate-400" />
            <span>Order tracker</span>
          </h2>
          {isStreamingActive && (
            <span className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              <span>Live</span>
            </span>
          )}
        </div>

        {!signedIn || !activeOrder ? (
          <p className="text-xs text-stone-500 dark:text-slate-400 py-4 text-center">
            No active orders yet. Status updates stream live here once placed.
          </p>
        ) : (
          <div className="space-y-3">
            {orders.length > 1 && (
              <select
                aria-label="Select order to track"
                value={activeOrder.id}
                onChange={(e) => onSelectOrder(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-800 dark:text-slate-200"
              >
                {orders.slice(0, 8).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.restaurant_name} · ₹{o.total_amount} · {STEP_LABELS[o.status]}
                  </option>
                ))}
              </select>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-stone-900 dark:text-slate-100 truncate">
                  {activeOrder.restaurant_name}
                </span>
                <span className="font-mono tabular-nums text-stone-600 dark:text-slate-400 shrink-0">
                  ₹{activeOrder.total_amount}
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-slate-400 font-mono">
                #{activeOrder.id.slice(0, 8)} ·{' '}
                {activeOrder.status === 'CANCELLED'
                  ? 'Cancelled'
                  : activeOrder.status === 'DELIVERED'
                    ? 'Delivered'
                    : `ETA ${activeOrder.eta_mins} min`}
              </p>
            </div>

            {activeOrder.status === 'CANCELLED' ? (
              <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400 py-2">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>This order was cancelled.</span>
              </div>
            ) : (
              <ol className="space-y-2.5 pt-1">
                {STEPS.map((step, idx) => {
                  const done = currentStepIdx >= idx;
                  const current = currentStepIdx === idx;
                  return (
                    <li key={step} className="flex items-center gap-2.5 text-xs">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                          current
                            ? 'bg-[#D9480F] border-[#D9480F] dark:bg-orange-500 dark:border-orange-500'
                            : done
                              ? 'bg-emerald-600 border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500'
                              : 'bg-transparent border-stone-300 dark:border-slate-700'
                        }`}
                      />
                      <span
                        className={
                          current
                            ? 'font-semibold text-stone-900 dark:text-slate-100'
                            : done
                              ? 'text-stone-700 dark:text-slate-300'
                              : 'text-stone-400 dark:text-slate-500'
                        }
                      >
                        {STEP_LABELS[step]}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            {['PLACED', 'ACCEPTED', 'PREPARING'].includes(activeOrder.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onCancelOrder(activeOrder.id)}
                className="w-full py-1.5 px-3 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                Cancel order
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
