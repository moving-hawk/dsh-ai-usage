/**
 * Compact filter bar: quick time ranges, custom date range, granularity, and
 * provider/model selects. It is fully controlled by the page so every change
 * immediately refetches the query.
 */
import type { UsageFilterOptions, UsageGranularity } from '../../shared/types.ts'
import type { Translate } from '../locales.ts'
import { customRangeProblem, defaultGranularity, type QuickRange } from '../range.ts'

export interface FilterBarValue {
  range: QuickRange
  granularity: UsageGranularity
  startDate: string
  endDate: string
  provider: string
  model: string
}

export interface FilterBarProps {
  value: FilterBarValue
  filters: UsageFilterOptions
  onChange: (next: FilterBarValue) => void
  t: Translate
}

const RANGES: readonly QuickRange[] = ['24h', '7d', '30d', 'custom']
const GRANULARITIES: readonly UsageGranularity[] = ['hour', 'day']

/**
 * Render the filter controls for the usage query.
 * @param props - current value, available options, change callback, translator.
 * @returns filter bar element.
 */
export function FilterBar({ value, filters, onChange, t }: FilterBarProps) {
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

  const selectRange = (range: QuickRange): void => {
    onChange({ ...value, range, granularity: defaultGranularity(range) })
  }

  const selectProvider = (provider: string): void => {
    const providerModels = provider !== '' ? filters.modelsByProvider[provider] ?? [] : filters.models
    const model = value.model !== '' && !providerModels.includes(value.model) ? '' : value.model
    onChange({ ...value, provider, model })
  }

  return (
    <div className="dsh-ai-usage-filters">
      <div className="dsh-ai-usage-filterGroup" role="group" aria-label={t('filter.rangeLabel')}>
        <div className="dsh-ai-usage-filterTabs">
          {RANGES.map(range => (
            <button
              key={range}
              type="button"
              className={`dsh-ai-usage-chip${value.range === range ? ' dsh-ai-usage-chipActive' : ''}`}
              aria-pressed={value.range === range}
              onClick={() => { selectRange(range) }}
            >
              {t(`filter.range.${range}`)}
            </button>
          ))}
        </div>
        {value.range === 'custom'
          ? (
              <div className="dsh-ai-usage-customRange">
                <input
                  className="dsh-ai-usage-input"
                  type="date"
                  aria-label={t('filter.startDate')}
                  value={value.startDate}
                  aria-invalid={rangeProblem !== null}
                  onChange={(event) => { onChange({ ...value, startDate: event.target.value }) }}
                />
                <span className="dsh-ai-usage-rangeDash" aria-hidden="true">–</span>
                <input
                  className="dsh-ai-usage-input"
                  type="date"
                  aria-label={t('filter.endDate')}
                  value={value.endDate}
                  aria-invalid={rangeProblem !== null}
                  onChange={(event) => { onChange({ ...value, endDate: event.target.value }) }}
                />
              </div>
            )
          : null}
      </div>

      <span className="dsh-ai-usage-filterDivider" aria-hidden="true" />

      <div className="dsh-ai-usage-filterGroup" role="group" aria-label={t('filter.granularityLabel')}>
        <div className="dsh-ai-usage-filterTabs">
          {GRANULARITIES.map(granularity => (
            <button
              key={granularity}
              type="button"
              className={`dsh-ai-usage-chip${value.granularity === granularity ? ' dsh-ai-usage-chipActive' : ''}`}
              aria-pressed={value.granularity === granularity}
              onClick={() => { onChange({ ...value, granularity }) }}
            >
              {t(`filter.granularity.${granularity}`)}
            </button>
          ))}
        </div>
      </div>

      <span className="dsh-ai-usage-filterDivider" aria-hidden="true" />

      <div className="dsh-ai-usage-filterGroup">
        <select
          className="dsh-ai-usage-select"
          aria-label={t('filter.providerLabel')}
          value={value.provider}
          onChange={(event) => { selectProvider(event.target.value) }}
        >
          <option value="">{t('filter.providerAll')}</option>
          {providerChoices.map(provider => (
            <option key={provider} value={provider}>{provider}</option>
          ))}
        </select>
        <select
          className="dsh-ai-usage-select"
          aria-label={t('filter.modelLabel')}
          value={value.model}
          onChange={(event) => { onChange({ ...value, model: event.target.value }) }}
        >
          <option value="">{t('filter.modelAll')}</option>
          {modelChoices.map(model => (
            <option key={model} value={model}>{model}</option>
          ))}
        </select>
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
}
