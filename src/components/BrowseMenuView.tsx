import React, { useEffect, useState } from 'react';
import { Search, X, ShieldAlert, Plus } from 'lucide-react';
import { api } from '../lib/api';
import type { MenuDish, PublicUser, RestaurantWithEta } from '../types';

const CUISINE_CARDS = [
  {
    cuisine: 'South Indian',
    label: 'South Indian',
    img: '/src/assets/images/cuisine_south_indian_1798276881743.jpg',
  },
  {
    cuisine: 'Biryani',
    label: 'Biryani & Dum',
    img: '/src/assets/images/cuisine_biryani_feast_1798276883498.jpg',
  },
  {
    cuisine: 'Healthy',
    label: 'Healthy Bowls',
    img: '/src/assets/images/cuisine_healthy_bowl_1798276884150.jpg',
  },
];

interface Props {
  token: string | null;
  user: PublicUser | null;
  cuisines: string[];
  onAddedToCart: () => Promise<void>;
  onRequireAuth: () => void;
}

export function BrowseMenuView({
  token,
  user,
  cuisines,
  onAddedToCart,
  onRequireAuth,
}: Props) {
  const [search, setSearch] = useState('');
  const [city, setCity] = useState(user?.city ?? 'all');
  const [cuisine, setCuisine] = useState('all');
  const [diet, setDiet] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [openOnly, setOpenOnly] = useState(false);

  const [restaurants, setRestaurants] = useState<RestaurantWithEta[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedRest, setSelectedRest] = useState<RestaurantWithEta | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getRestaurants(token, {
        city,
        cuisine,
        diet,
        maxPrice,
        minRating,
        maxEta,
        search,
        openOnly,
      })
      .then((res) => {
        if (active) setRestaurants(res.restaurants);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load restaurants');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, city, cuisine, diet, maxPrice, minRating, maxEta, search, openOnly]);

  const openMenu = async (r: RestaurantWithEta) => {
    if (!token) return;
    setSelectedRest(r);
    setFeedback(null);
    setMenuLoading(true);
    try {
      const res = await api.getMenu(token, r.id, safeOnly);
      setDishes(res.dishes);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load menu' });
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRest && token) {
      void api.getMenu(token, selectedRest.id, safeOnly).then((res) => setDishes(res.dishes));
    }
  }, [safeOnly]);

  const handleAdd = async (dish: MenuDish) => {
    if (!token) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    try {
      await api.addCartItem(token, { dish_id: dish.id, quantity: 1 });
      setFeedback({
        type: 'ok',
        text: `Added ${dish.name} from ${selectedRest?.name ?? 'restaurant'} (₹${dish.price}) to cart.`,
      });
      await onAddedToCart();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Blocked by safety guardrail',
      });
    }
  };

  if (!token) {
    return (
      <div className="p-8 text-center space-y-4">
        <h2 className="text-xl font-semibold text-stone-900 dark:text-slate-100">
          Browse 120 restaurants &amp; 3,000 dishes
        </h2>
        <p className="text-sm text-stone-600 dark:text-slate-400">
          Sign in with your account or the demo diner to calculate distance-based ETAs and test live diet/allergen guardrails.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white"
        >
          Continue with demo account
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 lg:p-6 space-y-6 bg-[#F8F7F4] dark:bg-[#0C0F14]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-stone-900 dark:text-slate-100">
              Browse Restaurants
            </h1>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
              {restaurants.length} matching · Showing distance-based ETA from {user?.city}
            </p>
          </div>
        </div>

        {/* 3 editorial visual cuisine quick-filter cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {CUISINE_CARDS.map((card) => {
            const active = cuisine === card.cuisine;
            return (
              <button
                key={card.cuisine}
                type="button"
                onClick={() => setCuisine(active ? 'all' : card.cuisine)}
                className={`relative overflow-hidden rounded-xl border text-left aspect-[16/9] transition-all ${
                  active
                    ? 'border-[#D9480F] ring-2 ring-[#D9480F]/30'
                    : 'border-stone-200 dark:border-slate-800 hover:border-stone-400 dark:hover:border-slate-600'
                }`}
              >
                {!imgErrors[card.cuisine] ? (
                  <img
                    src={card.img}
                    alt={card.label}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setImgErrors((prev) => ({ ...prev, [card.cuisine]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-stone-800" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-end p-3.5">
                  <span className="text-sm font-semibold text-white">{card.label}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Filter bar */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 p-3 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922]">
          <div className="col-span-2 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant or dish..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
            />
          </div>
          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          >
            <option value="all">All cities</option>
            {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by cuisine"
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          >
            <option value="all">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by diet"
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          >
            <option value="all">Any diet</option>
            <option value="veg">Veg</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-Veg</option>
          </select>
          <input
            type="number"
            aria-label="Max price in INR"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹"
            className="px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          />
          <input
            type="number"
            aria-label="Minimum rating"
            step="0.1"
            min="1"
            max="5"
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            placeholder="Min rating"
            className="px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          />
          <input
            type="number"
            aria-label="Max ETA in minutes"
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA min"
            className="px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
          />
          <label className="col-span-2 md:col-span-3 flex items-center gap-2 text-xs text-stone-700 dark:text-slate-300 px-1 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-[#D9480F]"
            />
            <span>Open restaurants only</span>
          </label>
        </div>

        {error && (
          <p className="text-xs text-red-700 dark:text-red-400">{error}</p>
        )}

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {restaurants.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openMenu(r)}
                className="text-left p-4 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] hover:border-stone-400 dark:hover:border-slate-600 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-slate-100 truncate">
                      {r.name}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                      {r.cuisine} · {r.city}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-stone-500 dark:text-slate-400 shrink-0">
                    {r.id}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-stone-600 dark:text-slate-300">
                  <span>{r.rating.toFixed(1)}★</span>
                  <span aria-hidden="true">·</span>
                  <span>{r.delivery_eta} min</span>
                  <span aria-hidden="true">·</span>
                  <span>₹{r.delivery_fee} fee</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      r.is_open
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-red-700 dark:text-red-400 font-medium'
                    }
                  >
                    {r.is_open ? 'Open' : 'Closed'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Menu Inspector Drawer */}
      {selectedRest && (
        <div
          role="dialog"
          aria-label={`Menu for ${selectedRest.name}`}
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setSelectedRest(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-white dark:bg-[#141922] border-l border-stone-200 dark:border-slate-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-stone-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-stone-900 dark:text-slate-100 truncate">
                  {selectedRest.name}
                </h2>
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {selectedRest.id} · {selectedRest.cuisine} · {selectedRest.delivery_eta} min ({selectedRest.prep_time_mins}m prep + {selectedRest.travel_time_mins}m travel) ·{' '}
                  <span className={selectedRest.is_open ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                    {selectedRest.is_open ? 'Open' : 'Closed'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setSelectedRest(null)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-stone-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={safeOnly}
                  onChange={(e) => setSafeOnly(e.target.checked)}
                  className="accent-[#D9480F]"
                />
                <span>Safe for my profile only ({user?.diet})</span>
              </label>
              <span className="text-stone-500 dark:text-slate-400 tabular-nums">
                {dishes.length} dishes
              </span>
            </div>

            {feedback && (
              <div
                className={`mx-4 mt-3 px-3 py-2 rounded-lg text-xs border ${
                  feedback.type === 'ok'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-slate-800 px-4">
              {menuLoading ? (
                <p className="py-8 text-center text-xs text-stone-500">Loading menu...</p>
              ) : (
                dishes.map((dish) => (
                  <div key={dish.id} className="py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-stone-900 dark:text-slate-100">
                        {dish.name}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                        {dish.id} · {dish.is_jain ? 'Jain Veg' : dish.veg_type} · Spice {dish.spice_level}/5 · {dish.rating.toFixed(1)}★ · {dish.prep_time_mins} min
                      </p>
                      {dish.allergens.length > 0 && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Allergens: {dish.allergens.join(', ')}
                        </p>
                      )}
                      {!dish.safe_for_user && dish.blocked_reason && (
                        <p className="flex items-center gap-1 text-[11px] text-red-700 dark:text-red-400">
                          <ShieldAlert className="w-3 h-3 shrink-0" />
                          <span>{dish.blocked_code === 'ALLERGEN_BLOCKED' ? 'Allergen conflict' : 'Diet conflict'}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-semibold text-stone-900 dark:text-slate-100">
                        ₹{dish.price}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdd(dish)}
                        aria-label={`Add ${dish.name} to cart`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                          !dish.safe_for_user || !selectedRest.is_open
                            ? 'border-stone-200 dark:border-slate-700 text-stone-500 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                            : 'border-[#D9480F] text-[#D9480F] dark:border-orange-500 dark:text-orange-400 hover:bg-[#D9480F] hover:text-white dark:hover:bg-orange-500 dark:hover:text-white'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
