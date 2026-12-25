# AI 分镜脚本工坊

一个基于 React + TypeScript + Vite 的分镜脚本生成网站：输入主题与具体内容，自动完成主题解析、内部剧本规划、分镜拆解、画面简述与三级联动、时长对齐、导出与重新生成；支持联网内容建议与外接国内大模型增强（默认 DeepSeek，OpenAI 兼容协议）。

## 本地运行与修改

```bash
npm install
npm run dev
```

修改 `src/` 下任意源码后页面即时热更新。生产构建：

```bash
npm run build
npm run preview
```

## 公开发布与持续更新

本仓库附带 GitHub Actions 工作流 `.github/workflows/deploy.yml`：源码推送到 `main` 分支后，自动执行 `npm ci && npm run build` 并发布到 GitHub Pages。

因此你只需：

1. 在 GitHub 上创建公开仓库，将本项目源码推送到 `main`；
2. 在仓库 Settings → Pages → Build and deployment 中把 Source 设为 **GitHub Actions**；
3. 之后每次修改源码并提交推送，网站会自动更新，无需重新手动发布。

`vite.config.ts` 已设置 `base: './'`，构建产物可直接部署在根域名、GitHub Pages 子路径或任意静态托管服务（Vercel、Netlify、Cloudflare Pages 等）。

## 出图引擎与质量档位

- **出图引擎**：在输入页「出图引擎」中可切换免费 FLUX（免 Key）、Pollinations 高清模型（Z-Image / FLUX.1.1 Pro）或 OpenAI 兼容 `/images/generations` 接口；正向提示词与 `negative_prompt` 分离传递，高清接口出错自动回退免费 FLUX。配置保存在浏览器本地。

## 外接大模型接入（唯一接入层）

所有文本对话与兼容生图请求统一经过 `src/llm/client.ts`，业务代码不再直接请求 OpenAI。默认供应商为 **DeepSeek**，`PROVIDER` 由环境变量 `VITE_LLM_PROVIDER` 控制，接入层内部映射 `base_url` 与默认模型：

| PROVIDER | 默认 base_url | 默认对话模型 | 支持兼容生图 |
| --- | --- | --- | --- |
| `deepseek`（默认） | `https://api.deepseek.com` | `deepseek-flash` | 否 |
| `qwen` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | 是（`qwen-image-3.0-pro`） |
| `glm` | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4` | 是（`glm-image`） |
| `kimi` | `https://api.moonshot.cn/v1` | `kimi-k3.1-pro` | 否 |

配置模板见 `.env.example`；真实 `.env` 已加入 `.gitignore`，不会提交到 Git。接入层统一提供 60 秒默认超时、最多 2 次指数退避重试和中文错误提示；剧本写作沿用它原有的 300 秒超时覆盖默认值。

> **公开部署安全提示**：本项目是纯静态前端站点，任何 `VITE_` 开头的环境变量都会在构建时被写进浏览器 JS 产物。因此公开发布到 GitHub Pages 时**不要在构建环境（含 GitHub Actions Secrets）填写 `VITE_LLM_API_KEY`**；API Key 请在页面「外接 AI 配置」中填写，只保存在你自己的浏览器本地。若需要服务端托管密钥，须另加代理后端，本次接入层替换不引入新框架或后端。
- **质量档位**：标准质量已对齐原「深度打磨 30 分钟」档（15 轮精修）；深度打磨支持 30–120 分钟（最多 60 轮）。

## 分阶段生成与版本存档

外接 AI 写作剧本或分镜时，走分阶段流水线（不再一次性生成全片）：

- **剧本链路**：立意与一句话梗概 → 人物与冲突设定 → 分场大纲 → 每批 1–3 场逐场展开剧本。
- **分镜链路**：视听设计说明 → 一次只拆一场分镜表。
- 每个阶段首次生成 3 个策略候选（写实 / 强冲突 / 意象化），按 Schema 与评分择优；随后按 6 项清单自评，总分低于 18 自动带具体问题重写一次；JSON 解析失败时把具体错误回传模型修正格式。
- 温度集中在 `src/utils/stageSpec.ts` 的 `STAGE_TEMPERATURE`：创意阶段 0.9–1.1，执行阶段 0.6–0.8；不随用户滑杆改动。
- 每次运行的阶段产物与版本号保存在浏览器 `localStorage`（键 `storyboard_stage_archive_v1`），可通过 `src/utils/stageArchive.ts` 的 `loadStageArchive()` / `getStageRun()` / `rollbackStageVersion(runId, stage, version)` 对比与回滚。

## 主要目录

- `src/pages/`：输入页与分镜结果页
- `src/components/`：镜头卡片与编辑器
- `src/utils/`：主题解析、剧本规划、画面简述、词性校验、元素相关性、导出等核心逻辑
- `src/api.ts`：生成流程编排
