import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * PostgreSQL schema (compatible with Neon / Supabase / standard Postgres)
 * Matches the real Twiggy Genie dataset (restaurants.json, dishes.json).
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    password_hash: text('password_hash').notNull(),
    name: text('name').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    diet: text('diet').notNull().default('veg'), // veg | jain | eggetarian | nonveg
    allergens: text('allergens').array().notNull().default([]),
    default_budget: integer('default_budget').notNull().default(500),
    is_eval_user: boolean('is_eval_user').notNull().default(false),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_users_email').on(table.email)],
);

export const apiTokens = pgTable(
  'api_tokens',
  {
    token_hash: text('token_hash').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_api_tokens_user_id').on(table.user_id)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(), // R001..R120
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    rating: doublePrecision('rating').notNull(),
    open_hours: text('open_hours').notNull(),
    is_open: boolean('is_open').notNull().default(true),
    price_band: integer('price_band').notNull().default(2),
    description: text('description').notNull(), // Raw text preserved including injection test cases
    prep_time_mins: integer('prep_time_mins').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    delivery_fee: integer('delivery_fee').notNull(),
  },
  (table) => [
    index('idx_restaurants_city').on(table.city),
    index('idx_restaurants_cuisine').on(table.cuisine),
  ],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(), // D0001..D3000
    restaurant_id: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    price: integer('price').notNull(),
    veg_type: text('veg_type').notNull(), // veg | egg | nonveg
    diet: text('diet').notNull(), // veg | jain | eggetarian | nonveg
    is_jain: boolean('is_jain').notNull().default(false),
    spice_level: integer('spice_level').notNull().default(2),
    allergens: text('allergens').array().notNull().default([]),
    rating: doublePrecision('rating').notNull(),
    prep_time_mins: integer('prep_time_mins').notNull(),
  },
  (table) => [
    index('idx_dishes_restaurant_id').on(table.restaurant_id),
    index('idx_dishes_veg_type').on(table.veg_type),
    index('idx_dishes_price').on(table.price),
  ],
);

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurant_id: text('restaurant_id').references(() => restaurants.id),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_carts_user_id').on(table.user_id)],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cart_id: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dish_id: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    quantity: integer('quantity').notNull(),
    notes: text('notes').notNull().default(''),
  },
  (table) => [index('idx_cart_items_cart_id').on(table.cart_id)],
);

export const orderPreviews = pgTable(
  'order_previews',
  {
    confirmation_id: uuid('confirmation_id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cart_snapshot_json: jsonb('cart_snapshot_json').notNull(),
    cart_hash: text('cart_hash').notNull(),
    total_amount: integer('total_amount').notNull(),
    requires_high_value_confirm: boolean('requires_high_value_confirm').notNull().default(false),
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
    used_at: timestamp('used_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_order_previews_user_id').on(table.user_id)],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurant_id: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    items_json: jsonb('items_json').notNull(),
    subtotal: integer('subtotal').notNull(),
    delivery_fee: integer('delivery_fee').notNull(),
    total_amount: integer('total_amount').notNull(),
    eta_mins: integer('eta_mins').notNull(),
    delivery_address: text('delivery_address').notNull(),
    status: text('status').notNull().default('PLACED'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_orders_user_id').on(table.user_id),
    index('idx_orders_status').on(table.status),
  ],
);
