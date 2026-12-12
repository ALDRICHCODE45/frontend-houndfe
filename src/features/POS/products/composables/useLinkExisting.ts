/**
 * linked-products T5 (S5, artboard 06; handoff 75 §6.2): «Vincular N».
 *
 *   preview(entries) → POST /product-links { dryRun: true } in chunks of 200 → phase `confirm`
 *   confirm()        → the real POST, only for the groups that would link, in chunks of 200
 *   retry(key)       → that group only (a FAILED one), for real
 *
 * Groups are independent on the server (one transaction each), so a chunk that cannot be sent
 * reports its groups as FAILED with «Reintentar»; a skipped group keeps its dryRun result.
 */
import { computed, ref } from 'vue'
import { productLinksApi } from '../api/product-links.api'
import type { LinkGroupRequest, LinkGroupResult } from '../interfaces/product-links.types'
import { chunkGroups } from '../utils/linkSuggestions'

export interface LinkEntryInput {
  /** The row id (product here). */
  key: string
  productName: string
  group: LinkGroupRequest
}

export interface LinkEntry extends LinkEntryInput {
  preview: LinkGroupResult | null
  result: LinkGroupResult | null
  retrying: boolean
}

export type LinkPhase = 'idle' | 'previewing' | 'confirm' | 'linking' | 'done'

const FAILED: LinkGroupResult = { status: 'FAILED' }

async function sendInChunks(groups: readonly LinkGroupRequest[], dryRun: boolean, tolerate: boolean): Promise<LinkGroupResult[]> {
  const results: LinkGroupResult[] = []
  for (const part of chunkGroups(groups)) {
    try {
      const answer = await productLinksApi.link(part, { dryRun })
      // A short answer never turns a group into «linked»: missing results read as FAILED.
      results.push(...part.map((_, index) => answer[index] ?? FAILED))
    } catch (error) {
      if (!tolerate) throw error
      results.push(...part.map(() => FAILED))
    }
  }
  return results
}

export function useLinkExisting(options: { onLinked: () => void }) {
  const phase = ref<LinkPhase>('idle')
  const entries = ref<LinkEntry[]>([])
  const error = ref('')

  const willLink = computed(() => entries.value.filter((entry) => entry.preview?.status === 'WOULD_LINK').length)
  const linkedCount = computed(() => entries.value.filter((entry) => entry.result?.status === 'LINKED').length)

  async function preview(inputs: readonly LinkEntryInput[]): Promise<void> {
    if (phase.value !== 'idle' || inputs.length === 0) return
    phase.value = 'previewing'
    error.value = ''
    try {
      const results = await sendInChunks(
        inputs.map((input) => input.group),
        true,
        false,
      )
      entries.value = inputs.map((input, index) => ({ ...input, preview: results[index] ?? FAILED, result: null, retrying: false }))
      phase.value = 'confirm'
    } catch {
      entries.value = []
      error.value = 'No se pudo revisar qué se vincularía. Inténtalo de nuevo; no se vinculó nada.'
      phase.value = 'idle'
    }
  }

  async function confirm(): Promise<void> {
    if (phase.value !== 'confirm') return
    const sending = entries.value.filter((entry) => entry.preview?.status === 'WOULD_LINK')
    if (sending.length === 0) return
    phase.value = 'linking'
    const results = await sendInChunks(
      sending.map((entry) => entry.group),
      false,
      true,
    )
    const byKey = new Map(sending.map((entry, index) => [entry.key, results[index] ?? FAILED]))
    entries.value = entries.value.map((entry) => ({ ...entry, result: byKey.get(entry.key) ?? entry.preview }))
    phase.value = 'done'
    if (results.some((result) => result.status === 'LINKED')) options.onLinked()
  }

  async function retry(key: string): Promise<void> {
    const entry = entries.value.find((item) => item.key === key)
    if (!entry || entry.retrying || entry.result?.status !== 'FAILED') return
    const set = (patch: Partial<LinkEntry>) => {
      entries.value = entries.value.map((item) => (item.key === key ? { ...item, ...patch } : item))
    }
    set({ retrying: true })
    const [result] = await sendInChunks([entry.group], false, true)
    set({ retrying: false, result: result ?? FAILED })
    if (result?.status === 'LINKED') options.onLinked()
  }

  function reset() {
    phase.value = 'idle'
    entries.value = []
    error.value = ''
  }

  return { phase, entries, error, willLink, linkedCount, preview, confirm, retry, reset }
}
