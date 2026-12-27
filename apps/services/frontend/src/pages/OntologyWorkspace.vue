<!-- @ctx: Ontology workspace page — wired to real backend via Apollo GraphQL queries -->
<template>
  <div class="workspace-page" role="main" :aria-label="t('ontology_workspace.page_label')">
    <div
      v-if="loading"
      class="workspace-loading"
      role="status"
      aria-busy="true"
      data-testid="workspace-loading"
    >
      <span>{{ t('ontology_workspace.loading') }}</span>
      <Skeleton :lines="5" :height="14" :width="70" />
    </div>

    <div v-else-if="error" class="workspace-error" data-testid="workspace-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="loadErrorText"
        :retry-label="t('common.retry')"
        retry-testid="workspace-retry"
        @retry="retryWorkspaceLoad"
      />
    </div>

    <template v-else>
   <div class="workspace-main">
        <section class="workspace-content panel-center">
            <div class="workspace-breadcrumbs">
              <Breadcrumbs
                :items="[
                  { label: t('nav.workspace'), to: '/dashboard/home' },
                  { label: t('nav.projects'), to: '/dashboard/projects' },
                  { label: ontologyName || ontologyId }
                ]"
              />
            </div>
            <OntologyToolbar
              :ontology-name="ontologyName"
              :ontology-id="ontologyId"
              :refs="switcherRefs"
              :current-ref="currentRef"
              :ref-type="refType"
              :working-branch="workingBranch"
              :dirty="dirty"
              :is-read-only="isReadOnly"
              :saving="saving"
              :ai-open="showAiPanel"
              :refs-loading="refsLoading"
              :refs-error="refsError"
              @select-ref="handleSelectRef"
              @return-to-branch="handleReturnToBranch"
              @save="handleSave"
              @commit="handleCommit"
              @publish="handlePublish"
              @create-class="openCreateClass"
              @create-property="openCreateProperty"
              @create-individual="openCreateIndividual"
              @toggle-ai="handleToggleAi"
            />

            <div v-if="isReadOnly" class="workspace-readonly-banner" role="status">
              {{ t('revision_context.readonly_banner', { ref: currentRef || workingBranch || '' }) }}
            </div>

            <!-- AI Import Panel (toggleable) -->
            <div v-if="showAiPanel" class="workspace-ai-panel">
              <div class="ai-panel__header">
                <h3 class="ai-panel__title">{{ t('ontology_workspace.ai_import_title') }}</h3>
                <p class="ai-panel__desc">{{ t('ontology_workspace.ai_import_desc') }}</p>
              </div>

              <!-- Tab bar: Document Import / NL→OWL -->
              <div class="ai-panel__tabs">
                <button
                  :class="['ai-panel__tab', { 'ai-panel__tab--active': aiTab === 'document' }]"
                  type="button"
                  data-testid="ai-tab-document"
                  @click="switchAiTab('document')"
                >
                  <FileText :size="14" />
                  {{ t('ontology_workspace.document_import') }}
                </button>
                <button
                  :class="['ai-panel__tab', { 'ai-panel__tab--active': aiTab === 'nl-to-owl' }]"
                  type="button"
                  data-testid="ai-tab-nl-to-owl"
                  @click="switchAiTab('nl-to-owl')"
                >
                  <MessageSquare :size="14" />
                  NL→OWL
                </button>
              </div>

              <!-- ── Document Import Tab ── -->
              <template v-if="aiTab === 'document'">
                <!-- Upload section -->
                <div v-if="uploadMode === 'single'" class="ai-panel__section">
                  <DocumentUploader
                    :ontology-id="ontologyId"
                    :mode="'single'"
                    @upload-complete="onUploadComplete"
                    @upload-error="onUploadError"
                  />
                </div>
                <div v-else class="ai-panel__section">
                  <BatchUploader
                    :ontology-id="ontologyId"
                    @batch-complete="onBatchComplete"
                    @batch-error="onUploadError"
                    @reset="onBatchReset"
                  />
                </div>

                <!-- Upload mode toggle -->
                <div class="ai-panel__mode-toggle">
                  <button
                    :class="['ai-panel__mode-btn', { 'ai-panel__mode-btn--active': uploadMode === 'single' }]"
                    type="button"
                    @click="uploadMode = 'single'"
                  >
                    {{ t('ontology_workspace.single_file') }}
                  </button>
                  <button
                    :class="['ai-panel__mode-btn', { 'ai-panel__mode-btn--active': uploadMode === 'batch' }]"
                    type="button"
                    @click="uploadMode = 'batch'"
                  >
                    {{ t('ontology_workspace.batch_upload') }}
                  </button>
                </div>
              </template>

              <!-- ── NL→OWL Generation Tab ── -->
              <template v-if="aiTab === 'nl-to-owl'">
                <!-- Prompt input -->
                <div class="ai-panel__section">
                  <div class="nl-prompt">
                    <label class="nl-prompt__label" for="nl-to-owl-input">
                      {{ t('ontology_workspace.nl_label') }}
                    </label>
                    <textarea
                      id="nl-to-owl-input"
                      v-model="nlPrompt"
                      class="nl-prompt__textarea"
                      data-testid="nl-to-owl-input"
                      :placeholder="t('ontology_workspace.nl_placeholder')"
                      :disabled="isGenerating"
                      rows="4"
                    ></textarea>
                    <div class="nl-prompt__actions">
                      <span class="nl-prompt__hint">{{ t('ontology_workspace.nl_hint') }}</span>
                      <button
                        class="nl-prompt__generate-btn"
                        type="button"
                        data-testid="nl-to-owl-generate"
                        :disabled="!nlPrompt.trim() || isGenerating"
                        @click="handleGenerateFromText"
                      >
                        <span v-if="isGenerating" class="btn-spinner"></span>
                        {{ isGenerating ? t('ontology_workspace.generating') : t('ontology_workspace.generate') }}
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Generation error -->
                <div v-if="generationError" class="ai-panel__section">
                  <div class="nl-error">
                    <span class="nl-error__icon">!</span>
                    <span>{{ generationError }}</span>
                    <button class="nl-error__retry" type="button" @click="handleGenerateFromText">{{ t('common.retry') }}</button>
                  </div>
                </div>

                <!-- Refinement section (shown after generation) -->
                <div v-if="nlResult && nlResult.steps.length > 0 && !isGenerating" class="ai-panel__section">
                  <div class="nl-refinement">
                    <label class="nl-refinement__label" for="refinement-input">
                      {{ t('ontology_workspace.refine_label') }}
                    </label>
                    <div class="nl-refinement__row">
                      <input
                        id="refinement-input"
                        v-model="refinementFeedback"
                        class="nl-refinement__input"
                        data-testid="refinement-input"
                        type="text"
                        :placeholder="t('ontology_workspace.refine_placeholder')"
                        :disabled="isRefining"
                      />
                      <button
                        class="nl-refinement__btn"
                        type="button"
                        data-testid="refinement-submit"
                        :disabled="!refinementFeedback.trim() || isRefining || refinementLimitReached"
                        @click="handleRefine"
                      >
                        <span v-if="isRefining" class="btn-spinner"></span>
                        {{ isRefining ? t('ontology_workspace.refining') : t('ontology_workspace.refine') }}
                      </button>
                    </div>
                    <span v-if="refinementRound > 0" class="nl-refinement__round">
                      {{ t('ontology_workspace.refinement_round', { round: String(refinementRound), max: String(maxRefinementRounds) }) }}
                    </span>
                    <p v-if="refinementLimitReached" class="nl-refinement__limit" role="alert">
                      {{ t('ontology_workspace.refine_limit_reached') }}
                    </p>
                  </div>
                </div>
              </template>

              <!-- Sequence Preview (shared between tabs) -->
              <div v-if="extractionSteps.length > 0" class="ai-panel__section">
                <SequencePreview
                  :steps="extractionSteps"
                  :ontology-id="ontologyId"
                  :source-files="extractionSourceFiles"
                  @apply="onApplySequence"
                  @cancel="onApplyCancel"
                />
              </div>

              <!-- Apply button (shown after preview) -->
              <div v-if="showApplyButton && extractionSteps.length > 0" class="ai-panel__apply">
                <ApplySequenceButton
                  :ontology-id="ontologyId"
                  :steps="extractionSteps"
                  :disabled="extractionSteps.filter(s => s.included).length === 0"
                  @apply-success="onApplySuccess"
                  @apply-error="onApplyError"
                />
              </div>
            </div>

            <!-- Regular workspace view (hidden when AI panel is open) -->
            <div v-if="!showAiPanel" class="workspace-view">
              <!-- Navigation view switcher: Class Hierarchy / TBox Graph / ABox Graph -->
              <div class="nav-switcher">
                <div
                  class="nav-switcher__tabs"
                  role="tablist"
                  :aria-label="t('ontology_workspace.views_label')"
                >
                  <button
                    class="nav-switcher__btn"
                    :class="{ 'nav-switcher__btn--active': navView === 'hierarchy' }"
                    type="button"
                    role="tab"
                    :aria-selected="navView === 'hierarchy'"
                    @click="switchNavView('hierarchy')"
                  >
                    {{ t('ontology_workspace.view_hierarchy') }}
                  </button>
                  <button
                    class="nav-switcher__btn"
                    :class="{ 'nav-switcher__btn--active': navView === 'tbox' }"
                    type="button"
                    role="tab"
                    :aria-selected="navView === 'tbox'"
                    @click="switchNavView('tbox')"
                  >
                    {{ t('ontology_workspace.view_tbox') }}
                  </button>
                  <button
                    class="nav-switcher__btn"
                    :class="{ 'nav-switcher__btn--active': navView === 'abox' }"
                    type="button"
                    role="tab"
                    :aria-selected="navView === 'abox'"
                    @click="switchNavView('abox')"
                  >
                    {{ t('ontology_workspace.view_abox') }}
                  </button>
                </div>
                <span class="nav-switcher__spacer"></span>
                <button
                  ref="treeToggleRef"
                  class="nav-switcher__drawer-btn"
                  type="button"
                  aria-controls="workspace-class-drawer"
                  :aria-expanded="leftDrawerOpen"
                  :aria-label="t('ontology_workspace.class_tree_panel')"
                  @click="togglePanel('tree')"
                >
                  {{ t('ontology_workspace.class_tree_panel') }}
                </button>
                <button
                  ref="inspectorToggleRef"
                  class="nav-switcher__drawer-btn"
                  type="button"
                  aria-controls="workspace-inspector-drawer"
                  :aria-expanded="rightDrawerOpen"
                  :aria-label="t('ontology_workspace.inspector_panel')"
                  @click="togglePanel('inspector')"
                >
                  {{ t('ontology_workspace.inspector_panel') }}
                </button>
              </div>

              <div class="workspace-row">
              <div
                v-if="leftDrawerOpen || rightDrawerOpen"
                class="workspace-drawer-scrim"
                data-testid="workspace-drawer-scrim"
                aria-hidden="true"
                @click="closeDrawers()"
              />

              <!-- Class Hierarchy view: ClassTree organism (drag-n-drop + filter) -->
              <aside
                v-if="navView === 'hierarchy'"
                id="workspace-class-drawer"
                :class="['class-panel', 'card-side', { 'class-panel--drawer-open': leftDrawerOpen }]"
              >
                <button
                  type="button"
                  class="drawer-close-btn"
                  :aria-label="t('common.close')"
                  @click="closeDrawers('tree')"
                >
                  {{ t('common.close') }}
                </button>
                <ClassTree
                  :nodes="classTreeNodes"
                  :selected-id="selectedClassId || undefined"
                  :readonly="isReadOnly"
                  :move-status="classMoveStatus"
                  @select="onClassTreeSelect"
                  @move-class="onClassTreeMove"
                />
              </aside>

              <div v-if="navView === 'hierarchy'" class="splitter"><GripVertical :size="8" /></div>

              <!-- Hierarchy detail panel (selected class info) -->
              <section v-if="navView === 'hierarchy'" class="graph-panel graph-panel--hierarchy card-side">
                <div v-if="selectedClass" class="detail-panel">
                  <div class="detail-panel__header">
                    <span class="detail-panel__title">{{ selectedClass.label }}</span>
                  </div>
                  <div v-if="selectedClass.comment" class="detail-panel__comment">
                    {{ selectedClass.comment }}
                  </div>
                </div>
                <div v-else class="graph-empty">
                  <span class="muted">{{ t('ontology_workspace.select_class_hint') }}</span>
                </div>
              </section>

              <!-- TBox Graph view: classes + subclass edges only -->
              <section v-else-if="navView === 'tbox'" class="graph-panel card-side">
                <GraphVisualization
                  :nodes="tboxGraphNodes"
                  :edges="tboxGraphEdges"
                  :show-table-fallback="false"
                  @node-click="onGraphNodeClick"
                />
              </section>

              			<!-- ABox Graph view: 2D graph visualization of individuals -->
              			<section v-else class="graph-panel card-side">
              				<GraphVisualization
              					v-if="individuals.length > 0"
              					:nodes="aboxGraphNodes"
              					:edges="aboxGraphEdges"
              					:show-table-fallback="false"
              					@node-click="onGraphNodeClick"
              				/>
              				<div v-else class="graph-empty">
              					<span class="muted">{{ t('ontology_workspace.no_individuals') }}</span>
              				</div>
              			</section>

              <div class="splitter"><GripVertical :size="8" /></div>

              <aside
                id="workspace-inspector-drawer"
                :class="['property-panel', 'card-side', 'panel-right', { 'property-panel--drawer-open': rightDrawerOpen }]"
              >
                <button
                  type="button"
                  class="drawer-close-btn"
                  :aria-label="t('common.close')"
                  @click="closeDrawers('inspector')"
                >
                  {{ t('common.close') }}
                </button>
                <PropertyPanel
                  v-if="inspectorEntity"
                  :entity="inspectorEntity"
                  :readonly="isReadOnly"
                  :ontology-id="ontologyId"
                  :current-ref="currentRef"
                  @save="onEntitySave"
                  @delete="onEntityDelete"
                  @annotate="openAnnotationDialog"
                  @select-property="selectProperty"
                  @update-values="onIndividualValuesUpdate"
                />
                <div class="panel-title">{{ t('ontology_workspace.individuals') }}</div>
                <div class="panel-tools">
                  <Search :size="14" class="muted" />
                  <input
                    v-model="individualSearch"
                    class="panel-search"
                    data-testid="abox-search-input"
                    :placeholder="t('ontology_workspace.filter_individuals')"
                    :aria-label="t('ontology_workspace.filter_individuals')"
                    @focus="showIndividualSuggestions = true"
                    @blur="onIndividualSearchBlur"
                  />
                </div>
                <ul
                  v-if="showIndividualSuggestions && individualSearch.trim() && individuals.length > 0"
                  class="abox-suggestions"
                  role="listbox"
                  data-testid="abox-autocomplete"
                >
                  <li v-for="item in individuals" :key="`sugg-${item.id}`" role="option">
                    <button
                      type="button"
                      class="abox-suggestions__item"
                      @mousedown.prevent="onSelectSuggestion(item)"
                    >
                      {{ item.label }}
                    </button>
                  </li>
                </ul>
                <AboxBulkToolbar
                  :selected-count="selectedIndividualIds.length"
                  :total-count="individuals.length"
                  :busy="bulkBusy"
                  @edit="openBulkEdit"
                  @delete="openBulkDelete"
                  @export="showExportDialog = true"
                  @clear="selectedIndividualIds = []"
                />
                <p v-if="individualsLoading" class="panel-state" role="status">
                  {{ t('ontology_workspace.loading') }}
                </p>
                <p v-else-if="individualsError" class="panel-state panel-state--error" role="alert">
                  {{ individualsError }}
                </p>
                <p v-else-if="individuals.length === 0" class="panel-state" data-testid="abox-empty">
                  {{ t('ontology_workspace.no_individuals') }}
                </p>
                <template v-else>
                  <div class="indiv-head"><span class="i-name">{{ t('ontology_workspace.col_name') }}</span><span class="i-type">{{ t('ontology_workspace.col_type') }}</span></div>
                  <div
                    v-for="item in individuals"
                    :key="item.id"
                    class="indiv-row"
                    :class="{ 'indiv-row--selected': selectedIndividualIds.includes(item.id) }"
                    @click="toggleIndividualSelection(item.id)"
                  >
                    <input
                      v-model="selectedIndividualIds"
                      type="checkbox"
                      :value="item.id"
                      :aria-label="item.label"
                      data-testid="abox-row-checkbox"
                      @click.stop
                    />
                    <button
                      type="button"
                      class="i-name indiv-row__open"
                      data-testid="abox-row-open"
                      @click.stop="openIndividual(item.id)"
                    >
                      {{ item.label }}
                    </button>
                    <span class="i-type i-type--active">{{ item.classLabel }}</span>
                  </div>
                </template>
                <p v-if="bulkMessage" class="panel-state" role="status" data-testid="abox-bulk-message">
                  {{ bulkMessage }}
                </p>
                <div
                  v-if="selectedIndividualDetail"
                  class="abox-detail"
                  data-testid="abox-individual-detail"
                >
                  <div class="abox-detail__header">
                    <strong>{{ selectedIndividualDetail.label }}</strong>
                    <span class="muted">{{ selectedIndividualDetail.class_label }}</span>
                  </div>
                  <ul v-if="selectedIndividualDetail.literal_values?.length" class="abox-detail__values">
                    <li v-for="lv in selectedIndividualDetail.literal_values" :key="lv.property_id">
                      {{ lv.property_label || lv.property_id }}: {{ lv.value }}
                    </li>
                  </ul>
                  <ul v-if="selectedIndividualDetail.reference_values?.length" class="abox-detail__links">
                    <li v-for="ref in selectedIndividualDetail.reference_values" :key="`${ref.property_id}-${ref.target_id}`">
                      <span>{{ ref.property_label || ref.property_id }}:</span>
                      <IndividualReferenceLink
                        :target-id="ref.target_id"
                        :label="ref.target_label || ref.target_id"
                        :missing="linkedMissingId === ref.target_id"
                        @navigate="openIndividual"
                      />
                    </li>
                  </ul>
                </div>
                <p v-if="linkedIndividualError" class="panel-state panel-state--error" role="alert" data-testid="abox-linked-error">
                  {{ linkedIndividualError }}
                </p>
                <AiSuggestionPanel
                  v-if="selectedClassId"
                  :ontology-id="ontologyId"
                  :class-id="selectedClassId"
                  @suggestion-accepted="onAiSuggestionAccepted"
                />
              </aside>
              </div>
            </div>
        </section>
      </div>
    </template>

      <!-- Create Entity Dialogs -->
      <CommitChangesDialog
        :open="showCommitDialog"
        :ontology-id="ontologyId"
        :branch="currentRef || workingBranch || 'main'"
        :is-protected="isCurrentBranchProtected"
        :dirty="dirty"
        :draft-changes="draftChanges"
        @close="showCommitDialog = false"
        @committed="handleCommitted"
      />
      <CreateClassDialog
        :open="showCreateClass"
        :ontology-id="ontologyId"
        :available-classes="flatClasses"
        @close="showCreateClass = false"
        @created="onClassCreated"
      />
      <CreatePropertyDialog
        :open="showCreateProperty"
        :ontology-id="ontologyId"
        @close="showCreateProperty = false"
        @created="onPropertyCreated"
      />
      <CreateIndividualDialog
        :open="showCreateIndividual"
        :ontology-id="ontologyId"
        @close="showCreateIndividual = false"
        @created="onIndividualCreated"
      />
      <AnnotationDialog
        :open="showAnnotationDialog"
        :ontology-id="ontologyId"
        :target-id="annotationTargetId"
        :ref-name="currentRef || undefined"
        @close="showAnnotationDialog = false"
        @saved="onAnnotationSaved"
      />
      <ConfirmDialog
        :open="pendingClassMove !== null"
        :title="t('class_tree.move_confirm_title')"
        :description="
          t('class_tree.move_confirm_description', {
            class: pendingClassMove?.label || '',
            properties: (pendingClassMove?.lostProperties || []).join(', ')
          })
        "
        :confirm-label="t('class_tree.move_confirm_action')"
        :busy="classMoveStatus?.state === 'pending'"
        test-id="workspace-class-move-confirm"
        @confirm="confirmClassMove"
        @cancel="cancelClassMove"
      />
      <IndividualExportDialog
        :open="showExportDialog"
        :individuals="exportIndividuals"
        :available-columns="exportColumns"
        :exporting="bulkBusy"
        :error="exportError"
        @close="showExportDialog = false"
        @export="onExportIndividuals"
      />
      <Dialog
        :open="showBulkEditDialog"
        :title="t('abox.bulk_edit_title')"
        size="md"
        :modal="true"
        @close="showBulkEditDialog = false"
      >
        <div class="bulk-dialog" data-testid="abox-bulk-edit-dialog">
          <label class="bulk-dialog__field">
            <span>{{ t('ontology_workspace.col_name') }}</span>
            <input v-model="bulkEditLabel" type="text" data-testid="abox-bulk-edit-label" />
          </label>
          <label class="bulk-dialog__field">
            <span>{{ t('ontology_workspace.col_type') }}</span>
            <input v-model="bulkEditComment" type="text" data-testid="abox-bulk-edit-comment" />
          </label>
          <p v-if="bulkError" class="panel-state panel-state--error" role="alert">{{ bulkError }}</p>
        </div>
        <template #footer>
          <GhostButton @click="showBulkEditDialog = false">{{ t('common.cancel') }}</GhostButton>
          <PrimaryButton :loading="bulkBusy" data-testid="abox-bulk-edit-submit" @click="submitBulkEdit">
            {{ t('abox.bulk_edit') }}
          </PrimaryButton>
        </template>
      </Dialog>
      <Dialog
        :open="showBulkDeleteDialog"
        :title="t('abox.bulk_delete_title')"
        size="md"
        :modal="true"
        @close="showBulkDeleteDialog = false"
      >
        <div class="bulk-dialog" data-testid="abox-bulk-delete-dialog">
          <p>{{ t('abox.bulk_delete_confirm', { count: String(selectedIndividualIds.length) }) }}</p>
          <label class="bulk-dialog__check">
            <input v-model="bulkDeleteCascade" type="checkbox" data-testid="abox-bulk-delete-cascade" />
            <span>{{ t('abox.bulk_delete_cascade') }}</span>
          </label>
          <ul v-if="bulkDeleteConflicts.length" class="bulk-dialog__conflicts" role="alert" data-testid="abox-bulk-delete-conflicts">
            <li v-for="conflict in bulkDeleteConflicts" :key="conflict.individual_id">
              {{ conflict.individual_id }} — {{ conflict.message || t('abox.bulk_delete_conflict') }}
            </li>
          </ul>
          <p v-if="bulkError" class="panel-state panel-state--error" role="alert">{{ bulkError }}</p>
        </div>
        <template #footer>
          <GhostButton @click="showBulkDeleteDialog = false">{{ t('common.cancel') }}</GhostButton>
          <PrimaryButton :loading="bulkBusy" data-testid="abox-bulk-delete-submit" @click="submitBulkDelete">
            {{ t('abox.bulk_delete') }}
          </PrimaryButton>
        </template>
      </Dialog>
  </div>
</template>

<script setup lang="ts">
import {
  type BulkConflict,
  type IndividualDetail,
  bulkDeleteIndividuals,
  bulkEditIndividuals,
  deleteIndividual,
  exportIndividualsXlsx,
  getIndividual,
  updateIndividual
} from '@/api/abox'
import { ApiError } from '@/api/errors'
import {
  type PropertySummary,
  deleteClass,
  deleteProperty,
  getClass,
  getProperty,
  listProperties,
  precheckClassMove,
  updateClass,
  updateProperty
} from '@/api/ontology'
import AiSuggestionPanel from '@/components/ontology/AiSuggestionPanel.vue'
import AnnotationDialog from '@/components/ontology/AnnotationDialog.vue'
import ApplySequenceButton from '@/components/ontology/ApplySequenceButton.vue'
import BatchUploader from '@/components/ontology/BatchUploader.vue'
import CreateClassDialog from '@/components/ontology/CreateClassDialog.vue'
import CreateIndividualDialog from '@/components/ontology/CreateIndividualDialog.vue'
import CreatePropertyDialog from '@/components/ontology/CreatePropertyDialog.vue'
import DocumentUploader from '@/components/ontology/DocumentUploader.vue'
import SequencePreview from '@/components/ontology/SequencePreview.vue'
import AboxBulkToolbar from '@/components/organisms/AboxBulkToolbar.vue'
import ClassTree from '@/components/organisms/ClassTree.vue'
import CommitChangesDialog from '@/components/organisms/CommitChangesDialog.vue'
import GraphVisualization from '@/components/organisms/GraphVisualization.vue'
import IndividualExportDialog from '@/components/organisms/IndividualExportDialog.vue'
import IndividualReferenceLink from '@/components/organisms/IndividualReferenceLink.vue'
import OntologyToolbar from '@/components/organisms/OntologyToolbar.vue'
import PropertyPanel from '@/components/organisms/PropertyPanel.vue'
import Breadcrumbs from '@/components/ui-kit/Breadcrumbs.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useDraftState } from '@/composables/useDraftState'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { useNavigationState } from '@/composables/useNavigationState'
import { useVersionContext } from '@/composables/useVersionContext'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { FileText, GripVertical, MessageSquare, Search } from '@lucide/vue'
import { useQuery } from '@vue/apollo-composable'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { generateFromText, refineSequence } from '../api/ai'
import type { AiGenerationResult } from '../api/ai'
import type { RefInfo } from '../api/versioning'
import { CLASS_TREE_QUERY, LIST_INDIVIDUALS_QUERY } from '../apollo/queries'
import type { AiSuggestion, ExtractionPreview, SequenceStep } from '../types/extraction'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { addApiError } = useErrorPresentation()
const ontologyId = ref((route.params.id as string) || 'default')
const selectedClassId = ref<string | null>(null)
const selectedPropertyId = ref<string | null>(null)
const selectedIndividualId = ref<string | null>(null)
const ontologyProperties = ref<PropertySummary[]>([])
const leftDrawerOpen = ref(false)
const rightDrawerOpen = ref(false)
const navigationState = useNavigationState()

function togglePanel(panel: 'tree' | 'inspector'): void {
  if (panel === 'tree') {
    leftDrawerOpen.value = !leftDrawerOpen.value
    rightDrawerOpen.value = false
  } else {
    rightDrawerOpen.value = !rightDrawerOpen.value
    leftDrawerOpen.value = false
  }
  logUiEvent(
    'workspace.panel.toggle',
    {
      panel,
      open: panel === 'tree' ? leftDrawerOpen.value : rightDrawerOpen.value
    },
    'debug'
  )
}

const {
  projectName,
  workingBranch,
  ref: currentRef,
  refType,
  dirty,
  isReadOnly,
  refs: availableRefs,
  recentCommits,
  refsLoading,
  refsError,
  loading,
  error,
  loadFromRest,
  loadRefs,
  selectRef,
  returnToBranch
} = useVersionContext()

const ontologyName = computed(() => projectName.value || ontologyId.value)
const loadErrorText = computed(() =>
  error.value ? describeApiError(new Error(error.value), t, 'workspace') : ''
)

function retryWorkspaceLoad(): void {
  void loadFromRest(ontologyId.value)
}
const draftChanges = computed(() => {
  // Read changeCount so Map mutations trigger recomputation.
  void draftState.changeCount.value
  return draftState.getAllChanges()
})
const isCurrentBranchProtected = computed(() => {
  const current = currentRef.value
  if (!current) return true
  const known = availableRefs.value.find((item) => item.name === current)
  if (known) return known.isProtected
  return current === 'main'
})
const switcherRefs = computed<RefInfo[]>(() => [
  ...availableRefs.value,
  ...recentCommits.value.map((commit) => ({
    name: commit.id,
    type: 'commit' as const,
    commitId: commit.id,
    isProtected: false,
    message: commit.message,
    authorName: commit.authorName,
    createdAt: commit.createdAt
  }))
])

// Three separate navigation views per Roadmap Notes: Class Hierarchy (tree),
// TBox Graph (classes + subclass edges only), ABox Graph (individuals of the
// selected class). The old graph/table toggle inside the panel is superseded
// by this navigation split.
type NavigationView = 'hierarchy' | 'tbox' | 'abox'
const navView = ref<NavigationView>('hierarchy')

// ── Save Draft state ────────────────────────────────────────────────────────

const draftState = useDraftState()
const saving = ref(false)

// ── AI Import Panel state ──────────────────────────────────────────────────

const showAiPanel = ref(false)
const aiTab = ref<'document' | 'nl-to-owl'>('document')
const uploadMode = ref<'single' | 'batch'>('single')

// ── NL→OWL Generation state ────────────────────────────────────────────────

const nlPrompt = ref('')
const isGenerating = ref(false)
const generationError = ref<string | null>(null)
const nlResult = ref<AiGenerationResult | null>(null)

// ── Iterative Refinement state ────────────────────────────────────────────

const refinementFeedback = ref('')
const isRefining = ref(false)
const refinementRound = ref(0)
// Per REQ-FUN.API.max-refinement-iterations: max 3 refinement cycles (spec threshold ≤ 3).
const maxRefinementRounds = 3

// Spec acceptance: after reaching the limit the Refine button must be inactive
// and a warning is shown (REQ-FUN.API.max-refinement-iterations, criteria 1-2).
const refinementLimitReached = computed(() => refinementRound.value >= maxRefinementRounds)

// ── Extraction / Preview state (shared) ───────────────────────────────────

const extractionSteps = ref<SequenceStep[]>([])
const showApplyButton = ref(false)
const extractionSourceFiles = computed(
  () =>
    Array.from(
      new Set(extractionSteps.value.map((step) => step.sourceFile).filter(Boolean))
    ) as string[]
)

// ── Create Dialog state ───────────────────────────────────────────────────

const showCreateClass = ref(false)
const showCreateProperty = ref(false)
const showCreateIndividual = ref(false)
const showAnnotationDialog = ref(false)
const annotationTargetId = ref('')
const showCommitDialog = ref(false)

function openCreateClass() {
  if (isReadOnly.value) return
  showCreateClass.value = true
}
function openCreateProperty() {
  if (isReadOnly.value) return
  showCreateProperty.value = true
}
function openCreateIndividual() {
  if (isReadOnly.value) return
  showCreateIndividual.value = true
}

function onClassCreated(_name: string) {
  if (isReadOnly.value) {
    showCreateClass.value = false
    return
  }
  showCreateClass.value = false
  draftState.trackChange('create:class', null, _name)
  // The class tree must reflect newly created classes immediately.
  refetchClassTree()
}

function onPropertyCreated(_name: string) {
  if (isReadOnly.value) {
    showCreateProperty.value = false
    return
  }
  showCreateProperty.value = false
  draftState.trackChange('create:property', null, _name)
  void loadOntologyProperties()
}

function onIndividualCreated(_name: string) {
  if (isReadOnly.value) {
    showCreateIndividual.value = false
    return
  }
  showCreateIndividual.value = false
  draftState.trackChange('create:individual', null, _name)
}

function onAiSuggestionAccepted(suggestion: AiSuggestion) {
  if (isReadOnly.value) return
  console.info('[OntologyWorkspace] AI suggestion accepted', {
    id: suggestion.id,
    label: suggestion.label,
    type: suggestion.type
  })
  draftState.trackChange('ai:suggest', null, suggestion.label)
}

function normalizeExtractionStep(step: SequenceStep, index: number): SequenceStep {
  return {
    ...step,
    id: step.id || `${step.operation}-${step.entityId || step.label || index}-${index}`,
    included: step.included ?? true
  }
}

function onUploadComplete(result: ExtractionPreview) {
  if (isReadOnly.value) return
  console.info('[OntologyWorkspace] upload complete', {
    steps: result.steps.length
  })
  extractionSteps.value = result.steps.map(normalizeExtractionStep)
  showApplyButton.value = true
}

function onUploadError(error: { code: string; message: string } | string) {
  const errMsg = typeof error === 'string' ? error : error.message
  console.error('[OntologyWorkspace] upload error', {
    message: errMsg
  })
}

function onApplySequence(steps: SequenceStep[]) {
  if (isReadOnly.value) return
  // Steps flow through to ApplySequenceButton
  console.debug('[OntologyWorkspace] ready to apply', {
    stepCount: steps.filter((s) => s.included).length
  })
}

function onBatchComplete(result: { steps: SequenceStep[] }) {
  console.info('[OntologyWorkspace] batch complete', {
    steps: result.steps.length
  })
  extractionSteps.value = result.steps.map(normalizeExtractionStep)
  showApplyButton.value = true
}

function onBatchReset() {
  extractionSteps.value = []
  showApplyButton.value = false
}

function onApplyCancel() {
  extractionSteps.value = []
  showApplyButton.value = false
}

function onApplySuccess(result: { commitId?: string; commitUrl?: string }) {
  console.info('[OntologyWorkspace] apply success', {
    commitId: result.commitId
  })
  // Keep the AI panel and success modal mounted so the user can inspect
  // the import result and commit link before explicitly closing it.
}

function onApplyError(error: string) {
  console.error('[OntologyWorkspace] apply error', { error })
}

// ── AI Tab switching ────────────────────────────────────────────────────────

function switchAiTab(tab: 'document' | 'nl-to-owl') {
  aiTab.value = tab
  if (tab === 'nl-to-owl') {
    uploadMode.value = 'single' // reset document mode when switching away
  }
}

// ── NL→OWL Generation ───────────────────────────────────────────────────────

async function handleGenerateFromText(): Promise<void> {
  const text = nlPrompt.value.trim()
  if (!text || isGenerating.value || isReadOnly.value) return

  isGenerating.value = true
  generationError.value = null
  console.info('[OntologyWorkspace] NL→OWL generation start', {
    ontologyId: ontologyId.value,
    textLength: text.length
  })

  try {
    const result = await generateFromText({
      ontologyId: ontologyId.value,
      text
    })

    nlResult.value = result
    refinementRound.value = 0
    refinementFeedback.value = ''

    // Convert AI result steps to extraction steps and show preview
    extractionSteps.value = result.steps.map((s, i) => ({
      ...s,
      id: s.id || `ai-${i}`,
      included: s.included ?? true,
      sourceFile: undefined
    }))
    showApplyButton.value = true

    console.info('[OntologyWorkspace] NL→OWL generation complete', {
      steps: result.steps.length,
      id: result.id
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    generationError.value = msg
    console.error('[OntologyWorkspace] NL→OWL generation failed', {
      error: msg
    })
  } finally {
    isGenerating.value = false
  }
}

// ── Iterative Refinement ────────────────────────────────────────────────────

async function handleRefine(): Promise<void> {
  const feedback = refinementFeedback.value.trim()
  if (!feedback || isRefining.value || !nlResult.value || isReadOnly.value) return

  if (refinementRound.value >= maxRefinementRounds) {
    console.warn('[OntologyWorkspace] max refinement rounds reached')
    return
  }

  isRefining.value = true
  const currentRound = refinementRound.value + 1
  console.info('[OntologyWorkspace] refinement start', {
    round: currentRound,
    feedbackLength: feedback.length
  })

  try {
    const result = await refineSequence({
      ontologyId: ontologyId.value,
      sequenceId: nlResult.value.id,
      previousSteps: extractionSteps.value,
      feedback
    })

    refinementRound.value = currentRound
    refinementFeedback.value = ''

    // Update steps with refined results
    extractionSteps.value = result.steps.map((s, i) => ({
      ...s,
      id: s.id || `refine-${currentRound}-${i}`,
      included: s.included ?? true,
      sourceFile: undefined
    }))

    console.info('[OntologyWorkspace] refinement complete', {
      round: currentRound,
      steps: result.steps.length
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[OntologyWorkspace] refinement failed', {
      round: currentRound,
      error: msg
    })
  } finally {
    isRefining.value = false
  }
}

// ── Graph visualization data ───────────────────────────────────────────────────────────

// Recursively flatten the class tree so nested children appear as graph nodes.
// CLASS_TREE_QUERY returns a recursive { id, label, comment, children } shape;
// without flattening, only top-level classes would be visualized and subclass edges
// (and any individual→child-class edges) would silently drop.
function flattenClassTree(
  nodes: ReadonlyArray<{
    id: string
    label: string
    comment?: string | null
    children?: unknown[]
  }>
): Array<{
  id: string
  label: string
  comment?: string | null
  parentId?: string
}> {
  const out: Array<{
    id: string
    label: string
    comment?: string | null
    parentId?: string
  }> = []
  const walk = (
    list: ReadonlyArray<{
      id: string
      label: string
      comment?: string | null
      children?: unknown[]
    }>,
    parentId?: string
  ) => {
    for (const n of list) {
      out.push({ id: n.id, label: n.label, comment: n.comment, parentId })
      const kids = Array.isArray(n.children)
        ? (n.children as Array<{
            id: string
            label: string
            comment?: string | null
            children?: unknown[]
          }>)
        : []
      if (kids.length) walk(kids, n.id)
    }
  }
  walk(nodes)
  return out
}

// Flattened class list (all classes including nested children) for graph rendering
const flatClasses = computed(() => flattenClassTree(classTree.value))

// Currently selected class details (label + comment) for the detail panel
const selectedClass = computed(
  () => flatClasses.value.find((c) => c.id === selectedClassId.value) ?? null
)

const classProperties = computed(() => {
  const classId = selectedClassId.value
  if (!classId) return []
  return ontologyProperties.value
    .filter((property) => property.domains.length === 0 || property.domains.includes(classId))
    .map((property) => ({
      id: property.id,
      name: property.label,
      type: property.propertyType,
      value: property.domains.join(', ') || '—'
    }))
})

const selectedClassEntity = computed(() =>
  selectedClass.value
    ? {
        id: selectedClass.value.id,
        label: selectedClass.value.label,
        type: 'class',
        description: selectedClass.value.comment ?? undefined,
        properties: classProperties.value
      }
    : null
)

const selectedProperty = computed(
  () =>
    ontologyProperties.value.find((property) => property.id === selectedPropertyId.value) ?? null
)

const selectedPropertyEntity = computed(() => {
  const property = selectedProperty.value
  if (!property) return null
  return {
    id: property.id,
    label: property.label,
    type: 'property',
    description: property.xsdType ? `xsd:${property.xsdType}` : undefined,
    properties: [
      { name: t('property_panel.type'), type: property.propertyType, value: property.propertyType },
      {
        name: t('property_panel.domains'),
        type: 'class',
        value: property.domains.join(', ') || '—'
      }
    ]
  }
})

function onGraphNodeClick(node: { id: string; label: string; type: string }) {
  if (node.type === 'individual') {
    selectedIndividualId.value = node.id
  } else if (node.type === 'class') {
    selectedClassId.value = node.id
  }
}

// TBox Graph view: classes + subclass edges only (no individuals). The ABox
// is deliberately excluded so the TBox view shows the class taxonomy alone.
const tboxGraphNodes = computed(() =>
  flatClasses.value.map((cls, idx) => ({
    id: cls.id,
    label: cls.label,
    type: 'class' as const,
    x: 50 + (idx % 5) * 200,
    y: 50 + Math.floor(idx / 5) * 80
  }))
)

const tboxGraphEdges = computed(() => {
  const edges: Array<{
    source: string
    target: string
    type: 'subclass_of' | 'object_property' | 'datatype_property'
    label?: string
  }> = []
  const classLabels = new Map(flatClasses.value.map((cls) => [cls.id, cls.label]))
  const classIds = new Set(classLabels.keys())
  for (const cls of flatClasses.value) {
    if (cls.parentId) {
      const parentLabel = classLabels.get(cls.parentId) ?? cls.parentId
      edges.push({
        source: cls.id,
        target: cls.parentId,
        type: 'subclass_of',
        label: `${t('graph.edge_subclass')}: ${cls.label} → ${parentLabel}`
      })
    }
  }
  for (const property of ontologyProperties.value) {
    if (property.propertyType !== 'object') continue
    const propertyLabel = property.label || property.id
    for (const domain of property.domains ?? []) {
      for (const range of property.ranges ?? []) {
        if (!classIds.has(domain) || !classIds.has(range)) continue
        const domainLabel = classLabels.get(domain) ?? domain
        const rangeLabel = classLabels.get(range) ?? range
        edges.push({
          source: domain,
          target: range,
          type: 'object_property',
          label: `${t('graph.edge_object_property')} «${propertyLabel}»: ${domainLabel} → ${rangeLabel}`
        })
      }
    }
  }
  return edges
})

// ABox Graph view: individuals as 2D graph nodes with rdf:type edges
// to their class and object-property edges between individuals.
const aboxGraphNodes = computed(() => {
  const nodes: Array<{
    id: string
    label: string
    type: 'class' | 'individual'
    x: number
    y: number
  }> = []

  // Class nodes for the selected class and every class represented by the
  // listed individuals, so rdf:type edges always have a visible target.
  const classNodes = new Map<string, string>()
  if (selectedClass.value) {
    classNodes.set(selectedClass.value.id, selectedClass.value.label)
  }
  for (const ind of individuals.value) {
    if (ind.classId && !classNodes.has(ind.classId)) {
      classNodes.set(ind.classId, ind.classLabel || ind.classId)
    }
  }
  let classIndex = 0
  classNodes.forEach((label, id) => {
    nodes.push({
      id,
      label,
      type: 'class',
      x: 50 + classIndex * 220,
      y: 30
    })
    classIndex += 1
  })

  // Individual nodes arranged in a grid below the class nodes
  individuals.value.forEach((ind, idx) => {
    nodes.push({
      id: ind.id,
      label: ind.label,
      type: 'individual',
      x: 50 + (idx % 4) * 200,
      y: 180 + Math.floor(idx / 4) * 120
    })
  })

  // Include referenced targets that belong to another class so cross-class
  // object-property edges remain visible in the ABox graph.
  const individualIds = new Set(individuals.value.map((ind) => ind.id))
  const referencedTargets = new Map<string, string>()
  for (const ind of individuals.value) {
    for (const ref of ind.referenceValues ?? []) {
      if (ref.targetId && !individualIds.has(ref.targetId) && !referencedTargets.has(ref.targetId)) {
        referencedTargets.set(ref.targetId, ref.targetLabel || ref.targetId)
      }
    }
  }
  let extraIndex = individuals.value.length
  referencedTargets.forEach((label, id) => {
    nodes.push({
      id,
      label,
      type: 'individual',
      x: 50 + (extraIndex % 4) * 200,
      y: 180 + Math.floor(extraIndex / 4) * 120
    })
    extraIndex += 1
  })

  return nodes
})

const aboxGraphEdges = computed(() => {
  const edges: Array<{
    source: string
    target: string
    type: 'subclass_of' | 'object_property' | 'datatype_property'
    label?: string
  }> = []

  for (const ind of individuals.value) {
    // rdf:type edge: individual → class
    if (ind.classId) {
      edges.push({
        source: ind.id,
        target: ind.classId,
        type: 'subclass_of',
        label: `${t('graph.edge_rdf_type')}: ${ind.label} → ${ind.classLabel || ind.classId}`
      })
    }
    // Object property edges from referenceValues
    if (ind.referenceValues) {
      for (const ref of ind.referenceValues) {
        const propertyLabel = ref.propertyLabel || ref.propertyId || 'object property'
        edges.push({
          source: ind.id,
          target: ref.targetId,
          type: 'object_property',
          label: `${t('graph.edge_object_property')} «${propertyLabel}»: ${ind.label} → ${ref.targetLabel || ref.targetId}`
        })
      }
    }
  }

  return edges
})

// ClassTree expects a TreeNode shape (id, label, children, childrenCount).
// The workspace's classTree from CLASS_TREE_QUERY has { id, label, comment,
// children }; map it to the organism's TreeNode recursively.
type ClassTreeSourceNode = {
  id: string
  label: string
  comment?: string | null
  children?: ClassTreeSourceNode[] | null
}

// Structurally mirrors the ClassTree organism's TreeNode (recursive).
type ClassTreeNode = {
  id: string
  label: string
  expanded?: boolean
  children?: ClassTreeNode[]
  childrenCount?: number
}

const classTreeNodes = computed<ClassTreeNode[]>(() => {
  const mapNode = (node: ClassTreeSourceNode): ClassTreeNode => ({
    id: node.id,
    label: node.label,
    children: node.children?.length ? node.children.map(mapNode) : undefined,
    childrenCount: node.children?.length ?? undefined
  })
  return (classTree.value as ClassTreeSourceNode[]).map(mapNode)
})

function switchNavView(view: NavigationView) {
  navView.value = view
  // Selecting a class in the tree should surface in the ABox view too.
  if (view === 'abox' && selectedClassId.value) {
    refetchIndividuals()
  }
}

function onClassTreeSelect(node: { id: string; label: string }) {
  selectClass(node.id)
}

type ClassMoveStatus = {
  state: 'pending' | 'success' | 'error'
  message: string
}

type PendingClassMove = {
  sourceId: string
  newParentId: string | null
  parentIds: string[]
  label: string
  comment?: string
  lostProperties: string[]
}

const CLASS_CYCLE_CODE = 'ONT-CLASS-CYCLE'
const CLASS_LOST_PROPERTIES_CODE = 'ONT-CLASS-INHERITED-PROPERTIES-LOST'

const classMoveStatus = ref<ClassMoveStatus | null>(null)
const pendingClassMove = ref<PendingClassMove | null>(null)
let classMoveInFlight = false

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : []
}

async function executeClassMove(
  sourceId: string,
  newParentId: string | null,
  confirmed: boolean,
  parentIds?: string[]
): Promise<void> {
  if (isReadOnly.value || classMoveInFlight) return
  classMoveInFlight = true
  const ref = currentRef.value || undefined
  let currentLabel = pendingClassMove.value?.label || sourceId
  const targetParents = parentIds ?? (newParentId ? [newParentId] : [])
  try {
    const current = await getClass(ontologyId.value, sourceId, ref)
    currentLabel = current.label
    const request = {
      ontologyId: ontologyId.value,
      classId: sourceId,
      label: current.label,
      comment: current.comment ?? undefined,
      parents: targetParents,
      ref
    }
    classMoveStatus.value = {
      state: 'pending',
      message: t('class_tree.move_pending', { class: current.label })
    }
    if (!confirmed) {
      const precheck = await precheckClassMove(request)
      if (precheck.lostProperties.length > 0) {
        pendingClassMove.value = {
          sourceId,
          newParentId,
          parentIds: targetParents,
          label: current.label,
          comment: current.comment ?? undefined,
          lostProperties: precheck.lostProperties
        }
        classMoveStatus.value = null
        logUiEvent(
          'workspace.class.move.confirm_required',
          { sourceId, newParentId, lostProperties: precheck.lostProperties },
          'info'
        )
        return
      }
    }
    await updateClass({ ...request, confirm: confirmed })
    pendingClassMove.value = null
    classMoveStatus.value = {
      state: 'success',
      message: t('class_tree.move_success', {
        class: current.label,
        parent: newParentId || t('class_tree.root_parent')
      })
    }
    draftState.trackChange('move:class', null, sourceId)
    await refetchClassTree()
    logUiEvent('workspace.class.move', { sourceId, newParentId, outcome: 'success' }, 'info')
  } catch (err) {
    const mapped = err instanceof ApiError ? err : null
    if (mapped?.domainCode === CLASS_LOST_PROPERTIES_CODE && !confirmed) {
      pendingClassMove.value = {
        sourceId,
        newParentId,
        parentIds: targetParents,
        label: currentLabel,
        comment: pendingClassMove.value?.comment,
        lostProperties: asStringList(mapped.details?.lost_properties)
      }
      classMoveStatus.value = null
      logUiEvent(
        'workspace.class.move.confirm_required',
        { sourceId, newParentId, lostProperties: pendingClassMove.value.lostProperties },
        'info'
      )
      return
    }
    pendingClassMove.value = null
    const cyclePath = asStringList(mapped?.details?.cycle_path).join(' → ')
    const message =
      mapped?.domainCode === CLASS_CYCLE_CODE
        ? t('class_tree.move_cycle_error', { path: cyclePath || sourceId })
        : describeApiError(err, t, 'workspace')
    classMoveStatus.value = { state: 'error', message }
    logUiEvent(
      'workspace.class.move',
      {
        sourceId,
        newParentId,
        outcome: 'error',
        code: mapped?.domainCode || mapped?.code || 'unknown'
      },
      'warn'
    )
  } finally {
    classMoveInFlight = false
  }
}

function onClassTreeMove(sourceId: string, newParentId: string | null, parentIds?: string[]) {
  if (isReadOnly.value) return
  logUiEvent('workspace.class.move.request', { sourceId, newParentId }, 'debug')
  void executeClassMove(sourceId, newParentId, false, parentIds)
}

function confirmClassMove() {
  const pending = pendingClassMove.value
  if (!pending) return
  void executeClassMove(pending.sourceId, pending.newParentId, true, pending.parentIds)
}

function cancelClassMove() {
  pendingClassMove.value = null
  classMoveStatus.value = null
}

// ── Ontology metadata (REST — migrated from ONTOLOGY_QUERY) ────────────────────

async function fetchOntologyMeta() {
  const queryRef = typeof route.query.ref === 'string' ? route.query.ref : undefined
  const loaded = await loadFromRest(ontologyId.value, { ref: queryRef })
  if (loaded.projectId && loaded.projectId !== ontologyId.value) {
    ontologyId.value = loaded.projectId
  }
  navigationState.setSelectedRef(currentRef.value)
  draftState.setOntologyContext(ontologyId.value)
  await loadRefs(ontologyId.value)
  await loadOntologyProperties()
}

const treeToggleRef = ref<HTMLButtonElement | null>(null)
const inspectorToggleRef = ref<HTMLButtonElement | null>(null)

function closeDrawers(origin: 'tree' | 'inspector' | 'escape' = 'escape'): void {
  if (!leftDrawerOpen.value && !rightDrawerOpen.value) return
  const wasTree = leftDrawerOpen.value
  leftDrawerOpen.value = false
  rightDrawerOpen.value = false
  logUiEvent('workspace.panel.close', { reason: origin }, 'debug')
  const target = wasTree ? treeToggleRef.value : inspectorToggleRef.value
  void nextTick(() => target?.focus())
}

function onWorkspaceKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    closeDrawers('escape')
  }
}

onMounted(() => {
  draftState.setOntologyContext(ontologyId.value)
  void fetchOntologyMeta()
  document.addEventListener('keydown', onWorkspaceKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onWorkspaceKeydown)
})

watch(isReadOnly, (readOnly) => {
  if (!readOnly) return
  showCreateClass.value = false
  showCreateProperty.value = false
  showCreateIndividual.value = false
  showAiPanel.value = false
})

function syncRefQuery(): void {
  const nextQuery =
    currentRef.value && currentRef.value !== workingBranch.value
      ? { ...route.query, ref: currentRef.value }
      : Object.fromEntries(Object.entries(route.query).filter(([key]) => key !== 'ref'))
  void router.replace({ query: nextQuery })
}

function handleSelectRef(payload: { ref: RefInfo; force: boolean }): void {
  const switched = selectRef(payload.ref.name, payload.ref.type, {
    force: payload.force
  })
  if (switched) syncRefQuery()
}

function handleReturnToBranch(): void {
  if (returnToBranch()) syncRefQuery()
}

function handleToggleAi(): void {
  if (isReadOnly.value) return
  showAiPanel.value = !showAiPanel.value
}

function handleCommit(): void {
  if (isReadOnly.value) return
  showCommitDialog.value = true
  logUiEvent(
    'ui.commit-dialog',
    {
      action: 'open',
      ontologyId: ontologyId.value,
      branch: currentRef.value
    },
    'debug'
  )
}

async function handleCommitted(result: {
  mode: 'commit' | 'proposal'
  branch: string
  commitId?: string
  mergeRequestIid?: number
}): Promise<void> {
  showCommitDialog.value = false
  draftState.discardChanges()
  if (result.mode === 'proposal') {
    selectRef(result.branch, 'branch', { force: true })
    syncRefQuery()
  }
  await loadRefs(ontologyId.value)
  logUiEvent(
    'ui.commit-dialog',
    {
      action: 'completed',
      ontologyId: ontologyId.value,
      branch: result.branch,
      mode: result.mode,
      commitId: result.commitId,
      mergeRequestIid: result.mergeRequestIid
    },
    'info'
  )
}

function handlePublish(): void {
  if (isReadOnly.value) return
  logUiEvent(
    'workspace.publish.open',
    { available: true, ontologyId: ontologyId.value, ref: currentRef.value },
    'debug'
  )
  void router.push({
    name: 'project-releases',
    params: { id: ontologyId.value },
    query: { publish: '1' }
  })
}

async function handleSave(): Promise<void> {
  if (isReadOnly.value || saving.value || !draftState.hasUnsavedChanges.value) return
  saving.value = true
  try {
    const success = await draftState.saveDraft()
    if (success) {
      console.debug(
        JSON.stringify({
          level: 'debug',
          msg: 'workspace.draft.save_success',
          ts: new Date().toISOString()
        })
      )
    } else {
      console.warn(
        JSON.stringify({
          level: 'warn',
          msg: 'workspace.draft.save_no_changes',
          ts: new Date().toISOString()
        })
      )
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'workspace.draft.save_failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    saving.value = false
  }
}

// ── Class tree ───────────────────────────────────────────────────────────────────────

const { result: classTreeResult, refetch: refetchClassTree } = useQuery(
  CLASS_TREE_QUERY,
  () => ({ ontologyId: ontologyId.value }),
  {
    fetchPolicy: 'cache-and-network'
  }
)

const classTree = computed(() => classTreeResult.value?.classTree || [])

watch(flatClasses, (classes) => {
  if (classes.length === 0) return
  const urlEntity = typeof route.query.entity === 'string' ? route.query.entity : null
  if (urlEntity && selectedClassId.value !== urlEntity) {
    selectedClassId.value = urlEntity
    selectedIndividualId.value = null
    navigationState.setSelectedEntityId(urlEntity)
  }
})

// ── Individuals by class ─────────────────────────────────────────────────────────────

const individualSearch = ref('')
const showIndividualSuggestions = ref(false)

const {
  result: individualsResult,
  refetch: refetchIndividuals,
  loading: individualsLoading,
  error: individualsQueryError
} = useQuery(
  LIST_INDIVIDUALS_QUERY,
  () => ({
    ontologyId: ontologyId.value,
    classId: selectedClassId.value || undefined,
    q: individualSearch.value.trim() || undefined,
    page: 0,
    perPage: 50
  }),
  {
    fetchPolicy: 'cache-and-network',
    enabled: computed(() => !!ontologyId.value)
  }
)

type IndividualGraphItem = {
  id: string
  label: string
  classId?: string
  classLabel?: string
  literalValues?: Array<{
    propertyId: string
    propertyLabel?: string
    value: string
  }>
  referenceValues?: Array<{
    propertyId?: string
    propertyLabel?: string
    targetId: string
    targetLabel?: string
  }>
}

const individuals = computed<IndividualGraphItem[]>(
  () => (individualsResult.value?.individuals?.items as IndividualGraphItem[] | undefined) || []
)

const selectedIndividualIds = ref<string[]>([])
const selectedIndividualDetail = ref<IndividualDetail | null>(null)

const selectedIndividualEntity = computed(() => {
  const detail = selectedIndividualDetail.value
  if (!detail) return null
  return {
    id: detail.id,
    label: detail.label,
    type: 'individual',
    description: detail.comment ?? undefined,
    properties: [
      ...(detail.literal_values ?? []).map((lv) => ({
        id: lv.value_id || `${lv.property_id}:${lv.value}`,
        name: lv.property_label || lv.property_id,
        type: lv.xsd_type || 'literal',
        value: lv.value,
        kind: 'literal' as const
      })),
      ...(detail.reference_values ?? []).map((rv) => ({
        id: rv.edge_id || `${rv.property_id}:${rv.target_id}`,
        name: rv.property_label || rv.property_id,
        type: 'reference',
        value: rv.target_label || rv.target_id,
        kind: 'reference' as const
      }))
    ]
  }
})

const inspectorEntity = computed(
  () => selectedIndividualEntity.value ?? selectedPropertyEntity.value ?? selectedClassEntity.value
)

async function loadOntologyProperties(): Promise<void> {
  try {
    const result = await listProperties(ontologyId.value, { perPage: 100 })
    ontologyProperties.value = result.items
  } catch (err) {
    ontologyProperties.value = []
    addApiError(err, t, 'workspace')
  }
}

function selectProperty(propertyId: string): void {
  selectedPropertyId.value = propertyId
  selectedIndividualId.value = null
  selectedIndividualDetail.value = null
  logUiEvent('workspace.entity.select', { type: 'property', id: propertyId }, 'debug')
}

async function onEntitySave(payload: { label: string; description: string }): Promise<void> {
  const entity = inspectorEntity.value
  if (!entity || isReadOnly.value) return
  const ref = currentRef.value || undefined
  try {
    if (entity.type === 'class') {
      const current = await getClass(ontologyId.value, entity.id, ref)
      await updateClass({
        ontologyId: ontologyId.value,
        classId: entity.id,
        label: payload.label,
        comment: payload.description || undefined,
        parents: current.parents,
        ref
      })
      draftState.trackChange('update:class', null, entity.id)
      refetchClassTree()
    } else if (entity.type === 'property') {
      const current = await getProperty(ontologyId.value, entity.id, ref)
      await updateProperty({
        ontologyId: ontologyId.value,
        propertyId: entity.id,
        label: payload.label,
        comment: payload.description || undefined,
        domains: current.domains,
        ranges: current.ranges,
        xsdType: current.xsdType ?? undefined,
        characteristics: current.characteristics,
        annotations: current.annotations,
        ref
      })
      draftState.trackChange('update:property', null, entity.id)
      await loadOntologyProperties()
      refetchClassTree()
    } else if (entity.type === 'individual') {
      await updateIndividual(
        ontologyId.value,
        entity.id,
        { label: payload.label, comment: payload.description || undefined },
        ref
      )
      draftState.trackChange('update:individual', null, entity.id)
      await refetchIndividuals()
      await openIndividual(entity.id)
    }
    logUiEvent('workspace.entity.save', { type: entity.type, id: entity.id }, 'info')
  } catch (err) {
    addApiError(err, t, 'workspace')
  }
}

async function onEntityDelete(): Promise<void> {
  const entity = inspectorEntity.value
  if (!entity || isReadOnly.value) return
  const ref = currentRef.value || undefined
  try {
    if (entity.type === 'class') {
      await deleteClass({ ontologyId: ontologyId.value, classId: entity.id, ref })
      selectedClassId.value = null
      draftState.trackChange('delete:class', entity.id, null)
      refetchClassTree()
    } else if (entity.type === 'property') {
      await deleteProperty({ ontologyId: ontologyId.value, propertyId: entity.id, ref })
      selectedPropertyId.value = null
      draftState.trackChange('delete:property', entity.id, null)
      await loadOntologyProperties()
      refetchClassTree()
    } else if (entity.type === 'individual') {
      await deleteIndividual(ontologyId.value, entity.id, ref)
      selectedIndividualId.value = null
      selectedIndividualDetail.value = null
      draftState.trackChange('delete:individual', entity.id, null)
      await refetchIndividuals()
    }
    logUiEvent('workspace.entity.delete', { type: entity.type, id: entity.id }, 'info')
  } catch (err) {
    addApiError(err, t, 'workspace')
  }
}

async function onIndividualValuesUpdate(payload: {
  addLiterals?: Array<{ propertyId: string; value: string }>
  addReferences?: Array<{ propertyId: string; targetId: string }>
  removeLiteralIds?: string[]
  removeReferenceIds?: string[]
}): Promise<void> {
  const entity = inspectorEntity.value
  if (!entity || entity.type !== 'individual' || isReadOnly.value) return
  try {
    await updateIndividual(
      ontologyId.value,
      entity.id,
      {
        addLiterals: payload.addLiterals,
        addReferences: payload.addReferences,
        removeLiteralIds: payload.removeLiteralIds,
        removeReferenceIds: payload.removeReferenceIds
      },
      currentRef.value || undefined
    )
    draftState.trackChange('update:individual-values', null, entity.id)
    await refetchIndividuals()
    await openIndividual(entity.id)
  } catch (err) {
    addApiError(err, t, 'workspace')
  }
}

function openAnnotationDialog(): void {
  if (!inspectorEntity.value || isReadOnly.value) return
  annotationTargetId.value = inspectorEntity.value.id
  showAnnotationDialog.value = true
}

async function onAnnotationSaved(): Promise<void> {
  showAnnotationDialog.value = false
  draftState.trackChange('create:annotation', null, annotationTargetId.value)
  if (selectedIndividualId.value) {
    await openIndividual(selectedIndividualId.value)
  } else {
    await loadOntologyProperties()
    refetchClassTree()
  }
}
const linkedIndividualError = ref<string | null>(null)
const linkedMissingId = ref<string | null>(null)
const showBulkEditDialog = ref(false)
const showBulkDeleteDialog = ref(false)
const showExportDialog = ref(false)
const bulkEditLabel = ref('')
const bulkEditComment = ref('')
const bulkDeleteCascade = ref(false)
const bulkDeleteConflicts = ref<BulkConflict[]>([])
const bulkBusy = ref(false)
const bulkMessage = ref<string | null>(null)
const bulkError = ref<string | null>(null)
const exportError = ref<string | null>(null)

const individualsError = computed(() => individualsQueryError.value?.message ?? null)

const exportIndividuals = computed(() =>
  individuals.value
    .filter((item) => selectedIndividualIds.value.includes(item.id))
    .map((item) => ({ id: item.id, label: item.label }))
)

const exportColumns = computed(() => {
  const columns = [
    { id: 'label', label: t('ontology_workspace.col_name') },
    { id: 'class_id', label: t('ontology_workspace.col_type') }
  ]
  const seen = new Set(columns.map((c) => c.id))
  for (const item of individuals.value) {
    if (!selectedIndividualIds.value.includes(item.id)) continue
    for (const lv of item.literalValues ?? []) {
      if (!seen.has(lv.propertyId)) {
        seen.add(lv.propertyId)
        columns.push({
          id: lv.propertyId,
          label: lv.propertyLabel || lv.propertyId
        })
      }
    }
    for (const rv of item.referenceValues ?? []) {
      if (rv.propertyId && !seen.has(rv.propertyId)) {
        seen.add(rv.propertyId)
        columns.push({
          id: rv.propertyId,
          label: rv.propertyLabel || rv.propertyId
        })
      }
    }
  }
  return columns
})

function onIndividualSearchBlur(): void {
  setTimeout(() => {
    showIndividualSuggestions.value = false
  }, 150)
}

function onSelectSuggestion(item: IndividualGraphItem): void {
  individualSearch.value = item.label
  showIndividualSuggestions.value = false
  void openIndividual(item.id)
}

function toggleIndividualSelection(individualId: string): void {
  const selected = selectedIndividualIds.value
  selectedIndividualIds.value = selected.includes(individualId)
    ? selected.filter((id) => id !== individualId)
    : [...selected, individualId]
}

async function openIndividual(individualId: string): Promise<void> {
  selectedIndividualId.value = individualId
  linkedIndividualError.value = null
  linkedMissingId.value = null
  try {
    selectedIndividualDetail.value = await getIndividual(
      ontologyId.value,
      individualId,
      currentRef.value || undefined
    )
  } catch (err) {
    selectedIndividualDetail.value = null
    linkedMissingId.value = individualId
    linkedIndividualError.value = err instanceof Error ? err.message : t('abox.reference_missing')
  }
}

function openBulkEdit(): void {
  bulkError.value = null
  bulkEditLabel.value = ''
  bulkEditComment.value = ''
  showBulkEditDialog.value = true
}

function openBulkDelete(): void {
  bulkError.value = null
  bulkDeleteConflicts.value = []
  bulkDeleteCascade.value = false
  showBulkDeleteDialog.value = true
}

async function submitBulkEdit(): Promise<void> {
  if (selectedIndividualIds.value.length === 0) return
  bulkBusy.value = true
  bulkError.value = null
  try {
    const changes: Record<string, unknown> = {}
    if (bulkEditLabel.value.trim()) changes.label = bulkEditLabel.value.trim()
    if (bulkEditComment.value.trim()) changes.comment = bulkEditComment.value.trim()
    const result = await bulkEditIndividuals(
      ontologyId.value,
      { individual_ids: [...selectedIndividualIds.value], changes },
      currentRef.value || undefined
    )
    bulkMessage.value = t('abox.bulk_edit_done', {
      count: String(result.updated?.length ?? 0),
      commit: result.commit_id ?? '—'
    })
    showBulkEditDialog.value = false
    selectedIndividualIds.value = []
    await refetchIndividuals()
  } catch (err) {
    bulkError.value = err instanceof Error ? err.message : String(err)
  } finally {
    bulkBusy.value = false
  }
}

async function submitBulkDelete(): Promise<void> {
  if (selectedIndividualIds.value.length === 0) return
  bulkBusy.value = true
  bulkError.value = null
  bulkDeleteConflicts.value = []
  try {
    const result = await bulkDeleteIndividuals(
      ontologyId.value,
      {
        individual_ids: [...selectedIndividualIds.value],
        cascade: bulkDeleteCascade.value
      },
      currentRef.value || undefined
    )
    if (result.status === 409) {
      bulkDeleteConflicts.value = result.data.conflicts ?? []
      return
    }
    bulkMessage.value = t('abox.bulk_delete_done', {
      count: String(result.data.deleted?.length ?? 0),
      commit: result.data.commit_id ?? '—'
    })
    showBulkDeleteDialog.value = false
    selectedIndividualIds.value = []
    await refetchIndividuals()
  } catch (err) {
    bulkError.value = err instanceof Error ? err.message : String(err)
  } finally {
    bulkBusy.value = false
  }
}

async function onExportIndividuals(payload: {
  individualIds: string[]
  columnIds: string[]
}): Promise<void> {
  bulkBusy.value = true
  exportError.value = null
  try {
    await exportIndividualsXlsx(ontologyId.value, {
      individual_ids: payload.individualIds,
      columns: payload.columnIds
    })
    showExportDialog.value = false
  } catch (err) {
    exportError.value = err instanceof Error ? err.message : String(err)
  } finally {
    bulkBusy.value = false
  }
}

// ── Selection handling ────────────────────────────────────────────────────────────────

function selectClass(classId: string) {
  selectedClassId.value = classId
  selectedPropertyId.value = null
  selectedIndividualId.value = null
  navigationState.setSelectedEntityId(classId)
  if (typeof route.query.entity !== 'string' || route.query.entity !== classId) {
    void router.replace({ query: { ...route.query, entity: classId } })
  }
}

watch(selectedClassId, () => {
  if (selectedClassId.value) {
    refetchIndividuals()
  }
})

watch(currentRef, () => {
  selectedPropertyId.value = null
  void loadOntologyProperties()
})
</script>

<style scoped>
.workspace-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.workspace-loading,
.workspace-error {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  font-family: var(--font-family-sans);
  color: var(--muted-foreground);
}

.workspace-main {
  flex: 1;
  min-height: 0;
  display: flex;
}

.card-side {
  background: var(--card);
}

.group-sidebar {
  width: 256px;
  border-right: 1px solid var(--border-subtle);
  padding: 14px;
}

.group-header {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin-bottom: var(--space-3);
  color: var(--text-secondary);
}

.splitter {
  width: 8px;
  background: var(--surface-sunken);
  border-left: 1px solid var(--border-subtle);
  border-right: 1px solid var(--border-subtle);
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
}

.workspace-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.workspace-breadcrumbs {
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--card);
}

.workspace-toolbar {
  height: 56px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--card);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
}

.toolbar-title {
  font-family: var(--font-family-sans);
  font-size: 14px;
  font-weight: 600;
}

.toolbar-branch-badge {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  background: var(--surface-raised);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  color: var(--primary-text);
  border: 1px solid var(--border-default);
}

.toolbar-dirty-badge {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  background: var(--status-warning-bg);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  color: var(--warning);
}

.toolbar-spacer { flex: 1; }

.toolbar-btn--active {
  background: var(--primary);
  color: var(--primary-foreground);
}

.toolbar-btn {
  min-height: var(--control-height-sm);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  padding: 0 var(--space-3);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.toolbar-btn:hover:not(:disabled) {
  background: var(--surface-hover);
}

.toolbar-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.toolbar-btn--primary {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--primary-foreground);
}

.workspace-view {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.workspace-row {
  flex: 1;
  display: flex;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.drawer-close-btn {
  display: none;
}

.workspace-drawer-scrim {
  display: none;
}

/* ── Navigation view switcher (Class Hierarchy / TBox / ABox) ────────── */
.nav-switcher {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--border-default);
  background: var(--card);
  width: 100%;
  min-width: 0;
}

.nav-switcher__tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.nav-switcher__btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.nav-switcher__btn:hover:not(.nav-switcher__btn--active) {
  color: var(--text-primary);
}

.nav-switcher__btn--active,
.nav-switcher__btn--active:hover {
  background: var(--primary);
  color: var(--primary-foreground);
}

.graph-panel__title {
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-medium, 500);
  color: var(--text-primary);
}

.class-panel {
  flex: 0 0 var(--workspace-tree-width);
  width: var(--workspace-tree-width);
  min-width: 0;
  border-right: 1px solid var(--border-subtle);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.panel-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.panel-input {
  flex: 1;
  min-height: var(--control-height-sm);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.panel-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.class-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.class-row {
  border-radius: var(--radius-sm);
  padding: var(--space-2) var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  background: none;
  border: 1px solid transparent;
  cursor: pointer;
  text-align: left;
  width: 100%;
  transition: background-color var(--transition-fast);
}

.class-row:hover {
  background-color: var(--surface-hover);
}

.class-row:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.class-row--active {
  background: var(--primary-muted);
  border-color: var(--primary-border);
  color: var(--primary-text);
  font-weight: var(--font-weight-medium);
}

.graph-panel {
  flex: 1 1 auto;
  min-width: var(--workspace-graph-min-width);
  border-right: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}

.graph-panel--hierarchy {
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
}

.detail-panel {
  position: static;
  width: min(420px, 100%);
  max-width: 420px;
  padding: var(--space-3) var(--space-4);
  background: var(--card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}

.detail-panel__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.detail-panel__title {
  font-weight: 600;
  font-size: 14px;
}

.detail-panel__comment {
  font-size: 13px;
  color: var(--muted-foreground);
  line-height: 1.4;
}

.graph-head,
.graph-row {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  font-family: var(--font-family-sans);
}

.graph-head {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  border-bottom: 1px solid var(--border-default);
}

.graph-row {
  font-size: var(--font-size-sm);
  border-bottom: 1px solid var(--border-default);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.graph-row:hover {
  background: var(--surface-hover);
}

.graph-row:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.graph-row--active {
  background: var(--primary-muted);
  border-color: var(--primary-border);
}

.graph-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 16px;
  text-align: center;
  font-size: 12px;
}

.graph-panel__toolbar {
  display: flex;
  gap: 4px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-default);
}

.graph-panel__toggle {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  cursor: pointer;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.graph-panel__toggle:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.graph-panel__toggle--active {
  background: var(--primary);
  color: var(--primary-foreground);
  border-color: var(--primary);
}

.col-ind { width: 220px; }
.col-prop { width: 240px; }
.col-val { flex: 1; }

.property-panel {
  flex: 0 0 var(--workspace-inspector-width);
  width: var(--workspace-inspector-width);
  min-width: 0;
  border-left: 1px solid var(--border-subtle);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-x: hidden;
  overflow-y: auto;
}

.panel-title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.indiv-head,
.indiv-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-family: var(--font-family-sans);
}

.indiv-head {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.indiv-row {
  min-height: 36px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.indiv-row input[type="checkbox"] {
  width: var(--target-min-size);
  height: var(--target-min-size);
  min-width: var(--target-min-size);
  cursor: pointer;
}

.indiv-row:hover {
  background: var(--surface-hover);
}

.i-name { width: 170px; }
.i-type { width: 100px; }

.i-type--active { color: var(--primary); font-weight: 600; }

.muted { color: var(--muted-foreground); }

/* ── AI Import Panel ────────────────────────────────────────────────────── */

.workspace-ai-panel {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-6, 24px);
  display: flex;
  flex-direction: column;
  gap: var(--space-4, 16px);
}

.ai-panel__header {
  display: flex;
  flex-direction: column;
  gap: var(--space-1, 4px);
}

.ai-panel__title {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
  color: var(--text-primary);
  margin: 0;
}

.ai-panel__desc {
  font-size: var(--font-size-sm, 13px);
  color: var(--text-muted);
  margin: 0;
}

.ai-panel__mode-toggle {
  display: flex;
  gap: var(--space-2, 8px);
}

.ai-panel__mode-btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.ai-panel__mode-btn:hover {
  border-color: var(--primary-border);
  color: var(--text-primary);
}

.ai-panel__mode-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ai-panel__mode-btn--active {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.ai-panel__apply {
  display: flex;
  justify-content: flex-start;
}

/* ── Toolbar Create Dropdown ────────────────────────── */

.toolbar-create-group {
  position: relative;
  display: inline-flex;
}

.toolbar-create-btn {
  display: flex;
  align-items: center;
  gap: 4px;
}

.toolbar-create-group:hover .toolbar-create-dropdown {
  display: flex;
}

.toolbar-create-dropdown {
  display: none;
  position: absolute;
  top: 100%;
  left: 0;
  flex-direction: column;
  background: var(--surface-secondary);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 4px;
  z-index: 100;
  min-width: 140px;
  margin-top: 2px;
}

.toolbar-create-dropdown button {
  padding: 6px 12px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  border-radius: 4px;
}

.toolbar-create-dropdown button:hover {
  background: var(--surface-tertiary);
}

/* ── Tab bar ─────────────────────────────────────────── */

.ai-panel__tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: 1px solid var(--border-default);
  margin-bottom: var(--space-3);
}

.ai-panel__tab {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition:
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.ai-panel__tab:hover {
  color: var(--text-primary);
}

.ai-panel__tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.ai-panel__tab--active {
  color: var(--primary-text);
  border-bottom-color: var(--primary);
}

/* ── NL Prompt (NL→OWL tab) ─────────────────────────── */

.nl-prompt {
  display: flex;
  flex-direction: column;
  gap: var(--space-2, 8px);
}

.nl-prompt__label {
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-medium, 500);
  color: var(--text-primary);
}

.nl-prompt__textarea {
  width: 100%;
  min-height: 100px;
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  resize: vertical;
  line-height: var(--line-height-normal);
}

.nl-prompt__textarea:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.nl-prompt__textarea:disabled {
  opacity: 0.5;
}

.nl-prompt__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.nl-prompt__hint {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
}

.nl-prompt__generate-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--primary-border);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.nl-prompt__generate-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.nl-prompt__generate-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ── Generation Error ───────────────────────────────── */

.nl-error {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
}

.nl-error__icon {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  background: var(--status-error-bg);
  border: 1px solid var(--border-error);
  color: var(--destructive-text);
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-xs);
  flex-shrink: 0;
}

.nl-error__retry {
  margin-left: auto;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.nl-error__retry:hover {
  background: var(--surface-hover);
}

.nl-error__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

/* ── Refinement section ─────────────────────────────── */

.nl-refinement {
  display: flex;
  flex-direction: column;
  gap: var(--space-2, 6px);
  padding: var(--space-3, 12px);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md, 8px);
  background: var(--surface-secondary);
}

.nl-refinement__label {
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-medium, 500);
  color: var(--text-primary);
}

.nl-refinement__row {
  display: flex;
  gap: var(--space-2, 8px);
}

.nl-refinement__input {
  flex: 1;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
}

.nl-refinement__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.nl-refinement__input:disabled {
  opacity: 0.5;
}

.nl-refinement__btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--primary-border);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color var(--transition-fast);
}

.nl-refinement__btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.nl-refinement__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.nl-refinement__round {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
}

.nl-refinement__limit {
  font-size: var(--font-size-xs, 12px);
  color: var(--color-danger);
  margin-top: 4px;
}

.btn-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.panel-search {
  flex: 1;
  min-width: 0;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.panel-search:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.panel-state {
  margin: 4px 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.panel-state--error {
  color: var(--status-error);
}

.abox-suggestions {
  position: relative;
  z-index: 5;
  margin: 0;
  padding: var(--space-1);
  list-style: none;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  box-shadow: var(--shadow-sm);
  max-height: 200px;
  overflow: auto;
}

.abox-suggestions__item {
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.abox-suggestions__item:hover,
.abox-suggestions__item:focus-visible {
  background: var(--surface-secondary);
}

.indiv-row--selected {
  background: var(--surface-secondary);
}

.indiv-row__open {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.indiv-row__open:hover,
.indiv-row__open:focus-visible {
  color: var(--primary);
  text-decoration: underline;
}

.abox-detail {
  margin-top: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.abox-detail__header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--font-size-sm);
}

.abox-detail__values,
.abox-detail__links {
  margin: 0;
  padding-left: 16px;
  font-size: var(--font-size-xs);
}

.abox-detail__links li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.bulk-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bulk-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.bulk-dialog__field input {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
}

.bulk-dialog__field input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.bulk-dialog__field input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.bulk-dialog__check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-sm);
}

.bulk-dialog__conflicts {
  margin: 0;
  padding-left: 16px;
  color: var(--status-error);
  font-size: var(--font-size-xs);
}

@media (max-width: 900px) {
  .class-panel { display: none; }
  .workspace-toolbar { height: auto; padding: 10px 12px; flex-wrap: wrap; }
}

/* ── Lattice workspace layout overrides ─────────────────────────────── */
.workspace-main { min-width: 0; }
.group-sidebar {
  width: var(--sidebar-width);
  padding: var(--space-3);
  background: var(--card);
}
.group-header {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}
.splitter {
  background: var(--surface-sunken);
  border-left: 1px solid var(--border-subtle);
  border-right: 1px solid var(--border-subtle);
  color: var(--text-muted);
}
.workspace-readonly-banner {
  padding: var(--space-2) var(--space-4);
  background: var(--status-warning-bg);
  color: var(--status-warning);
  border-bottom: 1px solid color-mix(in srgb, var(--status-warning) 35%, transparent);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}
.nav-switcher__spacer { flex: 1; }
.nav-switcher__drawer-btn { display: none; }
.class-panel { width: var(--workspace-tree-width); }
.property-panel { width: var(--workspace-inspector-width); }
.workspace-row { min-width: 0; }

@media (max-width: 1280px) {
  .workspace-row > .splitter { display: none; }
  .workspace-drawer-scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    background: var(--overlay-scrim);
  }
  .drawer-close-btn {
    display: inline-flex;
    align-items: center;
    align-self: flex-end;
    min-height: var(--target-min-size);
    padding: 0 var(--space-2);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-sm);
    background: var(--card);
    color: var(--text-primary);
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    cursor: pointer;
  }
  .nav-switcher__drawer-btn {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    padding: 0 var(--space-2);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--card);
    color: var(--text-primary);
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
  }
  .class-panel,
  .property-panel {
    display: none;
    position: fixed;
    top: var(--header-height);
    bottom: 0;
    z-index: var(--z-modal);
    width: min(var(--workspace-drawer-width), 88vw);
    box-shadow: var(--shadow-xl);
    background: var(--card);
    padding: var(--space-3);
  }
  .class-panel { left: 0; border-right: 1px solid var(--border); }
  .property-panel {
    right: 0;
    width: min(var(--workspace-drawer-width), 88vw);
    border-left: 1px solid var(--border-subtle);
  }
  .class-panel--drawer-open,
  .property-panel--drawer-open { display: flex; flex-direction: column; }
}
</style>
