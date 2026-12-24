<!--
  @hlv:artifact code-publish-browse-ui implements spec-landing-f11
  @ctx: Public landing page (F11.1) per ADR-DES.UI.public-landing-architecture:
  header nav, hero (positioning + dual CTA), 5 demo cards, 5 role cards,
  trust/metrics section, footer. No auth required.
-->
<template>
  <div class="landing" role="main" aria-label="VEDO Hub landing">
    <!-- Header / nav -->
    <header class="landing-header">
      <span class="landing-header__logo">VEDO Hub</span>
      <span class="landing-header__spacer" aria-hidden="true"></span>
      <nav class="landing-header__nav" aria-label="Site navigation">
        <a class="landing-header__link" href="#product">Продукт</a>
        <a class="landing-header__link" href="#pricing">Тарифы</a>
        <a class="landing-header__link" href="#docs">Документация</a>
        <button class="landing-header__login" type="button" data-testid="landing-login" @click="onLogin">Войти</button>
      </nav>
    </header>

    <!-- Hero -->
    <section class="landing-hero">
      <div class="landing-hero__inner">
        <h1 class="landing-hero__title">
          VEDO Hub — GitHub + Hugging Face для онтологий
        </h1>
        <p class="landing-hero__sub">
          Создайте онтологию из документа за 1 минуту — без OWL
        </p>
        <p class="landing-hero__sub">
          Работайте командой: ветки, слияния, ревью — как в Git
        </p>
        <p class="landing-hero__sub">
          Публикуйте с DOI, форкайте, цитируйте
        </p>
        <div class="landing-hero__cta">
          <button class="btn btn--primary" type="button" data-testid="landing-register" @click="onRegister">
            Создать аккаунт бесплатно
          </button>
          <button class="btn btn--outline" type="button" data-testid="landing-view-demos" @click="scrollToDemos">
            Смотреть демо →
          </button>
        </div>
      </div>
    </section>

    <!-- Demo showcase -->
    <section id="demos" class="landing-demos">
      <h2 class="landing-section__title">Попробуйте прямо сейчас — без регистрации</h2>
      <p class="landing-section__hint">
        Выберите демо-онтологию и нажмите, чтобы открыть
      </p>
      <div class="landing-demos__grid">
        <button
          v-for="demo in demos"
          :key="demo.id"
          class="demo-card"
          type="button"
          @click="openDemo(demo.id)"
        >
          <span class="demo-card__name">{{ demo.name }}</span>
          <span class="demo-card__desc">{{ demo.description }}</span>
          <span class="demo-card__meta">{{ demo.classCount }} классов</span>
          <span class="demo-card__open">Открыть →</span>
        </button>
      </div>
    </section>

    <!-- Roles -->
    <section id="product" class="landing-roles">
      <h2 class="landing-section__title">Для кого VEDO Hub</h2>
      <div class="landing-roles__grid">
        <div v-for="role in roles" :key="role.title" class="role-card" :data-testid="`role-${role.key}`">
          <h3 class="role-card__title">{{ role.title }}</h3>
          <p class="role-card__body">{{ role.body }}</p>
          <button
            class="btn btn--outline btn--sm"
            type="button"
            :data-testid="`role-cta-${role.key}`"
            @click="onRoleCta(role)"
          >
            {{ role.cta }}
          </button>
        </div>
      </div>
    </section>

    <!-- Trust / metrics -->
    <section id="pricing" class="landing-trust">
      <div class="landing-metrics">
        <div v-for="m in metrics" :key="m.before" class="metric">
          <span class="metric__before">{{ m.before }}</span>
          <span class="metric__arrow">→</span>
          <span class="metric__after">{{ m.after }}</span>
          <span class="metric__label">{{ m.label }}</span>
        </div>
      </div>
      <div class="landing-open-core">
        <span class="landing-open-core__text">
          Публичные онтологии — бесплатно и навсегда · Приватные проекты,
          Enterprise-поддержка, on-premise — по подписке
        </span>
        <button class="btn btn--primary btn--sm" type="button" @click="onRegister">Создать аккаунт →</button>
      </div>
    </section>

    <!-- Footer -->
    <footer id="docs" class="landing-footer">
      <div class="landing-footer__cols">
        <div v-for="col in footerCols" :key="col.title" class="footer-col">
          <h4 class="footer-col__title">{{ col.title }}</h4>
          <a
            v-for="link in col.links"
            :key="link"
            class="footer-col__link"
            :href="footerHref(link)"
            :target="isExternalLink(link) ? '_blank' : undefined"
            :rel="isExternalLink(link) ? 'noopener noreferrer' : undefined"
          >
            {{ link }}
          </a>
        </div>
      </div>
      <div class="landing-footer__bottom">
        <span>© 2026 VEDO Hub</span>
        <span class="landing-footer__sep">·</span>
        <span>v{{ appVersion }}</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { type DemoOntology, VEDO_DEMOS } from '../data/demos'
import { apiDocsUrl, landingConfig, redirectToKeycloak } from '../utils/keycloak'

const emit = defineEmits<{
  openDemo: [demo: DemoOntology]
}>()

const appVersion = landingConfig().APP_VERSION ?? 'dev'

const demos = VEDO_DEMOS

type RoleAction = 'demos' | 'catalog' | 'register' | 'api-docs' | 'docs'

const roles: Array<{
  key: string
  title: string
  body: string
  cta: string
  action: RoleAction
}> = [
  {
    key: 'analyst',
    title: 'Бизнес-аналитик / Не-IT-пользователь',
    body: 'Создайте онтологию из документа или описания словами. Без знания OWL.',
    cta: 'Смотреть демо',
    action: 'demos'
  },
  {
    key: 'scientist',
    title: 'Учёный / Исследователь',
    body: 'Публикуйте с DOI, цитируйте в научных работах. Форкайте чужие онтологии.',
    cta: 'Смотреть каталог',
    action: 'catalog'
  },
  {
    key: 'engineer',
    title: 'Инженер знаний / Онтолог',
    body: '1M аксиом, класс с 1000 потомков — <1 сек.',
    cta: 'Создать аккаунт',
    action: 'register'
  },
  {
    key: 'developer',
    title: 'Разработчик / Архитектор',
    body: 'REST API, SPARQL, MCP-сервер. Полный CRUD программно.',
    cta: 'API-документация',
    action: 'api-docs'
  },
  {
    key: 'devops',
    title: 'DevOps / Администратор',
    body: 'Docker Compose, Helm, air-gapped, vedo-cli.',
    cta: 'Документация',
    action: 'docs'
  }
]

const metrics = [
  {
    before: '45 сек',
    after: '<1 сек',
    label: 'Открытие класса с 1000 потомков'
  },
  { before: '2 часа', after: '10 минут', label: 'Разрешение конфликта версий' },
  {
    before: '40-80 часов',
    after: '30 минут',
    label: 'Маппинг БД на онтологию'
  },
  {
    before: '12 часов',
    after: '2 минуты',
    label: 'Настройка доступа для 12 чел.'
  }
]

const footerCols = [
  { title: 'Продукт', links: ['Возможности', 'Тарифы'] },
  { title: 'Ресурсы', links: ['Демо-онтологии', 'Блог'] },
  { title: 'Документация', links: ['API-справочник', 'Руководства'] },
  { title: 'Компания', links: ['О нас', 'Контакты'] },
  { title: 'Сообщество', links: ['Поддержка', 'Telegram'] }
]

function scrollToDemos() {
  document.getElementById('demos')?.scrollIntoView({ behavior: 'smooth' })
}

function openDemo(id: string) {
  const demo = VEDO_DEMOS.find((d) => d.id === id)
  if (demo) emit('openDemo', demo)
}

function onLogin() {
  redirectToKeycloak('login')
}

function onRegister() {
  redirectToKeycloak('register')
}

function onRoleCta(role: { action: RoleAction }) {
  switch (role.action) {
    case 'demos':
    case 'catalog':
      scrollToDemos()
      break
    case 'register':
      redirectToKeycloak('register')
      break
    case 'api-docs':
      window.open(apiDocsUrl(), '_blank', 'noopener,noreferrer')
      break
    case 'docs':
      document.getElementById('docs')?.scrollIntoView({ behavior: 'smooth' })
      break
  }
}

function footerHref(link: string): string {
  if (/API/i.test(link)) return apiDocsUrl()
  if (/Демо|каталог/i.test(link)) return '#demos'
  return '#docs'
}

function isExternalLink(link: string): boolean {
  return /API/i.test(link)
}
</script>

<style scoped>
.landing {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-family-sans);
}

.landing-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  min-height: var(--header-height);
  padding: 0 max(var(--space-4), calc((100vw - 1200px) / 2));
  background: var(--card);
  border-bottom: 1px solid var(--border);
}

.landing-header__logo {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--primary-text);
}

.landing-header__spacer { flex: 1; }

.landing-header__nav {
  display: flex;
  align-items: center;
  gap: var(--space-6);
}

.landing-header__link {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  text-decoration: none;
}

.landing-header__link:hover { color: var(--foreground); }

.landing-header__login {
  min-height: 36px;
  padding: 0 var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.landing-header__login:hover {
  background: var(--surface-hover);
  border-color: var(--primary-border);
}

.landing-hero {
  padding: var(--space-16) var(--space-6) var(--space-12);
  text-align: center;
  background: radial-gradient(ellipse at top, var(--primary-muted) 0%, var(--background) 62%);
}

.landing-hero__inner {
  max-width: 760px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.landing-hero__title {
  font-size: var(--font-size-3xl);
  font-weight: var(--font-weight-bold);
  color: var(--primary-text);
  margin: 0 0 var(--space-2);
  line-height: var(--line-height-tight);
}

.landing-hero__sub {
  font-size: var(--font-size-lg);
  color: var(--text-secondary);
  margin: 0;
}

.landing-hero__cta {
  display: flex;
  gap: var(--space-4);
  justify-content: center;
  margin-top: var(--space-4);
  flex-wrap: wrap;
}

.btn {
  min-height: var(--touch-target);
  padding: 0 var(--space-6);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.btn:focus-visible,
.demo-card:focus-visible,
.landing-header__login:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.btn--primary {
  background: var(--primary);
  color: var(--primary-foreground);
  border-color: var(--primary-border);
}

.btn--primary:hover { background: var(--primary-hover); }

.btn--outline {
  background: transparent;
  color: var(--foreground);
  border-color: var(--border);
}

.btn--outline:hover {
  background: var(--surface-hover);
  border-color: var(--primary-border);
}

.btn--sm {
  min-height: 36px;
  padding: 0 var(--space-4);
  font-size: var(--font-size-xs);
}

.landing-demos,
.landing-roles,
.landing-trust {
  padding: var(--space-12) max(var(--space-4), calc((100vw - 1200px) / 2));
  width: 100%;
}

.landing-section__title {
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  margin: 0 0 var(--space-1);
}

.landing-section__hint {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  margin: 0 0 var(--space-6);
}

.landing-demos__grid {
  display: flex;
  gap: var(--space-6);
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  padding-bottom: var(--space-2);
}

.demo-card {
  flex: 0 0 280px;
  scroll-snap-align: start;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  color: var(--card-foreground);
  font-family: var(--font-family-sans);
  text-align: left;
  cursor: pointer;
  transition: border-color var(--transition-fast), background-color var(--transition-fast);
}

.demo-card:hover {
  border-color: var(--primary-border);
  background: var(--surface-hover);
}

.demo-card__name {
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
}

.demo-card__desc {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.demo-card__meta {
  font-size: var(--font-size-3xs);
  color: var(--primary-text);
}

.demo-card__open {
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  color: var(--primary-text);
}

.landing-roles__grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  justify-content: center;
}

.role-card {
  flex: 0 0 280px;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.role-card__title {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  margin: 0;
  color: var(--primary-text);
}

.role-card__body {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  line-height: var(--line-height-normal);
  margin: 0;
}

.landing-trust { background: var(--card); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }

.landing-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8);
  justify-content: center;
}

.metric {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  min-width: 180px;
}

.metric__before,
.metric__after {
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-bold);
}

.metric__after,
.metric__arrow { color: var(--primary-text); }

.metric__label {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  text-align: center;
}

.landing-open-core {
  margin-top: var(--space-8);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.landing-open-core__text {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.landing-footer {
  margin-top: auto;
  padding: var(--space-8) max(var(--space-4), calc((100vw - 1200px) / 2));
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.landing-footer__cols {
  display: flex;
  gap: var(--space-12);
  flex-wrap: wrap;
}

.footer-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.footer-col__title {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  margin: 0 0 var(--space-1);
}

.footer-col__link {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  text-decoration: none;
}

.footer-col__link:hover { color: var(--foreground); }

.landing-footer__bottom {
  display: flex;
  gap: var(--space-2);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.landing-footer__sep { color: var(--border); }

@media (max-width: 768px) {
  .landing-header,
  .landing-demos,
  .landing-roles,
  .landing-trust,
  .landing-footer {
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
  .landing-header__nav { gap: var(--space-3); }
  .landing-hero__cta { flex-direction: column; }
  .landing-demos__grid,
  .landing-roles__grid { flex-direction: column; }
  .landing-metrics { flex-direction: column; gap: var(--space-4); }
  .landing-footer__cols { gap: var(--space-4); }
}

@media (max-width: 560px) {
  .landing-header {
    height: auto;
    flex-wrap: wrap;
    padding-top: var(--space-2);
    padding-bottom: var(--space-2);
    gap: var(--space-2);
  }
  .landing-header__spacer { display: none; }
  .landing-header__nav {
    width: 100%;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
  }
}
</style>
