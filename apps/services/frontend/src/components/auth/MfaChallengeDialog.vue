<!-- @m4 — MFA Challenge Dialog -->
<!-- @hlv:artifact mfa-challenge-dialog implements GUI-OW-001 -->
<template>
  <Dialog :open="open" :title="t('mfa.title')" size="sm" :modal="true" @close="$emit('close')">
    <div class="mfa-form">
      <p class="mfa-description">{{ t('mfa.description') }}</p>

      <div class="form-group">
        <label class="form-label">{{ t('mfa.code_label') }}</label>
        <input
          ref="codeInput"
          v-model="code"
          type="text"
          class="form-input form-input--code"
          placeholder="000000"
          maxlength="6"
          inputmode="numeric"
          autocomplete="one-time-code"
          :disabled="verifying"
          @input="onCodeInput"
        />
        <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>
      </div>

      <button class="resend-link" :disabled="verifying || resendCooldown > 0" @click="resendCode">
        {{ resendCooldown > 0 ? t('mfa.resend_in', { seconds: String(resendCooldown) }) : t('mfa.resend') }}
      </button>
    </div>

    <template #footer>
      <GhostButton :disabled="verifying" @click="$emit('close')">{{ t('common.cancel') }}</GhostButton>
      <PrimaryButton :loading="verifying" :disabled="code.length !== 6" @click="verify">
        {{ verifying ? t('common.verifying') : t('common.verify') }}
      </PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { onMounted, ref } from 'vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; verified: [] }>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

const code = ref('')
const verifying = ref(false)
const errorMessage = ref<string | null>(null)
const resendCooldown = ref(0)
const codeInput = ref<HTMLInputElement | null>(null)

let cooldownTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  if (props.open) {
    codeInput.value?.focus()
  }
})

function onCodeInput(): void {
  errorMessage.value = null
  // Strip non-numeric characters
  code.value = code.value.replace(/\D/g, '').slice(0, 6)
}

async function verify(): Promise<void> {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'MfaChallenge.verify_started',
      ts: new Date().toISOString()
    })
  )

  if (code.value.length !== 6) {
    errorMessage.value = t('mfa.error_length')
    return
  }

  verifying.value = true
  errorMessage.value = null

  try {
    await new Promise((resolve) => setTimeout(resolve, 800))
    console.debug(
      JSON.stringify({
        level: 'debug',
        msg: 'MfaChallenge.verify_success',
        ts: new Date().toISOString()
      })
    )
    emit('verified')
    reset()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    errorMessage.value = t('mfa.error_invalid')
    addError('MFA-VERIFY-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'MfaChallenge.verify_failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    verifying.value = false
  }
}

function resendCode(): void {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'MfaChallenge.resend',
      ts: new Date().toISOString()
    })
  )

  resendCooldown.value = 30
  if (cooldownTimer) clearInterval(cooldownTimer)
  cooldownTimer = setInterval(() => {
    resendCooldown.value--
    if (resendCooldown.value <= 0) {
      if (cooldownTimer) clearInterval(cooldownTimer)
      cooldownTimer = null
    }
  }, 1000)
}

function reset(): void {
  code.value = ''
  errorMessage.value = null
  verifying.value = false
  if (cooldownTimer) {
    clearInterval(cooldownTimer)
    cooldownTimer = null
  }
  resendCooldown.value = 0
}
</script>

<style scoped>
.mfa-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mfa-description {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
  margin: 0;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.form-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.form-input {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  transition: border-color var(--transition-fast);
}

.form-input:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.form-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.form-input--code {
  min-height: 52px;
  font-size: var(--font-size-2xl);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.35em;
  text-align: center;
}

.form-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
  margin: 0;
}

.resend-link {
  align-self: flex-start;
  min-height: var(--control-height-sm);
  background: none;
  border: none;
  color: var(--primary-text);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  padding: 0;
  border-radius: var(--radius-sm);
}

.resend-link:hover:not(:disabled) {
  text-decoration: underline;
}

.resend-link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.resend-link:disabled {
  color: var(--text-muted);
  cursor: default;
}
</style>
