/**
 * Scoped stylesheet for the AI usage dashboard.
 *
 * Every selector is prefixed with `.dsh-ai-usage-` and every color, radius,
 * and font uses the host's `--dsw-*` / `--ds-*` theme variables so light and
 * dark themes work without plugin-specific overrides. The sheet is injected by
 * `installStyles()` and removed by the disposer when the plugin unloads.
 */

import { CHART_CSS } from './chart-styles.ts'
import { TOOLTIP_BOTTOM_RESERVE, TOOLTIP_EDGE_MARGIN } from './chart-sources.ts'

const MONO_FONT = 'var(--dsw-font-mono, var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace))'
const TOOLTIP_MAX_HEIGHT = `calc(100% - ${TOOLTIP_EDGE_MARGIN + TOOLTIP_BOTTOM_RESERVE}px)`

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
  max-width: calc(1440px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 32px;
}

.dsh-ai-usage-heading {
  position: relative;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 28px;
  margin-bottom: 12px;
  overflow: visible;
}

.dsh-ai-usage-headingRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  min-width: 0;
}

.dsh-ai-usage-heading h1 {
  flex: none;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  white-space: nowrap;
}

.dsh-ai-usage-toolbar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 8px 16px;
  min-width: 0;
}

.dsh-ai-usage-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dsh-ai-usage-customRangeRow {
  display: flex;
  flex: 1 0 100%;
  order: 10;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: -4px;
  min-width: 0;
}

.dsh-ai-usage-customRange {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.dsh-ai-usage-rangeDash {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-dateWrap {
  position: relative;
  display: inline-flex;
  flex: none;
  min-width: 0;
}

.dsh-ai-usage-dateTrigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  height: 34px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-dateTrigger:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-dateTrigger:focus {
  border-color: var(--dsw-alias-state-business-primary);
  outline: none;
}

.dsh-ai-usage-dateTrigger:focus-visible {
  border-color: var(--dsw-alias-state-business-primary);
  outline: none;
}

.dsh-ai-usage-dateValue {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dsh-ai-usage-dateValuePlaceholder {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-dateIcon {
  flex: none;
  color: var(--dsw-alias-label-secondary);
}

.dsh-ai-usage-datePanel {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 60;
  box-sizing: border-box;
  width: 256px;
  max-width: min(256px, calc(100vw - 32px));
  padding: 8px;
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2, #2b2d31));
  color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.08));
}

.dsh-ai-usage-datePanel[hidden] {
  display: none;
}

.dsh-ai-usage-dateHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-bottom: 4px;
}

.dsh-ai-usage-dateMonth {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  text-align: center;
  white-space: nowrap;
}

.dsh-ai-usage-dateNav {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-dateNav:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-dateNav:focus-visible,
.dsh-ai-usage-dateDay:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-dateGrid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}

.dsh-ai-usage-dateWeekday {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.dsh-ai-usage-dateDay {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-dateDay:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-dateDayOutside {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-dateDayToday {
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
}

.dsh-ai-usage-dateDaySelected,
.dsh-ai-usage-dateDaySelected:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, transparent);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}

.dsh-ai-usage-selectWrap {
  position: relative;
  display: inline-flex;
  flex: none;
  min-width: 0;
  max-width: 180px;
}

.dsh-ai-usage-selectTrigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  max-width: 100%;
  height: 34px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
  cursor: pointer;
}

.dsh-ai-usage-selectTrigger:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
}

@media (hover: hover) {
  .dsh-ai-usage-selectTrigger:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-selectTrigger:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-selectValue {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dsh-ai-usage-selectCaret {
  flex: none;
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-drilldownRange {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  min-width: 0;
  max-width: 180px;
  height: 34px;
  box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background-color: var(--dsw-alias-bg-layer-3);
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownRange:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-ai-usage-drilldownRange:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectWrap {
  height: 100%;
  max-width: 100%;
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger {
  height: 100%;
  max-width: 100%;
  gap: 0;
  padding: 0 2px 0 12px;
  border: 0;
  border-radius: var(--dsw-radius-md) 0 0 var(--dsw-radius-md);
  background: transparent;
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger:hover:not(:disabled) {
    background: transparent;
  }
}

.dsh-ai-usage-drilldownRange .dsh-ai-usage-selectTrigger:focus-visible {
  border-color: transparent;
}

.dsh-ai-usage-drilldownClear {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: 0 var(--dsw-radius-md) var(--dsw-radius-md) 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-drilldownClear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-drilldownClear:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-capsuleClearHint {
  align-self: stretch;
  height: 100%;
}

.dsh-ai-usage-capsuleClearHint > .dsh-ai-usage-hintBubble {
  z-index: 70;
  left: 0;
  right: auto;
  width: max-content;
  max-width: min(320px, calc(100vw - 24px));
  padding: 3px 8px;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  transform: none;
}

.dsh-ai-usage-selectMenu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 60;
  box-sizing: border-box;
  min-width: 140px;
  max-width: min(260px, calc(100vw - 32px));
  overflow: hidden;
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2, #2b2d31));
  color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.08));
}

.dsh-ai-usage-selectMenu[hidden] {
  display: none;
}

.dsh-ai-usage-selectMenu[data-placement='up'] {
  top: auto;
  bottom: calc(100% + 4px);
}

.dsh-ai-usage-selectMenu[data-align='right'] {
  left: auto;
  right: 0;
}

.dsh-ai-usage-selectMenuList {
  box-sizing: border-box;
  max-height: 320px;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 55%, transparent) transparent;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-track {
  margin: 8px 0;
  background: transparent;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 50%, transparent) padding-box;
}

.dsh-ai-usage-selectMenuList::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 72%, transparent) padding-box;
}

.dsh-ai-usage-selectOption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.dsh-ai-usage-selectOptionLabel {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (hover: hover) {
  .dsh-ai-usage-selectOption:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-selectOptionActive,
.dsh-ai-usage-selectOption[aria-selected='true'] {
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-selectOptionActive {
  background: var(--dsw-alias-interactive-bg-hover);
}

.dsh-ai-usage-selectCheck {
  flex: none;
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 1;
}

.dsh-ai-usage-dateTrigger[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}

.dsh-ai-usage-filterHint {
  flex-basis: 100%;
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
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
.dsh-ai-usage-pill:focus-visible,
.dsh-ai-usage-statusDot:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-refreshHint {
  flex: none;
}

.dsh-ai-usage-refreshButton {
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}

.dsh-ai-usage-refreshIcon {
  flex: none;
}

.dsh-ai-usage-refreshButton[aria-busy='true'] .dsh-ai-usage-refreshIcon {
  animation: dsh-ai-usage-spin 1s linear infinite;
}

@keyframes dsh-ai-usage-spin {
  to { transform: rotate(360deg); }
}

.dsh-ai-usage-pills {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-left: auto;
}

.dsh-ai-usage-pillWrap {
  position: relative;
  display: inline-flex;
  flex: none;
}

.dsh-ai-usage-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-pill:hover {
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 11%, transparent);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-pill:active {
  background: var(--dsw-alias-interactive-bg-active);
}

.dsh-ai-usage-pill.dsh-ai-usage-pillOpen {
  background: var(--dsw-alias-interactive-bg-active);
  color: var(--dsw-alias-label-primary);
}

.dsh-ai-usage-pillIcon {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-pillText {
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  box-sizing: border-box;
  min-width: 190px;
  max-width: min(260px, calc(100vw - 32px));
  padding: 10px 12px;
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.16), 0 1px 2px rgba(0, 0, 0, 0.08));
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-popover[hidden] {
  display: none;
}

.dsh-ai-usage-popoverTokens {
  min-width: 210px;
}

.dsh-ai-usage-popoverHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.dsh-ai-usage-popoverTitle {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

.dsh-ai-usage-popoverTotal {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-popoverDivider {
  height: 0.5px;
  margin: 8px 0;
  background: var(--dsw-alias-border-l4);
}

.dsh-ai-usage-popoverRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
  line-height: 20px;
}

.dsh-ai-usage-popoverLabel {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: nowrap;
}

.dsh-ai-usage-popoverValue {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-hint {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.dsh-ai-usage-hintBubble {
  position: absolute;
  left: 50%;
  z-index: 60;
  box-sizing: border-box;
  width: max-content;
  max-width: 240px;
  padding: 3px 7px;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-tooltip-bg, var(--dsh-tooltip-bg, #3f4248));
  color: var(--dsw-alias-tooltip-label, #ffffff);
  box-shadow: none;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  white-space: pre-line;
  overflow-wrap: anywhere;
  pointer-events: none;
  transform: translateX(-50%);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.12s ease, visibility 0.12s ease;
}

.dsh-ai-usage-hintBubbleTop {
  bottom: calc(100% + 6px);
}

.dsh-ai-usage-hintBubbleBottom {
  top: calc(100% + 6px);
}

.dsh-ai-usage-hint:hover > .dsh-ai-usage-hintBubble,
.dsh-ai-usage-hint:focus-within > .dsh-ai-usage-hintBubble,
.dsh-ai-usage-hint:has(> :focus-visible) > .dsh-ai-usage-hintBubble {
  opacity: 1;
  visibility: visible;
}

.dsh-ai-usage-refreshHint > .dsh-ai-usage-hintBubble {
  top: calc(100% + 6px);
  right: 0;
  left: auto;
  transform: none;
}

.dsh-ai-usage-statusHint {
  flex: none;
}

.dsh-ai-usage-statusHint > .dsh-ai-usage-hintBubble {
  top: 50%;
  bottom: auto;
  left: calc(100% + 8px);
  transform: translateY(-50%);
}

.dsh-ai-usage-statusDot {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-statusDot[data-tone='success'] {
  background: var(--dsw-alias-state-success-primary, #34d399);
}

.dsh-ai-usage-statusDot[data-tone='warn'] {
  background: var(--dsw-alias-state-warn-primary, #fbbf24);
}

.dsh-ai-usage-statusDot[data-tone='error'] {
  background: var(--dsw-alias-state-error-primary, #f87171);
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
  height: 26px;
  padding: 0 10px;
}

.dsh-ai-usage-body {
  container-type: inline-size;
}

.dsh-ai-usage-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: stretch;
  transition: opacity 150ms ease;
}

.dsh-ai-usage-layout.dsh-ai-usage-refreshing {
  opacity: 0.72;
}

@container (min-width: 1080px) {
  .dsh-ai-usage-layout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }
}

.dsh-ai-usage-loading {
  padding: 36px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 14px;
  text-align: center;
}

.dsh-ai-usage-panel {
  min-width: 0;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-settings-card-fill);
  transition: opacity 150ms ease;
}

.dsh-ai-usage-panel.dsh-ai-usage-refreshing {
  opacity: 0.72;
}

.dsh-ai-usage-tablePanel {
  display: flex;
  flex-direction: column;
  height: auto;
  max-height: 360px;
  min-height: 0;
  /* Strictly clip the table scrollbars and sticky header inside the rounded card. */
  overflow: hidden;
}

.dsh-ai-usage-panelHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  box-sizing: border-box;
  min-height: 34px;
  padding: 8px 12px;
}

.dsh-ai-usage-barChartHead {
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 34px;
  padding: 8px 12px 4px;
}

.dsh-ai-usage-barChartPanel {
  display: flex;
  flex-direction: column;
  height: 330px;
  min-height: 0;
}

@container (min-width: 1080px) {
  .dsh-ai-usage-tablePanel:not(.dsh-ai-usage-pricingPanel) {
    height: 330px;
  }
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
  fill: #60a5fa;
}

.dsh-ai-usage-bar.dsh-ai-usage-barActive {
  fill: #60a5fa;
  filter: brightness(1.08);
}

.dsh-ai-usage-barSlot {
  fill: transparent;
  pointer-events: all;
  cursor: default;
  outline: none;
}

.dsh-ai-usage-barSlot:focus-visible {
  stroke: #60a5fa;
  stroke-width: 1;
}

.dsh-ai-usage-tooltip {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  min-width: 0;
  max-height: ${TOOLTIP_MAX_HEIGHT};
  padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
  font-size: 11px;
  line-height: 15px;
  overflow: hidden;
  pointer-events: none;
}

.dsh-ai-usage-tooltipHeader {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 8px;
  align-items: start;
  min-width: 0;
}

.dsh-ai-usage-tooltipHeaderMeta,
.dsh-ai-usage-tooltipHeaderValues {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dsh-ai-usage-tooltipHeaderMeta {
  align-items: flex-start;
}

.dsh-ai-usage-tooltipHeaderValues {
  align-items: flex-end;
  text-align: right;
}

.dsh-ai-usage-tooltipHeaderMain {
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 14px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipHeaderValues .dsh-ai-usage-tooltipHeaderMain,
.dsh-ai-usage-tooltipHeaderValues .dsh-ai-usage-tooltipHeaderSub {
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tooltipHeaderSub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 13px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 14px;
  white-space: nowrap;
}

.dsh-ai-usage-tooltipValue {
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-size: 11px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
}

.dsh-ai-usage-tableSearch {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  box-sizing: border-box;
  padding: 8px 10px;
  border-top: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
  border-bottom: none;
  border-bottom-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-bottom-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  background: transparent;
}

.dsh-ai-usage-tableSearchField {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchField:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
}

.dsh-ai-usage-tableSearchIcon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchInput {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  outline: none;
}

.dsh-ai-usage-tableSearchInput::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.dsh-ai-usage-tableSearchClear {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-tableSearchClear:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-tableSearchClear:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-tableGroupMenu {
  flex: none;
  max-width: min(180px, 55%);
}

.dsh-ai-usage-tableGroupMenu .dsh-ai-usage-selectTrigger {
  gap: 6px;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background-color: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-tableEmpty {
  flex: 1;
  min-height: 0;
  padding: 28px 20px;
  border-top-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-top-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
}

.dsh-ai-usage-tableWrap {
  flex: 1;
  min-height: 0;
  overflow-x: auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-top-left-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  border-top-right-radius: calc(var(--dsw-radius-xl, 20px) - 1px);
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 55%, transparent) transparent;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-track {
  background: transparent;
  margin: 8px 0;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 50%, transparent) padding-box;
}

.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 72%, transparent) padding-box;
}

.dsh-ai-usage-table {
  width: 100%;
  min-width: 430px;
  border-collapse: collapse;
  font-size: 12px;
  line-height: 18px;
}

.dsh-ai-usage-table th {
  padding: 7px 6px;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-module-platform));
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

.dsh-ai-usage-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-module-platform));
  border-bottom: none;
  box-shadow: inset 0 -1px 0 var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
}

.dsh-ai-usage-table th:first-child,
.dsh-ai-usage-table td:first-child {
  padding-left: 10px;
}

.dsh-ai-usage-table th:last-child,
.dsh-ai-usage-table td:last-child {
  padding-right: 10px;
}

.dsh-ai-usage-table th.dsh-ai-usage-num {
  text-align: right;
}

.dsh-ai-usage-pricingModelHeader {
  white-space: nowrap;
}

.dsh-ai-usage-pricingSourceLink {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
  text-decoration: underline;
  text-decoration-style: dashed;
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
  text-underline-offset: 2px;
  cursor: pointer;
  transition: color 120ms ease, text-decoration-color 120ms ease;
}

.dsh-ai-usage-pricingSourceIcon {
  flex: none;
  width: 11px;
  height: 11px;
}

@media (hover: hover) {
  .dsh-ai-usage-pricingSourceLink:hover {
    color: var(--dsw-alias-label-primary);
    text-decoration-style: solid;
    text-decoration-color: currentColor;
  }
}

.dsh-ai-usage-pricingSourceLink:focus-visible {
  color: var(--dsw-alias-label-primary);
  text-decoration-style: solid;
  text-decoration-color: currentColor;
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: var(--dsw-radius-sm);
}

.dsh-ai-usage-sortButton {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.dsh-ai-usage-sortLabel {
  padding-bottom: 1px;
  border-bottom: 1px dashed color-mix(in srgb, var(--dsw-text-muted, var(--dsw-alias-label-tertiary)) 42%, transparent);
  transition: color 120ms ease, border-color 120ms ease;
}

@media (hover: hover) {
  .dsh-ai-usage-sortButton:hover .dsh-ai-usage-sortLabel,
  .dsh-ai-usage-table thead th:hover .dsh-ai-usage-sortLabel {
    color: var(--dsw-text, var(--dsw-alias-label-primary));
    border-bottom-style: solid;
    border-bottom-color: color-mix(in srgb, var(--dsw-text-muted, var(--dsw-alias-label-tertiary)) 72%, transparent);
  }
}

.dsh-ai-usage-sortButton:focus-visible .dsh-ai-usage-sortLabel {
  color: var(--dsw-text, var(--dsw-alias-label-primary));
  border-bottom-style: solid;
  border-bottom-color: var(--dsw-text-muted, var(--dsw-alias-label-secondary));
}

.dsh-ai-usage-sortButton:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: var(--dsw-radius-sm);
}

.dsh-ai-usage-sortIndicator {
  color: var(--dsw-alias-label-primary);
  font-size: 10px;
  line-height: 1;
}

.dsh-ai-usage-table td {
  padding: 7px 6px;
  color: var(--dsw-alias-label-primary);
  vertical-align: middle;
}

.dsh-ai-usage-table tbody td {
  border-top: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l3));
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

.dsh-ai-usage-tdModel {
  min-width: 110px;
}

.dsh-ai-usage-modelCell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.dsh-ai-usage-modelText {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dsh-ai-usage-modelName {
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  line-height: 17px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-modelProvider {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 15px;
  overflow-wrap: anywhere;
}

.dsh-ai-usage-tdTotal {
  text-align: right;
}

.dsh-ai-usage-cellMain {
  display: block;
  color: var(--dsw-alias-label-primary);
  font-family: ${MONO_FONT};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dsh-ai-usage-cellSub {
  display: block;
  margin-top: 1px;
  color: var(--dsw-alias-label-tertiary);
  font-family: ${MONO_FONT};
  font-size: 10px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.dsh-ai-usage-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}

@media (hover: hover) {
  .dsh-ai-usage-chip:hover {
    background: transparent;
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-ai-usage-chip.dsh-ai-usage-chipActive {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft);
}

.dsh-ai-usage-chip:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsh-ai-usage-filterTabs {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  box-sizing: border-box;
  padding: 2px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-interactive-bg-hover);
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

  .dsh-ai-usage-toolbar {
    justify-content: flex-start;
  }

  .dsh-ai-usage-pills {
    order: -1;
    width: 100%;
    margin-left: 0;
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
