<script setup lang="ts">
/**
 * SupportRuleList — «Reglas de apoyo» (design 01 A, frames 1, 2 and 5; empty
 * «Sin apoyo» from 06 frame 2). Each rule reads as a sentence. With
 * manage:ShippingSupport: a ⋮ menu (Editar, Quitar), an inline sentence
 * editor whose fields write straight into the draft (the test order follows
 * while typing; «Cancelar» restores the rule as it was) and «Agregar regla»
 * with the four types, a type already in the list disabled with the reason.
 * Without it the rules are plain text.
 */
import { computed, shallowRef, useId } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { SupportRuleKind } from '../interfaces/support-policy.types'
import {
  emptyRule,
  RULE_DESCRIPTIONS,
  RULE_ICONS,
  RULE_KINDS,
  RULE_TITLES,
  ruleHeading,
  ruleIsUnpublished,
  ruleSentence,
  type DraftRule,
  type PolicyDraft,
} from '../utils/policyDraft'

const props = defineProps<{
  rules: DraftRule[]
  /** The active version, for the «Sin publicar» marker. */
  base: PolicyDraft
  canManage: boolean
  /** Field messages by key (`rule:<TYPE>:<field>`), client and server. */
  errors: Record<string, string>
  /** Show every client error (a publish was attempted). */
  showErrors: boolean
}>()

const emit = defineEmits<{
  'update:rules': [rules: DraftRule[]]
  /** A money field holds text that does not parse (`null` once fixed). */
  'parse-error': [key: string, message: string | null]
}>()

const editing = defineModel<SupportRuleKind | null>('editing', { default: null })

const listId = useId()
const snapshot = shallowRef<DraftRule | null>(null)
const isNew = shallowRef(false)
const attempted = shallowRef<SupportRuleKind | null>(null)

const used = computed(() => new Set(props.rules.map((rule) => rule.type)))
const addItems = computed(() =>
  RULE_KINDS.map((type) => ({
    label: RULE_TITLES[type],
    description: used.value.has(type) ? 'Ya está en la lista: edítala ahí' : RULE_DESCRIPTIONS[type],
    icon: RULE_ICONS[type],
    disabled: used.value.has(type),
    onSelect: () => addRule(type),
  })),
)

const rowActions: RowAction[] = [
  { key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' },
  { key: 'remove', label: 'Quitar', icon: 'i-lucide-trash-2', destructive: true },
]

function replaceRule(type: SupportRuleKind, next: DraftRule | null) {
  const rules = props.rules.flatMap((rule) => {
    if (rule.type !== type) return [{ ...rule }]
    return next ? [next] : []
  })
  emit('update:rules', rules)
}

function patchRule(rule: DraftRule, patch: Record<string, number | null>) {
  replaceRule(rule.type, { ...rule, ...patch } as DraftRule)
}

function startEdit(rule: DraftRule, created = false) {
  snapshot.value = { ...rule }
  isNew.value = created
  attempted.value = null
  editing.value = rule.type
}

function addRule(type: SupportRuleKind) {
  const rule = emptyRule(type)
  emit('update:rules', [...props.rules.map((existing) => ({ ...existing })), rule])
  startEdit(rule, true)
}

function onAction(rule: DraftRule, key: string) {
  if (key === 'edit') startEdit(rule)
  else {
    if (editing.value === rule.type) editing.value = null
    replaceRule(rule.type, null)
  }
}

function fieldError(type: SupportRuleKind, field: string): string | undefined {
  const key = `rule:${type}:${field}`
  const visible = props.showErrors || attempted.value === type
  return (visible ? props.errors[key] : undefined) ?? props.errors[`server:${key}`]
}

function hasErrors(type: SupportRuleKind) {
  return Object.keys(props.errors).some((key) => key.startsWith(`rule:${type}:`))
}

function done(type: SupportRuleKind) {
  if (hasErrors(type)) {
    attempted.value = type
    return
  }
  editing.value = null
  snapshot.value = null
}

function cancel(type: SupportRuleKind) {
  if (isNew.value) replaceRule(type, null)
  else if (snapshot.value) replaceRule(type, snapshot.value)
  editing.value = null
  snapshot.value = null
}

function onPercent(rule: DraftRule, value: string | number | null | undefined) {
  const text = String(value ?? '').trim()
  patchRule(rule, { percent: text === '' ? null : /^\d+$/.test(text) ? Number(text) : Number.NaN })
}

function percentText(rule: DraftRule) {
  return rule.type === 'PERCENT_OF_COST' && rule.percent != null && Number.isFinite(rule.percent) ? String(rule.percent) : undefined
}

const fieldId = (type: SupportRuleKind, field: string) => `${listId}-${type}-${field}`
</script>

<template>
  <div class="support-rules">
    <ul v-if="rules.length" class="support-rules__list" aria-label="Reglas de apoyo">
      <li
        v-for="rule in rules"
        :key="rule.type"
        class="support-rules__item"
        :data-editing="editing === rule.type || undefined"
        data-testid="support-rule"
        :data-type="rule.type"
      >
        <div class="support-rules__row">
          <span class="support-rules__icon" aria-hidden="true"><UIcon :name="RULE_ICONS[rule.type]" /></span>
          <div class="support-rules__text">
            <p class="support-rules__title">{{ ruleHeading(rule) }}</p>
            <p v-if="editing !== rule.type" class="support-rules__sentence">{{ ruleSentence(rule) }}</p>
          </div>
          <StatusBadge
            v-if="canManage && ruleIsUnpublished(base, rule)"
            label="Sin publicar"
            tone="warning"
          />
          <RowActionsMenu
            v-if="canManage && editing !== rule.type"
            :actions="rowActions"
            :row-label="ruleHeading(rule)"
            portal-class="hf-theme hf-ui"
            @select="onAction(rule, $event)"
          />
        </div>

        <div v-if="canManage && editing === rule.type" class="support-rules__editor" role="group" :aria-label="`Editar regla ${RULE_TITLES[rule.type]}`">
          <p class="support-rules__phrase">
            <template v-if="rule.type === 'PER_PIECE'">
              <span>Da</span>
              <HfMoneyInput
                :id="fieldId(rule.type, 'amountCents')"
                class="support-rules__money"
                :model-value="rule.amountCents"
                aria-label="Monto por pieza"
                :error="fieldError(rule.type, 'amountCents')"
                data-testid="rule-PER_PIECE-amountCents"
                @update:model-value="patchRule(rule, { amountCents: $event })"
                @validation="emit('parse-error', `rule:PER_PIECE:amountCents`, $event)"
              />
              <span>por cada pieza con precio final mayor a</span>
              <HfMoneyInput
                :id="fieldId(rule.type, 'minUnitPriceCents')"
                class="support-rules__money"
                :model-value="rule.minUnitPriceCents"
                aria-label="Precio mínimo por pieza"
                :error="fieldError(rule.type, 'minUnitPriceCents')"
                data-testid="rule-PER_PIECE-minUnitPriceCents"
                @update:model-value="patchRule(rule, { minUnitPriceCents: $event })"
                @validation="emit('parse-error', `rule:PER_PIECE:minUnitPriceCents`, $event)"
              />
            </template>
            <template v-else-if="rule.type === 'FREE_FROM_TOTAL'">
              <span>Envío gratis si el pedido llega a</span>
              <HfMoneyInput
                :id="fieldId(rule.type, 'minOrderTotalCents')"
                class="support-rules__money"
                :model-value="rule.minOrderTotalCents"
                aria-label="Monto del pedido para envío gratis"
                :error="fieldError(rule.type, 'minOrderTotalCents')"
                data-testid="rule-FREE_FROM_TOTAL-minOrderTotalCents"
                @update:model-value="patchRule(rule, { minOrderTotalCents: $event })"
                @validation="emit('parse-error', `rule:FREE_FROM_TOTAL:minOrderTotalCents`, $event)"
              />
            </template>
            <template v-else-if="rule.type === 'PERCENT_OF_COST'">
              <span>La tienda paga el</span>
              <span class="support-rules__percent">
                <UInput
                  :id="fieldId(rule.type, 'percent')"
                  :model-value="percentText(rule)"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  aria-label="Porcentaje del costo del envío"
                  :aria-invalid="fieldError(rule.type, 'percent') ? 'true' : undefined"
                  :aria-describedby="fieldError(rule.type, 'percent') ? `${fieldId(rule.type, 'percent')}-message` : undefined"
                  data-testid="rule-PERCENT_OF_COST-percent"
                  class="w-full"
                  @update:model-value="onPercent(rule, $event)"
                >
                  <template #trailing><span class="text-sm text-dimmed" aria-hidden="true">%</span></template>
                </UInput>
                <span
                  v-if="fieldError(rule.type, 'percent')"
                  :id="`${fieldId(rule.type, 'percent')}-message`"
                  class="hf-form-field__message"
                  data-tone="error"
                >{{ fieldError(rule.type, 'percent') }}</span>
              </span>
              <span>del costo del envío</span>
            </template>
            <template v-else>
              <span>Da</span>
              <HfMoneyInput
                :id="fieldId(rule.type, 'amountCents')"
                class="support-rules__money"
                :model-value="rule.amountCents"
                aria-label="Monto por pedido"
                :error="fieldError(rule.type, 'amountCents')"
                data-testid="rule-FIXED_PER_ORDER-amountCents"
                @update:model-value="patchRule(rule, { amountCents: $event })"
                @validation="emit('parse-error', `rule:FIXED_PER_ORDER:amountCents`, $event)"
              />
              <span>por pedido con envío</span>
            </template>
          </p>
          <p v-if="rule.type === 'PER_PIECE'" class="support-rules__hint">
            <UIcon name="i-lucide-info" aria-hidden="true" />
            <span>Precio final = el que paga el cliente por la pieza, ya con descuentos. Ej.: 2 piezas de $650 dan el apoyo dos veces.</span>
          </p>
          <div class="support-rules__editor-actions">
            <UButton color="neutral" variant="ghost" label="Cancelar" data-testid="rule-cancel" @click="cancel(rule.type)" />
            <UButton color="neutral" variant="outline" icon="i-lucide-check" label="Listo" data-testid="rule-done" @click="done(rule.type)" />
          </div>
        </div>
      </li>
    </ul>

    <EmptyState
      v-else
      icon="i-lucide-coins"
      title="Sin apoyo de envío"
      description="Sin reglas, el cliente paga el envío completo en el punto de venta y en el chatbot. El aviso de envío gratis deja de mostrarse."
    />

    <p v-if="errors['server:rules']" class="support-rules__error" role="alert">
      <UIcon name="i-lucide-circle-alert" aria-hidden="true" /><span>{{ errors['server:rules'] }}</span>
    </p>

    <p v-if="rules.length > 1 || !canManage" class="support-rules__note">
      <UIcon name="i-lucide-info" aria-hidden="true" />
      <span>Si varias reglas aplican, se da el apoyo más alto; nunca se suman. El apoyo nunca pasa del costo del envío.</span>
    </p>

    <UDropdownMenu
      v-if="canManage"
      :items="addItems"
      :content="{ align: 'start' }"
      :ui="{ content: 'hf-theme hf-ui w-[340px]', itemDescription: 'whitespace-normal' }"
    >
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-plus"
        label="Agregar regla"
        class="support-rules__add"
        data-testid="support-add-rule"
        :disabled="used.size === RULE_KINDS.length"
      />
    </UDropdownMenu>
  </div>
</template>

<style scoped>
.support-rules { display: grid; gap: 12px; }
.support-rules__list { overflow: hidden; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); }
.support-rules__item + .support-rules__item { border-top: 1px solid var(--hf-border); }
.support-rules__row { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto auto; align-items: center; gap: 12px; min-height: 64px; padding: 10px 12px 10px 16px; }
.support-rules__icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 8px; background: var(--hf-surface-muted); color: var(--hf-muted); }
.support-rules__text { min-width: 0; }
.support-rules__title { color: var(--hf-heading); font-size: 14px; font-weight: 600; }
.support-rules__sentence { color: var(--hf-muted); font-size: 13px; }
.support-rules__editor { display: grid; gap: 12px; border-top: 1px solid var(--hf-border); padding: 14px 16px; }
.support-rules__phrase { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; color: var(--hf-ink); font-size: 14px; line-height: 44px; }
.support-rules__money, .support-rules__percent { display: grid; width: 9.5rem; line-height: 1.4; }
.support-rules__percent { width: 6.5rem; }
.support-rules__hint, .support-rules__note, .support-rules__error { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; }
.support-rules__hint, .support-rules__note { color: var(--hf-muted); }
.support-rules__error { color: var(--hf-danger); font-size: 13px; }
.support-rules__hint :deep(svg), .support-rules__note :deep(svg), .support-rules__error :deep(svg) { flex: none; width: 14px; height: 14px; margin-top: 1px; }
.support-rules__editor-actions { display: flex; justify-content: flex-end; gap: 8px; }
.support-rules__add { justify-self: start; min-height: 44px; }
@media (max-width: 639px) {
  .support-rules__row { grid-template-columns: 36px minmax(0, 1fr) auto; }
  .support-rules__row :deep(.hf-status-badge) { grid-column: 2; grid-row: 2; justify-self: start; }
}
</style>
