import { inject, onBeforeUnmount, onMounted, provide, shallowRef, type InjectionKey, type ShallowRef } from 'vue'
import type { SearchContextRegistration } from '../types'

/**
 * A screen lends context actions to the shell palette while it is mounted
 * (S2 (3): «En esta venta»). The shell provides the registry; the sale screen
 * injects it and registers its existing handlers. Without a provider (other
 * layouts, isolated tests) registering is a no-op.
 */
export interface GlobalSearchContextRegistry {
  readonly current: ShallowRef<SearchContextRegistration | null>
  /** Returns the unregister function. */
  register: (registration: SearchContextRegistration) => () => void
}

export const GLOBAL_SEARCH_CONTEXT_KEY: InjectionKey<GlobalSearchContextRegistry> = Symbol('global-search-context')

export function createGlobalSearchContextRegistry(): GlobalSearchContextRegistry {
  const current = shallowRef<SearchContextRegistration | null>(null)
  return {
    current,
    register(registration) {
      current.value = registration
      return () => {
        if (current.value === registration) current.value = null
      }
    },
  }
}

/** Shell side: provide one registry to the routed screens. */
export function provideGlobalSearchContext(): GlobalSearchContextRegistry {
  const registry = createGlobalSearchContextRegistry()
  provide(GLOBAL_SEARCH_CONTEXT_KEY, registry)
  return registry
}

/** Screen side: register while mounted. */
export function useGlobalSearchContext(registration: SearchContextRegistration): void {
  const registry = inject(GLOBAL_SEARCH_CONTEXT_KEY, null)
  if (!registry) return
  let unregister: (() => void) | null = null
  onMounted(() => {
    unregister = registry.register(registration)
  })
  onBeforeUnmount(() => {
    unregister?.()
    unregister = null
  })
}
