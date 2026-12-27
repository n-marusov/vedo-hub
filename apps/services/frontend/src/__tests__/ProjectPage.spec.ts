// Validates: REQ-FR-ui.experience.gui-implementation
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import { describe, expect, it } from 'vitest'

describe('ProjectPage', () => {
  it('should render breadcrumbs, header, actions, tabs and body slots', () => {
    const wrapper = mountWithProviders(ProjectPage, {
      props: {
        title: 'Releases',
        titleId: 'releases-title',
        titleClass: 'releases-title-custom',
        subtitle: 'Published snapshots',
        breadcrumbs: [{ label: 'Workspace', to: '/dashboard/home' }, { label: 'Releases' }]
      },
      slots: {
        actions: '<button class="test-action">Publish</button>',
        tabs: '<div class="test-tabs">All</div>',
        default: '<p class="test-body">Content</p>'
      }
    })

    expect(wrapper.get('.page-header__crumbs').text()).toContain('Workspace')
    expect(wrapper.get('.page-header__crumbs').text()).toContain('Releases')
    expect(wrapper.get('#releases-title').text()).toBe('Releases')
    expect(wrapper.get('#releases-title').classes()).toContain('releases-title-custom')
    expect(wrapper.get('.page-header__subtitle').text()).toBe('Published snapshots')
    expect(wrapper.get('.project-page__header .test-action').text()).toBe('Publish')
    expect(wrapper.get('.project-page__tabs .test-tabs').text()).toBe('All')
    expect(wrapper.get('.project-page__body .test-body').text()).toBe('Content')
  })

  it('should omit header, tabs and crumbs when they are not requested', () => {
    const wrapper = mountWithProviders(ProjectPage, {
      props: { title: undefined },
      slots: { default: '<p class="test-body">Only body</p>' }
    })
    expect(wrapper.find('.project-page__header').exists()).toBe(false)
    expect(wrapper.find('.project-page__tabs').exists()).toBe(false)
    expect(wrapper.find('.page-header__crumbs').exists()).toBe(false)
    expect(wrapper.get('.project-page__body .test-body').text()).toBe('Only body')
  })

  it('should expose the narrow width modifier', () => {
    const wrapper = mountWithProviders(ProjectPage, {
      props: { width: 'narrow' }
    })
    expect(wrapper.classes()).toContain('project-page--narrow')
    expect(wrapper.classes()).toContain('page-shell--narrow')
  })
})
