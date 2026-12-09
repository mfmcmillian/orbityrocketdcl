import { Color, LoadingManager, MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three'
import type { Texture } from 'three'

export type PlanetSkin = {
  map: Texture
  /** Parts of the surface that shine on their own: lava, glowing forests. */
  glow?: Texture
  glowStrength: number
  atmosphere: Color
}

export type Assets = {
  /** Skins by planet size: `skins[0]` for small planets, `skins[1]` for large ones. */
  skins: [PlanetSkin[], PlanetSkin[]]
  rock: Texture
  nebulae: Texture[]
}

const SKINS = [
  [
    { name: 'desert', atmosphere: 0xff7a52, glow: false, glowStrength: 0 },
    { name: 'lava', atmosphere: 0xff5a1f, glow: true, glowStrength: 3.2 },
    { name: 'alien', atmosphere: 0xb866ff, glow: true, glowStrength: 2.2 }
  ],
  [
    { name: 'ocean', atmosphere: 0x45d9ff, glow: false, glowStrength: 0 },
    { name: 'gas', atmosphere: 0xffc98a, glow: false, glowStrength: 0 },
    { name: 'ice', atmosphere: 0xa8ecff, glow: false, glowStrength: 0 }
  ]
]

export function loadAssets(onProgress: (fraction: number) => void): Promise<Assets> {
  return new Promise((resolve, reject) => {
    const manager = new LoadingManager()
    const loader = new TextureLoader(manager)
    const color = (file: string): Texture => {
      const texture = loader.load(`textures/${file}.webp`)
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = 4
      return texture
    }

    const skins = SKINS.map((group) =>
      group.map((skin) => {
        const map = color(`planet_${skin.name}`)
        map.wrapS = RepeatWrapping
        return {
          map,
          glow: skin.glow ? color(`planet_${skin.name}_glow`) : undefined,
          glowStrength: skin.glowStrength,
          atmosphere: new Color(skin.atmosphere)
        }
      })
    ) as [PlanetSkin[], PlanetSkin[]]

    const rock = color('rock')
    rock.wrapS = rock.wrapT = RepeatWrapping
    rock.repeat.set(3, 2)

    const nebulae = ['blue', 'crimson', 'emerald'].map((name) => {
      const texture = color(`nebula_${name}`)
      texture.wrapS = texture.wrapT = MirroredRepeatWrapping
      return texture
    })

    manager.onProgress = (_url, loaded, total) => onProgress(loaded / total)
    manager.onLoad = () => resolve({ skins, rock, nebulae })
    manager.onError = (url) => reject(new Error(`Could not load ${url}`))
  })
}
