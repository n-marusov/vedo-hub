// Keycloak redirect helper for the public landing (US-platform.landing.first-visit).

export interface KeycloakConfig {
	KEYCLOAK_URL?: string;
	KEYCLOAK_REALM?: string;
	KEYCLOAK_CLIENT_ID?: string;
	API_DOCS_URL?: string;
	APP_URL?: string;
	APP_VERSION?: string;
}

export type KeycloakMode = "login" | "register";

declare global {
	interface Window {
		__VEDO_CONFIG__?: KeycloakConfig;
	}
}

export function landingConfig(): KeycloakConfig {
	if (typeof window === "undefined") return {};
	const config = window.__VEDO_CONFIG__;
	return config && typeof config === "object" ? config : {};
}

export function buildKeycloakUrl(
	config: KeycloakConfig,
	mode: KeycloakMode,
	origin: string,
): string {
	const base = (config.KEYCLOAK_URL || "http://localhost:8180").replace(
		/\/$/,
		"",
	);
	const realm = config.KEYCLOAK_REALM || "vedo-core";
	const clientId = config.KEYCLOAK_CLIENT_ID || "vedo-core-frontend";
	const appUrl = (config.APP_URL || origin).replace(/\/$/, "");
	const endpoint = mode === "register" ? "registrations" : "auth";
	const redirectUri = encodeURIComponent(
		`${origin}/login?redirect=${encodeURIComponent(`${appUrl}/dashboard/home`)}`,
	);
	return `${base}/realms/${realm}/protocol/openid-connect/${endpoint}?client_id=${clientId}&response_type=code&scope=openid&redirect_uri=${redirectUri}`;
}

export function redirectToKeycloak(mode: KeycloakMode): void {
	const config = landingConfig();
	const origin =
		typeof window !== "undefined" ? window.location.origin : "http://localhost";
	window.location.href = buildKeycloakUrl(config, mode, origin);
}

export function apiDocsUrl(): string {
	return landingConfig().API_DOCS_URL || "http://localhost:8080/api/v1/docs";
}
