import { createStore } from '@xstate/store'
import { useSelector } from '@xstate/store/react'
import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

export type AppTheme = NonNullable<z.infer<typeof schemas.campaign.settings>['theme']>

export const appThemes: { id: AppTheme; label: string; description: string }[] = [
  {
    id: 'synthwave',
    label: 'Synthwave',
    description: 'Neon pink and cyan on a purple map.'
  },
  {
    id: 'tactical',
    label: 'Tactical',
    description: 'Black, red and gold on a grey map, from the community campaign fork.'
  }
]

export const defaultAppTheme: AppTheme = 'synthwave'

// Map layers are drawn by MapLibre, which cannot read CSS variables.
export const mapPalettes: Record<
  AppTheme,
  { signal: string; accent: string; casing: string; outline: string }
> = {
  synthwave: { signal: '#ff00aa', accent: '#00ddff', casing: '#0b0014', outline: '#090512' },
  tactical: { signal: '#d9443a', accent: '#e8b730', casing: '#0f0e0d', outline: '#0b0a09' }
}

// Cached locally so the first frame already has the right colours; the app settings stay the
// source of truth and are applied once loaded.
const storageKey = 'dcc-theme'

function isAppTheme(value: unknown): value is AppTheme {
  return appThemes.some((theme) => theme.id === value)
}

function readCachedTheme(): AppTheme {
  try {
    const cached = window.localStorage.getItem(storageKey)
    return isAppTheme(cached) ? cached : defaultAppTheme
  } catch {
    return defaultAppTheme
  }
}

export const themeStore = createStore({
  context: { theme: readCachedTheme() },
  on: {
    setTheme: (context, event: { theme: AppTheme }) => ({ ...context, theme: event.theme })
  }
})

export function applyTheme(theme: AppTheme | undefined) {
  const next = isAppTheme(theme) ? theme : defaultAppTheme
  document.documentElement.dataset.theme = next
  try {
    window.localStorage.setItem(storageKey, next)
  } catch {
    // Storage can be unavailable; the attribute is enough for this session.
  }
  themeStore.trigger.setTheme({ theme: next })
}

export function useAppTheme() {
  return useSelector(themeStore, (state) => state.context.theme)
}

export function useMapPalette() {
  return mapPalettes[useAppTheme()]
}
