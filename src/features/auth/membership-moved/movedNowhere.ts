/**
 * S7 (backend decision 2026-12-15): `MEMBERSHIP_MOVED` with `movedTo: null` — the person was moved
 * out and belongs to no branch. The notice ends the session and the login says why.
 */
export const MOVED_NOWHERE_NOTICE_QUERY = 'sin-sucursal'
export const MOVED_NOWHERE_NOTICE = 'Ya no estás en ninguna sucursal. Pide a quien administra los usuarios que te agregue a una.'
