// 唯一外接大模型接入层：项目内所有文本对话与兼容生图请求统一经由此文件发出。
// 业务代码只允许调用本文件暴露的函数，不再直接 fetch api.openai.com 或拼接各家接口。

export type LlmProvider = 'deepseek' | 'qwen' | 'glm' | 'kimi'

export interface LlmProviderPreset {
  label: string
  baseUrl: string
  fastModel: string
  chatModel: string
  reasoningModel: string
  // 仅在供应商提供 OpenAI 兼容 /images/generations 时填写；DeepSeek 与 Kimi 不提供
  imageModel?: string
}

// 国内供应商默认配置：只改 PROVIDER（VITE_LLM_PROVIDER）即可整体切换
export const LLM_PROVIDERS: Record<LlmProvider, LlmProviderPreset> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    fastModel: 'deepseek-flash',
    chatModel: 'deepseek-flash',
    reasoningModel: 'deepseek-v4-pro',
  },
  qwen: {
    label: '阿里通义千问（百炼）',
    // 百炼 OpenAI 兼容地址；若使用业务空间专属域名可通 VITE_LLM_BASE_URL 覆盖
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    fastModel: 'qwen-flash',
    chatModel: 'qwen-plus',
    reasoningModel: 'qwen3.8-max',
    imageModel: 'qwen-image-3.0-pro',
  },
  glm: {
    label: '智谱 GLM',
    // 智谱 OpenAI 兼容地址已含 /api/paas/v4，不要再追加 /v1
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    fastModel: 'glm-5.3-flash',
    chatModel: 'glm-5.4',
    reasoningModel: 'glm-5.4',
    imageModel: 'glm-image',
  },
  kimi: {
    label: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    fastModel: 'kimi-k3.1-pro-highspeed',
    chatModel: 'kimi-k3.1-pro',
    reasoningModel: 'kimi-k3.1-pro',
  },
}

// 能力等级映射表：把历史 OpenAI 模型名按能力等级映射到当前供应商的等价模型
export const MODEL_CAPABILITY_MAP: Record<string, Record<LlmProvider, string>> = {
  // 轻量档：原 gpt-3.5-turbo → 各供应商低成本快模型
  'gpt-3.5-turbo': {
    deepseek: 'deepseek-flash',
    qwen: 'qwen-flash',
    glm: 'glm-5.3-flash',
    kimi: 'kimi-k3.1-pro-highspeed',
  },
  // 轻量旗舰档：原 gpt-4o-mini → 本项目原默认档，等价映射到各供应商主力快模型
  'gpt-4o-mini': {
    deepseek: 'deepseek-flash',
    qwen: 'qwen-plus',
    glm: 'glm-5.4',
    kimi: 'kimi-k3.1-pro',
  },
  // 标准旗舰档：原 gpt-4 → 各供应商标准主力模型
  'gpt-4': {
    deepseek: 'deepseek-flash',
    qwen: 'qwen3.7-max',
    glm: 'glm-5.4',
    kimi: 'kimi-k3.1-pro',
  },
  // 高能力档：原 gpt-4o → 各供应商旗舰/强推理模型
  'gpt-4o': {
    deepseek: 'deepseek-v4-pro',
    qwen: 'qwen3.8-max',
    glm: 'glm-5.4',
    kimi: 'kimi-k3.1-pro',
  },
}

// 接入层最小配置：与业务侧 ScriptModelConfig / ImageEngineConfig 字段兼容
export interface LlmClientConfig {
  baseUrl?: string
  apiKey?: string
  model?: string
  temperature?: number
  timeoutMs?: number
}

export interface LlmRequestOptions {
  // 超时时间（毫秒），默认 60000（60 秒）
  timeoutMs?: number
  // 失败重试次数，默认 2 次（连同首次共最多 3 次请求）
  maxRetries?: number
  // 指数退避基数（毫秒），默认 500，依次等待 500ms、1000ms
  retryBaseDelayMs?: number
  // 取消信号：上层取消时立即中止，不再重试
  signal?: AbortSignal
  // 是否以流式方式读取响应（本项目的对话调用均关闭流式，保留兼容）
  stream?: boolean
}

export interface LlmResolvedConfig {
  provider: LlmProvider
  label: string
  baseUrl: string
  apiKey: string
  model: string
  imageModel?: string
  timeoutMs: number
}

// 统一的中文错误类型，保留原始状态码供上层判断
export class LlmClientError extends Error {
  readonly status?: number
  readonly code?: string
  readonly retryable: boolean

  constructor(message: string, status?: number, code?: string, retryable = false) {
    super(message)
    this.name = 'LlmClientError'
    this.status = status
    this.code = code
    this.retryable = retryable
  }
}

const ENV = import.meta.env || {}

function readEnv(name: keyof ImportMetaEnv): string {
  const value = ENV[name]
  return typeof value === 'string' ? value.trim() : ''
}

// 读取 PROVIDER 环境变量，非法值回退到 DeepSeek
export function resolveProvider(): LlmProvider {
  const raw = readEnv('VITE_LLM_PROVIDER').toLowerCase()
  return raw === 'qwen' || raw === 'glm' || raw === 'kimi' ? raw : 'deepseek'
}

// 把历史 OpenAI 模型名映射为当前供应商的等价模型
export function mapLegacyModel(model: string, provider: LlmProvider): string {
  const trimmed = model.trim()
  const mapped = MODEL_CAPABILITY_MAP[trimmed]
  return mapped ? mapped[provider] : trimmed
}

// 汇总环境变量与调用方配置：调用方显式字段优先，空值回退到 PROVIDER 预设
export function resolveLlmConfig(config?: LlmClientConfig): LlmResolvedConfig {
  const provider = resolveProvider()
  const preset = LLM_PROVIDERS[provider]
  const envBaseUrl = readEnv('VITE_LLM_BASE_URL')
  const envModel = readEnv('VITE_LLM_MODEL')
  const envImageModel = readEnv('VITE_LLM_IMAGE_MODEL')
  const envKey = readEnv('VITE_LLM_API_KEY')
  const envTimeout = Number(readEnv('VITE_LLM_TIMEOUT_MS'))
  const baseUrl = (config?.baseUrl?.trim() || envBaseUrl || preset.baseUrl).replace(/\/+$/, '')
  const rawModel = config?.model?.trim() || envModel || preset.chatModel
  const model = mapLegacyModel(rawModel, provider)
  const timeoutMs = config?.timeoutMs && config.timeoutMs > 0
    ? config.timeoutMs
    : (Number.isFinite(envTimeout) && envTimeout >= 5000 ? envTimeout : 60000)
  // 自定义接口地址时，历史 gpt-image-1 仍按用户指定的自定义生图接口处理
  const imageModel = config?.model?.trim() || envImageModel || preset.imageModel
  return {
    provider,
    label: preset.label,
    baseUrl,
    apiKey: config?.apiKey?.trim() || envKey,
    model,
    imageModel: imageModel ? mapLegacyModel(imageModel, provider) : undefined,
    timeoutMs,
  }
}

// 供默认值与页面占位使用：唯一供应商信息来源
export function getLlmDefaults(): LlmResolvedConfig {
  return resolveLlmConfig()
}

// 判断当前供应商是否提供 OpenAI 兼容生图接口
export function supportsImageGeneration(provider: LlmProvider = resolveProvider()): boolean {
  return Boolean(LLM_PROVIDERS[provider].imageModel)
}

// 把供应商返回的错误码与状态转成统一的中文提示
export function translateLlmError(status: number, payload?: unknown, fallbackMessage?: string): LlmClientError {
  const obj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  const err = (obj.error && typeof obj.error === 'object' ? obj.error : {}) as Record<string, unknown>
  const code = typeof err.code === 'string' ? err.code : undefined
  const vendorMessage = typeof err.message === 'string' ? err.message.trim() : ''
  const detail = vendorMessage && vendorMessage.length <= 180 ? `（${vendorMessage}）` : ''

  if (status === 401 || status === 403 || code === 'invalid_api_key' || code === 'AuthenticationError') {
    return new LlmClientError(`接口鉴权失败：API Key 无效、已过期或无该模型权限${detail}`, status, code)
  }
  if (status === 402 || code === 'insufficient_quota' || code === 'InsufficientBalance') {
    return new LlmClientError(`账户余额不足或额度已用尽，请充值后重试${detail}`, status, code)
  }
  if (status === 404 || code === 'model_not_found' || code === 'InvalidModel') {
    return new LlmClientError(`接口地址或模型名不存在，请检查接口地址与模型名称${detail}`, status, code)
  }
  if (status === 429 || code === 'rate_limit_exceeded' || code === 'RateLimit') {
    return new LlmClientError(`请求过于频繁或触发限流，请稍后重试${detail}`, status, code || 'rate_limit_exceeded', true)
  }
  if (status === 400 || code === 'context_length_exceeded' || code === 'InvalidParameter') {
    return new LlmClientError(`请求参数不被供应商接受，请检查提示词长度或模型参数${detail}`, status, code)
  }
  if (status >= 500) {
    return new LlmClientError(`模型服务暂时不可用（HTTP ${status}），请稍后重试${detail}`, status, code, true)
  }
  return new LlmClientError(fallbackMessage || `模型接口请求失败（HTTP ${status}）${detail}`, status, code)
}

function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError'
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new LlmClientError('已取消生成', undefined, 'aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new LlmClientError('已取消生成', undefined, 'aborted'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function buildEndpoint(baseUrl: string, suffix: string): string {
  return new RegExp(`${suffix}$`).test(baseUrl) ? baseUrl : `${baseUrl}${suffix}`
}

// 统一执行带超时与指数退避重试的 POST 请求
async function postJsonWithRetry(
  url: string,
  body: Record<string, unknown>,
  apiKey: string,
  options: LlmRequestOptions,
  describe: (status: number, payload: unknown, rawText: string) => LlmClientError
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 60000
  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 2))
  const baseDelay = Math.max(100, options.retryBaseDelayMs ?? 500)
  let lastError: LlmClientError = new LlmClientError('模型服务无响应')

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // 上层主动取消时立即停止，不进入重试
    if (options.signal?.aborted) throw new LlmClientError('已取消生成', undefined, 'aborted')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const onAbort = () => controller.abort()
    options.signal?.addEventListener('abort', onAbort)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (!res.ok) {
        const rawText = await res.text().catch(() => '')
        const payload = (() => {
          try { return JSON.parse(rawText) } catch { return { error: { message: rawText } } }
        })()
        const error = describe(res.status, payload, rawText)
        lastError = error
        if (!error.retryable || attempt === maxRetries) throw error
      } else {
        return res
      }
    } catch (e) {
      if (options.signal?.aborted) throw new LlmClientError('已取消生成', undefined, 'aborted')
      if (e instanceof LlmClientError) {
        lastError = e
        if (!e.retryable || attempt === maxRetries) throw e
      } else if (isAbortError(e)) {
        // AbortController 超时与上层取消共用 AbortError，这里区分处理
        lastError = new LlmClientError(`模型请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请稍后重试或调大超时时间`, undefined, 'timeout', true)
        if (attempt === maxRetries) throw lastError
      } else {
        lastError = new LlmClientError('无法连接模型服务，请检查网络与接口地址', undefined, 'network_error', true)
        if (attempt === maxRetries) throw lastError
      }
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }
    // 指数退避：第 1 次重试等 baseDelay，第 2 次等 baseDelay * 2
    await sleep(baseDelay * Math.pow(2, attempt), options.signal)
  }
  throw lastError
}

// 解析非流式对话响应，保持与 OpenAI choices[0].message.content 一致
function extractContent(json: unknown): string | null {
  const obj = (json && typeof json === 'object' ? json : {}) as {
    choices?: Array<{ message?: { content?: unknown } }>
    error?: { message?: string }
  }
  if (obj.error?.message) throw new LlmClientError(`模型返回错误：${obj.error.message}`)
  const content = obj.choices?.[0]?.message?.content
  return typeof content === 'string' ? content : null
}

// 解析流式 SSE 增量内容，仅在 options.stream 为 true 时启用
async function readStreamContent(res: Response): Promise<string> {
  if (!res.body) throw new LlmClientError('模型服务未返回流式内容')
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let out = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() || ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const chunk = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> }
        const delta = chunk.choices?.[0]?.delta?.content
        if (typeof delta === 'string') out += delta
      } catch {
        // 忽略心跳或无法解析的分片
      }
    }
  }
  return out
}

export interface ChatCompletionOptions extends LlmRequestOptions {
  temperature?: number
}

// 唯一文本对话入口：返回与原有 request*FromModel 一致的字符串内容
export async function chatCompletion(
  config: LlmClientConfig | undefined,
  messages: Array<{ role: string; content: string }>,
  options: ChatCompletionOptions = {}
): Promise<string> {
  const resolved = resolveLlmConfig(config)
  if (!resolved.apiKey) throw new LlmClientError('未配置模型 API Key，请在页面填写或通过环境变量提供')
  const endpoint = buildEndpoint(resolved.baseUrl, '/chat/completions')
  const temperature = options.temperature ?? config?.temperature ?? 0.7
  const body: Record<string, unknown> = {
    model: resolved.model,
    temperature,
    messages,
  }
  if (options.stream) body.stream = true

  const res = await postJsonWithRetry(
    endpoint,
    body,
    resolved.apiKey,
    { ...options, timeoutMs: options.timeoutMs ?? resolved.timeoutMs },
    (status, payload) => translateLlmError(status, payload, `对话模型返回 ${status}`)
  )
  const content = options.stream
    ? await readStreamContent(res)
    : extractContent(await res.json().catch(() => ({})))
  if (!content || typeof content !== 'string') throw new LlmClientError('对话模型未返回内容')
  return content
}

export interface ImageGenerationOptions extends LlmRequestOptions {
  size: string
  n?: number
  negativePrompt?: string
  seed?: number
}

// 兼容 OpenAI /images/generations 的唯一生图入口：返回原始 JSON，由 imageGenerator 统一转成图片地址
export async function generateImage(
  config: LlmClientConfig | undefined,
  prompt: string,
  options: ImageGenerationOptions
): Promise<{ data?: Array<{ b64_json?: string; url?: string }> }> {
  const resolved = resolveLlmConfig(config)
  if (!resolved.apiKey) throw new LlmClientError('未配置图像接口 API Key，请检查配置', undefined, 'NO_IMAGE_KEY')
  if (!supportsImageGeneration(resolved.provider) && !config?.baseUrl?.trim() && !readEnv('VITE_LLM_BASE_URL')) {
    throw new LlmClientError(
      `当前供应商「${resolved.label}」不提供 OpenAI 兼容生图接口，请切换为 Qwen 或 GLM，或使用 Pollinations 免费出图`,
      undefined,
      'IMAGE_UNSUPPORTED'
    )
  }
  const model = config?.model?.trim() || readEnv('VITE_LLM_IMAGE_MODEL') || resolved.imageModel
  if (!model) throw new LlmClientError('当前供应商未配置图像生成模型', undefined, 'IMAGE_MODEL_MISSING')
  const endpoint = buildEndpoint(resolved.baseUrl, '/images/generations')
  const body: Record<string, unknown> = {
    model,
    prompt,
    size: options.size,
    n: options.n ?? 1,
    response_format: 'b64_json',
  }
  // 仅百炼 qwen-image-3.0 系列支持 negative_prompt，其余供应商忽略该扩展字段
  if (options.negativePrompt && resolved.provider === 'qwen' && /qwen-image-3\.0/.test(model)) {
    body.negative_prompt = options.negativePrompt
  }
  if (options.seed !== undefined && resolved.provider === 'qwen') body.seed = options.seed

  const res = await postJsonWithRetry(
    endpoint,
    body,
    resolved.apiKey,
    { ...options, timeoutMs: options.timeoutMs ?? resolved.timeoutMs },
    (status, payload) => translateLlmError(status, payload, `图像接口返回 ${status}`)
  )
  const json = await res.json().catch(() => ({})) as { data?: Array<{ b64_json?: string; url?: string }> }
  return json
}
