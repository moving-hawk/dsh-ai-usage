/**
 * Client entry for `@moving-hawk/dsh-ai-usage`.
 *
 * Registers the sidebar panel entry and its main dashboard page, installs the
 * scoped stylesheet, and registers the localized dictionaries. Only `react`
 * and the Host-provided client services are required at runtime.
 */
import type { ComponentType } from 'react'
import { SidebarIcon } from './components/SidebarIcon.tsx'
import { UsagePage } from './components/UsagePage.tsx'
import { dictionaries, NS, type Translate } from './locales.ts'
import type { RpcConnection } from './rpc.ts'
import { installStyles } from './styles.ts'

/** Plugin identity used in diagnostics. */
export const name = 'ai-usage-client'

/** Required Client services: slot registry, locale registry, and Host RPC connection. */
export const inject = ['slots', 'locale', 'connection']

const PANEL_ID = 'ai-usage'

type Disposer = () => void

interface SlotRegisterOptions {
  name: string
  id?: string
  key?: string
  order?: number
  locale?: string
  label?: () => string
  inject?: () => object
}

interface ClientSlots {
  inject(name: string, setup: () => Disposer): Disposer
  register<P extends object>(options: SlotRegisterOptions, component: ComponentType<P>): Disposer
}

interface ClientLocale {
  register(namespace: string, dicts: Record<'en' | 'zh', Record<string, string>>): Disposer
  bind(namespace: string): Translate
}

interface ClientContext {
  slots: ClientSlots
  locale: ClientLocale
  connection: RpcConnection
  effect(callback: () => void | Disposer, label?: string): Disposer
}

/**
 * Mount the sidebar entry and the AI usage dashboard page.
 * @param ctx - browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'ai-usage: dictionaries')
  ctx.effect(() => installStyles(), 'ai-usage: styles')
  const t = ctx.locale.bind(NS)

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    locale: NS,
    label: () => t('nav.title'),
  }, SidebarIcon))

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ connection: ctx.connection }),
  }, UsagePage))
}
