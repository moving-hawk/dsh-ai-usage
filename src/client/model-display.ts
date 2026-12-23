/**
 * Model-name display rule: show only the part after the last `/`, keeping the
 * original value when there is no slash or it ends with one. Search and query
 * values always keep the full raw model id.
 * @param model - raw model id.
 * @returns display-friendly short model name.
 */
export function modelDisplayName(model: string): string {
  const slash = model.lastIndexOf('/')
  if (slash < 0 || slash === model.length - 1) return model
  return model.slice(slash + 1)
}
