import { http } from '@/core/shared/api/http'
import type {
  Branch, BranchTransfer, CancelInput, DraftInput, DraftLineInput, ReceiveDestination, ReceiveInput, ReceiveLineInput, ReceivePreview,
  ResolveShortageInput, TransferListInput, TransferPage, TransferSettings, UpdateDraftInput, VersionInput,
} from '../interfaces/transfer.types'

const base = '/inventory/transfers'
const path = (id: string) => base + '/' + encodeURIComponent(id)
const headers = (key: string) => ({ 'Idempotency-Key': key })
const trimmed = (text: string | null | undefined) => (text ?? '').trim()

// Closed bodies, as for goods receipts: rebuilt from the contract's keys so view state never reaches the wire, and
// optional keys are omitted instead of sent empty.
function closedLine(line: DraftLineInput): DraftLineInput {
  const body: DraftLineInput = { productId: line.productId, variantId: line.variantId ?? null, quantity: line.quantity }
  if (line.lots?.length) body.lots = line.lots.map(lot => ({ lotId: lot.lotId, quantity: lot.quantity }))
  return body
}
export function closedDraft(input: DraftInput): DraftInput {
  const body: DraftInput = { destTenantId: input.destTenantId, lines: [] }
  const notes = trimmed(input.notes)
  if (notes) body.notes = notes
  body.lines = input.lines.map(closedLine)
  return body
}
function closedDestination(destination: ReceiveDestination): ReceiveDestination {
  // §10.2: COPY never carries ids (400 MALFORMED); MATCH and PICK carry the product and its variant.
  if (destination.mode === 'COPY') return { mode: 'COPY' }
  return { mode: destination.mode, productId: destination.productId ?? null, variantId: destination.variantId ?? null }
}
function closedReceiveLine(line: ReceiveLineInput): ReceiveLineInput {
  const body: ReceiveLineInput = { lineId: line.lineId, receivedQuantity: line.receivedQuantity }
  const note = trimmed(line.surplusNote)
  if (note) body.surplusNote = note
  if (line.destination) body.destination = closedDestination(line.destination)
  return body
}

// Commands receive the immutable attempt's key and signal from their owner (useTransferCommands).
export const transfersApi = {
  async list(input: TransferListInput, signal?: AbortSignal): Promise<TransferPage> {
    const params: Record<string, string | number | boolean> = {}
    if (input.role) params.role = input.role
    if (input.status) params.status = input.status
    if (input.stale !== undefined) params.stale = input.stale
    params.page = input.page
    params.limit = input.limit
    const response = await http.get<TransferPage>(base, { params, signal })
    return response.data
  },
  async get(id: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const response = await http.get<BranchTransfer>(path(id), { signal })
    return response.data
  },
  async create(input: DraftInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const response = await http.post<BranchTransfer>(base, closedDraft(input), { headers: headers(key), signal })
    return response.data
  },
  async updateDraft(id: string, input: UpdateDraftInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const response = await http.put<BranchTransfer>(path(id) + '/draft', { ...closedDraft(input), expectedVersion: input.expectedVersion }, { headers: headers(key), signal })
    return response.data
  },
  async remove(id: string, input: VersionInput, key: string, signal?: AbortSignal): Promise<void> {
    await http.delete(path(id), { data: { expectedVersion: input.expectedVersion }, headers: headers(key), signal })
  },
  async send(id: string, input: VersionInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const response = await http.post<BranchTransfer>(path(id) + '/send', { expectedVersion: input.expectedVersion }, { headers: headers(key), signal })
    return response.data
  },
  async cancel(id: string, input: CancelInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const body: CancelInput = { expectedVersion: input.expectedVersion }
    const reason = trimmed(input.reason)
    if (reason) body.reason = reason
    const response = await http.post<BranchTransfer>(path(id) + '/cancel', body, { headers: headers(key), signal })
    return response.data
  },
  async receivePreview(id: string, signal?: AbortSignal): Promise<ReceivePreview> {
    const response = await http.get<ReceivePreview>(path(id) + '/receive-preview', { signal })
    return response.data
  },
  async receive(id: string, input: ReceiveInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const body: ReceiveInput = { expectedVersion: input.expectedVersion, lines: input.lines.map(closedReceiveLine) }
    const response = await http.post<BranchTransfer>(path(id) + '/receive', body, { headers: headers(key), signal })
    return response.data
  },
  async resolveShortage(id: string, input: ResolveShortageInput, key: string, signal?: AbortSignal): Promise<BranchTransfer> {
    const body: ResolveShortageInput = { expectedVersion: input.expectedVersion, lineId: input.lineId, action: input.action, reason: trimmed(input.reason) }
    const response = await http.post<BranchTransfer>(path(id) + '/resolve-shortage', body, { headers: headers(key), signal })
    return response.data
  },
}

export const branchesApi = {
  async list(signal?: AbortSignal): Promise<Branch[]> {
    const response = await http.get<{ items: Branch[] }>('/inventory/branches', { signal })
    return response.data.items.map(({ id, name, slug }) => ({ id, name, slug }))
  },
}

export const transferSettingsApi = {
  async get(signal?: AbortSignal): Promise<TransferSettings> {
    const response = await http.get<TransferSettings>('/inventory/transfer-settings', { signal })
    return response.data
  },
  // §6: GET answers `version`; PUT is a full replacement that takes it back as `expectedVersion`.
  async update(input: TransferSettings, key: string, signal?: AbortSignal): Promise<TransferSettings> {
    const { folioPrefix, nextFolioNumber, staleDays, copyPolicy, copyPrices, costPolicy, version } = input
    const response = await http.put<TransferSettings>('/inventory/transfer-settings',
      { folioPrefix, nextFolioNumber, staleDays, copyPolicy, copyPrices, costPolicy, expectedVersion: version }, { headers: headers(key), signal })
    return response.data
  },
}
