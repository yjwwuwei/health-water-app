import { expect, it } from 'vitest'
import { availableFeatures } from '../../src/app/capabilities'
const web = {
  cloudBuild: false,
  configured: false,
  localEdition: true,
  android: false,
  remindersPlugin: false,
  poseBundled: false,
  camera: false,
  poseEnabled: false,
}
it('keeps optional services unavailable without config, adapter, resource or opt-in', () => {
  expect(availableFeatures(web)).toMatchObject({ cloud: false, reminders: false, pose: false })
  expect(availableFeatures({ ...web, cloudBuild: true, configured: true, android: true })).toMatchObject({
    cloud: false,
    reminders: false,
  })
  expect(availableFeatures({ ...web, localEdition: false, cloudBuild: true })).toMatchObject({ cloud: false })
  expect(availableFeatures({ ...web, poseBundled: true, camera: true })).toMatchObject({
    canEnablePose: true,
    pose: false,
  })
  expect(
    availableFeatures({
      ...web,
      localEdition: false,
      cloudBuild: true,
      configured: true,
      android: true,
      remindersPlugin: true,
      poseBundled: true,
      camera: true,
      poseEnabled: true,
    }),
  ).toMatchObject({ cloud: true, reminders: true, pose: true })
})

it('permits explicitly configured v3 legacy import without enabling persistent cloud sync', () => {
  expect(
    availableFeatures({ ...web, localEdition: false, legacyImportBuild: true, configured: true }),
  ).toMatchObject({ cloud: false, legacyCloudImport: true })
})
