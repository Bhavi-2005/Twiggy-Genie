import { store } from './db/store.ts';
import type { Order, OrderStatus } from './types.ts';

export const ORDER_SEQUENCE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STEP_INTERVAL_MS = Number(process.env.ORDER_STEP_INTERVAL_MS ?? 15000);

type OrderListener = (order: Order) => void;
const listeners = new Map<string, Set<OrderListener>>();

let timer: NodeJS.Timeout | null = null;

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  if (current === 'DELIVERED' || current === 'CANCELLED') return null;
  const idx = ORDER_SEQUENCE.indexOf(current);
  if (idx === -1 || idx >= ORDER_SEQUENCE.length - 1) return null;
  return ORDER_SEQUENCE[idx + 1];
}

export function subscribeToOrder(orderId: string, listener: OrderListener): () => void {
  let set = listeners.get(orderId);
  if (!set) {
    set = new Set();
    listeners.set(orderId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      listeners.delete(orderId);
    }
  };
}

export function notifyOrderUpdate(order: Order): void {
  const set = listeners.get(order.id);
  if (!set || set.size === 0) return;
  for (const listener of set) {
    try {
      listener(order);
    } catch {
      // Ignore closed stream listener errors
    }
  }
}

export function tickOrderLifecycle(nowMs = Date.now()): Order[] {
  const updated: Order[] = [];
  for (const order of store.orders.values()) {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') continue;
    const lastUpdatedMs = new Date(order.updated_at).getTime();
    if (nowMs - lastUpdatedMs < STEP_INTERVAL_MS) continue;
    const next = getNextOrderStatus(order.status);
    if (!next) continue;
    order.status = next;
    order.updated_at = new Date(nowMs).toISOString();
    order.eta_mins = Math.max(0, order.eta_mins - 6);
    if (next === 'DELIVERED') {
      order.eta_mins = 0;
    }
    updated.push(order);
    notifyOrderUpdate(order);
  }
  if (updated.length > 0) {
    store.persist();
  }
  return updated;
}

export function startOrderLifecycleSimulator(): void {
  if (timer) return;
  timer = setInterval(() => {
    tickOrderLifecycle();
  }, Math.min(3000, Math.max(1000, Math.floor(STEP_INTERVAL_MS / 5))));
  timer.unref?.();
}

export function stopOrderLifecycleSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
