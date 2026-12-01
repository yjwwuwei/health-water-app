import { Capacitor } from '@capacitor/core'

export function availableFeatures(input: {
  legacyImportBuild?: boolean
  cloudBuild: boolean
  configured: boolean
  localEdition: boolean
  android: boolean
  remindersPlugin: boolean
  poseBundled: boolean
  camera: boolean
  poseEnabled: boolean
}) {
  const cloud = input.cloudBuild && input.configured && !input.localEdition
  const reminders = input.android && input.remindersPlugin
  return {
    cloud,
    legacyCloudImport: cloud || Boolean(input.legacyImportBuild && input.configured && !input.localEdition),
    reminders,
    pose: input.poseBundled && input.camera && input.poseEnabled,
    canEnablePose: input.poseBundled && input.camera,
    localEdition: input.localEdition,
  }
}
export function capabilities(poseEnabled = false) {
  return availableFeatures({
    cloudBuild: __CLOUD_ENABLED__,
    legacyImportBuild: __LEGACY_IMPORT__,
    configured: __CLOUD_CONFIGURED__,
    localEdition: __VNEXT_ENABLED__,
    android: Capacitor.getPlatform() === 'android',
    remindersPlugin: Capacitor.isPluginAvailable('WaterReminders'),
    poseBundled: __POSE_BUNDLED__,
    camera: typeof navigator.mediaDevices?.getUserMedia === 'function',
    poseEnabled,
  })
}
