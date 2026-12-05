export { default as GlobalSearchPalette } from './components/GlobalSearchPalette.vue'
export {
  GLOBAL_SEARCH_CONTEXT_KEY,
  createGlobalSearchContextRegistry,
  provideGlobalSearchContext,
  useGlobalSearchContext,
  type GlobalSearchContextRegistry,
} from './context/searchContext'
export { createStubRemoteSource } from './remote/stubRemoteSource'
export type * from './remote/remote.types'
export type { SearchContextAction, SearchContextRegistration, GlobalSearchScope } from './types'
