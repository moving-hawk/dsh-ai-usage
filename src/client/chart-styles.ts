/**
 * Scoped chart additions for source stacking, the compact legend, and the
 * expandable source detail panel. `styles.ts` concatenates `CHART_CSS` into
 * `USAGE_PAGE_CSS`; every rule keeps the `.dsh-ai-usage-*` prefix and uses a
 * restrained low-saturation palette so stacked sources stay distinguishable
 * without being glaring in either light or dark themes.
 */

import { TOOLTIP_BOTTOM_RESERVE, TOOLTIP_EDGE_MARGIN } from './chart-sources.ts'

const MONO_FONT = 'var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))'
const TOOLTIP_MAX_HEIGHT = `calc(100% - ${TOOLTIP_EDGE_MARGIN + TOOLTIP_BOTTOM_RESERVE}px)`

export const CHART_CSS = `
.dsh-ai-usage-chartLegend {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px 10px;
  min-width: 0;
  margin: 0;
  padding: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-chartLegendItem {
  display: inline-flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.dsh-ai-usage-chartLegendSwatch {
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 3px;
  border-radius: 50%;
  background-color: var(--dsh-ai-usage-source-color);
}

.dsh-ai-usage-chartLegendLabel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-chartLegendModel {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.dsh-ai-usage-chartLegendProvider {
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
}

.dsh-ai-usage-source0 {
  --dsh-ai-usage-source-color: #60a5fa;
}

.dsh-ai-usage-source1 {
  --dsh-ai-usage-source-color: #34d399;
}

.dsh-ai-usage-source2 {
  --dsh-ai-usage-source-color: #fbbf24;
}

.dsh-ai-usage-source3 {
  --dsh-ai-usage-source-color: #f87171;
}

.dsh-ai-usage-sourceOther {
  --dsh-ai-usage-source-color: #94a3b8;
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
  max-height: ${TOOLTIP_MAX_HEIGHT};
  overflow: hidden;
}

.dsh-ai-usage-sourceRow {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto auto;
  column-gap: 6px;
  row-gap: 0;
  align-items: start;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 16px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceRow {
  font-size: 11px;
  line-height: 15px;
}

.dsh-ai-usage-sourceSwatch {
  grid-column: 1;
  grid-row: 1 / span 2;
  width: 8px;
  height: 8px;
  margin-top: 3px;
  border-radius: 50%;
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

.dsh-ai-usage-sourceProvider {
  grid-column: 2;
  grid-row: 2;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 14px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceProvider {
  line-height: 13px;
}

.dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceCost {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 11px;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceTokens {
  grid-column: 3;
  grid-row: 1;
}

.dsh-ai-usage-sourceCost {
  grid-column: 4;
  grid-row: 1;
}

.dsh-ai-usage-sourceDetails .dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceDetails .dsh-ai-usage-sourceCost {
  font-size: 12px;
  line-height: 16px;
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
