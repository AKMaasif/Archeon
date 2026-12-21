import type { Category, Element } from '../../core/types'

const CATEGORY: Record<Category, string> = {
  wall: '#cfc7bb',
  slab: '#9ea7b1',
  column: '#8e98a3',
  beam: '#7f8a97',
  pipe: '#4fb3ff',
  duct: '#5ec8e5',
  tray: '#ffb300',
  equipment: '#b39ddb',
  generic: '#bcaaa4'
}

/** System colours follow common MEP colour coding so models read at a glance. */
const SYSTEM: Record<string, string> = {
  'chilled water': '#3d9bff',
  'fire sprinkler': '#ff5a5f',
  drainage: '#7cc35b',
  'supply air': '#5ec8e5',
  'extract air': '#d9a066',
  'lv power': '#ffb300',
  'domestic water': '#26c6da',
  gas: '#fdd835'
}

export function elementColor(el: Element): string {
  if (el.color) return el.color
  return SYSTEM[el.system?.toLowerCase()] ?? CATEGORY[el.category]
}

export const ACCENT = '#2f81f7'
export const HARD = '#ff4d4f'
export const CLEARANCE = '#ffb020'
export const PREVIEW_OK = '#36d399'
