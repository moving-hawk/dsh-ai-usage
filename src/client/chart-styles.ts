/**
 * Scoped chart additions for source stacking, the compact legend, and the
 * expandable source detail panel. `impl-phase2-client` concatenates `CHART_CSS`
 * into `USAGE_PAGE_CSS`; every rule keeps the `.dsh-ai-usage-*` prefix and
 * derives its colors from host `--dsw-*` theme variables so light and dark
 * themes share the same stable source palette.
 */

const MONO_FONT = 'var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))'

export const CHART_CSS = `
.dsh-ai-usage-chartLegend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 0 0 6px;
  padding: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-chartLegendItem {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.dsh-ai-usage-chartLegendSwatch {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-chartLegendLabel {
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-source0 {
  --dsh-ai-usage-source-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-source1 {
  --dsh-ai-usage-source-color: var(--dsw-alias-state-success-primary);
}

.dsh-ai-usage-source2 {
  --dsh-ai-usage-source-color: var(--dsw-alias-state-warn-primary);
}

.dsh-ai-usage-source3 {
  --dsh-ai-usage-source-color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-sourceOther {
  --dsh-ai-usage-source-color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-bar.dsh-ai-usage-source0,
.dsh-ai-usage-bar.dsh-ai-usage-source1,
.dsh-ai-usage-bar.dsh-ai-usage-source2,
.dsh-ai-usage-bar.dsh-ai-usage-source3,
.dsh-ai-usage-bar.dsh-ai-usage-sourceOther {
  fill: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment {
  stroke: none;
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barActive {
  fill: var(--dsh-ai-usage-source-color);
  filter: brightness(1.08);
}

.dsh-ai-usage-sourceList {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceList {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-sourceRow {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto auto;
  align-items: baseline;
  column-gap: 6px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceRow {
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-tooltip {
  min-width: 0;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceName {
  flex-wrap: nowrap;
  overflow: hidden;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceModel,
.dsh-ai-usage-tooltip .dsh-ai-usage-sourceProvider {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsh-ai-usage-sourceSwatch {
  align-self: start;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 2px;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceSwatch {
  margin-top: 4px;
}

.dsh-ai-usage-sourceName {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceModel {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceProvider {
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceCost {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceCost {
  min-width: 4.2em;
}

.dsh-ai-usage-sourceDetails {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-sourceDetailsHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.dsh-ai-usage-sourceDetailsTitle {
  min-width: 0;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceClose {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-sourceClose:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-sourceClose:active {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-sourceClose:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-sourceDetailsList {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 210px;
  padding-right: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
`
