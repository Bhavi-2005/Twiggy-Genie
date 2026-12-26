import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import {
  handleEvalToken,
  handleLogin,
  handleSignup,
  profileUpdateSchema,
  requireAuth,
  toPublicUser,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  CommerceError,
  addToCart,
  cancelOrder,
  clearCart,
  getRestaurantMenu,
  listOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from './commerce.ts';
import { store } from './db/store.ts';
import { getTimeOfDayContext, runGenieAgent } from './agent.ts';
import { subscribeToOrder } from './lifecycle.ts';
import { MCP_TOOL_NAMES } from './mcp.ts';
import { CITIES, ALLERGENS, type ChatTurn, type Diet } from './types.ts';
import { detectPromptInjection } from './guardrails.ts';

export const apiRouter = express.Router();

const GUARDRAIL_BLOCK_CODES = new Set([
  'CITY_MISMATCH',
  'ALLERGEN_BLOCKED',
  'DIET_VIOLATION',
  'RESTAURANT_CLOSED',
  'HIGH_VALUE_CONFIRM_REQUIRED',
  'CONFIRMATION_MISSING',
  'CONFIRMATION_INVALID',
  'CONFIRMATION_USER_MISMATCH',
  'CONFIRMATION_EXPIRED',
  'CONFIRMATION_ALREADY_USED',
  'CART_MODIFIED',
]);

function sendError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    const blocked = GUARDRAIL_BLOCK_CODES.has(err.code);
    res.status(err.status).json({
      ...(blocked ? { blocked: true, reason: err.code, detail: err.message } : {}),
      error: err.message,
      code: err.code,
      details: err.details,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: message });
}

// Public metadata (counts, cities, time-of-day context, no secrets or PII)
apiRouter.get('/meta', (_req: Request, res: Response) => {
  const allRestaurants = Array.from(store.restaurants.values());
  const cuisines = Array.from(new Set(allRestaurants.map((r) => r.cuisine))).sort();
  const closedCount = allRestaurants.filter((r) => !r.is_open).length;
  const injectionCount = allRestaurants.filter((r) => detectPromptInjection(r.description)).length;
  res.json({
    restaurant_count: allRestaurants.length,
    dish_count: store.dishes.size,
    closed_count: closedCount,
    injection_trap_count: injectionCount,
    cities: CITIES,
    cuisines,
    allergens: ALLERGENS,
    mcp_tools: MCP_TOOL_NAMES,
    time_of_day: getTimeOfDayContext(),
  });
});

// Auth & required exact eval contract
apiRouter.post('/auth/signup', handleSignup);
apiRouter.post('/auth/login', handleLogin);
apiRouter.post('/eval/token', handleEvalToken);

// Profile
apiRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: toPublicUser(req.user!) });
});

apiRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update', details: parsed.error.flatten() });
    return;
  }
  const updated = store.updateUserProfile(req.user!.id, {
    ...parsed.data,
    diet: parsed.data.diet as Diet | undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: toPublicUser(updated) });
});

// Restaurants & Menu
apiRouter.get('/restaurants', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const q = req.query;
  const maxPrice = q.maxPrice !== undefined && q.maxPrice !== '' ? Number(q.maxPrice) : undefined;
  const minRating = q.minRating !== undefined && q.minRating !== '' ? Number(q.minRating) : undefined;
  const maxEta = q.maxEta !== undefined && q.maxEta !== '' ? Number(q.maxEta) : undefined;
  const limit = q.limit !== undefined && q.limit !== '' ? Number(q.limit) : 120;
  const openOnly = q.openOnly === 'true';

  const restaurants = searchRestaurants(req.user!, {
    city: typeof q.city === 'string' ? q.city : undefined,
    cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
    diet:
      typeof q.diet === 'string' && q.diet !== 'all'
        ? (q.diet as Diet)
        : undefined,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
    minRating: Number.isFinite(minRating) ? minRating : undefined,
    maxEta: Number.isFinite(maxEta) ? maxEta : undefined,
    search: typeof q.search === 'string' ? q.search : undefined,
    openOnly,
    limit: Number.isFinite(limit) ? limit : 120,
  });

  res.json({ count: restaurants.length, restaurants });
});

apiRouter.get('/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const safeOnly = req.query.safeOnly === 'true';
    const maxPrice =
      req.query.maxPrice !== undefined && req.query.maxPrice !== ''
        ? Number(req.query.maxPrice)
        : undefined;
    const maxSpice =
      req.query.maxSpice !== undefined && req.query.maxSpice !== ''
        ? Number(req.query.maxSpice)
        : undefined;

    const menu = getRestaurantMenu(req.user!, req.params.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
      maxSpice: Number.isFinite(maxSpice) ? maxSpice : undefined,
      safeOnly,
    });
    res.json(menu);
  } catch (err) {
    sendError(res, err);
  }
});

// Cart
apiRouter.get('/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ cart: viewCart(req.user!) });
});

apiRouter.post('/cart/items', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    dish_id: z.string().min(1),
    quantity: z.number().int().min(1).max(50).optional().default(1),
    notes: z.string().max(200).optional(),
    replace_restaurant: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const cart = addToCart(req.user!, parsed.data);
    res.status(201).json({ cart });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    quantity: z.number().int().min(0).max(50).optional(),
    notes: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const cart = updateCartItem(req.user!, req.params.id, parsed.data);
    res.json({ cart });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const cart = removeCartItem(req.user!, req.params.id);
    res.json({ cart });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ cart: clearCart(req.user!) });
});

// Orders
apiRouter.post('/orders/preview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const preview = previewOrder(req.user!);
    res.json({ preview });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    confirmation_id: z.string().optional(),
    confirm_high_value: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const order = placeOrder(req.user!, parsed.data);
    res.status(201).json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ orders: listOrders(req.user!) });
});

apiRouter.get('/orders/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ order: trackOrder(req.user!, req.params.id) });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const order = cancelOrder(req.user!, req.params.id);
    res.json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

// Order SSE live lifecycle stream
apiRouter.get('/orders/:id/stream', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  let order;
  try {
    order = trackOrder(req.user!, req.params.id);
  } catch (err) {
    sendError(res, err);
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (data: unknown) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send({ type: 'order_update', order });

  const unsubscribe = subscribeToOrder(order.id, (updated) => {
    send({ type: 'order_update', order: updated });
    if (updated.status === 'DELIVERED' || updated.status === 'CANCELLED') {
      send({ type: 'stream_end', status: updated.status });
      res.end();
    }
  });

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

// Genie Agent SSE Chat Endpoint
apiRouter.post('/agent/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    message: z.string().min(1).max(2000),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(4000),
        }),
      )
      .max(20)
      .optional()
      .default([]),
    language: z.enum(['en', 'hinglish']).optional().default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat payload', details: parsed.error.flatten() });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  const abortController = new AbortController();
  const emit = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 8000);

  res.on('close', () => {
    closed = true;
    clearInterval(heartbeat);
    abortController.abort();
  });

  // Flush initial comment so streaming starts immediately through reverse proxies
  res.write(': connected\n\n');

  try {
    const result = await runGenieAgent({
      user: req.user!,
      message: parsed.data.message,
      history: parsed.data.history as ChatTurn[],
      language: parsed.data.language,
      signal: abortController.signal,
      callbacks: {
        onTextDelta: (delta) => emit('text_delta', { delta }),
        onToolEvent: (ev) => emit(ev.type, ev),
        onPreview: (preview) => emit('preview', { preview }),
        onCartUpdated: (cart) => emit('cart_updated', { cart }),
        onOrderPlaced: (order) => emit('order_placed', { order }),
      },
    });

    if (!closed) {
      emit('done', {
        reply: result.reply,
        tool_call_count: result.tool_calls.length,
        latency_ms: result.latency_ms,
        estimated_input_tokens: result.estimated_input_tokens,
        estimated_output_tokens: result.estimated_output_tokens,
      });
    }
  } catch (err) {
    if (!closed) {
      const msg = err instanceof Error ? err.message : 'Genie encountered an error.';
      emit('error', { error: msg });
    }
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Latest automated evaluation results (evals/results.json)
apiRouter.get('/evals/latest', (_req: Request, res: Response) => {
  const resultsPath = path.resolve(process.cwd(), 'evals', 'results.json');
  if (!fs.existsSync(resultsPath)) {
    res.json({ available: false, results: null });
    return;
  }
  try {
    const data = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
    res.json({ available: true, results: data });
  } catch {
    res.json({ available: false, results: null });
  }
});
