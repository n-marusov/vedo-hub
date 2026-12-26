// Validates: REQ-FR-ui.experience.revision-context
// Validates: ADR-DES.UI.version-context-visibility-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import RevisionContextSwitcher from '@/components/organisms/RevisionContextSwitcher.vue'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const refs = [
  {
    name: 'main',
    type: 'branch' as const,
    commitId: 'abc1234',
    isProtected: true
  },
  {
    name: 'feature/compliance',
    type: 'branch' as const,
    commitId: 'def5678',
    isProtected: false
  },
  {
    name: 'v1.0.0',
    type: 'tag' as const,
    commitId: 'abc1234',
    isProtected: true
  }
]

function mountSwitcher(overrides: Record<string, unknown> = {}, attach = false) {
  return mountWithProviders(RevisionContextSwitcher, {
    ...(attach ? { attachTo: document.body } : {}),
    props: {
      refs,
      currentRef: 'main',
      refType: 'branch',
      workingBranch: 'main',
      dirty: false,
      isReadOnly: false,
      loading: false,
      error: null,
      ...overrides
    }
  })
}

describe('RevisionContextSwitcher', () => {
  it('should show current ref and dirty badge when draft is dirty', () => {
    // given: context is on main with unsaved changes
    const wrapper = mountSwitcher({ dirty: true })

    // then: trigger shows current ref and dirty badge is visible
    expect(wrapper.get('[data-testid="revision-context-trigger"]').text()).toContain('main')
    expect(wrapper.find('[data-testid="revision-context-dirty"]').exists()).toBe(true)
  })

  it('should filter refs and emit select on keyboard Enter', async () => {
    // given: switcher is open
    const wrapper = mountSwitcher()
    await wrapper.get('[data-testid="revision-context-trigger"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="revision-context-listbox"]').exists()).toBe(true)

    // when: user searches for a tag and presses Enter
    const search = wrapper.get('[data-testid="revision-context-search"]')
    await search.setValue('v1.0')
    await search.trigger('keydown', { key: 'Enter' })

    // then: matching tag is emitted
    const emitted = wrapper.emitted('select')
    expect(emitted?.[0]?.[0]).toMatchObject({
      ref: { name: 'v1.0.0', type: 'tag' },
      force: false
    })
  })

  it('should ask for confirmation before switching when dirty', async () => {
    // given: dirty context is open
    const wrapper = mountSwitcher({ dirty: true })
    await wrapper.get('[data-testid="revision-context-trigger"]').trigger('click')
    await nextTick()

    // when: another branch is selected
    await wrapper.get('[data-testid="revision-context-option-feature/compliance"]').trigger('click')
    await nextTick()

    // then: confirmation appears and select is not emitted yet
    expect(wrapper.find('[data-testid="revision-context-confirm"]').exists()).toBe(true)
    expect(wrapper.emitted('select')).toBeUndefined()

    // when: user confirms
    await wrapper.get('[data-testid="revision-context-confirm-accept"]').trigger('click')

    // then: switch is emitted with force=true
    expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({
      ref: { name: 'feature/compliance' },
      force: true
    })
  })

  it('should render read-only banner and emit returnToBranch', async () => {
    // given: non-HEAD tag snapshot is active
    const wrapper = mountSwitcher({
      currentRef: 'v1.0.0',
      refType: 'tag',
      isReadOnly: true
    })

    // then: banner is shown with return action
    expect(wrapper.find('[data-testid="revision-context-readonly-banner"]').exists()).toBe(true)
    await wrapper.get('[data-testid="revision-context-return"]').trigger('click')
    expect(wrapper.emitted('returnToBranch')).toBeTruthy()
  })

  it('should show commit message, author and date instead of raw commit UUID', async () => {
    // given: a commit ref with metadata plus branches
    const commitRefs = [
      ...refs,
      {
        name: 'c3135eef-9530-4ed3-9369-6b16829408a0',
        type: 'commit' as const,
        commitId: 'c3135eef-9530-4ed3-9369-6b16829408a0',
        isProtected: false,
        message: 'Add DepartmentHead class',
        authorName: 'Alice Smith',
        createdAt: '2026-12-25T04:17:56Z'
      }
    ]
    const wrapper = mountSwitcher({
      refs: commitRefs,
      currentRef: 'c3135eef-9530-4ed3-9369-6b16829408a0',
      refType: 'commit'
    })

    // then: trigger shows the commit message with a type separator
    const triggerText = wrapper.get('[data-testid="revision-context-trigger"]').text()
    expect(triggerText).toContain('Add DepartmentHead class')
    expect(triggerText).toContain('·')
    expect(triggerText).not.toContain('c3135eef-9530-4ed3-9369-6b16829408a0')

    // when: list opens and user searches by message/author
    await wrapper.get('[data-testid="revision-context-trigger"]').trigger('click')
    await nextTick()
    const option = wrapper.get(
      '[data-testid="revision-context-option-c3135eef-9530-4ed3-9369-6b16829408a0"]'
    )
    expect(option.text()).toContain('Add DepartmentHead class')
    expect(option.text()).toContain('Alice Smith')
    expect(option.text()).toContain('2026')

    const search = wrapper.get('[data-testid="revision-context-search"]')
    await search.setValue('DepartmentHead')
    expect(
      wrapper
        .find('[data-testid="revision-context-option-c3135eef-9530-4ed3-9369-6b16829408a0"]')
        .exists()
    ).toBe(true)
  })

  it('should close on Escape and return focus to trigger', async () => {
    // given: switcher is open
    const wrapper = mountSwitcher({}, true)
    const trigger = wrapper.get('[data-testid="revision-context-trigger"]')
    await trigger.trigger('click')
    await nextTick()
    const search = wrapper.get('[data-testid="revision-context-search"]')
    expect(document.activeElement).toBe(search.element)

    // when: Escape is pressed
    await search.trigger('keydown', { key: 'Escape' })
    await nextTick()

    // then: listbox closes and focus returns to trigger
    expect(wrapper.find('[data-testid="revision-context-listbox"]').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
  })
})
