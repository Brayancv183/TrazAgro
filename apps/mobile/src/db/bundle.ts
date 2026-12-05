/** Loads a whole farm at once for the farm-level screens. Its own module so farms.ts and herd.ts don't import each other. */
import type { SQLiteDatabase } from "expo-sqlite";
import { getFarm, listLots } from "./farms";
import { listAllAnimals, listFarmEvents } from "./herd";
import { listMovements } from "./money";
import { listProducts } from "./stock";

/** Everything the farm-level screens (alerts, ICA, costs) compute from. */
export async function loadFarmBundle(db: SQLiteDatabase, farmId: string) {
  const [farm, animals, events, products, movements, lots] = await Promise.all([
    getFarm(db, farmId), listAllAnimals(db, farmId), listFarmEvents(db, farmId), listProducts(db, farmId), listMovements(db, farmId), listLots(db, farmId),
  ]);
  return { farm, animals, events, products, movements, lots };
}
