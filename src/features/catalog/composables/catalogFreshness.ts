/**
 * `refetchOnMount` of the public store reads. The API keeps no copy of the store (handoff 50 §4:
 * `Cache-Control: public, no-cache` + ETag, an unchanged answer is a cheap `304`), so a page that
 * opens a read another page still holds (the listing and the product page share the unfiltered
 * listing, the price lists and the branch card) reads it again: a saved change shows on the next
 * visit, not when the shared copy happens to be dropped. A failed read is never repeated just
 * because another page opened it; its own «Reintentar» does that.
 */
export function refetchHeldOnMount(query: { state: { status: string } }): boolean {
  return query.state.status === 'success'
}
