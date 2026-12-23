/**
 * Scoped chart additions for source stacking, the compact legend, and the
 * hover/focus tooltip. `styles.ts` concatenates `CHART_CSS` into
 * `USAGE_PAGE_CSS`; every rule keeps the `.dsh-ai-usage-*` prefix and uses a
 * restrained low-saturation palette so stacked sources stay distinguishable
 * without being glaring in either light or dark themes.
 */

import { TOOLTIP_BOTTOM_RESERVE, TOOLTIP_EDGE_MARGIN } from './chart-sources.ts'

const MONO_FONT = 'var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))'
const TOOLTIP_MAX_HEIGHT = `calc(100% - ${TOOLTIP_EDGE_MARGIN + TOOLTIP_BOTTOM_RESERVE}px)`

export const CHART_CSS = `
/*
 * The legend now owns the whole chart header. Reserve a fixed 14px buffer
 * below the wrapped legend (including provider subtitles) before the SVG top:
 * with the SVG's 16px top inset, the top gridline and the brush date labels
 * that hang above it stay clear of the legend.
 */
.dsh-ai-usage-barChartHead {
  flex: none;
  padding-bottom: 14px;
}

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

.dsh-ai-usage-chartLegendHint {
  position: relative;
  min-width: 0;
  max-width: 100%;
}

.dsh-ai-usage-chartLegendTrigger {
  display: inline-flex;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  border-radius: 4px;
  outline: none;
}

.dsh-ai-usage-chartLegendTrigger:focus-visible {
  outline: 2px solid var(--dsw-alias-label-secondary);
  outline-offset: 2px;
}

.dsh-ai-usage-chartLegendHint > .dsh-ai-usage-hintBubble {
  z-index: 70;
  width: max-content;
  max-width: min(240px, calc(100vw - 24px));
  padding: 3px 8px;
  font-size: 11px;
  line-height: 1.35;
  white-space: normal;
  overflow-wrap: normal;
}

.dsh-ai-usage-chartLegendHintEnd > .dsh-ai-usage-hintBubble {
  right: 0;
  left: auto;
  transform: none;
}

.dsh-ai-usage-chartLegendBubblePrimary {
  color: var(--dsw-alias-tooltip-label, #ffffff);
  font-weight: 500;
  white-space: nowrap;
}

.dsh-ai-usage-chartLegendBubbleSecondary {
  opacity: 0.72;
  white-space: nowrap;
}

.dsh-ai-usage-chartLegendSwatch {
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 3px;
  border-radius: 2px;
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

.dsh-ai-usage-bar.dsh-ai-usage-barSegment {
  transition: opacity 0.12s ease;
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barSegmentHighlight {
  filter: brightness(1.08);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSegment.dsh-ai-usage-barSegmentDim {
  opacity: 0.25;
}

.dsh-ai-usage-brushOverlay {
  fill: var(--dsw-alias-state-business-primary, #60a5fa);
  opacity: 0.08;
  pointer-events: none;
}

.dsh-ai-usage-brushLine {
  stroke: var(--dsw-alias-state-business-primary, #60a5fa);
  stroke-width: 1.5;
  pointer-events: none;
  transition: stroke-width 0.12s ease, filter 0.12s ease;
}

.dsh-ai-usage-brushLine.dsh-ai-usage-brushLineActive {
  stroke-width: 2.5;
  filter: brightness(1.15);
}

.dsh-ai-usage-brushHandle {
  fill: transparent;
  stroke: none;
  cursor: ew-resize;
}

.dsh-ai-usage-brushLabels {
  position: absolute;
  overflow: visible;
  pointer-events: none;
  user-select: none;
}

.dsh-ai-usage-brushLabel {
  position: absolute;
  bottom: calc(100% + 2px);
  font-size: 10px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--dsw-alias-state-business-primary, #60a5fa);
  pointer-events: none;
  user-select: none;
}

.dsh-ai-usage-brushLabelInside {
  top: 2px;
  bottom: auto;
}

.dsh-ai-usage-brushLabelStart {
  left: 2px;
}

.dsh-ai-usage-brushLabelEnd {
  right: 2px;
}

.dsh-ai-usage-brushLabelSingle {
  transform: translateX(-50%);
}

.dsh-ai-usage-bar.dsh-ai-usage-barSlotDimmed {
  opacity: 0.3;
}

.dsh-ai-usage-sourceList {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceList {
  margin-top: 4px;
  padding-top: 4px;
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
  grid-template-columns: 8px minmax(0, 1fr) auto;
  column-gap: 6px;
  row-gap: 0;
  align-items: start;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 15px;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceRow {
  font-size: 11px;
  line-height: 14px;
}

.dsh-ai-usage-sourceSwatch {
  grid-column: 1;
  grid-row: 1 / span 2;
  width: 8px;
  height: 8px;
  margin-top: 3px;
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

.dsh-ai-usage-sourceProvider {
  grid-column: 2;
  grid-row: 2;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 13px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceProvider {
  line-height: 13px;
}

.dsh-ai-usage-sourceValues {
  grid-column: 3;
  grid-row: 1 / span 2;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-start;
  min-width: 0;
}

.dsh-ai-usage-sourceTokens,
.dsh-ai-usage-sourceCost {
  min-width: 0;
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceValueMain {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 11px;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-sourceValueSub {
  color: var(--dsw-alias-label-tertiary);
  font-family: ${MONO_FONT};
  font-size: 10px;
  line-height: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-tooltip .dsh-ai-usage-sourceValueMain {
  line-height: 14px;
}

`
