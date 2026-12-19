/**
 * Minimal in-memory TSX loader and React hook harness for client component
 * regression tests. No React runtime is installed in this repository, so the
 * tests transpile the source with the TypeScript compiler and render the
 * top-level component with a fake hook runtime.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export interface LoadedModule {
  exports: Record<string, any>
}

export interface JsxElement {
  type: unknown
  props: Record<string, any>
  key?: unknown
}

export interface HookHarness {
  react: Record<string, unknown>
  render<T>(component: (props: any) => T, props: unknown): T
  dispose(): void
}

export function createJsxRuntime(): Record<string, unknown> {
  const element = (type: unknown, props: Record<string, any>, key?: unknown): JsxElement => ({
    type,
    props: props ?? {},
    key,
  })
  return {
    Fragment: Symbol('Fragment'),
    jsx: element,
    jsxs: element,
  }
}

function resolveLocal(fromDir: string, spec: string): string {
  const base = path.resolve(fromDir, spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  throw new Error(`cannot resolve ${spec} from ${fromDir}`)
}

export function createLoader(reactMock: unknown, jsxRuntime: unknown): (file: string) => LoadedModule {
  const cache = new Map<string, LoadedModule>()
  const load = (file: string): LoadedModule => {
    const resolved = path.resolve(file)
    const cached = cache.get(resolved)
    if (cached !== undefined) return cached
    const source = fs.readFileSync(resolved, 'utf8')
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: resolved,
    }).outputText
    const module: LoadedModule = { exports: {} }
    cache.set(resolved, module)
    const localRequire = (spec: string): unknown => {
      if (spec === 'react') return reactMock
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (spec.startsWith('.')) return load(resolveLocal(path.dirname(resolved), spec)).exports
      throw new Error(`unexpected require: ${spec}`)
    }
    const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', output) as (
      exports: unknown,
      require: (spec: string) => unknown,
      module: LoadedModule,
      filename: string,
      dirname: string,
    ) => void
    fn(module.exports, localRequire, module, resolved, path.dirname(resolved))
    return module
  }
  return load
}

function sameDeps(previous: readonly unknown[] | undefined, deps: readonly unknown[]): boolean {
  return previous !== undefined
    && previous.length === deps.length
    && previous.every((value, index) => Object.is(value, deps[index]))
}

export function createHooks(): HookHarness {
  const slots: Array<Record<string, any>> = []
  let cursor = 0
  let pending: Array<{ slot: Record<string, any>; effect: () => void | (() => void) }> = []

  const react = {
    useState(initial: unknown): [unknown, (next: unknown) => void] {
      const index = cursor++
      if (slots[index] === undefined) {
        slots[index] = {
          kind: 'state',
          value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
        }
      }
      const slot = slots[index] as { value: unknown }
      return [slot.value, (next: unknown) => {
        slot.value = typeof next === 'function' ? (next as (value: unknown) => unknown)(slot.value) : next
      }]
    },
    useReducer(
      reducer: (state: unknown, action: unknown) => unknown,
      initialArg: unknown,
      init?: (arg: unknown) => unknown,
    ): [unknown, (action: unknown) => void] {
      const index = cursor++
      if (slots[index] === undefined) {
        slots[index] = {
          kind: 'reducer',
          value: init === undefined ? initialArg : init(initialArg),
          reducer,
        }
      }
      const slot = slots[index] as { value: unknown; reducer: (state: unknown, action: unknown) => unknown }
      return [slot.value, (action: unknown) => { slot.value = slot.reducer(slot.value, action) }]
    },
    useRef(initial: unknown): { current: unknown } {
      const index = cursor++
      if (slots[index] === undefined) slots[index] = { kind: 'ref', current: initial }
      return slots[index] as { current: unknown }
    },
    useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void {
      const index = cursor++
      const previous = slots[index] as { deps?: readonly unknown[]; cleanup?: () => void } | undefined
      const changed = previous === undefined
        || deps === undefined
        || !sameDeps(previous.deps, deps)
      if (previous === undefined) {
        slots[index] = { deps, cleanup: undefined }
      } else {
        previous.deps = deps
      }
      if (changed) pending.push({ slot: slots[index] as Record<string, any>, effect })
    },
  }

  const render = <T,>(component: (props: any) => T, props: unknown): T => {
    cursor = 0
    pending = []
    const tree = component(props)
    for (const job of pending) {
      if (typeof job.slot.cleanup === 'function') job.slot.cleanup()
      const cleanup = job.effect()
      job.slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
    return tree
  }

  const dispose = (): void => {
    for (const slot of slots) {
      if (slot !== undefined && typeof slot.cleanup === 'function') slot.cleanup()
    }
  }

  return { react, render, dispose }
}

export function findAllElements(
  node: unknown,
  predicate: (element: JsxElement) => boolean,
): JsxElement[] {
  const found: JsxElement[] = []
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return
    if (Array.isArray(value)) {
      for (const child of value) visit(child)
      return
    }
    const element = value as Partial<JsxElement>
    if (element.type !== undefined && element.props !== undefined) {
      const candidate = element as JsxElement
      if (predicate(candidate)) found.push(candidate)
      if (candidate.props.children !== undefined) visit(candidate.props.children)
    }
  }
  visit(node)
  return found
}

export function findElement(node: unknown, name: string): JsxElement | undefined {
  return findAllElements(node, element => typeof element.type === 'function' && element.type.name === name)[0]
}

export function collectText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(child => collectText(child)).join('')
  if (node !== null && typeof node === 'object') {
    const props = (node as Partial<JsxElement>).props
    return props?.children === undefined ? '' : collectText(props.children)
  }
  return ''
}
