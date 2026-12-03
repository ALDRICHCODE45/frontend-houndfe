# Shipping support policy — slice 1 contract (pre-handoff, from backend session 2026-12-03)

Exact shapes fixed by the backend before deploy (handoff 40 will repeat them). Amounts in cents, dates ISO.

## PolicyView — GET /shipping/support-policy → 200 (read:ShippingSupport)

```json
{ "id": "…", "version": 3, "active": true, "publishedAt": "…", "actor": { "id": "…", "name": "…" } | null, "note": "…" | null,
  "rules": [
    { "type": "PER_PIECE", "amountCents": 12000, "minUnitPriceCents": 50000 }
    | { "type": "FREE_FROM_TOTAL", "minOrderTotalCents": 150000 }
    | { "type": "PERCENT_OF_COST", "percent": 50 }
    | { "type": "FIXED_PER_ORDER", "amountCents": 5000 }
    | { "type": "NONE" }
  ],
  "combine": "MAX", "appliesTo": { "carrier": true, "ownRouteSurcharge": true }, "maxPerOrderCents": null,
  "botEscalation": { "orderTotalAboveCents": null, "supportAboveCents": null } }
```

## PUT /shipping/support-policy (manage:ShippingSupport)

Body `{ "expectedVersion": 3, "note"?, "rules", "appliesTo", "maxPerOrderCents"?: int|null, "botEscalation"?: {…} }`
→ 200 `{ "policy": PolicyView (new version), "warnings": [] | ["NO_SUPPORT_APPLIES"] }`

Errors:
- 400 SUPPORT_POLICY_INVALID {field, rule} — rule ∈ EMPTY, NONE_NOT_ALONE, DUPLICATE_TYPE, OUT_OF_RANGE, NEGATIVE, REQUIRED
- 409 POLICY_VERSION_CONFLICT {currentVersion, current: PolicyView}
- 403

Canonical «Sin apoyo» = rules `[{"type":"NONE"}]`; `[]` → 400 EMPTY. appliesTo both false accepted with warning NO_SUPPORT_APPLIES.

## GET /shipping/support-policy/versions?limit=20 (max 100)

→ `{ "items": [ PolicyView + "changes": string[] ] }`, newest first. `changes` is a short Spanish summary vs the previous version («Apoyo por pieza: $120 → $150», «Se agregó envío gratis desde $1,500»; v1 «Versión inicial»).

## POST /shipping/support-policy/preview (read:ShippingSupport)

Body `{ "policy"?: <PUT body without expectedVersion/note>, "lines": [{ "netUnitPriceCents", "quantity" }], "shippingCostCents", "zoneType": "CARRIER_ONLY"|"SURCHARGE"|"FREE" }` — without `policy` uses the active one.
→ 200
```json
{ "supportCents", "customerChargeCents", "winningRule": "PER_PIECE"|…|null,
  "breakdown": [{ "type", "amountCents", "applies": true|false }],
  "cappedBy": null|"COST"|"MAX_PER_ORDER", "freeShippingRemainingCents": int|null,
  "wouldEscalateBot": { "escalate": false, "reasonCode": null|"ORDER_OVER_LIMIT"|"SUPPORT_OVER_LIMIT" },
  "policyVersion": 3|null }
```
`applies=false`: rule out of scope (e.g. SURCHARGE with ownRouteSurcharge=false). `policyVersion` null for a draft. Errors: 400 SUPPORT_POLICY_INVALID (draft) / 400 validation.

Permissions: read:ShippingSupport, manage:ShippingSupport (no role default; owner rule: permissions only).
