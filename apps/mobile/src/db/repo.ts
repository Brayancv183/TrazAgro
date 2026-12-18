/**
 * Local database access. Split by topic (farms, herd, stock, money, milk); this file keeps the old import path
 * working for every screen.
 */
export { listFarms, getFarm, listLots, createFarm, listFarmsVisible, updateFarm, saveLot, deleteLot, moveAnimals } from "./farms";
export type { FarmSummary, NewFarmInput } from "./farms";
export { DuplicateTagError, listAnimals, getAnimal, listChildren, findByTag, listEvents, listFarmEvents, createAnimal, recordEvents, listAllAnimals, recordExit, transferAnimal, markReported, updateAnimal, recordSimple } from "./herd";
export type { NewAnimalInput, RecordableType, RecordInput, ExitReason, ExitInput, AnimalEdit } from "./herd";
export { listProducts, saveProduct, adjustStock } from "./stock";
export type { ProductInput } from "./stock";
export { listMovements, createMovement } from "./money";
export type { NewMovementInput } from "./money";
export { listMilk, updateMilk, deleteMilk, recordMilk } from "./milk";
export { loadFarmBundle } from "./bundle";
export { getPref, setPref } from "./core";
