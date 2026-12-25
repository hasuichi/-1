/// <reference types="vite/client" />

interface ImportMetaEnv {
  // 供应商选择：deepseek / qwen / glm / kimi，默认 deepseek
  readonly VITE_LLM_PROVIDER?: string
  // 可选：覆盖供应商默认接口地址
  readonly VITE_LLM_BASE_URL?: string
  // 可选：覆盖供应商默认模型名
  readonly VITE_LLM_MODEL?: string
  // 可选：仅本地开发使用；公开发布的静态站点不要把密钥打进前端产物
  readonly VITE_LLM_API_KEY?: string
  // 可选：请求超时（毫秒），默认 60000
  readonly VITE_LLM_TIMEOUT_MS?: string
  // 可选：覆盖图像生成模型（仅 Qwen / GLM 支持 OpenAI 兼容生图）
  readonly VITE_LLM_IMAGE_MODEL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
