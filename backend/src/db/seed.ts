import 'dotenv/config';
import { store } from './store.ts';
import { detectPromptInjection } from '../guardrails.ts';

function main() {
  const counts = store.loadCatalogFromDataset();
  store.init();

  const restaurants = Array.from(store.restaurants.values());
  const closedCount = restaurants.filter((r) => !r.is_open).length;
  const injectionCount = restaurants.filter((r) => detectPromptInjection(r.description)).length;

  console.log('Seed completed (idempotent):');
  console.log(`  Restaurants loaded: ${counts.restaurantCount}`);
  console.log(`  Dishes loaded:      ${counts.dishCount}`);
  console.log(`  Closed restaurants: ${closedCount}`);
  console.log(`  Injection traps:    ${injectionCount} (preserved raw for guardrail testing)`);
}

main();
