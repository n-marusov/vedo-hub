<!-- @ctx: Auth callback page — Lattice OIDC authorization code response handling -->
<!-- @hlv:sec [AUTH_BOUNDARY] — validates state, exchanges code, creates session -->
<template>
  <div class="callback-page" role="main">
    <div class="callback-card">
      <BrandLogo :size="40" />
      <div v-if="error" class="callback-error" role="alert">
        <h1>{{ t('auth_callback.error_title') }}</h1>
        <p>{{ error }}</p>
        <PrimaryButton type="button" @click="retryLogin">{{ t('auth_callback.return_to_login') }}</PrimaryButton>
      </div>
      <div v-else class="callback-loading" role="status" aria-live="polite">
        <div class="spinner" aria-hidden="true"></div>
        <p>{{ t('auth_callback.signing_in') }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { handleCallback } from "@/auth/keycloak";
import BrandLogo from "@/components/brand/BrandLogo.vue";
import PrimaryButton from "@/components/ui-kit/PrimaryButton.vue";
import { useI18n } from "@/composables/useI18n";
import { logAuthRedirect } from "@/utils/structured-logger";
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";

const { t } = useI18n();
const router = useRouter();
const error = ref<string | null>(null);

onMounted(async () => {
	try {
		await handleCallback();
		const redirect =
			new URLSearchParams(window.location.search).get("redirect") ||
			"/dashboard";
		router.replace(redirect);
	} catch (e: unknown) {
		const message =
			e instanceof Error ? e.message : t("auth_callback.error_unknown");
		error.value = message;
		logAuthRedirect({ reason: "callback_error", target: "/auth/callback" });
	}
});

function retryLogin(): void {
	router.replace("/login");
}
</script>

<style scoped>
.callback-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--background);
  padding: var(--space-4);
}

.callback-card {
  width: 100%;
  max-width: 420px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: var(--space-8);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
}

.callback-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid var(--border-default);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .spinner { animation-duration: 2.4s; }
}

.callback-error {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}

.callback-error h1 {
  margin: 0;
  font-size: var(--font-size-lg);
  color: var(--text-primary);
}

.callback-error p {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}
</style>
