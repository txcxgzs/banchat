import React, { useMemo } from 'react';
import { TooltipAnchor } from '@librechat/client';
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { ModelSelectorProps } from '~/common';
import {
  renderModelSpecs,
  renderEndpoints,
  renderSearchResults,
  renderCustomGroups,
} from './components';
import { ModelSelectorProvider, useModelSelectorContext } from './ModelSelectorContext';
import { useShortcutAriaKey, useShortcutHint } from '~/hooks/useKeyboardShortcuts';
import { ModelSelectorChatProvider } from './ModelSelectorChatContext';
import { getSelectedIcon, getDisplayValue } from './utils';
import { activateCatalog } from '~/hooks/useCatalogWarmup';
import { CustomMenu as Menu } from './CustomMenu';
import { isModelSelectorShown } from './shown';
import DialogManager from './DialogManager';
import { useLocalize } from '~/hooks';

function activateSelectorCatalogs(open: boolean) {
  if (!open) return;
  activateCatalog('models');
  activateCatalog('agents');
  activateCatalog('assistants');
}

function ModelSelectorContent() {
  const localize = useLocalize();
  const navigate = useNavigate();
  const modelSelectorHint = useShortcutHint('openModelSelector', localize('com_ui_select_model'));
  const modelSelectorAriaKey = useShortcutAriaKey('openModelSelector');

  const {
    // LibreChat
    agentsMap,
    modelSpecs,
    mappedEndpoints,
    endpointsConfig,
    // State
    searchValue,
    searchResults,
    selectedValues,
    // Functions
    setSearchValue,
    setSelectedValues,
    // Dialog
    keyDialogOpen,
    onOpenChange,
    keyDialogEndpoint,
  } = useModelSelectorContext();

  const selectedIcon = useMemo(
    () =>
      getSelectedIcon({
        mappedEndpoints: mappedEndpoints ?? [],
        selectedValues,
        modelSpecs,
        endpointsConfig,
        agentsMap,
      }),
    [mappedEndpoints, selectedValues, modelSpecs, endpointsConfig, agentsMap],
  );
  const selectedDisplayValue = useMemo(
    () =>
      getDisplayValue({
        localize,
        agentsMap,
        modelSpecs,
        selectedValues,
        mappedEndpoints,
      }),
    [localize, agentsMap, modelSpecs, selectedValues, mappedEndpoints],
  );
  /** Storefront dedup: custom endpoints whose models are fully presented as
   *  curated modelSpecs don't get a second, raw model list in the menu. */
  const specCoveredEndpoints = useMemo(() => {
    const names = new Set<string>();
    for (const spec of modelSpecs ?? []) {
      const ep = (spec.preset as { endpoint?: string } | undefined)?.endpoint;
      if (ep) {
        names.add(ep);
      }
    }
    return names;
  }, [modelSpecs]);
  const visibleEndpoints = useMemo(
    () =>
      (mappedEndpoints ?? []).filter(
        (ep) => !(specCoveredEndpoints.has(ep.value) && endpointsConfig?.[ep.value]?.type === 'custom'),
      ),
    [mappedEndpoints, specCoveredEndpoints, endpointsConfig],
  );

  const trigger = (
    <TooltipAnchor
      aria-label={localize('com_ui_select_model')}
      description={modelSelectorHint}
      render={
        <button
          data-testid="model-selector-button"
          aria-keyshortcuts={modelSelectorAriaKey}
          className="border-border-light bg-presentation text-text-primary hover:bg-surface-active-alt rounded-theme-control flex h-9 max-w-full items-center gap-2 border px-3 py-2 text-sm"
          aria-label={localize('com_ui_select_model')}
        >
          {selectedIcon && React.isValidElement(selectedIcon) && (
            <div className="flex shrink-0 items-center justify-center overflow-hidden">
              {selectedIcon}
            </div>
          )}
          <span className="truncate text-start">{selectedDisplayValue}</span>
        </button>
      }
    />
  );

  return (
    <div className="relative flex max-w-[60vw] min-w-0 flex-col items-center gap-2 sm:max-w-xs">
      <Menu
        onOpenChange={activateSelectorCatalogs}
        values={selectedValues}
        onValuesChange={(values: Record<string, any>) => {
          setSelectedValues({
            endpoint: values.endpoint || '',
            model: values.model || '',
            modelSpec: values.modelSpec || '',
          });
        }}
        onSearch={(value) => setSearchValue(value)}
        combobox={<input id="model-search" placeholder=" " />}
        comboboxLabel={localize('com_endpoint_search_models')}
        trigger={trigger}
      >
        {searchResults ? (
          renderSearchResults(searchResults, localize, searchValue)
        ) : (
          <>
            {/* Render ungrouped modelSpecs (no group field) */}
            {renderModelSpecs(
              modelSpecs?.filter((spec) => !spec.group) || [],
              selectedValues.modelSpec || '',
            )}
            {/* Render endpoints (skip custom ones already shown as curated specs) */}
            {renderEndpoints(visibleEndpoints)}
            {/* Render custom groups (specs with group field not matching any endpoint) */}
            {renderCustomGroups(modelSpecs || [], mappedEndpoints ?? [])}
            {/* Storefront upsell: membership unlocks the premium catalog */}
            <div className="border-border-light bg-surface-secondary/70 sticky bottom-0 mt-1 flex items-center justify-between gap-2 border-t px-3 py-2 backdrop-blur-sm">
              <span className="text-text-secondary inline-flex items-center gap-1.5 text-xs">
                <Lock className="size-3" />
                部分无审查模型需会员解锁
              </span>
              <button
                type="button"
                onClick={() => navigate('/wallet')}
                className="bg-surface-inverted text-text-inverted hover:bg-surface-active-alt rounded-full px-3 py-1 text-xs font-semibold shadow-sm transition-colors"
              >
                升级会员 →
              </button>
            </div>
          </>
        )}
      </Menu>
      <DialogManager
        keyDialogOpen={keyDialogOpen}
        onOpenChange={onOpenChange}
        endpointsConfig={endpointsConfig || {}}
        keyDialogEndpoint={keyDialogEndpoint || undefined}
      />
    </div>
  );
}

export default function ModelSelector({ startupConfig }: ModelSelectorProps) {
  if (!isModelSelectorShown(startupConfig)) {
    return null;
  }

  return (
    <ModelSelectorChatProvider>
      <ModelSelectorProvider startupConfig={startupConfig}>
        <ModelSelectorContent />
      </ModelSelectorProvider>
    </ModelSelectorChatProvider>
  );
}
