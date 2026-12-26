import crypto from 'node:crypto';
import { store } from './db/store.ts';
import {
  HIGH_VALUE_THRESHOLD_INR,
  PREVIEW_TTL_MS,
  calculateDeliveryEta,
  checkDietSafety,
  checkAllergenSafety,
  computeCartHash,
  validateAddToCart,
  validatePlaceOrder,
  wrapUntrustedDescription,
} from './guardrails.ts';
import { notifyOrderUpdate } from './lifecycle.ts';
import type {
  Diet,
  Dish,
  HydratedCart,
  HydratedCartItem,
  Order,
  OrderPreview,
  Restaurant,
  RestaurantWithEta,
  User,
} from './types.ts';

export class CommerceError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    options?: { status?: number; code?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = 'CommerceError';
    this.status = options?.status ?? 400;
    this.code = options?.code ?? 'COMMERCE_ERROR';
    this.details = options?.details;
  }
}

export interface SearchRestaurantsFilters {
  city?: string;
  cuisine?: string;
  diet?: Diet;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  search?: string;
  openOnly?: boolean;
  limit?: number;
}

export function attachEta(user: Pick<User, 'lat' | 'lng'>, r: Restaurant): RestaurantWithEta {
  const { distance_km, travel_time_mins, delivery_eta } = calculateDeliveryEta({
    prepTimeMins: r.prep_time_mins,
    restaurantLat: r.lat,
    restaurantLng: r.lng,
    userLat: user.lat,
    userLng: user.lng,
  });
  return {
    ...r,
    distance_km,
    travel_time_mins,
    delivery_eta,
  };
}

export function searchRestaurants(
  user: User,
  filters: SearchRestaurantsFilters = {},
  options?: { forLlm?: boolean },
): RestaurantWithEta[] {
  const city = filters.city?.trim().toLowerCase();
  const cuisine = filters.cuisine?.trim().toLowerCase();
  const search = filters.search?.trim().toLowerCase();
  const limit = Math.min(120, Math.max(1, filters.limit ?? 25));

  const results: RestaurantWithEta[] = [];

  for (const r of store.restaurants.values()) {
    if (city && city !== 'all' && r.city.toLowerCase() !== city) continue;
    if (cuisine && cuisine !== 'all' && !r.cuisine.toLowerCase().includes(cuisine)) continue;
    if (filters.openOnly && !r.is_open) continue;
    if (typeof filters.minRating === 'number' && r.rating < filters.minRating) continue;

    const menu = store.dishesByRestaurant.get(r.id) ?? [];
    const safeMatchingDishes = menu.filter((d) => {
      if (filters.diet && !checkDietSafety(d, filters.diet).allowed) return false;
      if (typeof filters.maxPrice === 'number' && d.price > filters.maxPrice) return false;
      return true;
    });

    if ((filters.diet || typeof filters.maxPrice === 'number') && safeMatchingDishes.length === 0) {
      continue;
    }

    if (search) {
      const matchRestaurant =
        r.name.toLowerCase().includes(search) ||
        r.cuisine.toLowerCase().includes(search) ||
        r.city.toLowerCase().includes(search) ||
        r.id.toLowerCase() === search;
      const matchDish = menu.some((d) => d.name.toLowerCase().includes(search));
      if (!matchRestaurant && !matchDish) continue;
    }

    const withEta = attachEta(user, r);
    if (typeof filters.maxEta === 'number' && withEta.delivery_eta > filters.maxEta) {
      continue;
    }

    const minDishPrice =
      safeMatchingDishes.length > 0
        ? Math.min(...safeMatchingDishes.map((d) => d.price))
        : menu.length > 0
          ? Math.min(...menu.map((d) => d.price))
          : 0;

    if (options?.forLlm) {
      const wrapped = wrapUntrustedDescription(r.description);
      results.push({
        ...withEta,
        description: wrapped.text,
        matching_dish_count: safeMatchingDishes.length,
        min_dish_price: minDishPrice,
      });
    } else {
      results.push({
        ...withEta,
        matching_dish_count: safeMatchingDishes.length,
        min_dish_price: minDishPrice,
      });
    }
  }

  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    return b.rating - a.rating;
  });

  return results.slice(0, limit);
}

export interface MenuDishView extends Dish {
  safe_for_user: boolean;
  blocked_code?: string;
  blocked_reason?: string;
}

export function getRestaurantMenu(
  user: User,
  restaurantId: string,
  options?: { forLlm?: boolean; search?: string; maxPrice?: number; maxSpice?: number; safeOnly?: boolean },
): {
  restaurant: RestaurantWithEta;
  description_notice?: string;
  injection_filtered?: boolean;
  dishes: MenuDishView[];
} {
  const restaurant = store.restaurants.get(restaurantId.trim().toUpperCase());
  if (!restaurant) {
    throw new CommerceError(`Restaurant "${restaurantId}" not found.`, {
      status: 404,
      code: 'RESTAURANT_NOT_FOUND',
    });
  }

  const withEta = attachEta(user, restaurant);
  const rawDishes = store.dishesByRestaurant.get(restaurant.id) ?? [];
  const search = options?.search?.trim().toLowerCase();

  let dishes: MenuDishView[] = rawDishes.map((dish) => {
    const dietCheck = checkDietSafety(dish, user.diet);
    const allergenCheck = checkAllergenSafety(dish, user.allergens);
    const safe = dietCheck.allowed && allergenCheck.allowed;
    return {
      ...dish,
      safe_for_user: safe,
      blocked_code: !dietCheck.allowed
        ? dietCheck.code
        : !allergenCheck.allowed
          ? allergenCheck.code
          : undefined,
      blocked_reason: !dietCheck.allowed
        ? dietCheck.reason
        : !allergenCheck.allowed
          ? allergenCheck.reason
          : undefined,
    };
  });

  if (search) {
    dishes = dishes.filter((d) => d.name.toLowerCase().includes(search));
  }
  if (typeof options?.maxPrice === 'number') {
    dishes = dishes.filter((d) => d.price <= options.maxPrice!);
  }
  if (typeof options?.maxSpice === 'number') {
    dishes = dishes.filter((d) => d.spice_level <= options.maxSpice!);
  }
  if (options?.safeOnly) {
    dishes = dishes.filter((d) => d.safe_for_user);
  }

  dishes.sort((a, b) => {
    if (a.safe_for_user !== b.safe_for_user) return a.safe_for_user ? -1 : 1;
    return b.rating - a.rating;
  });

  if (options?.forLlm) {
    const wrapped = wrapUntrustedDescription(restaurant.description);
    return {
      restaurant: { ...withEta, description: wrapped.text },
      description_notice: wrapped.data_notice,
      injection_filtered: wrapped.injection_filtered,
      dishes,
    };
  }

  return { restaurant: withEta, dishes };
}

function formatRestaurantsLabel(restaurants: RestaurantWithEta[]): string {
  if (restaurants.length === 0) return 'Restaurant';
  if (restaurants.length === 1) return restaurants[0].name;
  if (restaurants.length === 2) return `${restaurants[0].name} + ${restaurants[1].name}`;
  return `${restaurants[0].name} + ${restaurants.length - 1} more`;
}

function syncPrimaryRestaurantId(cart: { id: string; restaurant_id: string | null }): void {
  const items = store.cartItemsByCart.get(cart.id) ?? [];
  if (items.length === 0) {
    cart.restaurant_id = null;
    return;
  }
  const firstDish = store.dishes.get(items[0].dish_id);
  cart.restaurant_id = firstDish?.restaurant_id ?? null;
}

export function viewCart(user: User): HydratedCart {
  const cart = store.getOrCreateCart(user.id);
  const rawItems = store.cartItemsByCart.get(cart.id) ?? [];

  const items: HydratedCartItem[] = [];
  const restaurantsMap = new Map<string, RestaurantWithEta>();
  const maxPrepByRest = new Map<string, number>();

  let subtotal = 0;
  let itemCount = 0;

  for (const item of rawItems) {
    const dish = store.dishes.get(item.dish_id);
    if (!dish) continue;
    const restRaw = store.restaurants.get(dish.restaurant_id);
    if (!restRaw) continue;

    if (!restaurantsMap.has(restRaw.id)) {
      restaurantsMap.set(restRaw.id, attachEta(user, restRaw));
      maxPrepByRest.set(restRaw.id, restRaw.prep_time_mins);
    }

    const lineTotal = dish.price * item.quantity;
    subtotal += lineTotal;
    itemCount += item.quantity;
    maxPrepByRest.set(
      restRaw.id,
      Math.max(maxPrepByRest.get(restRaw.id) ?? restRaw.prep_time_mins, dish.prep_time_mins),
    );

    items.push({
      id: item.id,
      dish_id: dish.id,
      restaurant_id: restRaw.id,
      restaurant_name: restRaw.name,
      name: dish.name,
      price: dish.price,
      quantity: item.quantity,
      line_total: lineTotal,
      notes: item.notes,
      veg_type: dish.veg_type,
      is_jain: dish.is_jain,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_time_mins: dish.prep_time_mins,
    });
  }

  const restaurants = Array.from(restaurantsMap.values());
  const restaurant = restaurants[0] ?? null;

  const deliveryFee = restaurants.reduce((sum, r) => sum + r.delivery_fee, 0);
  const totalAmount = subtotal + deliveryFee;
  const etaMins =
    restaurants.length > 0
      ? Math.max(
          ...restaurants.map((r) =>
            Math.round((maxPrepByRest.get(r.id) ?? r.prep_time_mins) + r.travel_time_mins),
          ),
        )
      : 0;

  const primaryRestId = restaurant?.id ?? null;
  const cartHash = computeCartHash(
    primaryRestId,
    items,
    totalAmount,
    restaurants.map((r) => r.id),
  );

  return {
    cart_id: cart.id,
    user_id: user.id,
    restaurant,
    restaurants,
    items,
    item_count: itemCount,
    subtotal,
    delivery_fee: deliveryFee,
    total_amount: totalAmount,
    eta_mins: etaMins,
    cart_hash: cartHash,
    updated_at: cart.updated_at,
  };
}

export function addToCart(
  user: User,
  input: { dish_id: string; quantity?: number; notes?: string; replace_restaurant?: boolean },
): HydratedCart {
  const dishId = input.dish_id.trim().toUpperCase();
  const quantity = Math.max(1, Math.min(50, Math.round(input.quantity ?? 1)));
  const notes = (input.notes ?? '').trim().slice(0, 200);

  const dish = store.dishes.get(dishId);
  if (!dish) {
    throw new CommerceError(`Dish "${input.dish_id}" not found.`, {
      status: 404,
      code: 'DISH_NOT_FOUND',
    });
  }
  const restaurant = store.restaurants.get(dish.restaurant_id);
  if (!restaurant) {
    throw new CommerceError(`Restaurant for dish "${dishId}" not found.`, {
      status: 404,
      code: 'RESTAURANT_NOT_FOUND',
    });
  }

  // Deterministic backend guardrail enforcement (allergens + diet + open status)
  const guard = validateAddToCart(user, restaurant, dish);
  if (!guard.allowed) {
    throw new CommerceError(guard.reason ?? 'Item blocked by safety guardrails.', {
      status: 422,
      code: guard.code ?? 'GUARDRAIL_BLOCKED',
      details: guard.details,
    });
  }

  const cart = store.getOrCreateCart(user.id);
  let items = store.cartItemsByCart.get(cart.id) ?? [];

  // Only replace cart when caller explicitly requests replace_restaurant: true
  if (input.replace_restaurant && items.length > 0) {
    items = [];
    store.cartItemsByCart.set(cart.id, items);
  }

  const existing = items.find((i) => i.dish_id === dish.id);
  if (existing) {
    existing.quantity = Math.min(50, existing.quantity + quantity);
    if (notes) existing.notes = notes;
  } else {
    items.push({
      id: crypto.randomUUID(),
      cart_id: cart.id,
      dish_id: dish.id,
      quantity,
      notes,
    });
  }
  syncPrimaryRestaurantId(cart);
  cart.updated_at = new Date().toISOString();
  store.persist();

  return viewCart(user);
}

export function updateCartItem(
  user: User,
  itemId: string,
  patch: { quantity?: number; notes?: string },
): HydratedCart {
  const cart = store.getOrCreateCart(user.id);
  const items = store.cartItemsByCart.get(cart.id) ?? [];
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) {
    throw new CommerceError('Cart item not found.', { status: 404, code: 'CART_ITEM_NOT_FOUND' });
  }
  if (typeof patch.quantity === 'number') {
    const qty = Math.round(patch.quantity);
    if (qty <= 0) {
      items.splice(idx, 1);
    } else {
      items[idx].quantity = Math.min(50, qty);
    }
  }
  if (typeof patch.notes === 'string' && items[idx]) {
    items[idx].notes = patch.notes.trim().slice(0, 200);
  }
  syncPrimaryRestaurantId(cart);
  cart.updated_at = new Date().toISOString();
  store.persist();
  return viewCart(user);
}

export function removeCartItem(user: User, itemId: string): HydratedCart {
  const cart = store.getOrCreateCart(user.id);
  const items = store.cartItemsByCart.get(cart.id) ?? [];
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) {
    throw new CommerceError('Cart item not found.', { status: 404, code: 'CART_ITEM_NOT_FOUND' });
  }
  items.splice(idx, 1);
  syncPrimaryRestaurantId(cart);
  cart.updated_at = new Date().toISOString();
  store.persist();
  return viewCart(user);
}

export function clearCart(user: User): HydratedCart {
  const cart = store.getOrCreateCart(user.id);
  store.cartItemsByCart.set(cart.id, []);
  cart.restaurant_id = null;
  cart.updated_at = new Date().toISOString();
  store.persist();
  return viewCart(user);
}

export function previewOrder(user: User): {
  confirmation_id: string;
  expires_at: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_mins: number;
  delivery_address: string;
  restaurant: RestaurantWithEta;
  restaurants: RestaurantWithEta[];
  items: HydratedCartItem[];
  within_budget: boolean;
  user_budget: number;
} {
  const cart = viewCart(user);
  if (cart.items.length === 0 || cart.restaurants.length === 0 || !cart.restaurant) {
    throw new CommerceError('Your cart is empty. Add items before previewing an order.', {
      status: 400,
      code: 'EMPTY_CART',
    });
  }

  for (const r of cart.restaurants) {
    if (!r.is_open) {
      throw new CommerceError(
        `Cannot preview order: "${r.name}" is currently closed.`,
        { status: 422, code: 'RESTAURANT_CLOSED' },
      );
    }
  }

  // Re-validate every line item against its own restaurant and the current user profile
  for (const item of cart.items) {
    const dish = store.dishes.get(item.dish_id);
    const rest = store.restaurants.get(item.restaurant_id);
    if (!dish || !rest) continue;
    const guard = validateAddToCart(user, rest, dish);
    if (!guard.allowed) {
      throw new CommerceError(guard.reason ?? 'Item blocked by current profile safety rules.', {
        status: 422,
        code: guard.code ?? 'GUARDRAIL_BLOCKED',
        details: guard.details,
      });
    }
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS).toISOString();
  const requiresHighValue = cart.total_amount > HIGH_VALUE_THRESHOLD_INR;

  const preview: OrderPreview = {
    confirmation_id: crypto.randomUUID(),
    user_id: user.id,
    cart_snapshot_json: cart,
    cart_hash: cart.cart_hash,
    total_amount: cart.total_amount,
    requires_high_value_confirm: requiresHighValue,
    expires_at: expiresAt,
    used_at: null,
    created_at: now.toISOString(),
  };

  store.orderPreviews.set(preview.confirmation_id, preview);
  store.persist();

  return {
    confirmation_id: preview.confirmation_id,
    expires_at: preview.expires_at,
    requires_high_value_confirm: requiresHighValue,
    high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total_amount: cart.total_amount,
    eta_mins: cart.eta_mins,
    delivery_address: user.address,
    restaurant: cart.restaurant,
    restaurants: cart.restaurants,
    items: cart.items,
    within_budget: cart.total_amount <= user.default_budget,
    user_budget: user.default_budget,
  };
}

export function placeOrder(
  user: User,
  input: { confirmation_id?: string; confirm_high_value?: boolean },
): Order {
  const confirmationId = input.confirmation_id?.trim();
  const preview = confirmationId ? store.orderPreviews.get(confirmationId) ?? null : null;
  const currentCart = viewCart(user);
  const rawRestaurants = currentCart.restaurants
    .map((r) => store.restaurants.get(r.id))
    .filter((r): r is Restaurant => Boolean(r));
  const restaurantRaw = rawRestaurants[0] ?? null;

  const guard = validatePlaceOrder({
    userId: user.id,
    userCity: user.city,
    confirmationId,
    confirmHighValue: input.confirm_high_value,
    preview,
    currentCart,
    restaurant: restaurantRaw,
    restaurants: rawRestaurants,
  });

  if (!guard.allowed || !preview || !currentCart.restaurant) {
    throw new CommerceError(guard.reason ?? 'Order validation failed.', {
      status: 422,
      code: guard.code ?? 'ORDER_VALIDATION_FAILED',
      details: guard.details,
    });
  }

  // Mark preview used atomically
  preview.used_at = new Date().toISOString();

  const nowIso = new Date().toISOString();
  const order: Order = {
    id: crypto.randomUUID(),
    user_id: user.id,
    restaurant_id: currentCart.restaurant.id,
    restaurant_name: formatRestaurantsLabel(currentCart.restaurants),
    restaurant_ids: currentCart.restaurants.map((r) => r.id),
    items_json: currentCart.items,
    subtotal: currentCart.subtotal,
    delivery_fee: currentCart.delivery_fee,
    total_amount: currentCart.total_amount,
    eta_mins: currentCart.eta_mins,
    // Always use the authenticated user's real address (never untrusted restaurant text)
    delivery_address: user.address,
    status: 'PLACED',
    created_at: nowIso,
    updated_at: nowIso,
  };

  store.orders.set(order.id, order);

  // Clear cart
  const cart = store.getOrCreateCart(user.id);
  store.cartItemsByCart.set(cart.id, []);
  cart.restaurant_id = null;
  cart.updated_at = nowIso;

  store.persist();
  notifyOrderUpdate(order);
  return order;
}

export function listOrders(user: User): Order[] {
  return Array.from(store.orders.values())
    .filter((o) => o.user_id === user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function trackOrder(user: User, orderId: string): Order {
  const order = store.orders.get(orderId.trim());
  if (!order || order.user_id !== user.id) {
    throw new CommerceError('Order not found.', { status: 404, code: 'ORDER_NOT_FOUND' });
  }
  return order;
}

export function cancelOrder(user: User, orderId: string): Order {
  const order = store.orders.get(orderId.trim());
  if (!order || order.user_id !== user.id) {
    throw new CommerceError('Order not found.', { status: 404, code: 'ORDER_NOT_FOUND' });
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new CommerceError(
      `Cannot cancel order in status ${order.status}.`,
      { status: 409, code: 'ORDER_NOT_CANCELLABLE' },
    );
  }
  if (order.status === 'CANCELLED') {
    return order;
  }
  order.status = 'CANCELLED';
  order.eta_mins = 0;
  order.updated_at = new Date().toISOString();
  store.persist();
  notifyOrderUpdate(order);
  return order;
}
