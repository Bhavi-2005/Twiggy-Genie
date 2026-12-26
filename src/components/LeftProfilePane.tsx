import React, { useEffect, useState } from 'react';
import { LogOut, Moon, Sun, UserCheck, ShieldAlert } from 'lucide-react';
import type { Diet, PublicUser } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGEN_OPTIONS = [
  { id: 'peanut', label: 'Peanut' },
  { id: 'tree_nut', label: 'Tree Nut' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'soy', label: 'Soy' },
  { id: 'egg', label: 'Egg' },
  { id: 'shellfish', label: 'Shellfish' },
];
const DIET_OPTIONS: Array<{ id: Diet; label: string }> = [
  { id: 'veg', label: 'Veg' },
  { id: 'jain', label: 'Jain' },
  { id: 'eggetarian', label: 'Egg' },
  { id: 'nonveg', label: 'Non-Veg' },
];

interface Props {
  user: PublicUser | null;
  theme: 'light' | 'dark';
  timeOfDay: { slot: string; suggestion: string } | null;
  authBusy: boolean;
  authError: string | null;
  onToggleTheme: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onSignup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) => Promise<void>;
  onDemoLogin: () => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onLogout: () => void;
  onSaveProfile: (
    patch: Partial<Pick<PublicUser, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'default_budget'>>,
  ) => Promise<void>;
}

export function LeftProfilePane({
  user,
  theme,
  timeOfDay,
  authBusy,
  authError,
  onToggleTheme,
  onLogin,
  onSignup,
  onDemoLogin,
  onGoogleLogin,
  onLogout,
  onSaveProfile,
}: Props) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('demo@twiggygenie.app');
  const [password, setPassword] = useState('TwiggyDemo!2026');
  const [signupName, setSignupName] = useState('');

  // Editable profile state
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('450');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMsg, setSaveMsg] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCity(user.city);
      setAddress(user.address);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setBudget(String(user.default_budget));
    }
  }, [user]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
    setSaveState('idle');
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveState('saving');
    setSaveMsg('');
    try {
      await onSaveProfile({
        name: name.trim() || user?.name || 'Twiggy Diner',
        city,
        address: address.trim() || `Central District, ${city}`,
        diet,
        allergens,
        default_budget: Math.max(50, Math.min(25000, Number(budget) || 500)),
      });
      setSaveState('saved');
      setSaveMsg('Profile updated. Guardrails now enforce these preferences.');
      setTimeout(() => setSaveState('idle'), 3000);
    } catch (err) {
      setSaveState('error');
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'login') {
      await onLogin(email, password);
    } else {
      await onSignup({
        email,
        password,
        name: signupName.trim() || 'Twiggy Diner',
        city,
        address: address.trim() || `Central District, ${city}`,
        diet,
        allergens,
        default_budget: Math.max(50, Number(budget) || 500),
      });
    }
  };

  return (
    <aside className="flex flex-col h-full bg-white dark:bg-[#141922] border-r border-stone-200 dark:border-slate-800 overflow-y-auto">
      <div className="p-4 flex items-center justify-between border-b border-stone-200 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
            {user ? 'Dietary Profile' : 'Sign In'}
          </h2>
          {timeOfDay && (
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              {timeOfDay.slot} window
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          className="p-2 rounded-lg border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </div>

      {!user ? (
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                authMode === 'login'
                  ? 'bg-white dark:bg-[#141922] text-stone-900 dark:text-slate-100 shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                authMode === 'signup'
                  ? 'bg-white dark:bg-[#141922] text-stone-900 dark:text-slate-100 shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  placeholder="Your name"
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
              />
            </div>

            {authError && (
              <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-60"
            >
              {authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <div className="pt-3 border-t border-stone-200 dark:border-slate-800 space-y-2.5">
            <button
              type="button"
              disabled={authBusy}
              onClick={onDemoLogin}
              className="w-full py-2 px-3 text-xs font-medium rounded-lg border border-stone-300 dark:border-slate-700 text-stone-800 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors"
            >
              Continue with demo account
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={onGoogleLogin}
              className="w-full py-2 px-3 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-800 text-stone-600 dark:text-slate-400 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors"
            >
              Sync preferences with Google
            </button>
            <p className="text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
              Demo diner: <span className="font-mono text-stone-700 dark:text-slate-300">demo@twiggygenie.app</span> · Veg · Peanut allergy · Bengaluru
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleProfileSubmit} className="p-4 space-y-4 flex-1">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-200 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-stone-900 dark:text-slate-100 truncate">
                {user.name}
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label
              htmlFor="profile-city"
              className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1"
            >
              Delivery city
            </label>
            <select
              id="profile-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="profile-address"
              className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1"
            >
              Delivery address
            </label>
            <textarea
              id="profile-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100 resize-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1.5">
              Diet (strict guardrail)
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-slate-800/80 rounded-lg">
              {DIET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDiet(opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    diet === opt.id
                      ? 'bg-white dark:bg-[#141922] text-stone-900 dark:text-slate-100 shadow-xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-slate-300 mb-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
              Allergen blocks
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {ALLERGEN_OPTIONS.map((opt) => {
                const checked = allergens.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 font-medium'
                        : 'border-stone-200 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAllergen(opt.id)}
                      className="rounded accent-red-600"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-budget"
              className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1"
            >
              Default budget (INR)
            </label>
            <input
              id="profile-budget"
              type="number"
              min={50}
              max={25000}
              step={50}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={saveState === 'saving'}
            className="w-full py-2 px-4 text-xs font-medium rounded-lg bg-stone-900 dark:bg-slate-100 text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-white transition-colors disabled:opacity-60"
          >
            {saveState === 'saving' ? 'Saving...' : 'Save profile'}
          </button>

          {saveState === 'saved' && (
            <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{saveMsg}</span>
            </p>
          )}
          {saveState === 'error' && (
            <p className="text-xs text-red-700 dark:text-red-400">{saveMsg}</p>
          )}

          {timeOfDay && (
            <div className="pt-3 border-t border-stone-200 dark:border-slate-800">
              <p className="text-xs font-medium text-stone-700 dark:text-slate-300">
                {timeOfDay.slot} picks
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1 leading-relaxed">
                {timeOfDay.suggestion}
              </p>
            </div>
          )}
        </form>
      )}
    </aside>
  );
}
