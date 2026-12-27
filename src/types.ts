export type AspectRatio =
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:3'
  | '3:4'
  | '21:9'
  | '2:1'
  | '2.39:1'
  | '4:5'
  | '5:4'
  | '9:21'
  | '1:2'

export type ShotSize =
  | '大远景'
  | '远景'
  | '全景'
  | '中全景'
  | '中景'
  | '中近景'
  | '近景'
  | '特写'
  | '大特写'
export type CameraMove =
  | '固定机位'
  | '缓推'
  | '急推'
  | '缓拉'
  | '急拉'
  | '横摇'
  | '纵摇'
  | '横移'
  | '轨道平移'
  | '升降'
  | '环绕'
  | '前跟'
  | '后跟'
  | '侧跟'
  | '手持跟拍'
  | '甩镜'
  | '希区柯克变焦'
  | '航拍俯冲'
export type ImageStatus = 'idle' | 'loading' | 'done' | 'error' | 'needkey'
export type VisualStyle =
  | '写实'
  | '动画'
  | '国风'
  | '赛博朋克'
  | '水墨'
  | '日系动画'
  | '3D渲染'
  | '复古胶片'
  | '油画'
  | '蒸汽波'
  | '暗黑哥特'
  | '极简主义'
  | '波普艺术'
  | '像素风'
  | '水彩'
  | '黑白影调'
  | '超现实主义'
  | '自定义'
export type ShotCountMode = 'auto' | 'fixed' | 'random'
export type QualityTier = 'standard' | 'deep'
export type VideoCategory =
  | '电影'
  | '广告'
  | '纪录片'
  | '宣传片'
  | '短视频'
  | '音乐MV'
  | '预告片'
  | '剧情短片'
  | '教程科普'
  | 'Vlog'

export interface GlobalVisual {
  character: string
  scene: string
  colorTone: string
  lighting: string
  styleKeywords: string[]
  negativePrompt: string
  seed: number
}

export interface Shot {
  id: string
  no: string
  duration: number
  brief: string          // 画面简述：简单易懂地解释该镜画面内容，优先级最高
  shotSize: ShotSize
  cameraMove: CameraMove
  description: string
  lighting: string
  audio: string
  dialogue: string
  editingTip: string
  prompt: string
  promptSuggestion: string
  imageUrl: string
  imageStatus: ImageStatus
  imageError: string
}

export interface Storyboard {
  meta: {
    theme: string
    specificContent: string
    duration: number
    aspectRatio: AspectRatio
    videoCategory: VideoCategory
    hasCharacter: boolean
    selectedSuggestions: string[]
    enrichSuggestions: boolean
    style: VisualStyle
    customStyle: string
    mood: string
    shotCountMode: ShotCountMode
    fixedCount: number
    randomMin: number
    randomMax: number
    searchContext: string
    autoSearch: boolean
    defaultNarration: boolean
    qualityTier: QualityTier
    qualityMinutes: number
    pastedScript?: string
  }
  globalVisual: GlobalVisual
  shots: Shot[]
  createdAt: string
}

export interface ScriptModelConfig {
  enabled: boolean
  useForScript: boolean       // 剧本写作是否使用外接 AI
  useForStoryboard: boolean   // 分镜脚本写作是否使用外接 AI
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  timeoutMs: number
}

export interface GenerateParams {
  theme: string
  specificContent?: string
  scriptModel?: ScriptModelConfig
  generationSeed?: number
  duration: number
  aspectRatio: AspectRatio
  videoCategory?: VideoCategory
  hasCharacter?: boolean
  selectedSuggestions?: string[]
  enrichSuggestions?: boolean
  suggestionPool?: string[]
  extraItems?: string[]
  style: VisualStyle
  customStyle?: string
  mood: string
  shotCountMode?: ShotCountMode
  fixedCount?: number
  randomMin?: number
  randomMax?: number
  searchContext?: string
  autoSearch?: boolean
  defaultNarration?: boolean
  qualityTier?: QualityTier
  qualityMinutes?: number
  pastedScript?: string
}

export interface GenerationProgress {
  stage: string
  percent: number
  detail?: string
}
