/**
 * Scoped stylesheet for the AI usage dashboard.
 *
 * Every selector is prefixed with `.dsh-ai-usage-` and every color, radius,
 * and font uses the host's `--dsw-*` / `--ds-*` theme variables so light and
 * dark themes work without plugin-specific overrides. The sheet is injected by
 * `installStyles()` and removed by the disposer when the plugin unloads.
 */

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
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 20px;
  margin-bottom: 16px;
  container-type: inline-size;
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

.dsh-ai-usage-pricingDetails {
  position: relative;
  flex: none;
}

.dsh-ai-usage-pricingSummary {
  box-sizing: border-box;
  height: 32px;
  padding: 0 8px 0 4px;
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 32px;
  white-space: nowrap;
  list-style-position: inside;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-pricingSummary:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-pricingDetails[open] .dsh-ai-usage-pricingSummary {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-pricingPanel {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  box-sizing: border-box;
  min-width: 210px;
  max-width: min(260px, calc(100vw - 40px));
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-pricingPanel p {
  margin: 0;
}

.dsh-ai-usage-pricingMeta {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-pricingPanel .dsh-ai-usage-button {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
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
.dsh-ai-usage-select:focus-visible,
.dsh-ai-usage-pricingSummary:focus-visible,
.dsh-ai-usage-detailsSummary:focus-visible {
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
  box-sizing: border-box;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
}

.dsh-ai-usage-stat {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-width: 0;
  padding: 10px 14px;
}

.dsh-ai-usage-stat + .dsh-ai-usage-stat {
  border-left: 0.5px solid var(--dsw-alias-border-l4);
}

.dsh-ai-usage-statLabel {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-statValueRow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
  margin-top: 2px;
}

.dsh-ai-usage-statValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 18px;
  font-weight: 500;
  line-height: 24px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-statNote {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-statDetails {
  margin-top: 2px;
}

.dsh-ai-usage-detailsSummary {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 18px;
  list-style-position: inside;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-detailsSummary:hover {
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-statDetails[open] .dsh-ai-usage-detailsSummary {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 8px;
  margin: 6px 0 0;
}

.dsh-ai-usage-splitItem {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-splitItem dt {
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}

.dsh-ai-usage-splitItem dd {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-statMeta {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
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

.dsh-ai-usage-barChartNote {
  margin: 0 0 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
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

.dsh-ai-usage-tooltipNote {
  margin-top: 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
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

  .dsh-ai-usage-actions {
    width: 100%;
    justify-content: space-between;
  }

  .dsh-ai-usage-pricingDetails {
    position: static;
  }

  .dsh-ai-usage-pricingPanel {
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    width: auto;
    min-width: 0;
    max-width: none;
  }
}

@container (max-width: 480px) {
  .dsh-ai-usage-actions {
    width: 100%;
    justify-content: space-between;
  }

  .dsh-ai-usage-pricingDetails {
    position: static;
  }

  .dsh-ai-usage-pricingPanel {
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    width: auto;
    min-width: 0;
    max-width: none;
  }
}
`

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
