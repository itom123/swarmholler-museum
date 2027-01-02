import { ImageBitmapLoader } from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const MOST_PIXELS = 96e6
const AT_ONCE = 4

export function sizeWithin(width: number, height: number, most: number): [number, number] {
  const part = Math.min(1, Math.sqrt(most / (width * height)))
  return [Math.max(1, Math.floor(width * part)), Math.max(1, Math.floor(height * part))]
}

class LighterPictures extends ImageBitmapLoader {
  private busy = 0
  private readonly waiting: (() => void)[] = []
  private readonly most: number

  constructor(most: number) {
    super()
    this.most = most
  }

  load(address: string, onLoad?: (picture: ImageBitmap) => void, _?: unknown, onError?: (error: unknown) => void) {
    const next = () => {
      this.busy++
      void this.picture(address).then(onLoad, onError).finally(() => {
        this.busy--
        this.waiting.shift()?.()
      })
    }
    if (this.busy < AT_ONCE) next()
    else this.waiting.push(next)
  }

  private async picture(address: string) {
    const plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const
    const whole = await createImageBitmap(await (await fetch(address)).blob(), plain)
    const [resizeWidth, resizeHeight] = sizeWithin(whole.width, whole.height, this.most)
    if (resizeWidth === whole.width && resizeHeight === whole.height) return whole
    const small = await createImageBitmap(whole, { ...plain, resizeWidth, resizeHeight, resizeQuality: 'high' })
    whole.close()
    return small
  }
}

export function makeLighter(loader: GLTFLoader) {
  return loader.register((parser) => {
    const pictures = (parser.json as { images?: unknown[] }).images?.length ?? 0
    const own = parser as unknown as { textureLoader: object }
    if (pictures && 'isImageBitmapLoader' in own.textureLoader) own.textureLoader = new LighterPictures(MOST_PIXELS / pictures)
    return { name: 'lighter-pictures' }
  })
}
