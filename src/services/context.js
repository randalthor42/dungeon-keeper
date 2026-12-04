// The context bundles everything a service needs: the store, the rule
// registries and a clock. The CLI and the HTTP server each build one.

import { createFileStore } from '../store/fileStore.js';
import { createMemoryStore } from '../store/memoryStore.js';
import { loadClassesDir, createClassRegistry } from '../rules/classes.js';
import { loadLevelsDir, createLevelRegistry } from '../rules/levels.js';
import { loadMonstersDir, createMonsterRegistry } from '../monsters/registry.js';
import { systemClock } from '../util/clock.js';

let cachedRules = new Map();

/** Built-in rules, cached per config so tests don't reread files every call. */
export function loadRules(config) {
  const key = `${config.classesDir}|${config.levelsDir}|${config.monstersDir}`;
  if (!cachedRules.has(key)) {
    cachedRules.set(key, {
      classes: createClassRegistry(loadClassesDir(config.classesDir)),
      levels: createLevelRegistry(loadLevelsDir(config.levelsDir)),
      builtInMonsters: loadMonstersDir(config.monstersDir),
    });
  }
  return cachedRules.get(key);
}

export function clearRulesCache() {
  cachedRules = new Map();
}

/**
 * @param {{ config: object, clock?: object, store?: object, storeData?: object }} opts
 *   store      an existing store object (tests)
 *   storeData  start a memory store from this data (tests, dry runs)
 */
export function createContext({ config, clock = systemClock(), store, storeData } = {}) {
  const rules = loadRules(config);
  const theStore = store || (storeData !== undefined ? createMemoryStore(storeData, { clock }) : createFileStore(config.store, { clock }));
  return {
    config,
    clock,
    store: theStore,
    classes: rules.classes,
    levels: rules.levels,
    /** Monster registry including the store's custom monsters. */
    monsters(storeSnapshot) {
      const data = storeSnapshot || theStore.read();
      return createMonsterRegistry(rules.builtInMonsters, data.monsters);
    },
    builtInMonsters: rules.builtInMonsters,
  };
}
