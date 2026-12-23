/**
 * Pure helpers that turn `filters.workdirs` into dropdown choices.
 *
 * The "all" option uses `''`; the uncategorized bucket (`''` from the Host)
 * uses {@link WORKDIR_FILTER_UNCATEGORIZED} so it never collides with "all".
 * Labels default to the last path segment and grow parent suffixes only when
 * basenames collide; the full normalized path rides along as the option title.
 */
import {
  WORKDIR_FILTER_UNCATEGORIZED,
  buildWorkdirLabels,
  workdirBasename,
} from '../shared/workdir.ts'

export interface WorkdirOption {
  value: string
  label: string
  title?: string
}

export interface WorkdirChoiceLabels {
  all: string
  uncategorized: string
}

/**
 * Build the workdir select options.
 * @param workdirs - normalized workdirs returned by the Host (`''` = uncategorized).
 * @param selected - current UI value (`''` all, sentinel uncategorized, or a path).
 * @param labels - localized labels for the all and uncategorized entries.
 * @returns ordered options: all, extra/known workdirs, uncategorized last.
 */
export function buildWorkdirOptions(
  workdirs: readonly string[],
  selected: string,
  labels: WorkdirChoiceLabels,
): WorkdirOption[] {
  const available = [...new Set(workdirs)]
  const hasUncategorized = available.includes('')
  const selectedIsPath = selected !== '' && selected !== WORKDIR_FILTER_UNCATEGORIZED
  const selectedPath = selectedIsPath && !available.includes(selected) ? selected : undefined
  const paths = [
    ...(selectedPath === undefined ? [] : [selectedPath]),
    ...available.filter(workdir => workdir !== ''),
  ]
  const displayLabels = buildWorkdirLabels(paths)
  const options: WorkdirOption[] = [{ value: '', label: labels.all }]
  for (const path of paths) {
    options.push({
      value: path,
      label: displayLabels.get(path) ?? (workdirBasename(path) || path),
      title: path,
    })
  }
  if (hasUncategorized || selected === WORKDIR_FILTER_UNCATEGORIZED) {
    options.push({
      value: WORKDIR_FILTER_UNCATEGORIZED,
      label: labels.uncategorized,
    })
  }
  return options
}
