/**
 * Scoped stylesheet for the AI usage dashboard.
 *
 * Every selector is prefixed with `.dsh-ai-usage-` and every color, radius,
 * and font uses the host's `--dsw-*` / `--ds-*` theme variables so light and
 * dark themes work without plugin-specific overrides. The sheet is injected by
 * `installStyles()` and removed by the disposer when the plugin unloads.
 */

import { CHART_CSS } from './chart-styles.ts'

const MONO_FONT = 'var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))'

export const USAGE_PAGE_CSS = `
.dsh-ai-usage-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.6;
}

.dsh-ai-usage-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}

.dsh-ai-usage-content {
  box-sizing: border-box;
  width: 100%;
  max-width: calc(960px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 32px;
}

.dsh-ai-usage-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 20px;
  margin-bottom: 16px;
}

.dsh-ai-usage-heading h1 {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
}

.dsh-ai-usage-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dsh-ai-usage-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-button:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-button:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-button:disabled {
  opacity: 0.55;
  cursor: default;
}

.dsh-ai-usage-button:focus-visible,
.dsh-ai-usage-chip:focus-visible,
.dsh-ai-usage-input:focus-visible,
.dsh-ai-usage-select:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-buttonPrimary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}

@media (hover: hover) {
  .dsh-ai-usage-buttonPrimary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
    color: var(--dsw-alias-label-primary-foreground);
  }
}

.dsh-ai-usage-error {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  box-sizing: border-box;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
  border-radius: var(--dsw-radius-md);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-errorText {
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-errorDetail {
  color: var(--dsw-alias-label-secondary);
}

.dsh-ai-usage-error .dsh-ai-usage-button {
  flex: none;
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.dsh-ai-usage-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-bottom: 12px;
}

.dsh-ai-usage-filterGroup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dsh-ai-usage-filterTabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.dsh-ai-usage-filterDivider {
  width: 0.5px;
  height: 18px;
  background: var(--dsw-alias-border-l3);
}

.dsh-ai-usage-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-chip:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-secondary);
  }
}

.dsh-ai-usage-chip.dsh-ai-usage-chipActive {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-customRange {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dsh-ai-usage-rangeDash {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-input,
.dsh-ai-usage-select {
  box-sizing: border-box;
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  accent-color: var(--dsw-alias-state-business-primary);
}

@media (hover: hover) {
  .dsh-ai-usage-input:hover,
  .dsh-ai-usage-select:hover {
    border-color: var(--dsw-alias-border-l2);
  }
}

.dsh-ai-usage-input:focus,
.dsh-ai-usage-select:focus {
  border-color: var(--dsw-alias-state-business-primary);
  outline: none;
}

.dsh-ai-usage-input[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-filterHint {
  flex-basis: 100%;
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  container-type: inline-size;
}

.dsh-ai-usage-loading {
  padding: 36px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 14px;
  text-align: center;
}

.dsh-ai-usage-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 64px;
  box-sizing: border-box;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
}

.dsh-ai-usage-stat {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  box-sizing: border-box;
  min-width: 0;
  height: 64px;
  margin: 0;
  padding: 0 14px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  appearance: none;
  -webkit-appearance: none;
}

.dsh-ai-usage-stat + .dsh-ai-usage-stat {
  border-left: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-statInteractive {
  cursor: pointer;
}

.dsh-ai-usage-statStatic {
  cursor: default;
}

@media (hover: hover) {
  .dsh-ai-usage-statInteractive:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-statInteractive[aria-pressed='true'] {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-stat:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}

.dsh-ai-usage-statLabel {
  max-width: 100%;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-statValue {
  max-width: 100%;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 18px;
  font-weight: 500;
  line-height: 24px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-statParts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 4px;
  row-gap: 2px;
  align-content: center;
  width: 100%;
  min-width: 0;
}

.dsh-ai-usage-statPart {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px;
  min-width: 0;
}

.dsh-ai-usage-statPartLabel {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-statPartValue {
  min-width: 0;
  overflow-wrap: normal;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 11.5px;
  font-weight: 500;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-statRows {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  min-width: 0;
}

.dsh-ai-usage-statRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.dsh-ai-usage-statRowLabel {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 17px;
  white-space: nowrap;
}

.dsh-ai-usage-statRowValue {
  min-width: 0;
  overflow-wrap: normal;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 13px;
  font-weight: 500;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-panel {
  min-width: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
}

.dsh-ai-usage-panelHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  box-sizing: border-box;
  min-height: 36px;
  padding: 8px 12px;
}

.dsh-ai-usage-barChartHead {
  justify-content: flex-start;
  min-height: 34px;
  padding: 8px 12px 4px;
}

.dsh-ai-usage-panelTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}

.dsh-ai-usage-panelMeta {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-barChartContainer {
  padding: 0 10px 10px;
}

.dsh-ai-usage-barChartFrame {
  position: relative;
  min-width: 0;
}

.dsh-ai-usage-barChartSvg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  touch-action: pan-y;
}

.dsh-ai-usage-barChartEmpty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  padding: 24px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  text-align: center;
}

.dsh-ai-usage-axisText {
  fill: var(--dsw-alias-label-tertiary);
  font-family: inherit;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-gridLine {
  stroke: var(--dsw-alias-border-l4);
  stroke-width: 1;
}

.dsh-ai-usage-barBaseline {
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 1;
}

.dsh-ai-usage-bar {
  fill: color-mix(in srgb, var(--dsw-alias-state-business-primary) 72%, transparent);
}

.dsh-ai-usage-bar.dsh-ai-usage-barActive {
  fill: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-barSlot {
  fill: transparent;
  pointer-events: all;
  cursor: default;
  outline: none;
}

.dsh-ai-usage-barSlot:focus-visible {
  stroke: var(--dsw-alias-state-business-primary);
  stroke-width: 1;
}

.dsh-ai-usage-tooltip {
  position: absolute;
  top: 8px;
  z-index: 2;
  box-sizing: border-box;
  min-width: 170px;
  max-width: calc(100% - 16px);
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  pointer-events: none;
  transform: translateX(-50%);
}

.dsh-ai-usage-tooltipTitle {
  margin-bottom: 4px;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.dsh-ai-usage-tooltipValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tableWrap {
  overflow-x: auto;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-table {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-table th {
  padding: 8px 12px;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

.dsh-ai-usage-table th.dsh-ai-usage-num {
  text-align: right;
}

.dsh-ai-usage-table td {
  padding: 10px 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
  vertical-align: middle;
}

@media (hover: hover) {
  .dsh-ai-usage-table tbody tr:hover td {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-num {
  text-align: right;
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-tdName {
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.dsh-ai-usage-tdModel {
  min-width: 160px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}

.dsh-ai-usage-badge[data-tone='success'] {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.dsh-ai-usage-badge[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  color: var(--dsw-alias-state-warn-primary);
}

.dsh-ai-usage-badge[data-tone='business'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-badge[data-tone='error'] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-empty {
  padding: 40px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  text-align: center;
}

@media (max-width: 767px) {
  .dsh-ai-usage-content {
    padding-inline: 20px;
  }

  .dsh-ai-usage-filterDivider {
    display: none;
  }
}

@container (max-width: 760px) {
  .dsh-ai-usage-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dsh-ai-usage-stat + .dsh-ai-usage-stat {
    border-left: 0;
  }

  .dsh-ai-usage-stat:nth-child(even) {
    border-left: 0.5px solid var(--dsw-alias-border-l4);
  }

  .dsh-ai-usage-stat:nth-child(n + 3) {
    border-top: 0.5px solid var(--dsw-alias-border-l4);
  }
}

@container (max-width: 480px) {
  .dsh-ai-usage-stat {
    padding: 0 8px;
  }

  .dsh-ai-usage-statLabel {
    font-size: 12px;
    line-height: 16px;
  }

  .dsh-ai-usage-statValue {
    font-size: clamp(14px, 5.4cqw, 18px);
  }

  .dsh-ai-usage-statPartValue {
    font-size: clamp(10px, 3.4cqw, 11.5px);
  }
}

@container (max-width: 440px) {
  .dsh-ai-usage-statPart {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }

  .dsh-ai-usage-statPartLabel {
    line-height: 13px;
  }

  .dsh-ai-usage-statPartValue {
    align-self: stretch;
    line-height: 16px;
  }
}

@container (min-width: 761px) and (max-width: 880px) {
  .dsh-ai-usage-statPart {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }

  .dsh-ai-usage-statPartLabel {
    line-height: 13px;
  }

  .dsh-ai-usage-statPartValue {
    align-self: stretch;
    line-height: 16px;
  }
}
${CHART_CSS}`

const STYLE_ATTR = 'data-dsh-ai-usage'

/**
 * Inject the dashboard stylesheet into the document head.
 * @returns a disposer removing the injected `<style>` element.
 */
export function installStyles(): () => void {
  if (typeof document === 'undefined' || document.head === null) return () => {}
  const style = document.createElement('style')
  style.setAttribute(STYLE_ATTR, '')
  style.textContent = USAGE_PAGE_CSS
  document.head.appendChild(style)
  return () => { style.remove() }
}
