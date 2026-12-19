/**
 * Compact filter controls: time range, granularity, provider, and model are
 * all compact dropdowns. The custom dates are only revealed below the toolbar
 * while the custom range is selected.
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

const RANGES: readonly QuickRange[] = ['24h', '7d', '30d', 'all', 'custom']
const GRANULARITIES: readonly UsageGranularity[] = ['hour', 'day']

/**
 * Render the filter dropdowns for the usage query.
 * @param props - current value, available options, change callback, translator.
 * @returns filter controls and, only for the custom range, the date row.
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
    <>
      <div className="dsh-ai-usage-filters">
        <select
          className="dsh-ai-usage-select dsh-ai-usage-filterSelect"
          aria-label={t('filter.rangeLabel')}
          value={value.range}
          onChange={(event) => { selectRange(event.target.value as QuickRange) }}
        >
          {RANGES.map(range => (
            <option key={range} value={range}>{t(`filter.range.${range}`)}</option>
          ))}
        </select>
        <select
          className="dsh-ai-usage-select dsh-ai-usage-filterSelect"
          aria-label={t('filter.granularityLabel')}
          value={value.granularity}
          onChange={(event) => { onChange({ ...value, granularity: event.target.value as UsageGranularity }) }}
        >
          {GRANULARITIES.map(granularity => (
            <option key={granularity} value={granularity}>{t(`filter.granularity.${granularity}`)}</option>
          ))}
        </select>
        <select
          className="dsh-ai-usage-select dsh-ai-usage-filterSelect"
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
          className="dsh-ai-usage-select dsh-ai-usage-filterSelect"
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
      {value.range === 'custom'
        ? (
            <div className="dsh-ai-usage-customRangeRow">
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
