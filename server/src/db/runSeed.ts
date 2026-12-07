import { getDb } from './index.js';
import { seedDemoIfEmpty } from './seedDemo.js';

async function main() {
  const db = await getDb();
  const res = await seedDemoIfEmpty(db);
  console.log(res.seeded ? 'Demo schools seeded successfully.' : 'Database already contains schools; skipped seeding.');
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
