import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { router } from './router'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/query'
import { loadModAircraft } from './lib/mod-aircraft'
import { coreClient } from './lib/orpc'
import { applyTheme, themeStore } from './lib/theme'

applyTheme(themeStore.getSnapshot().context.theme)
void coreClient.campaign.getSettings().then((settings) => applyTheme(settings.theme))

void loadModAircraft().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>
  )
})
