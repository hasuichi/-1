// 分阶段剧本与分镜生成规范：集中管理温度、JSON Schema、few-shot 示例与全部提示词模板。
// 所有提示词与注释均为中文；每条要求都必须能在结构化输出中被程序检查。

import type { VideoCategory } from '../types'
import { CINEMATIC_KNOWLEDGE, GENRE_CRAFT, LITERARY_CRAFT } from './scriptCraft'
import { resolveVideoCategory } from './videoCategories'

// 创意阶段 0.9—1.1，执行阶段 0.6—0.8；集中配置，禁止硬编码到各处调用
export const STAGE_TEMPERATURE = {
  logline: 1.0,
  characters: 0.95,
  visualDesign: 0.95,
  outline: 0.7,
  script: 0.7,
  storyboard: 0.7,
} as const

// 自评阶段单独使用较低温度，保证打分稳定
export const SELF_REVIEW_TEMPERATURE = 0.6

export type StageName = keyof typeof STAGE_TEMPERATURE
export type StrategyName = '写实' | '强冲突' | '意象化'

export const STRATEGIES: Array<{ name: StrategyName; instruction: string }> = [
  { name: '写实', instruction: '策略：写实。以可核实的生活细节、物理可信的动作与克制的因果推进，不做夸张反转。' },
  { name: '强冲突', instruction: '策略：强冲突。尽早立起明确目标与具体阻力，让每个场次都出现被迫选择的时刻，张力逐级加压。' },
  { name: '意象化', instruction: '策略：意象化。用贯穿全片的核心物象、光线与声响变化承载命题，冲突落在物件状态的前后对照上。' },
]

// 反套路黑名单：出现即判定不合格并要求重写
export const BLACKLIST_WORDS = [
  '眼神深邃', '心中五味杂陈', '空气仿佛凝固', '仿佛在诉说', '意味深长', '岁月静好',
  '这一刻他明白了', '命运的齿轮', '无声的呐喊', '眼中闪过一丝', '让观众感到', '震撼人心',
  '发人深省', '点明主旨', '位置被确认', '清晰可辨', '间距清楚', '边角与接缝',
  '空泛抒情', '强行煽情', '主题升华',
]

export const BLACKLIST_PLOTS = [
  '主角突然醒悟', '反派无理由作恶', '靠回忆杀交代动机', '结尾强行升华', '恰好出现救场',
  '意外得知关键线索', '突然出现解决一切',
]

// 自评清单：6 项各 1—5 分，总分低于 18 自动重写一次
export const REVIEW_ITEMS = [
  '格式是否完全符合规范',
  '有无心理描写、抽象情绪、说明性对白',
  '因果链是否可追溯，有无巧合推动',
  '人物说话方式是否可区分，对白旁白有无语义重复、照念画面或逐镜凑词',
  '分镜字段是否齐全、视听逻辑是否成立',
  '是否存在黑名单中的词句与情节',
] as const

export const REVIEW_PASS_SCORE = 18

// 统一 JSON Schema：所有阶段强制结构化输出，解析层按 schema 校验
export interface JsonSchema {
  type: 'object'
  required: string[]
  properties: Record<string, {
    type: 'string' | 'number' | 'boolean' | 'array' | 'object'
    enum?: string[]
    minItems?: number
    minLength?: number
    items?: JsonSchema['properties'][string] & { properties?: Record<string, unknown>; required?: string[] }
    properties?: Record<string, { type: string; enum?: string[] }>
  }>
}

const STR = { type: 'string' as const }
const NUM = { type: 'number' as const }
const BOOL = { type: 'boolean' as const }

export const STAGE_SCHEMAS: Record<StageName, JsonSchema> = {
  logline: {
    type: 'object',
    required: ['logline', 'protagonist', 'goal', 'obstacle', 'cost'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      logline: { ...STR, minLength: 20 },
      protagonist: { ...STR, minLength: 2 },
      goal: { ...STR, minLength: 2 },
      obstacle: { ...STR, minLength: 2 },
      cost: { ...STR, minLength: 2 },
      themeAnchor: STR,
    },
  },
  characters: {
    type: 'object',
    required: ['characters', 'conflictCore', 'choiceMoment'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      characters: {
        type: 'array', minItems: 1,
        items: {
          type: 'object',
          properties: {
            name: STR, surfaceDesire: STR, deepNeed: STR, fatalFlaw: STR, speechStyle: STR,
          },
        },
      },
      conflictCore: { ...STR, minLength: 8 },
      choiceMoment: { ...STR, minLength: 8 },
    },
  },
  outline: {
    type: 'object',
    required: ['scenes'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      scenes: {
        type: 'array', minItems: 1,
        items: {
          type: 'object',
          properties: {
            sceneNo: NUM, sceneTitle: STR, location: STR, timeOfDay: STR,
            whoWantsWhat: STR, obstacle: STR, situationChange: STR, hasChoiceMoment: BOOL,
          },
        },
      },
    },
  },
  script: {
    type: 'object',
    required: ['scenes'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      scenes: {
        type: 'array', minItems: 1,
        items: {
          type: 'object',
          properties: {
            sceneNo: NUM, heading: STR, action: STR, dialogue: STR, sound: STR,
            setupTrace: STR, payoffTrace: STR,
          },
        },
      },
      continuityNotes: STR,
    },
  },
  visualDesign: {
    type: 'object',
    required: ['overallTone', 'colorPalette', 'pacingStrategy', 'soundDesign'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      overallTone: { ...STR, minLength: 20 },
      colorPalette: { ...STR, minLength: 20 },
      pacingStrategy: { ...STR, minLength: 20 },
      soundDesign: { ...STR, minLength: 20 },
      cameraPrinciples: STR,
    },
  },
  storyboard: {
    type: 'object',
    required: ['sceneNo', 'shots'],
    properties: {
      strategy: { ...STR, enum: ['写实', '强冲突', '意象化'] },
      sceneNo: NUM,
      shots: {
        type: 'array', minItems: 1,
        items: {
          type: 'object',
          properties: {
            shotNo: NUM,
            shotSize: { ...STR, enum: ['远景', '全景', '中景', '近景', '特写', '大特写'] },
            angle: { ...STR, enum: ['平视', '俯拍', '仰拍', '过肩', '主观'] },
            cameraMove: { ...STR, enum: ['固定', '推', '拉', '摇', '移', '跟', '升降', '手持'] },
            visualContent: STR,
            duration: NUM,
            sound: STR,
            transition: STR,
            whyThisCamera: STR,
            brief: STR,
            description: STR,
            dialogue: STR,
            audio: STR,
            lighting: STR,
          },
        },
      },
    },
  },
}

import { KNOWLEDGE_DIGEST } from './filmKnowledge'
import { DOCTOR_DIGEST } from './scriptDoctor'

// A/B/C/D 硬性标准：逐条可检查， injected 到各阶段 system prompt
const FORMAT_STANDARDS = `A. 剧本格式硬性规范
- 场景标题统一格式：「场次号 内/外景 地点 日/夜」，例：「3 内景 便利店 夜」。
- 动作描述只写摄影机能拍到的东西：可看见的动作、可听见的声音、可见的物件。严禁心理活动（「他心里一沉」）与抽象情绪（「气氛陷入尴尬」），一律改为具体外化表现（「他把杯子放回桌上，杯底磕出一声脆响」）。
- 对白必须承担功能：每句至少满足一项——推进冲突、暴露人物、制造悬念、埋设伏笔；严禁向观众解释背景的说明性对白。
- 对白必须符合人物年龄、身份、地域、教育程度与当下情绪，不同角色说话方式必须可区分；先写角色真正想说的，再让它绕开一半，以停顿、半句与具体物件承载潜台词。
- 旁白只在画面与声音无法传达时补「为什么、之后怎样」，对照画面删去一切重叠；不逐镜配词，强画面与关键时刻留白；全片按语义去重，同一句式或套话母题至多一次。`

const REALITY_STANDARDS = `B. 合理性与叙事逻辑硬性规范
- 因果可追溯：人物每个重要行动前必须有铺垫或动机来源；剧本中每个信息后面必须有回收。交稿前逐条自查这两点。
- 冲突结构完整：主角必须有明确目标、具体阻力，以及被迫做出选择的时刻；没有选择时刻的场次视为不合格，必须重写。
- 场景价值翻转：每场结束必须让处境、信息或代价至少改变一项，不写只交代信息的水场；下一场必须承接上一场留下的可见结果。
- 信息递进：先定「观众先看见什么 → 形成什么判断 → 下一条证据如何改变判断」，镜头为信息与表演服务，不为了展示技巧而切。
- 伏笔与回收：被强调的物件或细节先作为日常细节自然出现，后在关键节点以行动兑现；不用「恍然大悟」式解释对白收场。
- 关键词按叙事功能自然运用：可在一镜铺垫、在另一镜回收，也可跨镜缺席；但每个关键词至少在 1 个关键节点承担实质可见作用（物件入画、动作发生、情绪外化或概念物证），严禁「每镜分配固定数量关键词」或把抽象词硬摆成物件。
- 绝对相关性：每一镜必须与主题核心或至少一个已选关键词有明确可见关联；禁止任何与主题和关键词都无关的镜头、道具、场景、对白或支线，禁止无来由的泛化物件。
- 时空连续：场景切换必须交代清楚时间与空间关系，不允许无交代跳转。
- 拒绝巧合解决问题：不允许用「恰好」「突然出现」「意外得知」推进关键情节。`

const STORYBOARD_STANDARDS = `C. 分镜表硬性规范
每个镜头必须填满以下字段，缺一项视为不合格：
镜号 / 景别（远景·全景·中景·近景·特写·大特写）/ 拍摄角度（平视·俯拍·仰拍·过肩·主观）/
运镜方式（固定·推·拉·摇·移·跟·升降·手持）/ 画面内容（具体到人物动作与画面内元素）/
时长（秒）/ 声音（对白·环境音·音乐·音效）/ 与上一镜的转场方式。
视听逻辑：
- 对话场景遵循轴线规则，正反打不越轴；两个相邻机位夹角不小于 30 度。
- 景别要有递进或对比，禁止整场戏全用同一个景别。
- 镜头时长长短交替，禁止所有时长雷同、禁止所有镜头都用「缓慢推近」。
- 情绪高潮用特写或短镜头；交代环境用全景或长镜头。
- 每个镜头必须在 whyThisCamera 里回答「为什么用这个机位」，并在画面内容里能看出这个理由。`

const BLACKLIST_STANDARDS = `D. 反套路黑名单（出现即重写）
禁用词与句式：${BLACKLIST_WORDS.join('、')}。
禁用情节：${BLACKLIST_PLOTS.join('、')}。
抽象情绪一律换成具体动作、具体物件、具体声音。`

const COMMON_SYSTEM = `你是三十年资深影视编剧与分镜师，文字有牢固文学功底，白描精准、留白有度、对话有潜台词。
以下标准为硬性要求，逐条写进输出并在交稿前逐条自查，不得用空话代替：
行业核心概念共识（按此校正叙事、视听与提示词）：${KNOWLEDGE_DIGEST}
交付前评审—修复闭环：${DOCTOR_DIGEST}

${FORMAT_STANDARDS}

${REALITY_STANDARDS}

${BLACKLIST_STANDARDS}

只输出一个严格符合给定 JSON Schema 的 JSON 对象，不要任何解释、注释或 markdown 之外的文字。`

// 各阶段 few-shot 示例：全部取自项目真实题材（毛衣广告、雨夜的旧书店、复合句主题）
const FEWSHOT_LOGLINE = `示例（真实题材）：
输入主题：「毛衣广告，宣传推荐毛衣」
输出：{"strategy":"写实","logline":"门店打烊前，店员为把一件起球的旧毛衣卖出，当着顾客剪开袖口露出里层羊毛，代价是承认这件样品已不再完美。","protagonist":"门店店员","goal":"让顾客相信这件毛衣的材质值得买","obstacle":"袖口起球与顾客对化纤的疑虑","cost":"失去完美样品的体面","themeAnchor":"以可见的羊毛截面证明材质，不喊品质口号"}`

const FEWSHOT_CHARACTERS = `示例（真实题材）：
输入主题：「雨夜的旧书店」
输出：{"characters":[{"name":"守店老人","surfaceDesire":"在打烊前把漏雨角落的旧书挪完","deepNeed":"保住这些书被人读到的机会","fatalFlaw":"不肯承认自己已搬不动整箱书","speechStyle":"短句、常以书脊年份作答，不解释情绪"}],"conflictCore":"漏雨逼近书架与老人不肯求助之间的拉扯","choiceMoment":"老人必须决定是护住最后一箱旧书，还是先合上店门躲雨"}`

const FEWSHOT_OUTLINE = `示例（真实题材）：
输入主题：「毛衣广告，宣传推荐毛衣」
输出：{"scenes":[{"sceneNo":1,"sceneTitle":"橱窗里的起球","location":"街边毛衣店","timeOfDay":"傍晚","whoWantsWhat":"店员想让橱窗样品看起来无可挑剔","obstacle":"袖口一处起球被顾客指尖摸到","situationChange":"顾客停下脚步，从旁观变成追问材质","hasChoiceMoment":true},{"sceneNo":2,"sceneTitle":"剪开的袖口","location":"店内工作台","timeOfDay":"傍晚","whoWantsWhat":"店员想用实物证明羊毛含量","obstacle":"剪开会毁掉这件展示样品","situationChange":"样品从完美陈列变成材质证据，顾客伸手摸了截面","hasChoiceMoment":true}]}
注意：每场结尾局面必须发生变化，不允许只交代信息的水场。`

const FEWSHOT_SCRIPT = `示例（真实题材）：
输出：{"scenes":[{"sceneNo":1,"heading":"1 内景 街边毛衣店 傍晚","action":"袖口搭在木椅扶手上，顾客指尖停在起球处，绒毛被捻起又落下。店员把剪刀从抽屉里拿出来，放在台面上，没立刻动手。","dialogue":"顾客：「这料子起球吗？」店员：「你摸的是袖口，我剪给你看里头。」","sound":"雨点敲在玻璃门上，剪刀碰到木台面发出一声轻响","setupTrace":"袖口起球为第二场剪开作铺垫","payoffTrace":"顾客追问材质在第二场由羊毛截面作答"}]}
注意：动作只写可见可听；对白带潜台词，不解释背景。`

const FEWSHOT_VISUAL = `示例（真实题材）：
输入主题：「自然的生机勃勃和中华民族集体的骄傲与自豪」
输出：{"overallTone":"清晨侧光与缓慢呼吸感，先以草木与河水的细节建立生机，再以人群与旧合影收紧到集体记忆，全片克制不喊口号。","colorPalette":"以青绿与土黄为主色，红旗与纪念章的朱红只作为一处点缀出现在后半段，不铺满画面。","pacingStrategy":"开篇长镜头交代物候，中段用短镜头交替草芽与老人手势，高潮处切至纪念章特写，结尾回到同一片草地的全景。","soundDesign":"鸟鸣与水流先于画面进入，中段叠入远处广播与翻页声，高潮处留白一拍再落定，不堆煽情配乐。","cameraPrinciples":"主光方向全片保持一致，正反打不越轴，景别按全景—中景—特写递进。"}`

const FEWSHOT_STORYBOARD = `示例（真实题材）：
输出：{"sceneNo":1,"shots":[{"shotNo":1,"shotSize":"远景","angle":"平视","cameraMove":"固定","visualContent":"雨夜街灯照着旧书店门脸，玻璃上贴着一张泛黄的营业时间纸，雨水顺着门框往下淌。","duration":5,"sound":"雨点打在雨棚上，门内翻书声隐约可闻","transition":"硬切","whyThisCamera":"远景交代书店在雨夜中的位置与孤立感","brief":"雨夜里的旧书店亮着灯，雨水顺着门框往下流。","description":"雨夜街灯下旧书店门脸亮着灯，雨水顺门框淌下，玻璃上贴着泛黄的营业时间纸。","dialogue":"","audio":"雨点敲雨棚的细密声，门内纸张翻动声","lighting":"街灯暖光与橱窗内灯光"}]}
注意：为什么用这个机位必须写得出来；八个字段一个都不能缺。`

const FEWSHOTS: Record<StageName, string> = {
  logline: FEWSHOT_LOGLINE,
  characters: FEWSHOT_CHARACTERS,
  outline: FEWSHOT_OUTLINE,
  script: FEWSHOT_SCRIPT,
  visualDesign: FEWSHOT_VISUAL,
  storyboard: FEWSHOT_STORYBOARD,
}

export interface StagePromptPair {
  system: string
  user: string
}

export interface StageContext {
  theme: string
  specificContent?: string
  mood?: string
  category: VideoCategory
  hasCharacter: boolean
  selectedKeywords: string[]
  usageNotes: string[]
  totalDuration: number
  sceneCount: number
  shotCount: number
  stageSummary?: string
  characterTable?: string
  outlineSummary?: string
  visualDesign?: string
  priorContext?: string
  feedback?: string
  batchScenes?: string
  shotsInScene?: number
  strategy: StrategyName
}

// 每个阶段的 system prompt：注入 A/B/C/D 标准、示例、JSON Schema 与策略
export function buildStageSystemPrompt(stage: StageName, ctx: StageContext): string {
  const schema = JSON.stringify(STAGE_SCHEMAS[stage], null, 2)
  const strategy = STRATEGIES.find(s => s.name === ctx.strategy) || STRATEGIES[0]
  const specific = {
    logline: `本阶段任务：只输出立意与一句话梗概。
${strategy.instruction}
logline 必须一句话说清「主角 + 目标 + 障碍 + 代价」；无人物模式以具体场景与主体物件承担主角功能、「关键变化」替代代价；写作中禁止出现「核心物件」「核心对象」「核心行为」等术语。`,
    characters: `本阶段任务：只输出人物与冲突设定。
${strategy.instruction}
每个主要人物必须写「表层欲望 / 深层需求 / 致命弱点 / 说话方式」四项；无人物模式以 1 个具体主体物件承担这四项的功能等价描述，并明确写出被迫做出选择的时刻（由谁或什么变化被迫选择）。`,
    outline: `本阶段任务：只输出分场大纲，场数 ${ctx.sceneCount} 场。
${strategy.instruction}
每场只写「场景 / 谁想干什么 / 谁或什么阻碍了他 / 这场结束时局面怎么变了」四项；每场都必须让局面发生变化，不允许只交代信息、局面不变的水场；每场都要标出是否存在选择时刻。
${STORYBOARD_STANDARDS}`,
    script: `本阶段任务：把指定场次逐场展开为剧本，一次只写 1—3 场。
${strategy.instruction}
场景标题严格按「场次号 内/外景 地点 日/夜」；动作只写摄影机能拍到的内容；对白至少承担推进冲突、暴露人物、制造悬念、埋设伏笔之一；必须写清每个重要行动的铺垫来源与每个信息的回收位置。`,
    visualDesign: `本阶段任务：只输出视听设计说明。
${strategy.instruction}
整体影调、色彩基调、镜头节奏策略、声音设计思路各写 2—3 句；另给出贯穿全片的机位与轴线原则，供下一阶段逐场拆镜遵守。
${STORYBOARD_STANDARDS}`,
    storyboard: `本阶段任务：只把指定的一场拆成分镜表，一场一次请求。
${strategy.instruction}
${STORYBOARD_STANDARDS}
${CINEMATIC_KNOWLEDGE}
画面简述（brief）用一句普通人听得懂的「人话」说清这一镜有什么、正在发生什么，15–45 字，不许出现分镜术语；description 只写镜框内可见动作与物理可信细节；dialogue 无人物时为空字符串。`,
  }
  return [
    COMMON_SYSTEM,
    specific[stage],
    '',
    '输出必须严格符合以下 JSON Schema：',
    schema,
    '',
    '学习示例（照此质量与颗粒度写，不要照抄示例内容）：',
    FEWSHOTS[stage],
    ctx.feedback ? `\n上一版自检的具体问题（必须逐条改到位，不要盲改）：\n${ctx.feedback}` : '',
  ].filter(Boolean).join('\n')
}

// 每个阶段的 user prompt 模板：只携带当前阶段必要上下文，不反复塞全片前文
export function buildStageUserPrompt(stage: StageName, ctx: StageContext): string {
  const profile = resolveVideoCategory(ctx.category)
  const base = [
    `主题（全片唯一核心）：${ctx.theme}`,
    ctx.specificContent ? `具体内容要求（优先级仅次于主题）：${ctx.specificContent}` : '',
    ctx.mood ? `情绪基调（只能用画面与声音体现，不得直接写情绪标签）：${ctx.mood}` : '',
    `视频分类：${profile.label}（${profile.structureHint}）；${GENRE_CRAFT[ctx.category] || ''}`,
    `人物设置：${ctx.hasCharacter ? '有人物，人物尽量少且动机清楚' : '无人物，全程不得出现人物、人脸、手部、人形痕迹与对白'}`,
    ctx.selectedKeywords.length ? `已选关键词（供按叙事功能挑选使用，不要求每镜都有，也不要求平均分配）：${ctx.selectedKeywords.join('、')}` : '',
    ctx.usageNotes.length ? `关键词联网核验用法（按此词性在契合的剧情节点铺垫与回收，不得当物件硬摆或喊口号）：${ctx.usageNotes.join('；')}` : '',
  ]
  const stageLines: Record<StageName, string[]> = {
    logline: [
      `总时长 ${ctx.totalDuration} 秒，计划 ${ctx.sceneCount} 场、${ctx.shotCount} 镜。`,
      '请按 schema 输出立意与一句话梗概。',
    ],
    characters: [
      ctx.stageSummary ? `已定立意与梗概：${ctx.stageSummary}` : '',
      '请按 schema 输出人物与冲突设定，明确选择时刻。',
    ],
    outline: [
      ctx.stageSummary ? `已定立意与梗概：${ctx.stageSummary}` : '',
      ctx.characterTable ? `人物表（必须遵守说话方式与弱点）：${ctx.characterTable}` : '',
      `请输出恰好 ${ctx.sceneCount} 场的分场大纲，每场结尾局面必须变化。`,
    ],
    script: [
      ctx.characterTable ? `人物表（不得更改姓名、动机与说话方式）：${ctx.characterTable}` : '',
      ctx.outlineSummary ? `分场大纲摘要（只保留当前场与相邻场）：${ctx.outlineSummary}` : '',
      `本次只展开以下场次，一次不超过 3 场：\n${ctx.batchScenes || ''}`,
      '每场必须给出场景标题、可见动作、功能性对白、声音、铺垫来源与信息回收位置。',
    ],
    visualDesign: [
      ctx.stageSummary ? `已定立意与梗概：${ctx.stageSummary}` : '',
      ctx.outlineSummary ? `分场大纲摘要：${ctx.outlineSummary}` : '',
      `总时长 ${ctx.totalDuration} 秒，共 ${ctx.shotCount} 镜；请按 schema 输出视听设计说明，四项各 2—3 句。`,
    ],
    storyboard: [
      ctx.visualDesign ? `视听设计说明（必须遵守）：${ctx.visualDesign}` : '',
      ctx.characterTable ? `人物表：${ctx.characterTable}` : '',
      ctx.outlineSummary ? `当前场大纲与前情摘要：${ctx.outlineSummary}` : '',
      `本场共 ${ctx.shotsInScene || 4} 镜，时长合计以场次为准；只输出本场分镜表，按 schema 填满每个镜头的所有字段。`,
    ],
  }
  return [...base, ...stageLines[stage]].filter(Boolean).join('\n')
}

// 自评提示词：6 项各 1—5 分，总分低于 18 必须指出具体问题并重写一次
export function buildSelfReviewPrompt(stage: StageName, candidate: unknown, feedback?: string): {
  system: string
  user: string
} {
  const items = REVIEW_ITEMS.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return {
    system: `你是严格的影视剧本质检编辑。按下面 6 项逐项打分（每项 1—5 分），并列出每一项扣分的具体位置与原因，不要给空泛评语。发现黑名单词句或情节必须逐条点名。
${items}
${BLACKLIST_STANDARDS}
只输出一个 JSON 对象：{"scores":[1,1,1,1,1,1],"total":数字,"issues":["具体问题1","具体问题2"]}。total 必须等于 6 项分数之和。`,
    user: [
      `当前阶段：${stage}`,
      feedback ? `上一轮被指出的具体问题（必须复核是否已改到位）：${feedback}` : '',
      '待检输出：',
      JSON.stringify(candidate),
    ].filter(Boolean).join('\n'),
  }
}

// 格式纠错提示词：解析失败时把具体错误回传模型，不盲目重试原 prompt
export function buildFormatFixPrompt(stage: StageName, raw: string, error: string): {
  system: string
  user: string
} {
  return {
    system: `你上一次输出的 JSON 不符合规范。只修正格式与必填字段，不要改动已经合格的创意内容，只输出修正后的一个 JSON 对象，不要解释。
必须严格符合以下 JSON Schema：
${JSON.stringify(STAGE_SCHEMAS[stage], null, 2)}`,
    user: `解析错误：${error}\n你上一次的输出：\n${raw.slice(0, 6000)}`,
  }
}

// 供提示词知识库引用的文学规范（分镜阶段延续一致的文风）
export const STAGE_LITERARY_REMINDER = LITERARY_CRAFT
