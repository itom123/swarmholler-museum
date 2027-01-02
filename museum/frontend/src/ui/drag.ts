import { useState, type DragEvent } from 'react'

type Spot = { key: string; isAfter: boolean }

export const landing = (from: number, to: number, isAfter: boolean) => {
  const at = to + (isAfter ? 1 : 0)
  return from >= 0 && from < at ? at - 1 : at
}

export function useDrag(drop: (from: string, to: string, isAfter: boolean) => void, axis: 'x' | 'y' = 'y') {
  const [held, hold] = useState<string | null>(null)
  const [over, setOver] = useState<Spot | null>(null)
  const end = () => {
    hold(null)
    setOver(null)
  }
  const isAfter = (event: DragEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return axis === 'x' ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2
  }
  const handle = (key: string) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', '')
      const item = event.currentTarget.closest('li')
      if (item) event.dataTransfer.setDragImage(item, 24, 24)
      hold(key)
    },
    onDragEnd: end,
  })
  const target = (key: string) => ({
    'data-held': held === key || undefined,
    'data-over': over?.key === key && held !== key ? (over.isAfter ? 'after' : 'before') : undefined,
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (held === null) return
      event.preventDefault()
      event.stopPropagation()
      const spot = { key, isAfter: isAfter(event) }
      setOver((now) => (now?.key === spot.key && now.isAfter === spot.isAfter ? now : spot))
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (held === null) return
      event.preventDefault()
      event.stopPropagation()
      if (held !== key) drop(held, key, isAfter(event))
      end()
    },
  })
  return { handle, target }
}
