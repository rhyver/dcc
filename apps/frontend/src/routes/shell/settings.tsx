import { ArrowLeft, Plane } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { coreClient } from '@/lib/orpc'
import { resolvePathsForSave } from '@/lib/path-warnings'
import { Button } from '@/components/ui/button'
import { PathSettingsFields } from '@/components/path-settings-fields'
import { cn } from '@/lib/utils'
import { applyTheme, appThemes, defaultAppTheme, type AppTheme } from '@/lib/theme'

type AiProvider = 'openai' | 'anthropic' | 'openrouter'

const themeSwatches: Record<AppTheme, string[]> = {
  synthwave: ['#0b0014', '#ff00aa', '#9900ff', '#00ddff', '#47336a'],
  tactical: ['#0f0e0d', '#d9443a', '#9c6a33', '#e8b730', '#b3b5b7']
}

export function Settings() {
  const navigate = useNavigate()
  const [missionExportPath, setMissionExportPath] = useState<string>('')
  const [dcsInstallPath, setDcsInstallPath] = useState<string>('')
  const [detectedMissionExportPath, setDetectedMissionExportPath] = useState<string>('')
  const [detectedDcsInstallPath, setDetectedDcsInstallPath] = useState<string>('')
  const [enableDcsPersistence, setEnableDcsPersistence] = useState<boolean>(true)
  const [aiProvider, setAiProvider] = useState<AiProvider>('openai')
  const [aiApiKey, setAiApiKey] = useState<string>('')
  const [aiModel, setAiModel] = useState<string>('')
  const [enableAutoUpdate, setEnableAutoUpdate] = useState<boolean>(true)
  const [theme, setTheme] = useState<AppTheme>(defaultAppTheme)
  const [savedTheme, setSavedTheme] = useState<AppTheme>(defaultAppTheme)
  const [appVersion, setAppVersion] = useState<string>('')
  const [dcsInstallPathError, setDcsInstallPathError] = useState<string | null>(null)
  const [hasActiveCampaign, setHasActiveCampaign] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    coreClient.campaign.getSettings().then((settings) => {
      if (cancelled) {
        return
      }

      setMissionExportPath(settings.missionExportPath || '')
      setDcsInstallPath(settings.dcsInstallPath || '')
      setDetectedMissionExportPath(settings.detectedMissionExportPath ?? '')
      setDetectedDcsInstallPath(settings.detectedDcsInstallPath ?? '')
      setEnableDcsPersistence(settings.enableDcsPersistence ?? true)
      setAiProvider(settings.aiProvider ?? 'openai')
      setAiApiKey(settings.aiApiKey ?? '')
      setAiModel(settings.aiModel ?? '')
      setEnableAutoUpdate(!(settings.disableAutoUpdate ?? false))
      setTheme(settings.theme ?? defaultAppTheme)
      setSavedTheme(settings.theme ?? defaultAppTheme)
      setLoading(false)
    })
    coreClient.campaign.getActiveCampaign().then((campaign) => {
      if (!cancelled) {
        setHasActiveCampaign(campaign != null)
      }
    })
    window.api?.getAppVersion?.().then((version) => {
      if (!cancelled) {
        setAppVersion(version)
      }
    })

    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async () => {
    try {
      const paths = resolvePathsForSave(
        missionExportPath,
        dcsInstallPath,
        detectedMissionExportPath,
        detectedDcsInstallPath
      )

      await coreClient.campaign.saveSettings({
        missionExportPath: paths.missionExportPath || undefined,
        dcsInstallPath: paths.dcsInstallPath || undefined,
        enableDcsPersistence,
        aiProvider,
        aiApiKey: aiApiKey.trim() || undefined,
        aiModel: aiModel.trim() || undefined,
        disableAutoUpdate: !enableAutoUpdate,
        theme
      })
      setSavedTheme(theme)
      navigate(hasActiveCampaign ? '/' : '/new')
    } catch (error) {
      const message =
        error != null &&
        typeof error === 'object' &&
        'data' in error &&
        error.data != null &&
        typeof error.data === 'object' &&
        'message' in error.data &&
        typeof error.data.message === 'string'
          ? error.data.message
          : 'Failed to save settings.'
      setDcsInstallPathError(message)
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-synthwave-dark text-white">
      {/* Background */}
      <div className="absolute inset-0 z-0 bg-cover opacity-20" />
      <div className="absolute bottom-0 left-0 right-0 h-[40vh] bg-linear-to-t from-synthwave-pink via-synthwave-purple to-transparent opacity-30" />
      <div
        className="absolute inset-0 z-0 bg-cover bg-center opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--synthwave-pink) 1px, transparent 1px), linear-gradient(to bottom, var(--synthwave-pink) 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }}
      />

      <div className="relative z-10 flex h-full w-full items-start justify-center p-4 sm:p-6">
        <div className="flex h-full w-full max-w-2xl flex-col">
          <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-synthwave-pink/30 bg-black/50 p-4 backdrop-blur-sm sm:p-8">
            <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-2 sm:mb-6">
              <h2 className="retro-font text-2xl text-synthwave-cyan sm:text-3xl">SETTINGS</h2>
              <Button
                variant="ghost"
                onClick={() => {
                  // Leaving without saving drops the theme preview.
                  applyTheme(savedTheme)
                  navigate(hasActiveCampaign ? '/' : '/new')
                }}
                className="text-synthwave-pink hover:text-white"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                {hasActiveCampaign ? 'Back to Campaign' : 'Back'}
              </Button>
            </div>

            {loading ? (
              <div>Loading...</div>
            ) : (
              <div className="synthwave-scrollbar @container min-h-0 flex-1 overflow-y-auto pr-3 [scrollbar-gutter:stable]">
                <div className="space-y-6">
                  <PathSettingsFields
                    missionExportPath={missionExportPath}
                    dcsInstallPath={dcsInstallPath}
                    detectedMissionExportPath={detectedMissionExportPath}
                    detectedDcsInstallPath={detectedDcsInstallPath}
                    dcsInstallPathError={dcsInstallPathError}
                    onMissionExportPathChange={setMissionExportPath}
                    onDcsInstallPathChange={setDcsInstallPath}
                    onDcsInstallPathErrorChange={setDcsInstallPathError}
                  />

                  {/* AI settings are temporarily hidden; keep this block for re-enabling later.
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">AI Provider</label>
                <select
                  value={aiProvider}
                  onChange={(event) => setAiProvider(event.target.value as AiProvider)}
                  className="w-full rounded border border-gray-700 bg-gray-900 p-2 text-sm text-white"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
                <p className="text-xs text-gray-500">
                  Choose the provider used by AI Mission Generator chat and planning.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">AI API Key</label>
                <input
                  type="password"
                  value={aiApiKey}
                  onChange={(event) => setAiApiKey(event.target.value)}
                  className="w-full rounded border border-gray-700 bg-gray-900 p-2 text-sm text-white"
                  placeholder={
                    aiProvider === 'anthropic'
                      ? 'sk-ant-...'
                      : aiProvider === 'openrouter'
                        ? 'sk-or-...'
                        : 'sk-...'
                  }
                />
                <p className="text-xs text-gray-500">
                  Stored locally in app settings. Required for AI mission generation.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">AI Model (optional)</label>
                <select
                  value={aiModel}
                  onChange={(event) => setAiModel(event.target.value)}
                  className="w-full rounded border border-gray-700 bg-gray-900 p-2 text-sm text-white"
                >
                  <option value="">Default ({AI_DEFAULT_MODELS[aiProvider]})</option>
                  {AI_MODEL_OPTIONS[aiProvider].map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              </div>
              */}

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-300">Theme</label>
                    <div
                      className="grid grid-cols-1 gap-3 @sm:grid-cols-2"
                      role="radiogroup"
                      aria-label="Theme"
                    >
                      {appThemes.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={theme === option.id}
                          onClick={() => {
                            setTheme(option.id)
                            applyTheme(option.id)
                          }}
                          className={cn(
                            'rounded border bg-gray-900 p-3 text-left transition-colors',
                            theme === option.id
                              ? 'border-highlight-400 ring-1 ring-highlight-400/50'
                              : 'border-gray-700 hover:border-gray-500'
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <span className="flex overflow-hidden rounded-sm">
                              {themeSwatches[option.id].map((color) => (
                                <span
                                  key={color}
                                  className="h-4 w-3"
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                            </span>
                            <span className="text-sm font-medium text-gray-200">
                              {option.label}
                            </span>
                          </span>
                          <span className="mt-1.5 block text-xs text-gray-500">
                            {option.description}
                          </span>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-gray-500">
                      Colours of the interface and the map. Shown right away; saved with these
                      settings.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-300">DCS Persistence</label>
                    <label className="flex items-center gap-3 rounded border border-gray-700 bg-gray-900 p-3">
                      <input
                        type="checkbox"
                        checked={enableDcsPersistence}
                        onChange={(event) => setEnableDcsPersistence(event.target.checked)}
                        className="h-4 w-4 shrink-0 accent-highlight-400"
                      />
                      <span className="text-sm text-gray-200">
                        Enable MissionScripting persistence patch while app is running
                      </span>
                    </label>
                    <p className="text-xs text-gray-500">
                      When enabled, `sanitizeModule(&apos;io&apos;)` and
                      `sanitizeModule(&apos;lfs&apos;)` are temporarily disabled as soon as you save
                      these settings and restored on app exit.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-300">Mod Aircraft</label>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-gray-700 bg-gray-900 p-3">
                      <span className="min-w-0 flex-1 basis-48 text-sm text-gray-200">
                        Use aircraft from community mods installed in DCS
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/settings/mod-aircraft')}
                        className="shrink-0 border-synthwave-cyan/50 bg-transparent text-synthwave-cyan hover:bg-synthwave-cyan/10 hover:text-white"
                      >
                        <Plane className="h-4 w-4" />
                        Manage
                      </Button>
                    </div>
                    <p className="text-xs text-gray-500">
                      Added mod aircraft appear in the faction editor when creating a campaign.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-300">Automatic Updates</label>
                    <label className="flex items-center gap-3 rounded border border-gray-700 bg-gray-900 p-3">
                      <input
                        type="checkbox"
                        checked={enableAutoUpdate}
                        onChange={(event) => setEnableAutoUpdate(event.target.checked)}
                        className="h-4 w-4 shrink-0 accent-highlight-400"
                      />
                      <span className="text-sm text-gray-200">Enable automatic update checks</span>
                    </label>
                    <p className="text-xs text-gray-500">
                      When enabled, the app checks the update server on launch. Restart the app to
                      apply.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-300">Version</label>
                    <div className="rounded border border-gray-700 bg-gray-900 p-2 font-mono text-sm text-gray-200">
                      {appVersion || 'unknown'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 justify-end pt-4">
            <Button
              onClick={handleSave}
              disabled={loading}
              className="bg-synthwave-pink hover:bg-synthwave-pink/80 text-white retro-font"
            >
              SAVE SETTINGS
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
