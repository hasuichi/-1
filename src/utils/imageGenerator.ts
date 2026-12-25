import type { AspectRatio, GlobalVisual } from '../types'
import { generateImage, getLlmDefaults, LlmClientError } from '../llm/client'
import { RATIO_SIZE } from './prompt'

export type ImageEngineProvider = 'pollinations' | 'pollinations-pro' | 'openai-compatible'

export interface ImageEngineConfig {
  provider: ImageEngineProvider
  model: string
  baseUrl: string
  apiKey: string
}

export interface ImageRequestParams {
  prompt: string
  aspectRatio: AspectRatio
  seed: number
  no: string
  theme: string
  negativePrompt?: string
}

export interface ImageEngineResult {
  ok: boolean
  imageUrl?: string
  engine?: string
  code?: string
  error?: string
}

// 默认接口地址与兼容生图模型由接入层按 PROVIDER 统一映射
const LLM_DEFAULTS = getLlmDefaults()

export const DEFAULT_IMAGE_ENGINE: ImageEngineConfig = {
  provider: 'pollinations',
  model: 'flux',
  baseUrl: LLM_DEFAULTS.baseUrl,
  apiKey: '',
}

const STORAGE_KEY = 'storyboard_image_engine_v1'

// 兼容生图预设：仅 Qwen / GLM 提供官方 OpenAI 兼容生图；DeepSeek / Kimi 需用户自填兼容端点
const IMAGE_COMPATIBLE_MODEL = LLM_DEFAULTS.imageModel || 'gpt-image-1'
const IMAGE_COMPATIBLE_LABEL = LLM_DEFAULTS.imageModel
  ? `${LLM_DEFAULTS.label} 文生图`
  : '自定义 OpenAI 兼容生图接口'

// 高精度模型预设：新端点在配置 Key 后可用，prompt 遵循度显著高于默认 flux.1-schnell
export const IMAGE_MODEL_PRESETS: Array<{
  label: string
  provider: ImageEngineProvider
  model: string
  desc: string
}> = [
  { label: '免费 FLUX（免 Key）', provider: 'pollinations', model: 'flux', desc: '零配置即用，独立负向提示词，稳定性最好' },
  { label: 'Z-Image Turbo（高清推荐）', provider: 'pollinations-pro', model: 'zimage', desc: '阿里通义 Z-Image，文字遵循度与画面锐度明显提升' },
  { label: 'FLUX.1.1 Pro（电影质感）', provider: 'pollinations-pro', model: 'flux.1.1-pro', desc: 'Black Forest Labs 专业版，构图与细节更准确' },
  { label: 'FLUX.2 Klein', provider: 'pollinations-pro', model: 'flux.2-klein-4b', desc: '高分辨率与语义理解均衡' },
  { label: `${IMAGE_COMPATIBLE_LABEL}（OpenAI 兼容）`, provider: 'openai-compatible', model: IMAGE_COMPATIBLE_MODEL, desc: '经 src/llm/client.ts 直连兼容 /images/generations 接口' },
]

export function loadImageEngineConfig(): ImageEngineConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_IMAGE_ENGINE }
    const parsed = JSON.parse(raw) as Partial<ImageEngineConfig>
    const provider: ImageEngineProvider =
      parsed.provider === 'pollinations-pro' || parsed.provider === 'openai-compatible'
        ? parsed.provider
        : 'pollinations'
    // 旧版 OpenAI 地址与模型名自动迁移到当前 PROVIDER 的默认生图配置
    const legacyOpenAI = typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() === 'https://api.openai.com/v1'
    return {
      provider,
      model: legacyOpenAI ? IMAGE_COMPATIBLE_MODEL
        : (typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_IMAGE_ENGINE.model),
      baseUrl: legacyOpenAI ? DEFAULT_IMAGE_ENGINE.baseUrl
        : (typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : DEFAULT_IMAGE_ENGINE.baseUrl),
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    }
  } catch {
    return { ...DEFAULT_IMAGE_ENGINE }
  }
}

export function saveImageEngineConfig(config: ImageEngineConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    // 忽略隐私模式下的存储失败
  }
}

// 负向约束必须走 negative_prompt 参数，不能混进正向提示词：
// 扩散模型对「不要文字」中的「文字」同样会产生注意力，导致画中出现水印或字幕
export function buildNegativePrompt(gv: GlobalVisual, noCharacter: boolean): string {
  const base = [
    ...(noCharacter ? ['人物', '人脸', '手部', '人形', '剪影'] : ['多余肢体', '错乱五官', '畸形手指']),
    '文字', '水印', '字幕', 'logo', '分镜边框', '多格拼贴', '画中画',
    '低清晰度', '模糊', '噪点', '过曝', '严重变形',
  ]
  const custom = gv.negativePrompt
    .split(/[,，、；;]/)
    .map(s => s.replace(/^(不要|禁止|不得|避免|不含|无)[:：]?\s*/, '').trim())
    .filter(s => {
      if (s.length < 2 || s.length > 18) return false
      const personWord = /^(人物|她|他|双手|面部|脚步|衣摆|发丝|指尖)$/.test(s)
      return personWord ? noCharacter : true
    })
  return Array.from(new Set([...base, ...custom])).slice(0, 24).join(', ')
}

function freePollinationsUrl(params: ImageRequestParams, negativePrompt: string): string {
  const { width, height } = RATIO_SIZE[params.aspectRatio]
  const prompt = params.prompt.slice(0, 720)
  const seed = (params.seed || 1) + (Number(params.no) || 0) * 13
  const query = new URLSearchParams({
    width: String(width),
    height: String(height),
    seed: String(seed),
    nologo: 'true',
    model: 'flux',
    negative_prompt: negativePrompt,
  })
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${query.toString()}`
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(blob)
  })
}

function isImageResponse(blob: Blob): boolean {
  return blob.type.startsWith('image/') || blob.size > 1024
}

async function fetchAuthenticatedImage(url: string, apiKey: string, init?: RequestInit): Promise<ImageEngineResult> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      Authorization: `Bearer ${apiKey}`,
    },
  })
  if (!res.ok) {
    return { ok: false, error: `图像服务返回 ${res.status}`, code: res.status === 401 || res.status === 402 ? 'IMAGE_KEY_INVALID' : undefined }
  }
  const blob = await res.blob()
  if (!isImageResponse(blob)) return { ok: false, error: '图像服务未返回有效图片' }
  return { ok: true, imageUrl: await blobToDataUrl(blob) }
}

async function generatePollinationsPro(
  params: ImageRequestParams,
  config: ImageEngineConfig,
  negativePrompt: string
): Promise<ImageEngineResult> {
  const apiKey = config.apiKey.trim()
  if (!apiKey) return { ok: false, code: 'NO_IMAGE_KEY', error: '未配置 Pollinations API Key' }
  const { width, height } = RATIO_SIZE[params.aspectRatio]
  const seed = (params.seed || 1) + (Number(params.no) || 0) * 13
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(params.prompt.slice(0, 900))}`
    + `?${new URLSearchParams({
      model: config.model || 'zimage',
      width: String(width),
      height: String(height),
      seed: String(seed),
      negative_prompt: negativePrompt,
      nologo: 'true',
    }).toString()}`
  try {
    const res = await fetchAuthenticatedImage(url, apiKey)
    if (res.ok) return { ...res, engine: `Pollinations · ${config.model || 'zimage'}` }
    return res
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '高清图像服务连接失败' }
  }
}

async function generateOpenAICompatible(
  params: ImageRequestParams,
  config: ImageEngineConfig,
  negativePrompt: string
): Promise<ImageEngineResult> {
  const apiKey = config.apiKey.trim()
  if (!apiKey) return { ok: false, code: 'NO_IMAGE_KEY', error: '未配置图像接口 API Key' }
  const { width, height } = RATIO_SIZE[params.aspectRatio]
  try {
    // 统一走接入层：超时、指数退避重试与中文错误提示由 src/llm/client.ts 处理
    const json = await generateImage(config, params.prompt.slice(0, 1500), {
      size: `${width}x${height}`,
      n: 1,
      negativePrompt,
      seed: (params.seed || 1) + (Number(params.no) || 0) * 13,
    })
    const item = json?.data?.[0]
    const engine = `OpenAI 兼容 · ${config.model || IMAGE_COMPATIBLE_MODEL}`
    if (item?.b64_json) return { ok: true, imageUrl: `data:image/png;base64,${item.b64_json}`, engine }
    if (item?.url) return { ok: true, imageUrl: item.url, engine }
    return { ok: false, error: '图像接口未返回有效图片数据' }
  } catch (e) {
    const code = e instanceof LlmClientError ? e.code : undefined
    return {
      ok: false,
      error: e instanceof Error ? e.message : '自定义图像接口请求失败',
      code: code === 'NO_IMAGE_KEY' ? 'NO_IMAGE_KEY' : undefined,
    }
  }
}

export async function generateImageUrl(
  params: ImageRequestParams,
  gv: GlobalVisual,
  config: ImageEngineConfig = loadImageEngineConfig()
): Promise<ImageEngineResult> {
  const noCharacter = gv.character.startsWith('无人物')
  const negativePrompt = params.negativePrompt?.trim() || buildNegativePrompt(gv, noCharacter)
  const enriched = { ...params, negativePrompt }

  if (config.provider === 'pollinations-pro') {
    const pro = await generatePollinationsPro(enriched, config, negativePrompt)
    if (pro.ok) return pro
    // 高清端点授权或网络异常时自动回退到免费 flux，保证不中断出图
    if (pro.code === 'NO_IMAGE_KEY') return pro
    const fallback = freePollinationsUrl(enriched, negativePrompt)
    return { ok: true, imageUrl: fallback, engine: 'Pollinations FLUX（自动回退）' }
  }
  if (config.provider === 'openai-compatible') {
    const custom = await generateOpenAICompatible(enriched, config, negativePrompt)
    if (custom.ok || custom.code === 'NO_IMAGE_KEY') return custom
    return { ok: true, imageUrl: freePollinationsUrl(enriched, negativePrompt), engine: 'Pollinations FLUX（自动回退）' }
  }
  return { ok: true, imageUrl: freePollinationsUrl(enriched, negativePrompt), engine: 'Pollinations FLUX（免费）' }
}
