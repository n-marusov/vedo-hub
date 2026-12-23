<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Root shell using contract-first Header + Sidebar organisms (design/manifest.json) -->
<!-- @m4 Phase 5 — Wired: user avatar/initials from Keycloak, sidebar badge counts from API, header action buttons, keyboard shortcuts -->
<template>
  <router-view v-if="!showShell" />

  <div v-else class="shell">
    <header class="shell-header" role="banner">
      <div class="header-brand" :aria-label="t('header.go_dashboard')" @click="router.push('/dashboard/home')" role="button" tabindex="0" @keydown.enter="router.push('/dashboard/home')">
        <img class="header-brand-logo" src="/vedo-core-logo-1.jpg" alt="VEDO Core" />
        <span class="header-brand-text">VEDO Core</span>
      </div>

      <div class="header-fill-spacer"></div>

      <!-- @m4 Search bar with keyboard shortcut (Ctrl+K or /) -->
      <div class="header-search" role="search" :aria-label="t('common.search')">
        <Search :size="15" class="header-search-icon" />
        <input
          v-model="searchQuery"
          class="header-search-input"
          type="text"
          :placeholder="t('header.search_placeholder')"
          @keydown.enter="handleSearch"
        />
        <span class="header-search-shortcut">/</span>
      </div>

      <div class="header-fill-spacer"></div>

      <!-- @m4 Header action buttons — all wired with @click handlers -->
      <div class="header-actions" :aria-label="t('header.actions')">
        <button class="header-icon-btn" type="button" :aria-label="t('header.create')" @click="handleCreate">
          <Plus :size="14" />
        </button>
        <span class="header-action-divider" aria-hidden="true"></span>
        <button class="header-combo-btn" type="button" :aria-label="t('nav.merge_requests')" @click="router.push('/dashboard/merge_requests')">
          <GitMerge :size="16" />
          <span class="header-pill-badge">{{ navCounts.mr }}</span>
        </button>
        <button class="header-combo-btn" type="button" :aria-label="t('nav.comments')" @click="router.push('/comments')">
          <MessageSquare :size="16" />
          <span class="header-pill-badge">{{ navCounts.comments }}</span>
        </button>
        <button class="header-icon-btn" type="button" :aria-label="t('header.help')" @click="handleHelp">
          <CircleHelp :size="16" />
        </button>
        <button class="header-icon-btn" type="button" :aria-label="themeLabel" @click="toggleTheme">
          <component :is="themeIcon" :size="16" />
        </button>
        <!-- @m4 User avatar — wired to useCurrentUser for real name/initials -->
        <button class="header-avatar-menu" type="button" :aria-label="t('header.user_menu')">
          <span class="header-avatar">
            <span v-if="displayInitials && displayInitials !== '?'" class="header-avatar-initials">{{ displayInitials }}</span>
            <User v-else :size="16" />
          </span>
          <span v-if="displayName" class="header-user-name">{{ displayName }}</span>
          <ChevronDown :size="12" class="header-avatar-chevron" />
        </button>
      </div>
    </header>

    <div class="shell-main">
      <aside :class="['shell-sidebar', { 'shell-sidebar--collapsed': collapsed }]" :aria-label="t('nav.main_navigation')">
        <div class="sidebar-header">
          <span class="sidebar-header-text">{{ t('nav.workspace') }}</span>
        </div>

        <nav class="sidebar-nav">
          <button
            v-for="item in mainItems"
            :key="item.label"
            :class="['sidebar-item', { 'sidebar-item--active': isActive(item.matches) }]"
            type="button"
            @click="navigate(item.to)"
          >
            <span class="sidebar-item-indicator"></span>
            <component :is="item.icon" :size="16" class="sidebar-item-icon" />
            <span class="sidebar-item-label">{{ item.label }}</span>
            <span v-if="item.badge !== undefined" class="sidebar-badge">{{ item.badge }}</span>
          </button>
        </nav>

        <div class="sidebar-divider"></div>

        <span class="sidebar-spacer"></span>

        <button class="sidebar-item" type="button" :aria-label="t('header.help')" @click="handleHelp">
          <Info :size="16" class="sidebar-item-icon" />
          <span class="sidebar-item-label">{{ t('header.help') }}</span>
        </button>

        <div class="sidebar-divider"></div>

        <button class="sidebar-item" type="button" :aria-label="collapsed ? t('nav.expand_sidebar') : t('nav.collapse_sidebar')" @click="toggleSidebar">
          <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="16" class="sidebar-item-icon" />
          <span class="sidebar-item-label">{{ collapsed ? t('nav.expand_sidebar') : t('nav.collapse_sidebar') }}</span>
        </button>
      </aside>

      <main class="shell-content">
        <router-view />
      </main>
    </div>
  </div>
  <Toast />
  <CommandPalette v-if="showShell" />
</template>

<script setup lang="ts">
import { getDashboard } from "@/api/dashboard";
import { getInboxCounters } from "@/api/inbox";
import CommandPalette from "@/components/organisms/CommandPalette.vue";
import Toast from "@/components/ui-kit/Toast.vue";
import { useCommandPalette } from "@/composables/useCommandPalette";
import { useCurrentUser } from "@/composables/useCurrentUser";
import { useI18n } from "@/composables/useI18n";
import { useNavigationState } from "@/composables/useNavigationState";
import { logUiEvent } from "@/utils/structured-logger";
import {
	ChevronDown,
	CircleHelp,
	Cloud,
	Folder,
	GitMerge,
	History,
	Inbox,
	Info,
	Layers,
	LayoutDashboard,
	type LucideIcon,
	MessageSquare,
	Moon,
	PanelLeftClose,
	PanelLeftOpen,
	Plus,
	Search,
	Sun,
	User,
} from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { applyThemeMode } from "./theme/manager";

const route = useRoute();
const router = useRouter();
const { displayName, displayInitials } = useCurrentUser();
const { t } = useI18n();
const { openPalette } = useCommandPalette();

const searchQuery = ref("");

const showShell = computed(() => {
	return !["login", "not-found", "public-ontology", "auth-callback"].includes(
		String(route.name),
	);
});

// @m4 — Sidebar nav badge counts from dashboard REST endpoint
const navCounts = reactive({
	inbox: "0",
	mr: "0",
	commits: "0",
	comments: "0",
	deployments: "0",
});

onMounted(async () => {
	if (!showShell.value) return;
	let inboxLoaded = false;
	try {
		const counters = await getInboxCounters();
		navCounts.inbox = String(counters.unread || 0);
		navCounts.mr = String(counters.reviewRequested || 0);
		navCounts.comments = String(counters.mentions || 0);
		inboxLoaded = true;
	} catch {
		// Inbox API unavailable — fall back to dashboard counters below.
	}
	if (inboxLoaded) return;
	try {
		const dash = await getDashboard();
		const mrWidget = dash.widgets?.find((w) => w.title === "Merge Requests");
		if (mrWidget) navCounts.mr = String(mrWidget.count || 0);
		const attMR = dash.attentionItems?.filter((a) =>
			a.text.includes("merge request"),
		);
		if (attMR?.length)
			navCounts.mr = String(attMR.reduce((sum, a) => sum + (a.count || 0), 0));
		navCounts.comments = String(dash.activityFeed?.length || 0);
	} catch (error) {
		// Dashboard unavailable — keep zero counters and log without leaking details.
		logUiEvent(
			"ui.shell.dashboard_unavailable",
			{
				action: "load_counters",
				error: error instanceof Error ? error.message : String(error),
			},
			"warn",
		);
	}
});

type SidebarItem = {
	key: string;
	label: string;
	icon: LucideIcon;
	to: string;
	matches: string[];
	badge?: string;
};

const mainItems = computed<SidebarItem[]>(() => [
	{
		key: "nav.home",
		label: t("nav.home"),
		icon: LayoutDashboard,
		to: "/dashboard/home",
		matches: ["/dashboard/home"],
	},
	{
		key: "nav.inbox",
		label: t("nav.inbox"),
		icon: Inbox,
		to: "/dashboard/inbox",
		matches: ["/dashboard/inbox"],
		badge: navCounts.inbox,
	},
	{
		key: "nav.groups",
		label: t("nav.groups"),
		icon: Layers,
		to: "/dashboard/groups",
		matches: [
			"/dashboard/groups",
			"/dashboard/groups/new",
			"/dashboard/groups/",
		],
	},
	{
		key: "nav.projects",
		label: t("nav.projects"),
		icon: Folder,
		to: "/dashboard/projects",
		matches: ["/dashboard/projects"],
	},
	{
		key: "nav.merge_requests",
		label: t("nav.merge_requests"),
		icon: GitMerge,
		to: "/dashboard/merge_requests",
		matches: ["/dashboard/merge_requests"],
		badge: navCounts.mr,
	},
	{
		key: "nav.commits",
		label: t("nav.commits"),
		icon: History,
		to: "/commits",
		matches: ["/commits", "/ontology/", "/versioning"],
		badge: navCounts.commits,
	},
	{
		key: "nav.comments",
		label: t("nav.comments"),
		icon: MessageSquare,
		to: "/comments",
		matches: ["/comments"],
		badge: navCounts.comments,
	},
	{
		key: "nav.deployments",
		label: t("nav.deployments"),
		icon: Cloud,
		to: "/dashboard/deployments",
		matches: ["/dashboard/deployments"],
		badge: navCounts.deployments,
	},
]);

function isActive(matches: string[]): boolean {
	return matches.some((value) => route.path.startsWith(value));
}

function navigate(to: string): void {
	console.debug(
		JSON.stringify({
			level: "debug",
			msg: "app.shell.navigate",
			to,
			ts: new Date().toISOString(),
		}),
	);
	router.push(to);
}

const { sidebarCollapsed: collapsed, toggleSidebar: toggleNavigationSidebar } =
	useNavigationState();
const currentTheme = ref<"light" | "dark">("dark");

const themeIcon = computed(() => (currentTheme.value === "dark" ? Sun : Moon));
const themeLabel = computed(() =>
	currentTheme.value === "dark"
		? t("theme.switch_to_light")
		: t("theme.switch_to_dark"),
);

onMounted(() => {
	const theme = document.documentElement.getAttribute("data-theme") || "dark";
	currentTheme.value = theme as "light" | "dark";
	document.addEventListener("keydown", handleShellKeydown);
});

onBeforeUnmount(() => {
	document.removeEventListener("keydown", handleShellKeydown);
});

function toggleSidebar(): void {
	toggleNavigationSidebar();
	console.debug(
		JSON.stringify({
			level: "debug",
			msg: "app.shell.sidebar_toggle",
			collapsed: collapsed.value,
			ts: new Date().toISOString(),
		}),
	);
}

function toggleTheme(): void {
	const next = currentTheme.value === "dark" ? "light" : "dark";
	applyThemeMode(next);
	currentTheme.value = next;
}

// @m4 — Header action handlers
function handleCreate(): void {
	console.debug(
		JSON.stringify({
			level: "debug",
			msg: "app.shell.header_action",
			action: "create",
			ts: new Date().toISOString(),
		}),
	);
	// Open create dialog (class/property/individual — context-dependent)
	// For now, navigate to projects where creation starts
	router.push("/dashboard/projects");
}

function handleHelp(): void {
	console.debug(
		JSON.stringify({
			level: "debug",
			msg: "app.shell.header_action",
			action: "help",
			ts: new Date().toISOString(),
		}),
	);
	router.push("/help");
}

function handleSearch(): void {
	if (!searchQuery.value.trim()) return;
	const queryText = searchQuery.value.trim();
	searchQuery.value = "";
	openPalette(queryText);
}

// @m4 — Keyboard shortcuts
function handleShellKeydown(event: KeyboardEvent): void {
	// Ctrl+K or / — open global command palette
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
		event.preventDefault();
		openPalette();
		return;
	}
	if (event.key === "/" && !isInputFocused()) {
		event.preventDefault();
		openPalette();
		return;
	}
	// Ctrl+B or Cmd+B — toggle sidebar
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
		event.preventDefault();
		toggleSidebar();
		return;
	}
}

function isInputFocused(): boolean {
	const el = document.activeElement;
	return (
		el instanceof HTMLInputElement ||
		el instanceof HTMLTextAreaElement ||
		el instanceof HTMLSelectElement ||
		(el instanceof HTMLElement && el.isContentEditable)
	);
}
</script>

<style scoped>
.shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--background);
  color: var(--foreground);
}

.shell-header {
  flex-shrink: 0;
  height: 56px;
  background: var(--card);
  border-bottom: 1px solid var(--border);
  padding: 0 24px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-brand {
  height: 36px;
  border-radius: 6px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.header-brand-logo {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  object-fit: contain;
}

.header-fill-spacer {
  flex: 1;
  min-width: 0;
}

.header-brand-text {
  font-family: var(--font-family-mono);
  font-size: 14px;
  font-weight: 700;
  color: var(--foreground);
  white-space: nowrap;
}

.header-search {
  width: 520px;
  height: 36px;
  background: var(--background);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.header-search-icon {
  color: var(--muted-foreground);
}

.header-search-input {
  flex: 1;
  border: none;
  background: transparent;
  font-family: var(--font-family-mono);
  font-size: 13px;
  color: var(--foreground);
  outline: none;
}

.header-search-input::placeholder {
  color: var(--muted-foreground);
}

.header-search-shortcut {
  height: 22px;
  min-width: 22px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--muted);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  font-family: var(--font-family-mono);
  font-size: 12px;
  font-weight: 600;
}

.header-actions {
  height: 36px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.header-action-divider {
  width: 1px;
  height: 20px;
  background: var(--border);
  margin: 0 2px;
}

.header-icon-btn,
.header-avatar {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--foreground);
}

.header-icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
}

.header-icon-btn:hover {
  background: var(--muted);
}

.header-combo-btn {
  height: 32px;
  border-radius: 6px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--foreground);
  background: transparent;
  border: none;
  cursor: pointer;
}

.header-combo-btn:hover {
  background: var(--muted);
}

.header-pill-badge {
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--muted);
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-mono);
  font-size: 10px;
  font-weight: 600;
}

/* @m4 User avatar with initials */
.header-avatar {
  border-radius: 16px;
  color: var(--muted-foreground);
  background: var(--muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.header-avatar-initials {
  font-family: var(--font-family-mono);
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
}

.header-user-name {
  font-family: var(--font-family-mono);
  font-size: 13px;
  font-weight: 500;
  color: var(--foreground);
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-avatar-menu {
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 0;
}

.header-avatar-chevron {
  color: var(--muted-foreground);
}

.shell-main {
  flex: 1;
  min-height: 0;
  display: flex;
}

.shell-sidebar {
  width: 256px;
  height: 100%;
  background: var(--card);
  border-right: 1px solid var(--border);
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: width 0.2s ease-in-out, padding 0.2s ease-in-out;
  overflow-y: auto;
  white-space: nowrap;
  flex-shrink: 0;
}

.shell-sidebar--collapsed {
  width: 56px;
  padding: 16px 8px;
}

.shell-sidebar--collapsed .sidebar-item {
  padding: 8px;
  justify-content: center;
}

.shell-sidebar--collapsed .sidebar-item-indicator {
  display: none;
}

.shell-sidebar--collapsed .sidebar-item-label,
.shell-sidebar--collapsed .sidebar-badge,
.shell-sidebar--collapsed .sidebar-header-text,
.shell-sidebar--collapsed .header-user-name {
  display: none;
}

.sidebar-header {
  width: 100%;
  padding: 0 8px;
  display: flex;
  align-items: center;
  min-height: 24px;
}

.sidebar-header-text {
  color: var(--muted-foreground);
  font-family: var(--font-family-mono);
  font-size: 14px;
  font-weight: 600;
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sidebar-item {
  width: 100%;
  border-radius: 6px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--muted-foreground);
  font-family: var(--font-family-mono);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  position: relative;
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background var(--transition-fast);
}

.sidebar-item:hover {
  background: rgba(20, 20, 20, 0.3);
}

.sidebar-item-indicator {
  display: none;
  position: absolute;
  left: 0;
  width: 3px;
  height: 28px;
  border-radius: 2px;
  background: var(--primary);
}

.sidebar-item--active {
  background: rgba(16, 185, 129, 0.1);
  color: var(--primary);
}

.sidebar-item--active .sidebar-item-indicator {
  display: block;
}

.sidebar-item-icon {
  flex-shrink: 0;
}

.sidebar-item-label {
  flex: 1;
}

.sidebar-badge {
  min-width: 20px;
  height: 20px;
  border-radius: 999px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--muted);
  border: 1px solid var(--border);
  color: var(--foreground);
  font-size: 11px;
}

.sidebar-divider {
  width: 100%;
  height: 1px;
  background: var(--border);
  margin: 8px 0;
}

.sidebar-spacer {
  flex: 1;
}

.sidebar-item--danger {
  color: var(--destructive);
}

 .shell-content {
   flex: 1;
   min-width: 0;
   min-height: 0;
   height: 100%;
   overflow-y: auto;
 }

@media (max-width: 900px) {
  .shell-header {
    padding: 0 12px;
    gap: 8px;
  }

  .header-search {
    width: auto;
    flex: 1 1 160px;
    min-width: 0;
  }

  .header-brand-text,
  .header-user-name {
    display: none;
  }
}

@media (max-width: 640px) {
  .shell-header {
    padding: 0 8px;
    gap: 4px;
  }

  .header-brand {
    padding: 0 4px;
  }

  .header-search,
  .header-combo-btn,
  .header-action-divider {
    display: none;
  }

  .header-actions {
    gap: 2px;
  }
}
</style>
