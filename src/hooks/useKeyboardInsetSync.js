import { useEffect } from 'react'

/**
 * useKeyboardInsetSync — keeps `--app-height` and `body.keyboard-open`
 * in sync with the visualViewport so mobile chat screens can:
 *   - pin the composer to the keyboard's top edge
 *   - hide the bottom nav while the keyboard is up, restore it when it
 *     dismisses
 *
 * iOS Safari's `100dvh` doesn't shrink reliably on keyboard open, and
 * `position: fixed; bottom: 0` elements end up behind the keyboard.
 * visualViewport (available in iOS Safari 13+ and every modern mobile
 * browser) is the reliable signal.
 *
 * Mount once per page that needs it; auto-cleans up on unmount.
 */
export function useKeyboardInsetSync(enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    if (!vv) return

    const root = document.documentElement
    const body = document.body

    const update = () => {
      // Layout viewport height (stable) minus visualViewport height
      // (shrinks when keyboard is up). A threshold of 100px cuts false
      // positives from toolbar-collapse animations on iOS.
      const delta = window.innerHeight - vv.height
      const keyboardOpen = delta > 100
      body.classList.toggle('keyboard-open', keyboardOpen)
      root.style.setProperty('--app-height', `${vv.height}px`)
    }

    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    update()

    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      body.classList.remove('keyboard-open')
      root.style.removeProperty('--app-height')
    }
  }, [enabled])
}
