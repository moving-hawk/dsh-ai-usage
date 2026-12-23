/**
 * Compact filter controls: time range, granularity, provider, and model are
 * all custom compact dropdowns (not native selects), and the custom dates use
 * a custom calendar panel instead of native date inputs. The date pickers are
 * only revealed below the toolbar while the custom range is selected.
 */
import { useState } from 'react'
import type { UsageFilterOptions, UsageGranularity } from '../../shared/types.ts'
import type { Translate } from '../locales.ts'
import { customRangeProblem, defaultGranularity, type QuickRange } from '../range.ts'
import type { UsageZoomBounds } from '../usage-state.ts'
import { DatePickerMenu } from './DatePickerMenu.tsx'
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
const MENU_START_DATE = 'dsh-ai-usage-filter-start-date'
const MENU_END_DATE = 'dsh-ai-usage-filter-end-date'
const CAPSULE_CLEAR_HINT_ID = 'dsh-ai-usage-capsule-clear-hint'

/**
 * Render the filter dropdowns for the usage query.
 * @param props - current value, available options, change callback, translator.
 * @returns filter controls and, only for the custom range, the date row.
 */
export function FilterBar({
  value,
  filters,
  onChange,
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
    onChange({ ...value, range, granularity: defaultGranularity(range) })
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
  const capsuleLabel = drilldownActive ? (drilldownDate ?? '') : rangeLabel
  const rangeDisplay = brushCapsuleActive
    ? `<${capsuleLabel}`
    : drilldownActive
      ? (drilldownDate ?? undefined)
      : undefined
  const capsuleClearLabel = brushCapsuleActive ? t('filter.brushClear') : t('filter.drilldownBack')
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
          onChange={(next) => { onChange({ ...value, granularity: next as UsageGranularity }) }}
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
      </div>
      {value.range === 'custom'
        ? (
            <div className="dsh-ai-usage-customRangeRow">
              <div className="dsh-ai-usage-customRange">
                <DatePickerMenu
                  id={MENU_START_DATE}
                  ariaLabel={t('filter.startDate')}
                  value={value.startDate}
                  invalid={rangeProblem !== null}
                  onChange={(startDate) => { onChange({ ...value, startDate }) }}
                  open={openMenu === MENU_START_DATE}
                  onOpenChange={openOnly(MENU_START_DATE)}
                  t={t}
                />
                <span className="dsh-ai-usage-rangeDash" aria-hidden="true">–</span>
                <DatePickerMenu
                  id={MENU_END_DATE}
                  ariaLabel={t('filter.endDate')}
                  value={value.endDate}
                  invalid={rangeProblem !== null}
                  onChange={(endDate) => { onChange({ ...value, endDate }) }}
                  open={openMenu === MENU_END_DATE}
                  onOpenChange={openOnly(MENU_END_DATE)}
                  t={t}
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
