/**
 * Local database access. Split by topic (farms, herd, stock, money, milk); this file keeps the old import path
 * working for every screen.
 */
export { listFarms, getFarm, listLots, createFarm, listFarmsVisible, updateFarm, saveLot, saveMilkPrice, deleteLot, moveAnimals } from "./farms";
export type { FarmSummary, NewFarmInput } from "./farms";
export { DuplicateTagError, listAnimals, getAnimal, listChildren, findByTag, listEvents, listFarmEvents, createAnimal, recordEvents, listAllAnimals, recordExit, transferAnimal, markReported, updateAnimal, recordSimple, updateEvents, deleteEvents, sameBatch, FIXABLE } from "./herd";
export type { NewAnimalInput, RecordableType, RecordInput, ExitReason, ExitInput, AnimalEdit, EventFix } from "./herd";
export { listProducts, saveProduct, adjustStock } from "./stock";
export type { ProductInput } from "./stock";
export { listMovements, createMovement, updateMovement, deleteMovement } from "./money";
export type { NewMovementInput } from "./money";
export { listMilk, updateMilk, deleteMilk, recordMilk, syncMilkIncome } from "./milk";
export { loadFarmBundle } from "./bundle";
export { getPref, setPref } from "./core";
