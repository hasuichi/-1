import type { GlobalVisual, Shot, AspectRatio, CameraMove, ShotSize } from '../types'
import { CAMERA_MOVES, SHOT_SIZE_SPECS } from './cinematography'

export const RATIO_MAP: Record<AspectRatio, string> = {
  '16:9': '16:9 横构图',
  '9:16': '9:16 竖构图',
  '1:1': '1:1 方构图',
  '4:3': '4:3 经典构图',
  '3:4': '3:4 竖构图',
  '21:9': '21:9 超宽银幕构图',
  '2:1': '2:1 宽银幕构图',
  '2.39:1': '2.39:1 影院宽银幕构图',
  '4:5': '4:5 竖版社媒构图',
  '5:4': '5:4 横版构图',
  '9:21': '9:21 全屏竖构图',
  '1:2': '1:2 长竖构图',
}

export const RATIO_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1024, height: 1024 },
  '4:3': { width: 1024, height: 768 },
  '3:4': { width: 768, height: 1024 },
  '21:9': { width: 1344, height: 576 },
  '2:1': { width: 1280, height: 640 },
  '2.39:1': { width: 1280, height: 536 },
  '4:5': { width: 864, height: 1080 },
  '5:4': { width: 1080, height: 864 },
  '9:21': { width: 720, height: 1680 },
  '1:2': { width: 720, height: 1440 },
}

export function buildPrompt(
  shot: Pick<Shot, 'shotSize' | 'cameraMove' | 'description'> & { brief?: string; lighting?: string },
  gv: GlobalVisual,
  aspectRatio: AspectRatio
): string {
  const sizeSpec = SHOT_SIZE_SPECS[shot.shotSize as ShotSize]
  const moveSpec = CAMERA_MOVES[shot.cameraMove as CameraMove]
  return [
    shot.brief ? `【画面简述（最高优先级）】${shot.brief}` : '',
    `【画面内容】${shot.description}`,
    `【景别】${shot.shotSize}${sizeSpec ? `（${sizeSpec.en} / ${sizeSpec.abbr}：${sizeSpec.frame}）` : ''}`,
    `【镜头运动】${shot.cameraMove}${moveSpec ? `（${moveSpec.en}：${moveSpec.usage}）` : ''}`,
    `【光线】${shot.lighting || gv.lighting}`,
    `【主体与场景】${gv.character}；${gv.scene}`,
    `【色彩与画风】${gv.colorTone}；${gv.styleKeywords.join('、')}`,
    `【画幅】${RATIO_MAP[aspectRatio]}`,
    `【负面】${gv.negativePrompt}`,
  ].filter(Boolean).join('；')
}
