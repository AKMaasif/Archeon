/** Lets store actions reach the live 3D view without importing it (avoids cycles). */
export interface ViewerHandle {
  fitAll(): void
  zoomTo(ids: string[]): void
  setView(v: 'top' | 'front' | 'right' | 'iso'): void
  screenshot(): string
}

let current: ViewerHandle | null = null
export const viewer = () => current
export const setViewer = (v: ViewerHandle | null) => {
  current = v
}
