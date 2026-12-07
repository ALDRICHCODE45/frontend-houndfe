import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'

// ODD barcode-assignment S4 (handoff 65 §2): «Asignar a un producto» and «Cargar códigos de barras» need
// read:Product AND (update:ProductBarcode OR update:Product). Decided from permissions, never by role.
// `can` is the CASL check (authStore.userCan), so manage:Product and manage:all apply as on the server.
export function canAssignBarcodes(can: (action: AppAction, subject: AppSubject) => boolean): boolean {
  return can('read', 'Product') && (can('update', 'ProductBarcode') || can('update', 'Product'))
}
