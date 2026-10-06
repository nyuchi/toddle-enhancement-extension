/**
 * A very small store: a value, a way to change it, and React's own way to
 * follow it (useSyncExternalStore). For state a feature's code keeps outside
 * React (what is stored, what Toddle shows) and its component draws.
 */
import { useSyncExternalStore } from "react";

/* Plain function properties, not methods: they never use `this`, so a
   store's functions can be handed around on their own (as useStore does). */
export interface Store<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (fn: () => void) => () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      const v =
        typeof next === "function" ? (next as (p: T) => T)(value) : next;
      if (Object.is(v, value)) return;
      value = v;
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
