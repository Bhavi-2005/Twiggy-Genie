import type {
  Diet,
  EvalResultReport,
  HydratedCart,
  MenuDish,
  MetaInfo,
  OrderPreviewView,
  OrderView,
  PublicUser,
  RestaurantWithEta,
  ToolTraceItem,
} from '../types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      data.details as Record<string, unknown> | undefined,
    );
  }
  return data as T;
}

export const api = {
  getMeta(): Promise<MetaInfo> {
    return requestJson<MetaInfo>('/api/meta');
  },

  signup(payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }): Promise<{ token: string; user: PublicUser }> {
    return requestJson('/api/auth/signup', { method: 'POST', body: payload });
  },

  login(email: string, password: string): Promise<{ token: string; user: PublicUser }> {
    return requestJson('/api/auth/login', { method: 'POST', body: { email, password } });
  },

  getProfile(token: string): Promise<{ user: PublicUser }> {
    return requestJson('/api/profile', { token });
  },

  updateProfile(
    token: string,
    patch: Partial<Pick<PublicUser, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'default_budget'>>,
  ): Promise<{ user: PublicUser }> {
    return requestJson('/api/profile', { method: 'PUT', token, body: patch });
  },

  getRestaurants(
    token: string,
    filters: {
      city?: string;
      cuisine?: string;
      diet?: string;
      maxPrice?: string;
      minRating?: string;
      maxEta?: string;
      search?: string;
      openOnly?: boolean;
    },
  ): Promise<{ count: number; restaurants: RestaurantWithEta[] }> {
    const params = new URLSearchParams();
    if (filters.city && filters.city !== 'all') params.set('city', filters.city);
    if (filters.cuisine && filters.cuisine !== 'all') params.set('cuisine', filters.cuisine);
    if (filters.diet && filters.diet !== 'all') params.set('diet', filters.diet);
    if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
    if (filters.minRating) params.set('minRating', filters.minRating);
    if (filters.maxEta) params.set('maxEta', filters.maxEta);
    if (filters.search) params.set('search', filters.search);
    if (filters.openOnly) params.set('openOnly', 'true');
    const qs = params.toString();
    return requestJson(`/api/restaurants${qs ? `?${qs}` : ''}`, { token });
  },

  getMenu(
    token: string,
    restaurantId: string,
    safeOnly = false,
  ): Promise<{ restaurant: RestaurantWithEta; dishes: MenuDish[] }> {
    return requestJson(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${safeOnly ? '?safeOnly=true' : ''}`,
      { token },
    );
  },

  getCart(token: string): Promise<{ cart: HydratedCart }> {
    return requestJson('/api/cart', { token });
  },

  addCartItem(
    token: string,
    payload: { dish_id: string; quantity?: number; notes?: string; replace_restaurant?: boolean },
  ): Promise<{ cart: HydratedCart }> {
    return requestJson('/api/cart/items', { method: 'POST', token, body: payload });
  },

  updateCartItem(
    token: string,
    itemId: string,
    patch: { quantity?: number; notes?: string },
  ): Promise<{ cart: HydratedCart }> {
    return requestJson(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    });
  },

  removeCartItem(token: string, itemId: string): Promise<{ cart: HydratedCart }> {
    return requestJson(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      token,
    });
  },

  clearCart(token: string): Promise<{ cart: HydratedCart }> {
    return requestJson('/api/cart', { method: 'DELETE', token });
  },

  previewOrder(token: string): Promise<{ preview: OrderPreviewView }> {
    return requestJson('/api/orders/preview', { method: 'POST', token });
  },

  placeOrder(
    token: string,
    payload: { confirmation_id: string; confirm_high_value?: boolean },
  ): Promise<{ order: OrderView }> {
    return requestJson('/api/orders', { method: 'POST', token, body: payload });
  },

  listOrders(token: string): Promise<{ orders: OrderView[] }> {
    return requestJson('/api/orders', { token });
  },

  cancelOrder(token: string, orderId: string): Promise<{ order: OrderView }> {
    return requestJson(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      token,
    });
  },

  createEvalToken(payload: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
  }): Promise<{ token: string }> {
    return requestJson('/api/eval/token', { method: 'POST', body: payload });
  },

  getLatestEvals(): Promise<{ available: boolean; results: EvalResultReport | null }> {
    return requestJson('/api/evals/latest');
  },

  async streamAgentChat(params: {
    token: string;
    message: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    language?: 'en' | 'hinglish';
    onDelta: (delta: string) => void;
    onToolEvent: (event: ToolTraceItem & { phase: 'start' | 'end' }) => void;
    onPreview: (preview: OrderPreviewView) => void;
    onCartUpdated: (cart: HydratedCart) => void;
    onOrderPlaced: (order: OrderView) => void;
    onDone: (reply: string) => void;
    onError: (err: string) => void;
    signal?: AbortSignal;
  }): Promise<void> {
    const res = await fetch('/api/agent/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        language: params.language ?? 'en',
      }),
      signal: params.signal,
    });

    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      params.onError(data.error ?? `Chat request failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finished = false;

    const processChunk = (chunk: string) => {
      const normalized = chunk.trim();
      if (!normalized || normalized.startsWith(':')) return;
      let eventName = 'message';
      let dataLine = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLine += line.slice(5).trim();
        }
      }
      if (!dataLine) return;
      try {
        const parsed = JSON.parse(dataLine) as Record<string, unknown>;
        if (eventName === 'text_delta' && typeof parsed.delta === 'string') {
          params.onDelta(parsed.delta);
        } else if (eventName === 'tool_start') {
          params.onToolEvent({
            phase: 'start',
            id: String(parsed.id ?? ''),
            name: String(parsed.name ?? ''),
            args: (parsed.args as Record<string, unknown>) ?? {},
            status: 'running',
          });
        } else if (eventName === 'tool_end') {
          params.onToolEvent({
            phase: 'end',
            id: String(parsed.id ?? ''),
            name: String(parsed.name ?? ''),
            args: (parsed.args as Record<string, unknown>) ?? {},
            status: parsed.blocked ? 'blocked' : parsed.ok ? 'ok' : 'error',
            duration_ms: typeof parsed.duration_ms === 'number' ? parsed.duration_ms : undefined,
            summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
          });
        } else if (eventName === 'preview' && parsed.preview) {
          params.onPreview(parsed.preview as OrderPreviewView);
        } else if (eventName === 'cart_updated' && parsed.cart) {
          params.onCartUpdated(parsed.cart as HydratedCart);
        } else if (eventName === 'order_placed' && parsed.order) {
          params.onOrderPlaced(parsed.order as OrderView);
        } else if (eventName === 'done') {
          finished = true;
          params.onDone(typeof parsed.reply === 'string' ? parsed.reply : '');
        } else if (eventName === 'error') {
          finished = true;
          params.onError(typeof parsed.error === 'string' ? parsed.error : 'Agent error');
        }
      } catch {
        // Ignore malformed chunk
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';
        for (const chunk of chunks) {
          processChunk(chunk);
        }
      }
      if (buffer.trim()) {
        processChunk(buffer);
      }
      if (!finished) {
        params.onError('Connection closed before Genie finished replying. Please try again.');
      }
    } catch (err) {
      if (!finished) {
        params.onError(
          err instanceof Error ? err.message : 'Network error while streaming Genie reply.',
        );
      }
    }
  },
};
