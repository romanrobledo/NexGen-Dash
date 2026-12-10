import { useEffect } from 'react'

/**
 * useKeyboardInsetSync — exposes the visualViewport to CSS as three
 * variables so mobile chrome can pin itself to what's actually visible:
 *
 *   --vvh              = visualViewport.height (shrinks on keyboard open)
 *   --vvt              = visualViewport.offsetTop (non-zero when the
 *                        page scrolls under the visible area, which iOS
 *                        does when an input is focused)
 *   --kb-inset-bottom  = height of the obscured region below the
 *                        visualViewport. Equals the on-screen keyboard
 *                        height when it's up; 0 when it's down. Use this
 *                        to anchor sheets/bottom bars above the keyboard
 *                        on iOS Safari, where `position: fixed; bottom:0`
 *                        anchors to the LAYOUT viewport (behind the KB).
 *
 * Also toggles `body.keyboard-open` when EITHER a field is focused OR
 * the keyboard-size delta crosses a 100px threshold. Focus-based
 * detection catches cases where iOS Safari's URL bar also collapses and
 * the visualViewport delta ends up small — relying on delta alone leaves
 * the bottom nav stuck visible between the composer and the keyboard.
 *
 * Why not just `100dvh`? iOS Safari's `dvh` tracks the layout viewport
 * minus browser chrome but does NOT shrink when the keyboard opens.
 * visualViewport is the only reliable signal there.
 */
export function useKeyboardInsetSync(enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    if (!vv) return

    const root = document.documentElement
    const body = document.body

    const isTypingTarget = (el) => {
      if (!el) return false
      const tag = el.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return true
      // Rich-text editors mark their root with contenteditable.
      return el.isContentEditable === true
    }

    const update = () => {
      const h       = vv.height
      const offTop  = vv.offsetTop
      // The bit of the layout viewport the OS has hidden below the
      // visualViewport — virtually always the keyboard.
      const kbInset = Math.max(0, window.innerHeight - h - offTop)

      const focusOpen  = isTypingTarget(document.activeElement)
      const deltaOpen  = kbInset > 100
      const kbOpen     = focusOpen || deltaOpen

      root.style.setProperty('--vvh', `${h}px`)
      root.style.setProperty('--vvt', `${offTop}px`)
      root.style.setProperty('--kb-inset-bottom', `${kbInset}px`)
      body.classList.toggle('keyboard-open', kbOpen)
    }

    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    window.addEventListener('orientationchange', update)
    // Focus events fire even when the visualViewport delta is small
    // (which happens on iOS when the URL bar collapses simultaneously).
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    update()

    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      window.removeEventListener('orientationchange', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
      body.classList.remove('keyboard-open')
      root.style.removeProperty('--vvh')
      root.style.removeProperty('--vvt')
      root.style.removeProperty('--kb-inset-bottom')
    }
  }, [enabled])
}
