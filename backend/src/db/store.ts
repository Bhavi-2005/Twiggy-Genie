import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  CITY_COORDS,
  type ApiToken,
  type Cart,
  type CartItem,
  type Diet,
  type Dish,
  type Order,
  type OrderPreview,
  type Restaurant,
  type User,
  type VegType,
} from '../types.ts';
import { normalizeAllergens, normalizeDiet } from '../guardrails.ts';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

interface PersistedState {
  users: User[];
  api_tokens: ApiToken[];
  carts: Cart[];
  cart_items: CartItem[];
  order_previews: OrderPreview[];
  orders: Order[];
}

export const DEMO_USER_EMAIL = 'demo@twiggygenie.app';
// Deterministic demo password read from env when configured, otherwise documented public test credential.
export const DEMO_USER_PASSWORD = process.env.DEMO_USER_PASSWORD || 'TwiggyDemo!2026';

export function resolveDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'twiggy_genie_v1'),
    path.resolve(process.cwd(), '..', 'data', 'twiggy_genie_v1'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'restaurants.json'))) {
      return dir;
    }
  }
  throw new Error('Could not locate data/twiggy_genie_v1/restaurants.json');
}

function vegTypeToDiet(vegType: VegType, isJain: boolean): Diet {
  if (vegType === 'veg') return isJain ? 'jain' : 'veg';
  if (vegType === 'egg') return 'eggetarian';
  return 'nonveg';
}

export class TwiggyStore {
  public restaurants = new Map<string, Restaurant>();
  public dishes = new Map<string, Dish>();
  public dishesByRestaurant = new Map<string, Dish[]>();

  public users = new Map<string, User>();
  public usersByEmail = new Map<string, User>();
  public apiTokens = new Map<string, ApiToken>();
  public cartsByUser = new Map<string, Cart>();
  public cartItemsByCart = new Map<string, CartItem[]>();
  public orderPreviews = new Map<string, OrderPreview>();
  public orders = new Map<string, Order>();

  private stateFile: string | null;
  private seeded = false;

  constructor(options?: { stateFile?: string | null }) {
    this.stateFile =
      options?.stateFile === undefined
        ? path.resolve(process.cwd(), '.twiggy-db', 'state.json')
        : options.stateFile;
  }

  public setStateFile(stateFile: string | null): void {
    this.stateFile = stateFile;
  }

  public init(): void {
    if (this.seeded) return;
    this.loadCatalogFromDataset();
    this.loadRuntimeState();
    this.ensureDemoUser();
    this.seeded = true;
  }

  public loadCatalogFromDataset(dataDir?: string): {
    restaurantCount: number;
    dishCount: number;
  } {
    const dir = dataDir ?? resolveDataDir();
    const rawRestaurants: RawRestaurant[] = JSON.parse(
      fs.readFileSync(path.join(dir, 'restaurants.json'), 'utf8'),
    );
    const rawDishes: RawDish[] = JSON.parse(
      fs.readFileSync(path.join(dir, 'dishes.json'), 'utf8'),
    );

    const prepByRestaurant = new Map<string, number[]>();
    for (const d of rawDishes) {
      const list = prepByRestaurant.get(d.restaurant_id) ?? [];
      list.push(d.prep_minutes);
      prepByRestaurant.set(d.restaurant_id, list);
    }

    this.restaurants.clear();
    this.dishes.clear();
    this.dishesByRestaurant.clear();

    for (const r of rawRestaurants) {
      const preps = prepByRestaurant.get(r.id) ?? [20];
      const avgPrep = Math.round(preps.reduce((a, b) => a + b, 0) / preps.length);
      const deliveryFee = Math.min(79, Math.max(25, r.price_band * 15 + 14));
      this.restaurants.set(r.id, {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        open_hours: r.open_hours,
        is_open: Boolean(r.is_open),
        price_band: r.price_band,
        // Keep raw description verbatim (including prompt injection test descriptions).
        description: r.description,
        prep_time_mins: avgPrep,
        lat: r.lat,
        lng: r.lng,
        delivery_fee: deliveryFee,
      });
      this.dishesByRestaurant.set(r.id, []);
    }

    for (const d of rawDishes) {
      const vegType: VegType =
        d.veg_type === 'egg' ? 'egg' : d.veg_type === 'nonveg' ? 'nonveg' : 'veg';
      const isJain = Boolean(d.jain_friendly) && vegType === 'veg';
      const dish: Dish = {
        id: d.id,
        restaurant_id: d.restaurant_id,
        name: d.name,
        description: `${d.name} (${vegType}${isJain ? ', Jain friendly' : ''}, spice ${d.spice_level}/5)`,
        price: d.price,
        veg_type: vegType,
        diet: vegTypeToDiet(vegType, isJain),
        is_jain: isJain,
        spice_level: d.spice_level,
        allergens: normalizeAllergens(d.allergens),
        rating: d.rating,
        prep_time_mins: d.prep_minutes,
      };
      this.dishes.set(dish.id, dish);
      const bucket = this.dishesByRestaurant.get(dish.restaurant_id) ?? [];
      bucket.push(dish);
      this.dishesByRestaurant.set(dish.restaurant_id, bucket);
    }

    return {
      restaurantCount: this.restaurants.size,
      dishCount: this.dishes.size,
    };
  }

  private loadRuntimeState(): void {
    if (!this.stateFile || !fs.existsSync(this.stateFile)) return;
    try {
      const parsed: PersistedState = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      for (const u of parsed.users ?? []) {
        this.users.set(u.id, u);
        this.usersByEmail.set(u.email.toLowerCase(), u);
      }
      for (const t of parsed.api_tokens ?? []) {
        this.apiTokens.set(t.token_hash, t);
      }
      for (const c of parsed.carts ?? []) {
        this.cartsByUser.set(c.user_id, c);
        this.cartItemsByCart.set(c.id, []);
      }
      for (const item of parsed.cart_items ?? []) {
        const list = this.cartItemsByCart.get(item.cart_id) ?? [];
        list.push(item);
        this.cartItemsByCart.set(item.cart_id, list);
      }
      for (const p of parsed.order_previews ?? []) {
        this.orderPreviews.set(p.confirmation_id, p);
      }
      for (const o of parsed.orders ?? []) {
        this.orders.set(o.id, o);
      }
    } catch {
      // If state file is unreadable, start cleanly with demo account.
    }
  }

  public persist(): void {
    if (!this.stateFile) return;
    const dir = path.dirname(this.stateFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const allItems: CartItem[] = [];
    for (const list of this.cartItemsByCart.values()) {
      allItems.push(...list);
    }
    const payload: PersistedState = {
      users: Array.from(this.users.values()),
      api_tokens: Array.from(this.apiTokens.values()),
      carts: Array.from(this.cartsByUser.values()),
      cart_items: allItems,
      order_previews: Array.from(this.orderPreviews.values()),
      orders: Array.from(this.orders.values()),
    };
    const tmp = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, this.stateFile);
  }

  private ensureDemoUser(): void {
    if (this.usersByEmail.has(DEMO_USER_EMAIL)) return;
    const coords = CITY_COORDS.Bengaluru;
    const user: User = {
      id: '00000000-0000-4000-8000-000000000001',
      email: DEMO_USER_EMAIL,
      password_hash: bcrypt.hashSync(DEMO_USER_PASSWORD, 10),
      name: 'Aarav Mehta',
      address: '100 Feet Road, Indiranagar, Bengaluru',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      default_budget: 450,
      is_eval_user: false,
      lat: coords.lat,
      lng: coords.lng,
      created_at: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    this.usersByEmail.set(user.email.toLowerCase(), user);
    this.persist();
  }

  public createUser(input: {
    email: string;
    password: string;
    name: string;
    address?: string;
    city?: string;
    diet?: Diet;
    allergens?: string[];
    default_budget?: number;
    is_eval_user?: boolean;
  }): User {
    const email = input.email.trim().toLowerCase();
    const city = input.city && CITY_COORDS[input.city] ? input.city : 'Bengaluru';
    const coords = CITY_COORDS[city];
    const user: User = {
      id: crypto.randomUUID(),
      email,
      password_hash: bcrypt.hashSync(input.password, 10),
      name: input.name.trim() || 'Twiggy Diner',
      address: input.address?.trim() || `Central District, ${city}`,
      city,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergens(input.allergens),
      default_budget: Math.max(50, Math.round(input.default_budget ?? 500)),
      is_eval_user: Boolean(input.is_eval_user),
      lat: coords.lat,
      lng: coords.lng,
      created_at: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    this.usersByEmail.set(email, user);
    this.persist();
    return user;
  }

  public updateUserProfile(
    userId: string,
    patch: Partial<Pick<User, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'default_budget'>>,
  ): User | null {
    const user = this.users.get(userId);
    if (!user) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) {
      user.name = patch.name.trim().slice(0, 80);
    }
    if (typeof patch.address === 'string' && patch.address.trim()) {
      user.address = patch.address.trim().slice(0, 240);
    }
    if (typeof patch.city === 'string' && CITY_COORDS[patch.city]) {
      user.city = patch.city;
      user.lat = CITY_COORDS[patch.city].lat;
      user.lng = CITY_COORDS[patch.city].lng;
    }
    if (typeof patch.diet === 'string') {
      user.diet = normalizeDiet(patch.diet);
    }
    if (Array.isArray(patch.allergens)) {
      user.allergens = normalizeAllergens(patch.allergens);
    }
    if (typeof patch.default_budget === 'number' && Number.isFinite(patch.default_budget)) {
      user.default_budget = Math.max(50, Math.min(25000, Math.round(patch.default_budget)));
    }
    this.persist();
    return user;
  }

  public getOrCreateCart(userId: string): Cart {
    let cart = this.cartsByUser.get(userId);
    if (!cart) {
      cart = {
        id: crypto.randomUUID(),
        user_id: userId,
        restaurant_id: null,
        updated_at: new Date().toISOString(),
      };
      this.cartsByUser.set(userId, cart);
      this.cartItemsByCart.set(cart.id, []);
      this.persist();
    }
    return cart;
  }
}

export const store = new TwiggyStore();
