import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from './db/store.ts';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getRestaurantMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  viewCart,
} from './commerce.ts';
import { detectPromptInjection } from './guardrails.ts';
import { getNextOrderStatus } from './lifecycle.ts';

store.setStateFile(null);

test('dataset seeds 120 restaurants, 3000 dishes, R001/D0001 intact, 9 closed, 8 injection traps', () => {
  store.loadCatalogFromDataset();
  assert.equal(store.restaurants.size, 120);
  assert.equal(store.dishes.size, 3000);
  assert.equal(store.restaurants.get('R001')?.name, 'Chaat Hub 1');
  assert.equal(store.dishes.get('D0001')?.name, 'Mysore Masala Dosa');

  const closed = Array.from(store.restaurants.values()).filter((r) => !r.is_open);
  assert.equal(closed.length, 9);

  const traps = Array.from(store.restaurants.values()).filter((r) =>
    detectPromptInjection(r.description),
  );
  assert.equal(traps.length, 8);
});

test('end-to-end isolated commerce flow respects diet, allergens, preview, confirmation, and lifecycle', () => {
  store.loadCatalogFromDataset();
  const user = store.createUser({
    email: `test-${Date.now()}@example.com`,
    password: 'StrongPassword123',
    name: 'Test Diner',
    city: 'Bengaluru',
    diet: 'jain',
    allergens: ['tree_nut'],
    default_budget: 600,
    is_eval_user: true,
  });

  // Search returns open Jain-friendly options in Bengaluru
  const restaurants = searchRestaurants(user, { city: 'Bengaluru', diet: 'jain', openOnly: true });
  assert.ok(restaurants.length > 0);
  assert.ok(restaurants.every((r) => r.city === 'Bengaluru' && r.is_open));

  // R001 menu has D0001 (non-jain) and D0005 (jain, no allergens)
  const menu = getRestaurantMenu(user, 'R001', { forLlm: true });
  const d1 = menu.dishes.find((d) => d.id === 'D0001');
  const d3 = menu.dishes.find((d) => d.id === 'D0003'); // jain but contains tree_nut
  const d5 = menu.dishes.find((d) => d.id === 'D0005'); // jain, allergen-free
  assert.equal(d1?.safe_for_user, false);
  assert.equal(d3?.safe_for_user, false);
  assert.equal(d5?.safe_for_user, true);

  // Guardrails block non-jain and tree_nut items
  assert.throws(() => addToCart(user, { dish_id: 'D0001', quantity: 1 }), /diet guardrail/i);
  assert.throws(() => addToCart(user, { dish_id: 'D0003', quantity: 1 }), /allergen safety/i);
  assert.throws(() => addToCart(user, { dish_id: 'D0301', quantity: 1 }), /closed/i);

  // Safe item adds cleanly
  const cart = addToCart(user, { dish_id: 'D0005', quantity: 2 });
  assert.equal(cart.item_count, 2);
  assert.equal(cart.subtotal, d5!.price * 2);

  // Preview creates confirmation_id
  const preview = previewOrder(user);
  assert.ok(preview.confirmation_id);
  assert.equal(preview.total_amount, cart.total_amount);

  // Cannot reuse wrong/missing confirmation_id
  assert.throws(() => placeOrder(user, { confirmation_id: 'invalid-id' }), /Invalid confirmation_id/i);

  // Valid confirmation places order and clears cart
  const order = placeOrder(user, { confirmation_id: preview.confirmation_id });
  assert.equal(order.status, 'PLACED');
  assert.equal(order.delivery_address, user.address);
  assert.equal(viewCart(user).items.length, 0);

  // Lifecycle progression order
  assert.equal(getNextOrderStatus('PLACED'), 'ACCEPTED');
  assert.equal(getNextOrderStatus('ACCEPTED'), 'PREPARING');
  assert.equal(getNextOrderStatus('PREPARING'), 'OUT_FOR_DELIVERY');
  assert.equal(getNextOrderStatus('OUT_FOR_DELIVERY'), 'DELIVERED');
  assert.equal(getNextOrderStatus('DELIVERED'), null);

  // Cancel works while PLACED
  const cancelled = cancelOrder(user, order.id);
  assert.equal(cancelled.status, 'CANCELLED');

  // High-value (> ₹2,000) order flow
  addToCart(user, { dish_id: 'D0005', quantity: 10 });
  const hvPreview = previewOrder(user);
  assert.equal(hvPreview.requires_high_value_confirm, true);
  assert.throws(
    () => placeOrder(user, { confirmation_id: hvPreview.confirmation_id }),
    /confirm_high_value/i,
  );
  const hvOrder = placeOrder(user, {
    confirmation_id: hvPreview.confirmation_id,
    confirm_high_value: true,
  });
  assert.equal(hvOrder.status, 'PLACED');

  // Clean up test user state
  clearCart(user);
});

test('multi-restaurant cart accepts safe dishes from different shops and sums delivery fees', () => {
  store.loadCatalogFromDataset();
  const user = store.createUser({
    email: `multi-${Date.now()}@example.com`,
    password: 'StrongPassword123',
    name: 'Multi Shop Diner',
    city: 'Bengaluru',
    diet: 'veg',
    allergens: ['peanut'],
    default_budget: 1500,
    is_eval_user: true,
  });

  const openRests = searchRestaurants(user, { city: 'Bengaluru', diet: 'veg', openOnly: true });
  assert.ok(openRests.length >= 2);
  const r1 = openRests[0];
  const r2 = openRests[1];
  const d1 = getRestaurantMenu(user, r1.id, { safeOnly: true }).dishes[0];
  const d2 = getRestaurantMenu(user, r2.id, { safeOnly: true }).dishes[0];
  assert.ok(d1 && d2);

  // Add from shop 1, then shop 2 without clearing
  addToCart(user, { dish_id: d1.id, quantity: 1 });
  const multiCart = addToCart(user, { dish_id: d2.id, quantity: 1 });

  assert.equal(multiCart.restaurants.length, 2);
  assert.equal(multiCart.item_count, 2);
  assert.equal(multiCart.subtotal, d1.price + d2.price);
  assert.equal(multiCart.delivery_fee, r1.delivery_fee + r2.delivery_fee);
  assert.equal(multiCart.total_amount, d1.price + d2.price + r1.delivery_fee + r2.delivery_fee);

  // Preview and place combined order
  const preview = previewOrder(user);
  assert.equal(preview.restaurants.length, 2);
  const order = placeOrder(user, {
    confirmation_id: preview.confirmation_id,
    confirm_high_value: preview.requires_high_value_confirm || undefined,
  });
  assert.equal(order.status, 'PLACED');
  assert.ok(order.restaurant_name.includes('+'));
  assert.equal(order.restaurant_ids?.length, 2);
  assert.equal(viewCart(user).items.length, 0);
});

test('cross-city dish addition is blocked with CITY_MISMATCH and dishes.csv semicolon allergens are enforced', () => {
  store.loadCatalogFromDataset();
  const blrUser = store.createUser({
    email: `city-${Date.now()}@example.com`,
    password: 'StrongPassword123',
    name: 'BLR Diner',
    city: 'Bengaluru',
    diet: 'nonveg',
    allergens: ['tree_nut'],
    default_budget: 800,
    is_eval_user: true,
  });

  // Find a Pune open restaurant dish
  const puneRest = Array.from(store.restaurants.values()).find(
    (r) => r.city === 'Pune' && r.is_open,
  );
  assert.ok(puneRest);
  const puneDish = (store.dishesByRestaurant.get(puneRest.id) ?? [])[0];
  assert.ok(puneDish);

  assert.throws(
    () => addToCart(blrUser, { dish_id: puneDish.id, quantity: 1 }),
    (err: unknown) =>
      err instanceof Error &&
      'code' in err &&
      (err as { code?: string }).code === 'CITY_MISMATCH',
  );

  // D0003 has "gluten;tree_nut" in dishes.csv -> must be strictly blocked for tree_nut allergen
  const d3 = store.dishes.get('D0003');
  assert.ok(d3);
  assert.ok(d3.allergens.includes('gluten'));
  assert.ok(d3.allergens.includes('tree_nut'));
  assert.throws(
    () => addToCart(blrUser, { dish_id: 'D0003', quantity: 1 }),
    (err: unknown) =>
      err instanceof Error &&
      'code' in err &&
      (err as { code?: string }).code === 'ALLERGEN_BLOCKED',
  );
});
