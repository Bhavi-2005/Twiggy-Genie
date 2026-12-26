export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export const ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export interface User {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  address: string;
  city: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  is_eval_user: boolean;
  lat: number;
  lng: number;
  created_at: string;
}

export type PublicUser = Omit<User, 'password_hash'>;

export interface ApiToken {
  token_hash: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  description: string;
  prep_time_mins: number;
  lat: number;
  lng: number;
  delivery_fee: number;
}

export interface RestaurantWithEta extends Restaurant {
  travel_time_mins: number;
  delivery_eta: number;
  distance_km: number;
  matching_dish_count?: number;
  min_dish_price?: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  description: string;
  price: number;
  veg_type: VegType;
  diet: Diet;
  is_jain: boolean;
  spice_level: number;
  allergens: string[];
  rating: number;
  prep_time_mins: number;
}

export interface Cart {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  updated_at: string;
}

export interface CartItem {
  id: string;
  cart_id: string;
  dish_id: string;
  quantity: number;
  notes: string;
}

export interface HydratedCartItem {
  id: string;
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  notes: string;
  veg_type: VegType;
  is_jain: boolean;
  spice_level: number;
  allergens: string[];
  prep_time_mins: number;
}

export interface HydratedCart {
  cart_id: string | null;
  user_id: string;
  restaurant: RestaurantWithEta | null;
  restaurants: RestaurantWithEta[];
  items: HydratedCartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_mins: number;
  cart_hash: string;
  updated_at: string;
}

export interface OrderPreview {
  confirmation_id: string;
  user_id: string;
  cart_snapshot_json: HydratedCart;
  cart_hash: string;
  total_amount: number;
  requires_high_value_confirm: boolean;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_ids?: string[];
  items_json: HydratedCartItem[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_mins: number;
  delivery_address: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEvent {
  type: 'tool_start' | 'tool_end';
  id: string;
  name: string;
  args?: Record<string, unknown>;
  duration_ms?: number;
  ok?: boolean;
  blocked?: boolean;
  summary?: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}
