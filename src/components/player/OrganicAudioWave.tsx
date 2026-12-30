'use client'

import { OrganicAudioTap } from '@/lib/player/organicAudioWave'
import { useEffect, useRef } from 'react'
import type { AudioVisualizerMode } from '@/hooks/usePlayerSettings'

interface OrganicAudioWaveProps {
  active: boolean
  mode: AudioVisualizerMode
  getAudio?: () => HTMLAudioElement | null
}

export default function OrganicAudioWave({ active, mode, getAudio }: OrganicAudioWaveProps) {
  const pathRef = useRef<SVGPathElement>(null)
  const activeRef = useRef(active)
  const reconcileRef = useRef<() => void>(() => {})

  useEffect(() => {
    activeRef.current = active
    reconcileRef.current()
  }, [active])

  useEffect(() => {
    const path = pathRef.current
    if (mode === 'off' || !getAudio || !path) return

    const tap = new OrganicAudioTap()
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

    let frame = 0
    let last = 0
    let running = false

    const draw = (time: number) => {
      if (!running) return

      if (time - last >= 1000 / 40) {
        last = time

        try {
          const data = tap.read(getAudio())
          if (data) path.setAttribute('d', data)
          path.style.opacity = data ? '0.98' : '0'
        } catch {
          path.style.opacity = '0'
        }
      }

      frame = requestAnimationFrame(draw)
    }

    const stopDrawing = () => {
      running = false
      cancelAnimationFrame(frame)
      path.style.opacity = '0'
      tap.resetEnvelope()
    }

    const reconcile = () => {
      const enabled =
        activeRef.current &&
        !document.hidden &&
        !(mode === 'auto' && motion.matches)

      if (!enabled) {
        stopDrawing()
      } else if (!running) {
        running = true
        last = 0
        tap.resume()
        frame = requestAnimationFrame(draw)
      }
    }

    reconcileRef.current = reconcile

    const resume = () => tap.resume()

    motion.addEventListener('change', reconcile)
    document.addEventListener('visibilitychange', reconcile)
    document.addEventListener('pointerdown', resume)
    document.addEventListener('keydown', resume)

    reconcile()

    return () => {
      reconcileRef.current = () => {}
      motion.removeEventListener('change', reconcile)
      document.removeEventListener('visibilitychange', reconcile)
      document.removeEventListener('pointerdown', resume)
      document.removeEventListener('keydown', resume)
      stopDrawing()
      tap.destroy()
    }
  }, [mode, getAudio])

  if (mode === 'off' || !getAudio) return null

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute -inset-[25%] h-[150%] w-[150%] overflow-visible"
      viewBox="0 0 120 120"
      style={{ visibility: active ? 'visible' : 'hidden' }}
    >
      <path
        ref={pathRef}
        fill="none"
        className="stroke-accent"
        strokeWidth="2.2"
        strokeLinejoin="round"
        style={{ opacity: 0 }}
      />
    </svg>
  )
}
