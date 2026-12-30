import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark'
import type { Object3D, WebGLRenderer } from 'three'

export type Sorter = Object3D & { activeSplats: number; dispose: () => void }

export function sorter(renderer: WebGLRenderer, onDirty: () => void): Sorter {
  return new SparkRenderer({ renderer, onDirty })
}

export async function splats(file: ArrayBuffer): Promise<Object3D & { dispose: () => void }> {
  const mesh = new SplatMesh({ fileBytes: file, fileName: 'room.ply', raycastable: false })
  await mesh.initialized
  return mesh
}
