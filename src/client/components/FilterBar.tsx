/**
 * Compact filter controls: time range, granularity, provider, and model are
 * all custom compact dropdowns (not native selects), and the custom dates use
 * compact numeric input capsules (with a two-digit hour segment and static
 * `:00` suffix in hourly mode). The date/time row is shown below the toolbar
 * for both `custom` ranges and temporary drill-down/zoom views.
 */
import { useState } from 'react'
import type { UsageFilterOptions, UsageGranularity } from '../../shared/types.ts'
import type { ChartMetric } from '../chart-scale.ts'
import type { Translate } from '../locales.ts'
import {
  customRangeProblem,
  defaultGranularity,
  normalizeDateInputForGranularity,
  type QuickRange,
} from '../range.ts'
import type { UsageZoomBounds } from '../usage-state.ts'
import { DateInput } from './DateInput.tsx'
import { HintBubble } from './HintBubble.tsx'
import { SelectMenu } from './SelectMenu.tsx'
import { buildWorkdirOptions } from '../workdir-options.ts'

export interface FilterBarValue {
  range: QuickRange
  granularity: UsageGranularity
  startDate: string
  endDate: string
  provider: string
  model: string
  /** `''` all workdirs, `'__uncategorized__'` uncategorized, else a normalized path. */
  workdir: string
  /** Exact window of an active hourly zoom; the filter bar leaves it untouched. */
  zoomBounds?: UsageZoomBounds | null
}

export interface FilterBarProps {
  value: FilterBarValue
  filters: UsageFilterOptions
  onChange: (next: FilterBarValue) => void
  /** Active chart/table metric perspective owned by the page. */
  metric: ChartMetric
  /** Switch between token and estimated-cost perspectives. */
  onMetricChange: (metric: ChartMetric) => void
  t: Translate
  /** Capsule label of an active chart drill-down or brush zoom. */
  drilldownDate?: string | null
  /** Clears the active drill-down / zoom and restores the previous view. */
  onClearDrilldown?: () => void
  /** Whether a chart brush selection is currently applied. */
  brushActive?: boolean
  /** Clears only the chart brush selection (leaving any drill-down intact). */
  onClearBrush?: () => void
}

const RANGES: readonly QuickRange[] = ['24h', '7d', '30d', 'all', 'custom']
const GRANULARITIES: readonly UsageGranularity[] = ['hour', 'day']

const MENU_RANGE = 'dsh-ai-usage-filter-range'
const MENU_GRANULARITY = 'dsh-ai-usage-filter-granularity'
const MENU_PROVIDER = 'dsh-ai-usage-filter-provider'
const MENU_MODEL = 'dsh-ai-usage-filter-model'
const MENU_WORKDIR = 'dsh-ai-usage-filter-workdir'
const INPUT_START_DATE = 'dsh-ai-usage-filter-start-date'
const INPUT_END_DATE = 'dsh-ai-usage-filter-end-date'
const CAPSULE_CLEAR_HINT_ID = 'dsh-ai-usage-capsule-clear-hint'

function MetricSwitchIcon() {
  return (
    <svg
      className="dsh-ai-usage-metricToggleIcon"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.5 5.25h10.25M10.5 2.75l2.5 2.5-2.5 2.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.5 10.75H3.25M5.5 8.25l-2.5 2.5 2.5 2.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Render the filter dropdowns for the usage query.
 * @param props - current value, available options, metric toggle, change callback, translator.
 * @returns filter controls and, only for the custom range, the date row.
 */
export function FilterBar({
  value,
  filters,
  onChange,
  metric,
  onMetricChange,
  t,
  drilldownDate,
  onClearDrilldown,
  brushActive = false,
  onClearBrush,
}: FilterBarProps) {
  // One menu may be open at a time; the open id lives here so each SelectMenu
  // stays a stateless controlled trigger.
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const rangeProblem = customRangeProblem(value)
  const rangeProblemKey = rangeProblem === 'missing'
    ? 'filter.customRangeMissing'
    : rangeProblem === 'order'
      ? 'filter.customRangeOrder'
      : 'filter.customRangeInvalid'
  const modelOptions = value.provider !== ''
    ? filters.modelsByProvider[value.provider] ?? []
    : filters.models
  const providerChoices = value.provider !== '' && !filters.providers.includes(value.provider)
    ? [value.provider, ...filters.providers]
    : filters.providers
  const modelChoices = value.model !== '' && !modelOptions.includes(value.model)
    ? [value.model, ...modelOptions]
    : modelOptions

  const rangeChoices = RANGES.map(range => ({ value: range, label: t(`filter.range.${range}`) }))
  const granularityChoices = GRANULARITIES.map(granularity => ({
    value: granularity,
    label: t(`filter.granularity.${granularity}`),
  }))
  const providerOptions = [
    { value: '', label: t('filter.providerAll') },
    ...providerChoices.map(provider => ({ value: provider, label: provider })),
  ]
  const modelMenuOptions = [
    { value: '', label: t('filter.modelAll') },
    ...modelChoices.map(model => ({ value: model, label: model })),
  ]
  const workdirMenuOptions = buildWorkdirOptions(
    filters.workdirs ?? [],
    value.workdir ?? '',
    {
      all: t('filter.workdirAll'),
      uncategorized: t('filter.workdirUncategorized'),
    },
  )

  const selectRange = (range: QuickRange): void => {
    const granularity = defaultGranularity(range)
    if (range === 'custom') {
      onChange({
        ...value,
        range,
        granularity,
        startDate: normalizeDateInputForGranularity(value.startDate, granularity, 0),
        endDate: normalizeDateInputForGranularity(value.endDate, granularity, 23),
      })
      return
    }
    onChange({ ...value, range, granularity })
  }

  const selectGranularity = (granularity: UsageGranularity): void => {
    if (granularity === value.granularity) return
    if (value.range === 'custom' || drilldownActive) {
      onChange({
        ...value,
        granularity,
        startDate: normalizeDateInputForGranularity(value.startDate, granularity, 0),
        endDate: normalizeDateInputForGranularity(value.endDate, granularity, 23),
      })
      return
    }
    onChange({ ...value, granularity })
  }

  const updateCustomDate = (patch: Partial<Pick<FilterBarValue, 'startDate' | 'endDate'>>): void => {
    onChange({
      ...value,
      // Editing the inputs inside a temporary range promotes it to a formal custom range.
      ...(drilldownActive ? { range: 'custom' as const } : {}),
      ...patch,
    })
  }

  const selectProvider = (provider: string): void => {
    const providerModels = provider !== '' ? filters.modelsByProvider[provider] ?? [] : filters.models
    const model = value.model !== '' && !providerModels.includes(value.model) ? '' : value.model
    onChange({ ...value, provider, model })
  }

  const openOnly = (menuId: string) => (nextOpen: boolean): void => {
    setOpenMenu(current => (nextOpen ? menuId : current === menuId ? null : current))
  }
  const drilldownActive = drilldownDate != null && onClearDrilldown !== undefined
  const brushCapsuleActive = brushActive && onClearBrush !== undefined
  const capsuleActive = drilldownActive || brushCapsuleActive
  const rangeLabel = t(`filter.range.${value.range}`)
  const capsuleLabel = drilldownActive ? t('filter.tempRange') : rangeLabel
  const rangeDisplay = brushCapsuleActive
    ? `<${capsuleLabel}`
    : drilldownActive
      ? capsuleLabel
      : undefined
  const capsuleClearLabel = brushCapsuleActive ? t('filter.brushClear') : t('filter.drilldownBack')
  const metricLabel = t(metric === 'tokens' ? 'chart.metricTokens' : 'chart.metricCost')
  const toggleMetric = (): void => {
    onMetricChange(metric === 'tokens' ? 'cost' : 'tokens')
  }
  const clearCapsule = (event: { stopPropagation: () => void }): void => {
    event.stopPropagation()
    if (brushCapsuleActive) onClearBrush?.()
    else onClearDrilldown?.()
  }
  const rangeMenu = (
    <SelectMenu
      id={MENU_RANGE}
      ariaLabel={t('filter.rangeLabel')}
      value={value.range}
      options={rangeChoices}
      displayValue={rangeDisplay}
      hideCaret={capsuleActive}
      onChange={(next) => { selectRange(next as QuickRange) }}
      open={openMenu === MENU_RANGE}
      onOpenChange={openOnly(MENU_RANGE)}
    />
  )

  return (
    <>
      <div className="dsh-ai-usage-filters">
        {capsuleActive
          ? (
              <span className="dsh-ai-usage-drilldownRange">
                {rangeMenu}
                {HintBubble({
                  id: CAPSULE_CLEAR_HINT_ID,
                  label: capsuleClearLabel,
                  placement: 'bottom',
                  className: 'dsh-ai-usage-capsuleClearHint',
                  bubbleClassName: 'dsh-ai-usage-capsuleClearBubble',
                  children: (
                    <button
                      type="button"
                      className="dsh-ai-usage-drilldownClear"
                      aria-label={capsuleClearLabel}
                      aria-describedby={CAPSULE_CLEAR_HINT_ID}
                      onClick={clearCapsule}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  ),
                })}
              </span>
            )
          : rangeMenu}
        <SelectMenu
          id={MENU_GRANULARITY}
          ariaLabel={t('filter.granularityLabel')}
          value={value.granularity}
          options={granularityChoices}
          onChange={(next) => { selectGranularity(next as UsageGranularity) }}
          open={openMenu === MENU_GRANULARITY}
          onOpenChange={openOnly(MENU_GRANULARITY)}
        />
        <SelectMenu
          id={MENU_PROVIDER}
          ariaLabel={t('filter.providerLabel')}
          value={value.provider}
          options={providerOptions}
          onChange={selectProvider}
          open={openMenu === MENU_PROVIDER}
          onOpenChange={openOnly(MENU_PROVIDER)}
        />
        <SelectMenu
          id={MENU_MODEL}
          ariaLabel={t('filter.modelLabel')}
          value={value.model}
          options={modelMenuOptions}
          onChange={(next) => { onChange({ ...value, model: next }) }}
          open={openMenu === MENU_MODEL}
          onOpenChange={openOnly(MENU_MODEL)}
        />
        <SelectMenu
          id={MENU_WORKDIR}
          ariaLabel={t('filter.workdirLabel')}
          value={value.workdir ?? ''}
          options={workdirMenuOptions}
          onChange={(next) => { onChange({ ...value, workdir: next }) }}
          open={openMenu === MENU_WORKDIR}
          onOpenChange={openOnly(MENU_WORKDIR)}
        />
        <button
          type="button"
          className="dsh-ai-usage-metricToggle"
          aria-label={t('chart.metricToggleAria', { metric: metricLabel })}
          onClick={toggleMetric}
        >
          <span className="dsh-ai-usage-metricToggleLabel">{metricLabel}</span>
          {MetricSwitchIcon()}
        </button>
      </div>
      {value.range === 'custom' || drilldownActive
        ? (
            <div className="dsh-ai-usage-customRangeRow">
              <div className="dsh-ai-usage-customRange">
                <DateInput
                  id={INPUT_START_DATE}
                  ariaLabel={t('filter.startDate')}
                  hourAriaLabel={t('filter.startHour')}
                  value={value.startDate}
                  granularity={value.granularity}
                  defaultHour={0}
                  invalid={rangeProblem !== null}
                  onChange={(startDate) => { updateCustomDate({ startDate }) }}
                />
                <span className="dsh-ai-usage-rangeDash" aria-hidden="true">–</span>
                <DateInput
                  id={INPUT_END_DATE}
                  ariaLabel={t('filter.endDate')}
                  hourAriaLabel={t('filter.endHour')}
                  value={value.endDate}
                  granularity={value.granularity}
                  defaultHour={23}
                  invalid={rangeProblem !== null}
                  onChange={(endDate) => { updateCustomDate({ endDate }) }}
                />
              </div>
              {rangeProblem === null
                ? null
                : (
                    <p className="dsh-ai-usage-filterHint" role="alert">
                      {t(rangeProblemKey)}
                    </p>
                  )}
            </div>
          )
        : null}
    </>
  )
}
