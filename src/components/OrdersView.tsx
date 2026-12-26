import React from 'react';
import type { OrderView } from '../types';

interface Props {
  orders: OrderView[];
  busy: boolean;
  onCancelOrder: (orderId: string) => Promise<void>;
  onSelectForTracking: (orderId: string) => void;
}

const STATUS_STYLE: Record<string, string> = {
  PLACED: 'text-stone-700 dark:text-slate-300',
  ACCEPTED: 'text-amber-700 dark:text-amber-400',
  PREPARING: 'text-[#D9480F] dark:text-orange-400',
  OUT_FOR_DELIVERY: 'text-sky-700 dark:text-sky-400',
  DELIVERED: 'text-emerald-700 dark:text-emerald-400',
  CANCELLED: 'text-red-700 dark:text-red-400',
};

export function OrdersView({ orders, busy, onCancelOrder, onSelectForTracking }: Props) {
  return (
    <div className="flex-1 overflow-y-auto p-5 lg:p-6 bg-[#F8F7F4] dark:bg-[#0C0F14]">
      <div className="max-w-5xl mx-auto space-y-5">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 dark:text-slate-100">Orders</h1>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
            Active orders automatically advance every 15 seconds via server-sent events.
          </p>
        </div>

        {orders.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] space-y-1">
            <p className="text-sm font-medium text-stone-800 dark:text-slate-200">No orders yet</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Preview and confirm a cart in Genie Chat to track live delivery progress here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-slate-800 text-stone-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Order</th>
                  <th className="py-3 px-4 font-medium">Restaurant</th>
                  <th className="py-3 px-4 font-medium">Items</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">ETA</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-stone-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-700 dark:text-slate-300">
                      #{o.id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 font-medium text-stone-900 dark:text-slate-100">
                      {o.restaurant_name}
                    </td>
                    <td className="py-3 px-4 text-stone-600 dark:text-slate-300 max-w-xs truncate">
                      {o.items_json.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </td>
                    <td className={`py-3 px-4 font-medium ${STATUS_STYLE[o.status] ?? ''}`}>
                      {o.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-600 dark:text-slate-300">
                      {o.status === 'DELIVERED' || o.status === 'CANCELLED' ? '—' : `${o.eta_mins} min`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-stone-900 dark:text-slate-100">
                      ₹{o.total_amount}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onSelectForTracking(o.id)}
                        className="text-xs text-[#D9480F] dark:text-orange-400 hover:underline"
                      >
                        Track
                      </button>
                      {['PLACED', 'ACCEPTED', 'PREPARING'].includes(o.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCancelOrder(o.id)}
                          className="text-xs text-red-700 dark:text-red-400 hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
