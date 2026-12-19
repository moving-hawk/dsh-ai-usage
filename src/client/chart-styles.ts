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

.dsh-ai-usage-tooltip {
  box-sizing: border-box;
  min-width: 0;
  max-height: calc(100% - 16px);
  overflow: hidden;
}

.dsh-ai-usage-sourceRow {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr);
  column-gap: 6px;
  row-gap: 1px;
  align-items: start;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceRow {
  font-size: 11px;
  line-height: 15px;
}

.dsh-ai-usage-sourceSwatch {
  width: 8px;
  height: 8px;
  margin-top: 4px;
  border-radius: 2px;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceSwatch {
  margin-top: 3px;
}

.dsh-ai-usage-sourceModel {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceMeta {
  grid-column: 2;
  grid-row: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 15px;
}

.dsh-ai-usage-sourceProvider {
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceCost {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 15px;
  white-space: nowrap;
}

.dsh-ai-usage-sourceMetricLabel {
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 15px;
  white-space: nowrap;
}

.dsh-ai-usage-sourceMetricValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipMore {
  margin-top: 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
  line-height: 15px;
  overflow-wrap: anywhere;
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
