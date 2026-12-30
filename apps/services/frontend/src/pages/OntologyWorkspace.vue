<!-- @ctx: Ontology workspace page — wired to real backend via Apollo GraphQL queries -->
<template>
  <div
    :class="['workspace-page', { 'workspace-page--fullscreen': isFullscreen }]"
    role="main"
    :aria-label="t('ontology_workspace.page_label')"
  >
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
              <Breadcrumbs :items="projectBreadcrumbs" />
            </div>
            <OntologyToolbar
              ref="toolbarRef"
              :refs="switcherRefs"
              :current-ref="currentRef"
              :ref-type="refType"
              :working-branch="workingBranch"
              :dirty="dirty"
              :is-read-only="isReadOnly"
              :ai-open="showAiPanel"
              :refs-loading="refsLoading"
              :refs-error="refsError"
              @select-ref="handleSelectRef"
              @return-to-branch="handleReturnToBranch"
              @commit="handleCommit"
              @toggle-ai="handleToggleAi"
            />

            <div v-if="isReadOnly" class="workspace-readonly-banner" role="status">
              {{ t('revision_context.readonly_banner', { ref: currentRef || workingBranch || '' }) }}
            </div>

            <!-- AI Import Panel (toggleable) -->
            <div v-if="showAiPanel" id="workspace-ai-panel" class="workspace-ai-panel">
              <div class="ai-panel__header">
                <div class="ai-panel__header-row">
                  <div>
                    <h3 class="ai-panel__title">{{ t('ontology_workspace.ai_import_title') }}</h3>
                    <p class="ai-panel__desc">{{ t('ontology_workspace.ai_import_desc') }}</p>
                  </div>
                  <IconButton
                    data-testid="workspace-ai-close"
                    :label="t('ontology_workspace.ai_close')"
                    :title="t('ontology_workspace.ai_close')"
                    :data-tooltip="t('editor_tooltips.ai_close')"
                    @click="closeAiPanel"
                  >
                    <X :size="16" aria-hidden="true" />
                  </IconButton>
                </div>
              </div>

              <!-- Tab bar: Document Import / NL→OWL -->
              <Tab
                class="ai-panel__tabs"
                :model-value="aiTab"
                :tabs="aiTabItems"
                :label="t('ontology_workspace.ai_import_title')"
                @update:model-value="onAiTabChange"
              />

              <!-- ── Document Import Tab ── -->
              <template v-if="aiTab === 'document'">
                <!-- Upload mode toggle (above uploader) -->
                <div class="ai-panel__mode-toggle">
                  <SegmentedControl
                    :model-value="uploadMode"
                    :options="uploadModeOptions"
                    :label="t('ontology_workspace.ai_mode_label')"
                    @update:model-value="uploadMode = $event as 'single' | 'batch'"
                  />
                </div>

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
                      class="nl-prompt__textarea ui-textarea"
                      data-testid="nl-to-owl-input"
                      :placeholder="t('ontology_workspace.nl_placeholder')"
                      :data-tooltip="t('editor_tooltips.nl_prompt')"
                      :disabled="isGenerating"
                      rows="4"
                    ></textarea>
                    <div class="nl-prompt__actions">
                      <span class="nl-prompt__hint">{{ t('ontology_workspace.nl_hint') }}</span>
                      <PrimaryButton
                        data-testid="nl-to-owl-generate"
                        :loading="isGenerating"
                        :disabled="!nlPrompt.trim() || isGenerating"
                        :data-tooltip="t('editor_tooltips.nl_generate')"
                        @click="handleGenerateFromText"
                      >
                        {{ isGenerating ? t('ontology_workspace.generating') : t('ontology_workspace.generate') }}
                      </PrimaryButton>
                    </div>
                  </div>
                </div>

                <!-- Generation error -->
                <div v-if="generationError" class="ai-panel__section">
                  <div class="nl-error">
                    <span class="nl-error__icon">!</span>
                    <span>{{ generationError }}</span>
                    <GhostButton size="sm" class="nl-error__retry" :data-tooltip="t('editor_tooltips.retry_generation')" @click="handleGenerateFromText">{{ t('common.retry') }}</GhostButton>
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
                        class="nl-refinement__input ui-input"
                        data-testid="refinement-input"
                        type="text"
                        :placeholder="t('ontology_workspace.refine_placeholder')"
                        :data-tooltip="t('editor_tooltips.refinement_input')"
                        :disabled="isRefining"
                      />
                      <PrimaryButton
                        data-testid="refinement-submit"
                        :loading="isRefining"
                        :disabled="!refinementFeedback.trim() || isRefining || refinementLimitReached"
                        :data-tooltip="t('editor_tooltips.refinement_submit')"
                        @click="handleRefine"
                      >
                        {{ isRefining ? t('ontology_workspace.refining') : t('ontology_workspace.refine') }}
                      </PrimaryButton>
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
              <div class="workspace-center-bar">
                <SegmentedControl
                  data-testid="workspace-center-view-toggle"
                  :model-value="centerMode"
                  :options="centerViewOptions"
                  :label="t('ontology_workspace.center_view_label')"
                  @update:model-value="onCenterModeChange"
                />

                <template v-if="centerMode === 'graph'">
                  <SegmentedControl
                    data-testid="graph-kind-toggle"
                    :model-value="graphKind"
                    :options="graphKindOptions"
                    :label="t('graph.kind_label')"
                    @update:model-value="onGraphKindChange"
                  />
                  <SegmentedControl
                    data-testid="graph-view-toggle"
                    :model-value="graphViewMode"
                    :options="graphViewModeOptions"
                    :label="t('graph.view_mode_label')"
                    @update:model-value="onGraphViewModeChange"
                  />
                  <Select
                    class="workspace-center-bar__depth"
                    :model-value="String(graphNeighborhoodDepth)"
                    data-testid="graph-neighborhood-depth"
                    hide-label
                    :label="t('graph.neighborhood_depth')"
                    :data-tooltip="t('editor_tooltips.graph_depth')"
                    :options="neighborhoodDepthOptions"
                    @update:model-value="onGraphNeighborhoodDepthChange"
                  />
                </template>

                <span class="workspace-center-bar__spacer"></span>
                <IconButton
                  ref="fullscreenToggleRef"
                  size="sm"
                  data-testid="workspace-fullscreen-toggle"
                  :pressed="isFullscreen"
                  :label="isFullscreen ? t('ontology_workspace.exit_fullscreen') : t('ontology_workspace.enter_fullscreen')"
                  :title="isFullscreen ? t('ontology_workspace.exit_fullscreen') : t('ontology_workspace.enter_fullscreen')"
                  :data-tooltip="isFullscreen ? t('editor_tooltips.fullscreen_exit') : t('editor_tooltips.fullscreen_enter')"
                  @click="toggleFullscreen()"
                >
                  <Minimize2 v-if="isFullscreen" :size="16" aria-hidden="true" />
                  <Maximize2 v-else :size="16" aria-hidden="true" />
                </IconButton>
                <GhostButton
                  ref="treeToggleRef"
                  size="sm"
                  class="workspace-drawer-btn"
                  data-testid="workspace-tree-drawer-toggle"
                  aria-controls="workspace-class-drawer"
                  :aria-expanded="leftDrawerOpen"
                  :aria-label="t('ontology_workspace.class_tree_panel')"
                  :data-tooltip="t('editor_tooltips.tree_drawer')"
                  @click="togglePanel('tree')"
                >
                  {{ t('ontology_workspace.class_tree_panel') }}
                </GhostButton>
                <GhostButton
                  ref="inspectorToggleRef"
                  size="sm"
                  class="workspace-drawer-btn"
                  data-testid="workspace-inspector-drawer-toggle"
                  aria-controls="workspace-inspector-drawer"
                  :aria-expanded="rightDrawerOpen"
                  :aria-label="t('ontology_workspace.inspector_panel')"
                  :data-tooltip="t('editor_tooltips.inspector_drawer')"
                  @click="togglePanel('inspector')"
                >
                  {{ t('ontology_workspace.inspector_panel') }}
                </GhostButton>
              </div>

              <div class="workspace-row">
                <div
                  v-if="leftDrawerOpen || rightDrawerOpen"
                  class="workspace-drawer-scrim"
                  data-testid="workspace-drawer-scrim"
                  aria-hidden="true"
                  @click="closeDrawers()"
                />

                <!-- Left: class tree is visible across all center modes -->
                <aside
                  id="workspace-class-drawer"
                  :class="['class-panel', 'card-side', { 'class-panel--drawer-open': leftDrawerOpen }]"
                  :style="{ '--workspace-tree-width': `${treeWidth}px` }"
                >
                  <GhostButton
                    size="sm"
                    class="drawer-close-btn"
                    :aria-label="t('common.close')"
                    :data-tooltip="t('editor_tooltips.drawer_close')"
                    @click="closeDrawers('tree')"
                  >
                    {{ t('common.close') }}
                  </GhostButton>
                  <ClassTree
                    :nodes="classTreeNodes"
                    :selected-id="selectedClassId || undefined"
                    :ontology-id="ontologyId"
                    :readonly="isReadOnly"
                    :move-status="classMoveStatus"
                    @select="onClassTreeSelect"
                    @move-class="onClassTreeMove"
                    @create-class="openCreateClass"
                  />
                </aside>

                <WorkspaceResizeHandle
                  :model-value="treeWidth"
                  :min="200"
                  :max="treeMax"
                  :label="t('ontology_workspace.resize_tree')"
                  :data-tooltip="t('editor_tooltips.resize_tree')"
                  data-testid="workspace-resize-tree"
                  @update:model-value="treeWidth = $event"
                  @resize="onPanelResize('tree', $event)"
                  @reset="resetPanelWidths('tree')"
                />

                <!-- Center: Objects list or graph visualization -->
                <section
                  :class="[
                    'graph-panel',
                    'workspace-center',
                    'card-side',
                    centerMode === 'objects' ? 'workspace-center--objects' : 'workspace-center--graph'
                  ]"
                >
                  <template v-if="centerMode === 'objects'">
                    <div class="workspace-objects__tabs">
                      <SegmentedControl
                        data-testid="objects-subtabs"
                        :model-value="objectsSubTab"
                        :options="objectsSubTabOptions"
                        :label="t('ontology_workspace.objects_subtabs_label')"
                        @update:model-value="onObjectsSubTabChange"
                      />
                    </div>

                    <template v-if="objectsSubTab === 'objects'">
                    <AboxObjectsToolbar
                      :ontology-id="ontologyId"
                      :classes="flatClasses"
                      :selected-class-id="selectedClassId"
                      :search="individualSearch"
                      :page="listPage"
                      :page-size="listPageSize"
                      :total="filteredAndSortedIndividuals.length"
                      :sort="listSort"
                      :columns="aboxColumns"
                      :readonly="isReadOnly"
                      @create="openCreateIndividual"
                      @update:selected-class-id="onObjectsClassChange"
                      @update:search="onObjectsSearchChange"
                      @update:columns="aboxColumns = $event"
                      @update:sort="onObjectsSortChange"
                      @update:page-size="onObjectsPageSizeChange"
                      @update:page="listPage = $event"
                      @clear-filter="clearObjectsFilter"
                    />

                    <ul
                      v-if="individualSearch.trim() && individuals.length > 0"
                      class="abox-suggestions"
                      role="listbox"
                      data-testid="abox-autocomplete"
                    >
                      <li v-for="item in individuals" :key="`sugg-${item.id}`" role="option">
                        <GhostButton
                          size="sm"
                          class="abox-suggestions__item"
                          @mousedown.prevent="onSelectSuggestion(item)"
                        >
                          {{ item.label }}
                        </GhostButton>
                      </li>
                    </ul>

                    <AboxBulkToolbar
                      v-if="selectedIndividualIds.length > 0"
                      :selected-count="selectedIndividualIds.length"
                      :total-count="filteredAndSortedIndividuals.length"
                      :busy="bulkBusy"
                      @edit="openBulkEdit"
                      @delete="openBulkDelete"
                      @export="showExportDialog = true"
                      @clear="selectedIndividualIds = []"
                    />

                    <div class="workspace-objects__body">
                      <p v-if="individualsLoading" class="panel-state" role="status">
                        {{ t('ontology_workspace.loading') }}
                      </p>
                      <p v-else-if="individualsError" class="panel-state panel-state--error" role="alert">
                        {{ individualsError }}
                      </p>
                      <div
                        v-else-if="filteredAndSortedIndividuals.length === 0"
                        class="workspace-objects__empty"
                        data-testid="abox-empty"
                      >
                        <p class="panel-state">
                          {{
                            selectedClassId
                              ? t('ontology_workspace.no_individuals_class', {
                                  class: selectedClassLabel
                                })
                              : t('ontology_workspace.no_individuals')
                          }}
                        </p>
                        <GhostButton
                          v-if="selectedClassId"
                          size="sm"
                          data-testid="show-all-individuals"
                          :data-tooltip="t('editor_tooltips.show_all_individuals')"
                          @click="clearObjectsFilter"
                        >
                          {{ t('ontology_workspace.show_all_individuals') }}
                        </GhostButton>
                      </div>
                      <template v-else>
                        <div class="indiv-head" :style="{ gridTemplateColumns: aboxGridTemplate }">
                          <span class="i-check" aria-hidden="true"></span>
                          <span v-if="aboxColumns.includes('name')" class="i-name">
                            {{ t('ontology_workspace.col_name') }}
                          </span>
                          <span v-if="aboxColumns.includes('type')" class="i-type">
                            {{ t('ontology_workspace.col_type') }}
                          </span>
                          <span v-if="aboxColumns.includes('id')" class="i-type">
                            {{ t('ontology_workspace.abox_column_id') }}
                          </span>
                        </div>
                        <div
                          v-for="item in pagedIndividuals"
                          :key="item.id"
                          class="indiv-row"
                          :class="{ 'indiv-row--selected': selectedIndividualIds.includes(item.id) }"
                          :style="{ gridTemplateColumns: aboxGridTemplate }"
                          @click="toggleIndividualSelection(item.id)"
                        >
                          <Checkbox
                            :model-value="selectedIndividualIds.includes(item.id)"
                            :label="item.label ?? item.id"
                            :testid="'abox-row-checkbox'"
                            :tooltip="t('editor_tooltips.row_checkbox')"
                            @click.stop
                            @update:model-value="toggleIndividualSelection(item.id)"
                          />
                          <span v-if="aboxColumns.includes('name')" class="i-name">
                            <GhostButton
                              size="sm"
                              class="indiv-row__open"
                              data-testid="abox-row-open"
                              :data-tooltip="t('editor_tooltips.row_open')"
                              @click.stop="openIndividual(item.id)"
                            >
                              {{ item.label }}
                            </GhostButton>
                          </span>
                          <span v-if="aboxColumns.includes('type')" class="i-type i-type--active">
                            {{ item.classLabel }}
                          </span>
                          <span v-if="aboxColumns.includes('id')" class="i-type">{{ item.id }}</span>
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
                          <li
                            v-for="ref in selectedIndividualDetail.reference_values"
                            :key="`${ref.property_id}-${ref.target_id}`"
                          >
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
                      <p
                        v-if="linkedIndividualError"
                        class="panel-state panel-state--error"
                        role="alert"
                        data-testid="abox-linked-error"
                      >
                        {{ linkedIndividualError }}
                      </p>
                    </div>
                    </template>

                    <div
                      v-else-if="objectsSubTab === 'literals'"
                      class="workspace-objects__body"
                      data-testid="objects-literals-list"
                    >
                      <p v-if="!selectedClassId" class="panel-state">
                        {{ t('ontology_workspace.objects_select_class_hint') }}
                      </p>
                      <p v-else-if="applicableLiteralProperties.length === 0" class="panel-state">
                        {{ t('ontology_workspace.objects_literals_empty') }}
                      </p>
                      <ul v-else class="property-summary-list">
                        <li
                          v-for="prop in applicableLiteralProperties"
                          :key="prop.id"
                          class="property-summary-row"
                        >
                          <GhostButton
                            size="sm"
                            class="property-summary-row__name"
                            :data-tooltip="t('editor_tooltips.property_summary_open', { name: prop.label || prop.id })"
                            @click="selectProperty(prop.id)"
                          >
                            {{ prop.label || prop.id }}
                          </GhostButton>
                          <span class="property-summary-row__meta">
                            {{ prop.xsdType ? `xsd:${prop.xsdType}` : prop.id }}
                          </span>
                          <span class="property-summary-row__meta">
                            {{ prop.domains.join(', ') || '—' }}
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div
                      v-else
                      class="workspace-objects__body"
                      data-testid="objects-references-list"
                    >
                      <p v-if="!selectedClassId" class="panel-state">
                        {{ t('ontology_workspace.objects_select_class_hint') }}
                      </p>
                      <p v-else-if="applicableReferenceProperties.length === 0" class="panel-state">
                        {{ t('ontology_workspace.objects_references_empty') }}
                      </p>
                      <ul v-else class="property-summary-list">
                        <li
                          v-for="prop in applicableReferenceProperties"
                          :key="prop.id"
                          class="property-summary-row"
                        >
                          <GhostButton
                            size="sm"
                            class="property-summary-row__name"
                            :data-tooltip="t('editor_tooltips.property_summary_open', { name: prop.label || prop.id })"
                            @click="selectProperty(prop.id)"
                          >
                            {{ prop.label || prop.id }}
                          </GhostButton>
                          <span class="property-summary-row__meta">
                            {{ (prop.ranges ?? []).join(', ') || '—' }}
                          </span>
                          <span class="property-summary-row__meta">
                            {{ prop.domains.join(', ') || '—' }}
                          </span>
                        </li>
                      </ul>
                    </div>
                  </template>

                  <template v-else>
                    <GraphVisualization
                      :nodes="centerGraphNodes"
                      :edges="centerGraphEdges"
                      :selected-node-id="selectedGraphNodeId"
                      :graph-kind="graphKind"
                      :neighborhood-depth="graphNeighborhoodDepth"
                      :view-mode="graphViewMode"
                      :external-controls="true"
                      @node-click="onGraphNodeClick"
                      @update:graph-kind="onGraphKindChange"
                      @update:neighborhood-depth="onGraphNeighborhoodDepthChange"
                      @update:view-mode="onGraphViewModeChange"
                    />
                  </template>
                </section>

                <WorkspaceResizeHandle
                  :model-value="inspectorWidth"
                  :min="260"
                  :max="inspectorMax"
                  :label="t('ontology_workspace.resize_inspector')"
                  :data-tooltip="t('editor_tooltips.resize_inspector')"
                  :invert="true"
                  data-testid="workspace-resize-inspector"
                  @update:model-value="inspectorWidth = $event"
                  @resize="onPanelResize('inspector', $event)"
                  @reset="resetPanelWidths('inspector')"
                />

                <!-- Right: entity card only -->
                <aside
                  id="workspace-inspector-drawer"
                  :class="[
                    'property-panel',
                    'card-side',
                    'panel-right',
                    { 'property-panel--drawer-open': rightDrawerOpen }
                  ]"
                  :style="{ '--workspace-inspector-width': `${inspectorWidth}px` }"
                  data-testid="workspace-inspector"
                >
                  <GhostButton
                    size="sm"
                    class="drawer-close-btn"
                    :aria-label="t('common.close')"
                    :data-tooltip="t('editor_tooltips.drawer_close')"
                    @click="closeDrawers('inspector')"
                  >
                    {{ t('common.close') }}
                  </GhostButton>
                  <div v-if="inspectorStack.length > 0" class="property-panel__back">
                    <GhostButton
                      size="sm"
                      data-testid="workspace-inspector-back"
                      :data-tooltip="t('editor_tooltips.inspector_back')"
                      @click="inspectorBack"
                    >
                      <ArrowLeft :size="14" aria-hidden="true" />
                      {{ t('common.back') }}
                    </GhostButton>
                  </div>
                  <PropertyPanel
                    :entity="inspectorEntity"
                    :readonly="isReadOnly"
                    :ontology-id="ontologyId"
                    :current-ref="currentRef"
                    @save="onEntitySave"
                    @delete="onEntityDelete"
                    @annotate="openAnnotationDialog"
                    @select-property="selectProperty"
                    @create-property="openCreateProperty"
                    @update-values="onIndividualValuesUpdate"
                  />
                  <ExpandableSection
                    v-if="selectedClassId"
                    class="workspace-ai-suggestions"
                    :title="t('ontology_workspace.ai_import_title')"
                    :tooltip="t('editor_tooltips.ai_suggestions_toggle')"
                    :open="aiSuggestionsOpen"
                    @toggle="aiSuggestionsOpen = !aiSuggestionsOpen"
                  >
                    <AiSuggestionPanel
                      :ontology-id="ontologyId"
                      :class-id="selectedClassId"
                      @suggestion-accepted="onAiSuggestionAccepted"
                    />
                  </ExpandableSection>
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
        :initial-parent-id="selectedClassId"
        @close="showCreateClass = false"
        @created="onClassCreated"
      />
      <CreatePropertyDialog
        :open="showCreateProperty"
        :ontology-id="ontologyId"
        :initial-domain="selectedClassId"
        @close="showCreateProperty = false"
        @created="onPropertyCreated"
      />
      <CreateIndividualDialog
        :open="showCreateIndividual"
        :ontology-id="ontologyId"
        :initial-class-id="selectedClassId"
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
            <input v-model="bulkEditLabel" class="ui-input" type="text" data-testid="abox-bulk-edit-label" :data-tooltip="t('editor_tooltips.bulk_edit_label')" />
          </label>
          <label class="bulk-dialog__field">
            <span>{{ t('ontology_workspace.col_type') }}</span>
            <input v-model="bulkEditComment" class="ui-input" type="text" data-testid="abox-bulk-edit-comment" :data-tooltip="t('editor_tooltips.bulk_edit_comment')" />
          </label>
          <p v-if="bulkError" class="panel-state panel-state--error" role="alert">{{ bulkError }}</p>
        </div>
        <template #footer>
          <GhostButton :data-tooltip="t('editor_tooltips.dialog_cancel')" @click="showBulkEditDialog = false">{{ t('common.cancel') }}</GhostButton>
          <PrimaryButton :loading="bulkBusy" data-testid="abox-bulk-edit-submit" :data-tooltip="t('editor_tooltips.bulk_edit_submit')" @click="submitBulkEdit">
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
            <input v-model="bulkDeleteCascade" type="checkbox" data-testid="abox-bulk-delete-cascade" :data-tooltip="t('editor_tooltips.bulk_delete_cascade')" />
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
          <GhostButton :data-tooltip="t('editor_tooltips.dialog_cancel')" @click="showBulkDeleteDialog = false">{{ t('common.cancel') }}</GhostButton>
          <PrimaryButton :loading="bulkBusy" data-testid="abox-bulk-delete-submit" :data-tooltip="t('editor_tooltips.bulk_delete_submit')" @click="submitBulkDelete">
            {{ t('abox.bulk_delete') }}
          </PrimaryButton>
        </template>
      </Dialog>
      <EditorTooltipLayer />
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
import SegmentedControl from '@/components/layout/SegmentedControl.vue'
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
import AboxObjectsToolbar from '@/components/organisms/AboxObjectsToolbar.vue'
import ClassTree from '@/components/organisms/ClassTree.vue'
import CommitChangesDialog from '@/components/organisms/CommitChangesDialog.vue'
import GraphVisualization from '@/components/organisms/GraphVisualization.vue'
import IndividualExportDialog from '@/components/organisms/IndividualExportDialog.vue'
import IndividualReferenceLink from '@/components/organisms/IndividualReferenceLink.vue'
import OntologyToolbar from '@/components/organisms/OntologyToolbar.vue'
import PropertyPanel from '@/components/organisms/PropertyPanel.vue'
import Breadcrumbs from '@/components/ui-kit/Breadcrumbs.vue'
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import ExpandableSection from '@/components/ui-kit/ExpandableSection.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import EditorTooltipLayer from '@/components/workspace/EditorTooltipLayer.vue'
import WorkspaceResizeHandle from '@/components/workspace/WorkspaceResizeHandle.vue'
import { useDraftState } from '@/composables/useDraftState'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { useNavigationState } from '@/composables/useNavigationState'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
import { useVersionContext } from '@/composables/useVersionContext'
import type { AboxColumnId, AboxSortState } from '@/types/abox'
import type { GraphEdge, GraphKind, GraphNode, GraphViewMode } from '@/types/graph'
import { supportsWebGL } from '@/utils/graphEnvironment'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { ArrowLeft, FileText, Maximize2, MessageSquare, Minimize2, X } from '@lucide/vue'
import { useQuery } from '@vue/apollo-composable'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { generateFromText, refineSequence } from '../api/ai'
import type { AiGenerationResult } from '../api/ai'
import type { RefInfo } from '../api/versioning'
import { CLASS_GRAPH_QUERY, CLASS_TREE_QUERY, LIST_INDIVIDUALS_QUERY } from '../apollo/queries'
import type { AiSuggestion, ExtractionPreview, SequenceStep } from '../types/extraction'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { addApiError } = useErrorPresentation()
const ontologyId = ref((route.params.id as string) || 'default')
const { projectBreadcrumbs } = useProjectBreadcrumbs(ontologyId)
const selectedClassId = ref<string | null>(null)
const selectedPropertyId = ref<string | null>(null)
const selectedIndividualId = ref<string | null>(null)
const ontologyProperties = ref<PropertySummary[]>([])
const leftDrawerOpen = ref(false)
const rightDrawerOpen = ref(false)
const navigationState = useNavigationState()

type CenterMode = 'objects' | 'graph'
type InspectorContext = {
  classId: string | null
  propertyId: string | null
  individualId: string | null
}

const DEFAULT_TREE_WIDTH = 280
const DEFAULT_INSPECTOR_WIDTH = 340
const TREE_MIN_WIDTH = 200
const TREE_MAX_WIDTH = 480
const INSPECTOR_MIN_WIDTH = 260
const INSPECTOR_MAX_WIDTH = 520
const CENTER_MIN_WIDTH = 240
const PANEL_WIDTHS_KEY = 'vedo.workspace.panelWidths'

type ObjectsSubTab = 'objects' | 'literals' | 'references'

const centerMode = ref<CenterMode>('objects')
const objectsSubTab = ref<ObjectsSubTab>('objects')
const graphKind = ref<GraphKind>('tbox')
const graphNeighborhoodDepth = ref<number | 'all'>(1)
const graphViewMode = ref<GraphViewMode>('2d')
const webglSupported = supportsWebGL()
const aiSuggestionsOpen = ref(true)
const inspectorStack = ref<InspectorContext[]>([])
const isFullscreen = ref(false)
const toolbarRef = ref<{
  focusAiTrigger: () => void
} | null>(null)
const fullscreenToggleRef = ref<{ focus: () => void } | null>(null)

const treeWidth = ref(DEFAULT_TREE_WIDTH)
const inspectorWidth = ref(DEFAULT_INSPECTOR_WIDTH)

function loadPanelWidths(): void {
  if (typeof window === 'undefined' || window.innerWidth <= 1280) return
  try {
    const raw = localStorage.getItem(PANEL_WIDTHS_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as { tree?: unknown; inspector?: unknown }
    if (
      typeof parsed.tree === 'number' &&
      parsed.tree >= TREE_MIN_WIDTH &&
      parsed.tree <= TREE_MAX_WIDTH
    ) {
      treeWidth.value = Math.round(parsed.tree)
    }
    if (
      typeof parsed.inspector === 'number' &&
      parsed.inspector >= INSPECTOR_MIN_WIDTH &&
      parsed.inspector <= INSPECTOR_MAX_WIDTH
    ) {
      inspectorWidth.value = Math.round(parsed.inspector)
    }
  } catch {
    treeWidth.value = DEFAULT_TREE_WIDTH
    inspectorWidth.value = DEFAULT_INSPECTOR_WIDTH
  }
}

loadPanelWidths()

const treeMax = computed(() => {
  const viewport = typeof window === 'undefined' ? 1440 : window.innerWidth
  return Math.max(
    TREE_MIN_WIDTH,
    Math.min(TREE_MAX_WIDTH, viewport - inspectorWidth.value - CENTER_MIN_WIDTH)
  )
})

const inspectorMax = computed(() => {
  const viewport = typeof window === 'undefined' ? 1440 : window.innerWidth
  return Math.max(
    INSPECTOR_MIN_WIDTH,
    Math.min(INSPECTOR_MAX_WIDTH, viewport - treeWidth.value - CENTER_MIN_WIDTH)
  )
})

watch([treeWidth, inspectorWidth], ([tree, inspector]) => {
  if (typeof window === 'undefined' || window.innerWidth <= 1280) return
  try {
    localStorage.setItem(PANEL_WIDTHS_KEY, JSON.stringify({ tree, inspector }))
  } catch {
    // ignore storage failures
  }
})

function onPanelResize(
  panel: 'tree' | 'inspector',
  payload: { width: number; input: string }
): void {
  logUiEvent('workspace.resize', { panel, width: payload.width, input: payload.input }, 'debug')
}

function resetPanelWidths(panel: 'tree' | 'inspector'): void {
  const width = panel === 'tree' ? DEFAULT_TREE_WIDTH : DEFAULT_INSPECTOR_WIDTH
  if (panel === 'tree') treeWidth.value = width
  else inspectorWidth.value = width
  logUiEvent('workspace.resize', { panel, width, input: 'reset' }, 'debug')
}

function setFullscreen(active: boolean, input: 'button' | 'escape'): void {
  if (isFullscreen.value === active) return
  isFullscreen.value = active
  logUiEvent('workspace.fullscreen.toggle', { active, input }, 'debug')
  if (!active) {
    void nextTick(() => fullscreenToggleRef.value?.focus())
  }
}

function toggleFullscreen(): void {
  setFullscreen(!isFullscreen.value, 'button')
}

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

const centerViewOptions = computed(() => [
  {
    value: 'objects',
    label: t('ontology_workspace.center_view_objects'),
    tooltip: t('editor_tooltips.center_objects')
  },
  {
    value: 'graph',
    label: t('ontology_workspace.center_view_graph'),
    tooltip: t('editor_tooltips.center_graph')
  }
])
const objectsSubTabOptions = computed(() => [
  {
    value: 'objects',
    label: t('ontology_workspace.objects_subtab_objects'),
    tooltip: t('editor_tooltips.objects_subtab_objects')
  },
  {
    value: 'literals',
    label: t('ontology_workspace.objects_subtab_literals'),
    tooltip: t('editor_tooltips.objects_subtab_literals')
  },
  {
    value: 'references',
    label: t('ontology_workspace.objects_subtab_references'),
    tooltip: t('editor_tooltips.objects_subtab_references')
  }
])
const graphKindOptions = computed(() => [
  { value: 'tbox', label: t('graph.kind_tbox'), tooltip: t('editor_tooltips.graph_kind_tbox') },
  { value: 'abox', label: t('graph.kind_abox'), tooltip: t('editor_tooltips.graph_kind_abox') }
])
const graphViewModeOptions = computed(() => [
  { value: '2d', label: t('graph.view_2d'), tooltip: t('editor_tooltips.graph_view_2d') },
  {
    value: '3d',
    label: t('graph.view_3d'),
    disabled: !webglSupported,
    tooltip: t('editor_tooltips.graph_view_3d')
  },
  { value: 'table', label: t('graph.view_table'), tooltip: t('editor_tooltips.graph_view_table') }
])
const neighborhoodDepthOptions = computed(() => [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: 'all', label: t('graph.depth_all') }
])

function onCenterModeChange(value: string): void {
  centerMode.value = value === 'graph' ? 'graph' : 'objects'
  logUiEvent('workspace.center_view.change', { mode: centerMode.value }, 'debug')
}

function onObjectsSubTabChange(value: string): void {
  objectsSubTab.value = value === 'literals' || value === 'references' ? value : 'objects'
  logUiEvent('workspace.objects_subtab.change', { tab: objectsSubTab.value }, 'debug')
}

function onGraphKindChange(value: string): void {
  graphKind.value = value === 'abox' ? 'abox' : 'tbox'
  logUiEvent('workspace.graph_kind.change', { kind: graphKind.value }, 'debug')
}

function onGraphViewModeChange(value: string): void {
  const mode: GraphViewMode = value === '3d' ? '3d' : value === 'table' ? 'table' : '2d'
  if (mode === '3d' && !webglSupported) return
  graphViewMode.value = mode
  try {
    localStorage.setItem('vedo.graph.viewMode', mode)
  } catch {
    // ignore storage failures
  }
  logUiEvent('graph.view_mode.change', { mode, source: 'toolbar' }, 'debug')
}

function onGraphNeighborhoodDepthChange(value: string | number): void {
  graphNeighborhoodDepth.value = value === 'all' ? 'all' : Number(value) || 1
}

// ── Save Draft state ────────────────────────────────────────────────────────

const draftState = useDraftState()

// ── AI Import Panel state ──────────────────────────────────────────────────

const showAiPanel = ref(false)
const aiTab = ref<'document' | 'nl-to-owl'>('document')
const uploadMode = ref<'single' | 'batch'>('single')

const aiTabItems = computed(() => [
  {
    value: 'document',
    label: t('ontology_workspace.document_import'),
    icon: FileText,
    testid: 'ai-tab-document',
    tooltip: t('editor_tooltips.ai_tab_document')
  },
  {
    value: 'nl-to-owl',
    label: 'NL→OWL',
    icon: MessageSquare,
    testid: 'ai-tab-nl-to-owl',
    tooltip: t('editor_tooltips.ai_tab_nl')
  }
])

const uploadModeOptions = computed(() => [
  {
    value: 'single',
    label: t('ontology_workspace.single_file'),
    tooltip: t('editor_tooltips.ai_mode_single')
  },
  {
    value: 'batch',
    label: t('ontology_workspace.batch_upload'),
    tooltip: t('editor_tooltips.ai_mode_batch')
  }
])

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
  void refetchIndividuals()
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

function onAiTabChange(value: string): void {
  switchAiTab(value === 'nl-to-owl' ? 'nl-to-owl' : 'document')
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

type ClassGraphAnnotation = { propertyIri: string; value: string }
type ClassGraphNode = {
  id: string
  label: string
  comment?: string | null
  parents?: string[] | null
  annotations?: ClassGraphAnnotation[] | null
}

type FlatClassNode = {
  id: string
  label: string
  comment?: string | null
  parentId?: string
  parents: string[]
  annotations: ClassGraphAnnotation[]
}

// Recursively flatten the class tree so nested children appear as graph nodes.
// CLASS_TREE_QUERY returns a recursive { id, label, comment, children } shape;
// CLASS_GRAPH_QUERY returns a flat list with every parent and annotation.
function flattenClassTree(
  nodes: ReadonlyArray<{
    id: string
    label: string
    comment?: string | null
    children?: unknown[]
  }>
): FlatClassNode[] {
  const out: FlatClassNode[] = []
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
      out.push({
        id: n.id,
        label: n.label,
        comment: n.comment,
        parentId,
        parents: parentId ? [parentId] : [],
        annotations: []
      })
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
const flatClasses = computed<FlatClassNode[]>(() => {
  if (classGraph.value.length > 0) {
    return classGraph.value.map((node) => {
      const parents = node.parents ?? []
      return {
        id: node.id,
        label: node.label,
        comment: node.comment,
        parentId: parents[0],
        parents,
        annotations: node.annotations ?? []
      }
    })
  }
  return flattenClassTree(classTree.value)
})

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

function appliesDirectlyToSelectedClass(property: PropertySummary): boolean {
  const classId = selectedClassId.value
  if (!classId) return false
  return property.domains.length === 0 || property.domains.includes(classId)
}

const applicableLiteralProperties = computed(() =>
  ontologyProperties.value.filter(
    (property) => property.propertyType === 'datatype' && appliesDirectlyToSelectedClass(property)
  )
)

const applicableReferenceProperties = computed(() =>
  ontologyProperties.value.filter(
    (property) => property.propertyType === 'object' && appliesDirectlyToSelectedClass(property)
  )
)

const classRelations = computed(() => {
  const cls = selectedClass.value
  if (!cls) return []
  const objectProperties = new Map(
    ontologyProperties.value
      .filter((property) => property.propertyType === 'object')
      .map((property) => [property.id, property])
  )
  const classLabels = new Map(flatClasses.value.map((item) => [item.id, item.label]))
  const seen = new Set<string>()
  const relations: Array<{ type: string; target: string }> = []
  for (const annotation of cls.annotations) {
    const property = objectProperties.get(annotation.propertyIri)
    if (!property) continue
    const key = `${property.id}\u0000${annotation.value}`
    if (seen.has(key)) continue
    seen.add(key)
    relations.push({
      type: property.label || property.id,
      target: classLabels.get(annotation.value) ?? annotation.value
    })
  }
  return relations
})

const selectedClassEntity = computed(() =>
  selectedClass.value
    ? {
        id: selectedClass.value.id,
        label: selectedClass.value.label,
        type: 'class',
        description: selectedClass.value.comment ?? undefined,
        properties: classProperties.value,
        relations: classRelations.value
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
    void openIndividual(node.id)
  } else if (node.type === 'class') {
    selectClass(node.id)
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
  const seen = new Set<string>()
  const pushEdge = (edge: (typeof edges)[number]) => {
    const key = `${edge.source}\u0000${edge.target}\u0000${edge.type}\u0000${edge.label ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push(edge)
  }
  for (const cls of flatClasses.value) {
    for (const parentId of cls.parents) {
      if (!classIds.has(parentId)) continue
      const parentLabel = classLabels.get(parentId) ?? parentId
      pushEdge({
        source: cls.id,
        target: parentId,
        type: 'subclass_of',
        label: `${cls.label} — subClassOf — ${parentLabel}`
      })
    }
  }
  const objectProperties = new Map(
    ontologyProperties.value
      .filter((property) => property.propertyType === 'object')
      .map((property) => [property.id, property])
  )
  for (const property of objectProperties.values()) {
    const propertyLabel = property.label || property.id
    for (const domain of property.domains ?? []) {
      for (const range of property.ranges ?? []) {
        if (!classIds.has(domain) || !classIds.has(range)) continue
        const domainLabel = classLabels.get(domain) ?? domain
        const rangeLabel = classLabels.get(range) ?? range
        pushEdge({
          source: domain,
          target: range,
          type: 'object_property',
          label: `${domainLabel} — ${propertyLabel} — ${rangeLabel}`
        })
      }
    }
  }
  // OBO ontologies store class relations as annotations (part_of, develops_from,
  // has_part, ...). Render every annotation whose predicate is an object
  // property and whose target is a class in the graph.
  for (const cls of flatClasses.value) {
    for (const annotation of cls.annotations) {
      const property = objectProperties.get(annotation.propertyIri)
      if (!property || !classIds.has(annotation.value) || annotation.value === cls.id) continue
      const propertyLabel = property.label || property.id
      const targetLabel = classLabels.get(annotation.value) ?? annotation.value
      pushEdge({
        source: cls.id,
        target: annotation.value,
        type: 'object_property',
        label: `${cls.label} — ${propertyLabel} — ${targetLabel}`
      })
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
      if (
        ref.targetId &&
        !individualIds.has(ref.targetId) &&
        !referencedTargets.has(ref.targetId)
      ) {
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
        label: `${ind.label} — rdf:type — ${ind.classLabel || ind.classId}`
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
          label: `${ind.label} — ${propertyLabel} — ${ref.targetLabel || ref.targetId}`
        })
      }
    }
  }

  return edges
})

const centerGraphNodes = computed<GraphNode[]>(() =>
  graphKind.value === 'abox' ? aboxGraphNodes.value : tboxGraphNodes.value
)
const centerGraphEdges = computed<GraphEdge[]>(() =>
  graphKind.value === 'abox' ? aboxGraphEdges.value : tboxGraphEdges.value
)
const selectedGraphNodeId = computed(() => {
  if (graphKind.value === 'abox' && selectedIndividualId.value) {
    return selectedIndividualId.value
  }
  return selectedClassId.value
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

type MutableClassTreeNode = {
  id: string
  label: string
  children: MutableClassTreeNode[]
}

function buildClassTreeFromGraph(nodes: ClassGraphNode[]): ClassTreeNode[] {
  const byId = new Map<string, MutableClassTreeNode>()
  for (const node of nodes) {
    byId.set(node.id, { id: node.id, label: node.label, children: [] })
  }
  const roots: MutableClassTreeNode[] = []
  for (const node of nodes) {
    const target = byId.get(node.id)
    if (!target) continue
    const parentId = (node.parents ?? []).find((parent) => byId.has(parent))
    if (parentId) byId.get(parentId)?.children.push(target)
    else roots.push(target)
  }
  const finalize = (node: MutableClassTreeNode): ClassTreeNode => ({
    id: node.id,
    label: node.label,
    children: node.children.length ? node.children.map(finalize) : undefined,
    childrenCount: node.children.length || undefined
  })
  return roots.map(finalize)
}

const classTreeNodes = computed<ClassTreeNode[]>(() => {
  if (classGraph.value.length > 0) return buildClassTreeFromGraph(classGraph.value)
  const mapNode = (node: ClassTreeSourceNode): ClassTreeNode => ({
    id: node.id,
    label: node.label,
    children: node.children?.length ? node.children.map(mapNode) : undefined,
    childrenCount: node.children?.length ?? undefined
  })
  return (classTree.value as ClassTreeSourceNode[]).map(mapNode)
})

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

const treeToggleRef = ref<{ focus: () => void } | null>(null)
const inspectorToggleRef = ref<{ focus: () => void } | null>(null)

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
  if (event.key !== 'Escape') return
  if (leftDrawerOpen.value || rightDrawerOpen.value) {
    closeDrawers('escape')
    return
  }
  if (isFullscreen.value) {
    setFullscreen(false, 'escape')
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

function closeAiPanel(): void {
  showAiPanel.value = false
  logUiEvent('workspace.ai.panel.close', { origin: 'button' }, 'debug')
  void nextTick(() => toolbarRef.value?.focusAiTrigger())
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

// ── Class tree ───────────────────────────────────────────────────────────────────────

const { result: classTreeResult, refetch: refetchClassTree } = useQuery(
  CLASS_TREE_QUERY,
  () => ({ ontologyId: ontologyId.value }),
  {
    fetchPolicy: 'cache-and-network'
  }
)

const classTree = computed(() => classTreeResult.value?.classTree || [])

const { result: classGraphResult } = useQuery(
  CLASS_GRAPH_QUERY,
  () => ({ ontologyId: ontologyId.value }),
  {
    fetchPolicy: 'cache-and-network',
    enabled: computed(() => !!ontologyId.value)
  }
)

const classGraph = computed<ClassGraphNode[]>(() => classGraphResult.value?.classGraph || [])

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
const listPage = ref(0)
const listPageSize = ref(10)
const listSort = ref<AboxSortState>({ field: null, direction: 'asc' })
const aboxColumns = ref<AboxColumnId[]>(['name', 'type'])
// Shared grid template for header and rows so checkbox and data columns line up.
const aboxGridTemplate = computed(() => {
  const tracks = ['var(--target-min-size)']
  if (aboxColumns.value.includes('name')) tracks.push('minmax(0, 2fr)')
  if (aboxColumns.value.includes('type')) tracks.push('minmax(0, 1fr)')
  if (aboxColumns.value.includes('id')) tracks.push('minmax(0, 1fr)')
  return tracks.join(' ')
})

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

const selectedClassLabel = computed(
  () =>
    flatClasses.value.find((item) => item.id === selectedClassId.value)?.label ??
    selectedClassId.value ??
    ''
)

const filteredAndSortedIndividuals = computed<IndividualGraphItem[]>(() => {
  const query = individualSearch.value.trim().toLowerCase()
  const filtered = individuals.value.filter((item) => {
    if (query && !(item.label ?? '').toLowerCase().includes(query)) return false
    if (selectedClassId.value && item.classId && item.classId !== selectedClassId.value) {
      return false
    }
    return true
  })
  const field = listSort.value.field
  if (!field) return filtered
  const direction = listSort.value.direction === 'desc' ? -1 : 1
  return [...filtered].sort((a, b) => {
    const left = field === 'name' ? a.label : field === 'type' ? (a.classLabel ?? '') : a.id
    const right = field === 'name' ? b.label : field === 'type' ? (b.classLabel ?? '') : b.id
    return left.localeCompare(right, undefined, { sensitivity: 'base' }) * direction
  })
})

const pagedIndividuals = computed<IndividualGraphItem[]>(() => {
  const start = listPage.value * listPageSize.value
  return filteredAndSortedIndividuals.value.slice(start, start + listPageSize.value)
})

const listTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredAndSortedIndividuals.value.length / listPageSize.value))
)

watch(filteredAndSortedIndividuals, (list) => {
  const known = new Set(list.map((item) => item.id))
  selectedIndividualIds.value = selectedIndividualIds.value.filter((id) => known.has(id))
  if (listPage.value >= listTotalPages.value) {
    listPage.value = Math.max(0, listTotalPages.value - 1)
  }
})

function onObjectsClassChange(value: string | null): void {
  selectedClassId.value = value
  listPage.value = 0
  logUiEvent('workspace.abox.class_filter', { classId: value }, 'debug')
}

function onObjectsSearchChange(value: string): void {
  individualSearch.value = value
  listPage.value = 0
}

function onObjectsSortChange(value: AboxSortState): void {
  listSort.value = value
  listPage.value = 0
}

function onObjectsPageSizeChange(value: number): void {
  listPageSize.value = value
  listPage.value = 0
}

function clearObjectsFilter(): void {
  selectedClassId.value = null
  individualSearch.value = ''
  listPage.value = 0
  void refetchIndividuals()
  logUiEvent('workspace.abox.class_filter', { classId: null }, 'debug')
}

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
    // The property list is background context for the editor; keep the
    // workspace usable when it is unavailable and log the failure instead of
    // surfacing a blocking global error overlay.
    logUiEvent(
      'workspace.properties.load_failed',
      { error: err instanceof Error ? err.message : String(err) },
      'warn'
    )
  }
}

function currentInspectorContext(): InspectorContext {
  return {
    classId: selectedClassId.value,
    propertyId: selectedPropertyId.value,
    individualId: selectedIndividualId.value
  }
}

function sameContext(a: InspectorContext, b: InspectorContext): boolean {
  return (
    a.classId === b.classId && a.propertyId === b.propertyId && a.individualId === b.individualId
  )
}

function pushInspectorContext(next: InspectorContext): void {
  const previous = currentInspectorContext()
  if (sameContext(previous, next)) return
  if (!previous.classId && !previous.propertyId && !previous.individualId) return
  inspectorStack.value = [...inspectorStack.value.slice(-19), previous]
}

function selectProperty(propertyId: string): void {
  pushInspectorContext({
    classId: selectedClassId.value,
    propertyId,
    individualId: null
  })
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
      await openIndividual(entity.id, false)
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
    inspectorStack.value = []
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
    await openIndividual(entity.id, false)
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
    await openIndividual(selectedIndividualId.value, false)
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

function onSelectSuggestion(item: IndividualGraphItem): void {
  individualSearch.value = item.label
  listPage.value = 0
  void openIndividual(item.id)
}

function toggleIndividualSelection(individualId: string): void {
  const selected = selectedIndividualIds.value
  selectedIndividualIds.value = selected.includes(individualId)
    ? selected.filter((id) => id !== individualId)
    : [...selected, individualId]
}

async function loadIndividualDetail(individualId: string): Promise<void> {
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

async function openIndividual(individualId: string, pushHistory = true): Promise<void> {
  if (pushHistory) {
    pushInspectorContext({
      classId: selectedClassId.value,
      propertyId: null,
      individualId
    })
  }
  selectedPropertyId.value = null
  logUiEvent('workspace.entity.select', { type: 'individual', id: individualId }, 'debug')
  await loadIndividualDetail(individualId)
}

async function inspectorBack(): Promise<void> {
  const previous = inspectorStack.value.pop()
  if (!previous) return
  const from = currentInspectorContext()
  selectedClassId.value = previous.classId
  selectedPropertyId.value = previous.propertyId
  selectedIndividualId.value = previous.individualId
  selectedIndividualDetail.value = null
  if (previous.individualId) {
    await loadIndividualDetail(previous.individualId)
  }
  logUiEvent('workspace.inspector.back', { from, to: previous }, 'debug')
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
  inspectorStack.value = []
  selectedClassId.value = classId
  selectedPropertyId.value = null
  selectedIndividualId.value = null
  selectedIndividualDetail.value = null
  aiSuggestionsOpen.value = true
  listPage.value = 0
  navigationState.setSelectedEntityId(classId)
  if (typeof route.query.entity !== 'string' || route.query.entity !== classId) {
    void router.replace({ query: { ...route.query, entity: classId } })
  }
  logUiEvent('workspace.entity.select', { type: 'class', id: classId }, 'debug')
}

watch(selectedClassId, () => {
  listPage.value = 0
  void refetchIndividuals()
})

watch(currentRef, () => {
  selectedPropertyId.value = null
  selectedIndividualId.value = null
  selectedIndividualDetail.value = null
  inspectorStack.value = []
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

.workspace-page--fullscreen {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  padding: var(--space-3);
  background: var(--background);
  overflow: hidden;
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

.drawer-close-btn.btn {
  display: none;
}

.workspace-drawer-scrim {
  display: none;
}

.workspace-center-bar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  background: var(--card);
  width: 100%;
  min-width: 0;
}

.workspace-center-bar__spacer {
  flex: 1;
}

.workspace-center-bar__depth {
  min-width: 64px;
}

.workspace-objects__tabs {
  display: flex;
  flex: 0 0 auto;
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  background: var(--card);
}

.property-summary-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: 0 var(--space-3);
  list-style: none;
}

.property-summary-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
  font-size: var(--font-size-sm);
}

.property-summary-row__name {
  min-width: 120px;
  justify-content: flex-start;
}

.property-summary-row__meta {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.workspace-drawer-btn.btn {
  display: none;
}

.graph-panel__title {
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-medium, 500);
  color: var(--text-primary);
}

.class-panel {
  flex: 0 0 auto;
  width: var(--workspace-tree-width);
  min-width: 0;
  border-right: 1px solid var(--border-subtle);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.workspace-center {
  min-width: 0;
}

.workspace-objects__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2) 0;
}

.workspace-objects__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
  text-align: center;
}

.workspace-ai-suggestions {
  margin-top: var(--space-2);
}

.property-panel__back {
  display: flex;
  justify-content: flex-start;
}

.ai-panel__header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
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
  flex: 0 0 auto;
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
  display: grid;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) 12px;
  font-family: var(--font-family-sans);
}

.indiv-head {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.indiv-row {
  min-height: 32px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.indiv-row :deep(.checkbox) {
  min-height: var(--target-min-size);
  gap: 0;
}

/* Keep the checkbox accessible name for screen readers without repeating the row label visually. */
.indiv-row :deep(.checkbox__label) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.indiv-row:hover {
  background: var(--surface-hover);
}

.i-check,
.i-name,
.i-type {
  min-width: 0;
}

.i-name,
.i-type {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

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

.ai-panel__apply {
  display: flex;
  justify-content: flex-start;
}

/* ── Tab bar ─────────────────────────────────────────── */

.ai-panel__tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: 1px solid var(--border-default);
  padding-bottom: var(--space-2);
  margin-bottom: var(--space-3);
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

.nl-refinement__round {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
}

.nl-refinement__limit {
  font-size: var(--font-size-xs, 12px);
  color: var(--color-danger);
  margin-top: 4px;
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

.abox-suggestions__item.btn {
  width: 100%;
  justify-content: flex-start;
  padding: var(--space-2) var(--space-3);
  border-color: transparent;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
}

.abox-suggestions__item.btn:hover:not(.btn--disabled),
.abox-suggestions__item.btn:focus-visible {
  background: var(--surface-secondary);
  border-color: transparent;
  box-shadow: none;
}

.indiv-row--selected {
  background: var(--surface-secondary);
}

.indiv-row__open.btn {
  display: block;
  min-height: auto;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}

.indiv-row__open.btn:hover:not(.btn--disabled),
.indiv-row__open.btn:focus-visible {
  background: transparent;
  box-shadow: none;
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
.workspace-row { min-width: 0; }

@media (max-width: 1280px) {
  .workspace-row > .splitter { display: none; }
}

@media (max-width: 1279px) {
  .workspace-drawer-scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    background: var(--overlay-scrim);
  }
  .drawer-close-btn.btn {
    display: inline-flex;
    align-self: flex-end;
  }
  .workspace-drawer-btn.btn {
    display: inline-flex;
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
