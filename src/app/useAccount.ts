import { capabilities } from './capabilities'
import { useEffect } from 'react'
import type { Profile } from '../core/types'
import { errorMessage } from '../core/error'
export function useAccount(
  ready: boolean,
  switchProfile: (profile: Profile) => void,
  setMessage: (value: string) => void,
) {
  useEffect(() => {
    if (!ready || !capabilities().cloud) return
    let active = true
    let unsubscribe: (() => void) | undefined
    void import('../cloud/firebase')
      .then((cloud) => {
        if (active && cloud.configured)
          unsubscribe = cloud.watchAuth((user) => {
            if (active) switchProfile(user ? `user:${user.uid}` : 'guest')
          })
      })
      .catch((e) => {
        if (active) setMessage(errorMessage(e))
      })
    return () => {
      active = false
      unsubscribe?.()
    }
  }, [ready, switchProfile, setMessage])
}
