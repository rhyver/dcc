import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

type PathSettingsFieldsProps = {
  missionExportPath: string
  dcsInstallPath: string
  detectedMissionExportPath: string
  detectedDcsInstallPath: string
  dcsInstallPathError: string | null
  onMissionExportPathChange: (path: string) => void
  onDcsInstallPathChange: (path: string) => void
  onDcsInstallPathErrorChange: (message: string | null) => void
}

export function PathSettingsFields({
  missionExportPath,
  dcsInstallPath,
  detectedMissionExportPath,
  detectedDcsInstallPath,
  dcsInstallPathError,
  onMissionExportPathChange,
  onDcsInstallPathChange,
  onDcsInstallPathErrorChange
}: PathSettingsFieldsProps) {
  const handleBrowseMissionExportPath = async () => {
    const path = await window.api?.selectDirectory()
    if (path) {
      onMissionExportPathChange(path)
    }
  }

  const handleBrowseDcsInstallPath = async () => {
    const result =
      typeof window.api?.selectDcsInstallDirectory === 'function'
        ? await window.api.selectDcsInstallDirectory()
        : await window.api?.selectDirectory().then((path) =>
            path == null
              ? null
              : {
                  path,
                  valid: true,
                  message: null
                }
          )
    if (!result) {
      return
    }
    if (!result.valid) {
      onDcsInstallPathErrorChange(result.message)
      return
    }
    onDcsInstallPathErrorChange(null)
    onDcsInstallPathChange(result.path)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">Mission Export Path</label>
        <div className="flex gap-2">
          <div className="flex min-h-9 min-w-0 flex-1 items-center rounded border border-gray-700 bg-gray-900 px-2 py-1 font-mono text-sm">
            <span className="min-w-0 wrap-anywhere">
              {missionExportPath || detectedMissionExportPath || 'Not set'}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleBrowseMissionExportPath()}
            className="shrink-0 border-synthwave-purple text-synthwave-cyan hover:bg-synthwave-purple/20"
          >
            Browse...
          </Button>
        </div>
        {!missionExportPath && !detectedMissionExportPath ? (
          <div className="flex items-center gap-2 rounded border border-amber-400/60 bg-amber-950/60 px-2 py-1.5 text-xs text-amber-100">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>No path set and no DCS Saved Games folder was found.</span>
          </div>
        ) : null}
        <p className="text-xs text-gray-500">
          Folder where generated mission files are saved (for example your DCS Saved Games Missions
          folder).
        </p>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">DCS Install Path</label>
        <div className="flex gap-2">
          <div className="flex min-h-9 min-w-0 flex-1 items-center rounded border border-gray-700 bg-gray-900 px-2 py-1 font-mono text-sm">
            <span className="min-w-0 wrap-anywhere">
              {dcsInstallPath || detectedDcsInstallPath || 'Not set'}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleBrowseDcsInstallPath()}
            className="shrink-0 border-synthwave-purple text-synthwave-cyan hover:bg-synthwave-purple/20"
          >
            Browse...
          </Button>
        </div>
        {!dcsInstallPath && !detectedDcsInstallPath ? (
          <div className="flex items-center gap-2 rounded border border-amber-400/60 bg-amber-950/60 px-2 py-1.5 text-xs text-amber-100">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>No path set and no DCS World install was found.</span>
          </div>
        ) : null}
        {dcsInstallPathError ? (
          <div className="flex items-center gap-2 rounded border border-red-400/60 bg-red-950/60 px-2 py-1.5 text-xs text-red-100">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-300" />
            <span className="min-w-0 wrap-anywhere">{dcsInstallPathError}</span>
          </div>
        ) : null}
        <p className="text-xs text-gray-500">
          DCS World install root — the folder that contains `bin\DCS.exe` or `bin\DCS_server.exe`.
        </p>
      </div>
    </div>
  )
}
