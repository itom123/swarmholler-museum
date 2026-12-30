export const T = {
  skip: 'Skip to content',
  cancel: 'Cancel',
  copyFailed: 'Could not copy.',
  filterSections: 'Sections to search',
  prev: 'Previous',
  next: 'Next',
  pageOfTotal: 'Page {p} of {n}',
} as const

export function fill(template: string, vars: Record<string, string | number | null | undefined>) {
  return template.replace(/\{([a-z]+)\}/g, (m, k: string) => (vars[k] == null ? m : String(vars[k])))
}

export const pad = (n: number, w = 2) => String(n).padStart(w, '0')
