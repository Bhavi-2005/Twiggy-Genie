export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface PublicUser {
  id: string;
  email: string;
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

export interface MetaInfo {
  restaurant_count: number;
  dish_count: number;
  closed_count: number;
  injection_trap_count: number;
  cities: string[];
  cuisines: string[];
  allergens: string[];
  mcp_tools: string[];
  time_of_day: {
    slot: string;
    suggestion: string;
  };
}

export interface RestaurantWithEta {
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
  travel_time_mins: number;
  delivery_eta: number;
  distance_km: number;
  matching_dish_count?: number;
  min_dish_price?: number;
}

export interface MenuDish {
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
  safe_for_user: boolean;
  blocked_code?: string;
  blocked_reason?: string;
}

export interface CartItemView {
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
  restaurants?: RestaurantWithEta[];
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_mins: number;
  cart_hash: string;
  updated_at: string;
}

export interface OrderPreviewView {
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
  restaurants?: RestaurantWithEta[];
  items: CartItemView[];
  within_budget: boolean;
  user_budget: number;
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_ids?: string[];
  items_json: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_mins: number;
  delivery_address: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'ok' | 'blocked' | 'error';
  duration_ms?: number;
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traces?: ToolTraceItem[];
  preview?: OrderPreviewView | null;
  order?: OrderView | null;
  timestamp: string;
  isStreaming?: boolean;
  error?: string;
}

export interface EvalResultReport {
  generated_at: string;
  mode: string;
  model: string;
  total_intents: number;
  unique_intents?: number;
  dataset_intents?: number;
  guardrail_scenarios?: number;
  passed_intents: number;
  task_success_pct: number;
  constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  estimated_cost_usd_per_task: number;
  categories: Record<string, { total: number; passed: number; violations: number }>;
  intents: Array<{
    id: number;
    source?: 'dataset' | 'scenario';
    category: string;
    city: string;
    diet: string;
    allergens: string[];
    text: string;
    passed: boolean;
    violations: string[];
    tool_calls: number;
    latency_ms: number;
    estimated_cost_usd: number;
    notes: string;
  }>;
}
