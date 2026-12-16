/**
 * Live (backend e358d02d): a page with the auth layout nests a second UApp, so the overlay layer
 * renders every overlay twice. Only the first mounted instance of a key shows; when it goes, the
 * next one takes over.
 */
import { computed, onUnmounted, reactive } from 'vue'

const owners = reactive(new Map<string, symbol[]>())

export function useSingleInstance(key: string) {
  const mine = Symbol(key)
  if (!owners.has(key)) owners.set(key, [])
  owners.get(key)!.push(mine)
  onUnmounted(() => {
    const list = owners.get(key)
    if (!list) return
    const index = list.indexOf(mine)
    if (index >= 0) list.splice(index, 1)
  })
  return computed(() => owners.get(key)?.[0] === mine)
}

