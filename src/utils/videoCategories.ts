import type { CameraMove, ShotSize, VideoCategory } from '../types'
import type { Arc, Pace } from './cinematography'

export type { VideoCategory }

export interface VideoCategoryProfile {
  label: string
  en: string
  desc: string
  pace: Pace
  shotSizes: ShotSize[]
  cameraMoves: CameraMove[]
  editingStyle: string
  preferEditingKind: '转场' | '特效' | '均衡'
  audioStyle: string
  narrationStyle: string
  narrationLines: Record<Arc, string[]>
  dialogueLines: Record<Arc, string[]>
  structureHint: string
  searchTerms: string[]
  lightingBias: string
  colorBias: string
}

export const VIDEO_CATEGORIES: VideoCategory[] = [
  '电影', '广告', '纪录片', '宣传片', '短视频', '音乐MV', '预告片', '剧情短片', '教程科普', 'Vlog',
]

const PROFILES: Record<VideoCategory, VideoCategoryProfile> = {
  电影: {
    label: '电影',
    en: 'Feature Film',
    desc: '三幕式叙事，注重人物弧光、空间纵深与光影情绪，镜头克制而富有余韵',
    pace: 'slow',
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '缓拉', '横摇', '轨道平移', '固定机位', '环绕', '升降'],
    editingStyle: '以连贯剪辑与长镜头为主，辅以匹配剪辑、交叉叠化与 J/L-cut 声音衔接',
    preferEditingKind: '转场',
    audioStyle: '电影级分层声场：同期声、氛围拟音与原创配乐协同推进情绪',
    narrationStyle: '含蓄克制、留白有余韵的独白式旁白，避免说破主题',
    narrationLines: {
      opening: [
        '故事总在某个寻常的{setting}，悄悄埋下不寻常的伏笔。',
        '关于{theme}，一切要从这{setting}的第一束光说起。',
        '有些相遇，早在镜头对准之前，就已经注定。',
      ],
      development: [
        '关于{theme}，她没有说出口的部分，比说出口的更重。',
        '{detail}静静留在原地，像一段尚未被读懂的往事。',
        '每一步靠近，都让{setting}的沉默多了一层分量。',
      ],
      climax: [
        '所有的沉默与等待，都在此刻找到了它的重量。',
        '当真相触手可及，人才终于看清自己一路走来的模样。',
        '这一瞬间，{theme}不再只是名字，而是必须承接的抉择。',
      ],
      ending: [
        '当{setting}重新安静，{theme}已经有了它自己的答案。',
        '光线缓缓收拢，而故事留下的余温，会停留很久。',
        '回望来路，那些未被言说的，都成了最清晰的注脚。',
      ],
    },
    dialogueLines: {
      opening: ['「我总觉得，今天和往常不一样。」', '「你听，这地方连风声都记得。」'],
      development: ['「有些事，不说出来反而更清楚。」', '「我们把答案留到最后一刻，好吗？」'],
      climax: ['「现在退，还来得及。」', '「这一次，我不打算再回避了。」'],
      ending: ['「原来一直等的，是这个结果。」', '「走吧，天亮以后就不同了。」'],
    },
    structureHint: '遵循「建置—对抗—解决」三幕结构，开场建立世界观与人物，中段推进冲突，高潮完成情感转折，结尾留白',
    searchTerms: ['电影分镜 镜头语言', '三幕式叙事结构', '电影摄影 构图'],
    lightingBias: '电影级明暗对照，主光方向统一、暗部保留细节',
    colorBias: '统一影调与克制配色，服务人物情绪而非炫技',
  },
  广告: {
    label: '广告',
    en: 'Commercial',
    desc: '黄金三秒抓注意力，聚焦核心卖点与情绪记忆，节奏明快、转化导向',
    pace: 'fast',
    shotSizes: ['远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['急推', '缓推', '环绕', '横移', '甩镜', '希区柯克变焦'],
    editingStyle: '高密度卡点快切，配合 Hit Point 缩放、遮罩擦除与闪白转场强化卖点',
    preferEditingKind: '特效',
    audioStyle: '强节奏品牌音效、标志声与明快配乐，卡点精准',
    narrationStyle: '短句落在具体可感的细节上，一句一物证，让观众自己体会优势，不喊口号',
    narrationLines: {
      opening: [
        '把{theme}放到光下，{detail}的纹理先说话。',
        '停半秒，{theme}的轮廓已经立住了。',
        '近一点看，{setting}里的{theme}和别处不同。',
      ],
      development: [
        '{detail}处的收边很慢，摸上去才知道差别。',
        '从{setting}到掌心，每一处都经得起细看。',
        '不必多说，{theme}的手感自己会交代。',
      ],
      climax: [
        '反复试过之后，留下的还是这一处{detail}。',
        '这一下才明白，先前那些讲究用在了哪里。',
        '贴着看，{theme}的层次比远看时更清楚。',
      ],
      ending: [
        '{theme}，留在每天都要用到的地方。',
        '用得久了，才知情理都藏在这些细节里。',
        '收好它，下一次还是会顺手拿起来。',
      ],
    },
    dialogueLines: {
      opening: ['「先别急着走，看一眼这个边。」', '「就是这个手感，和想的不一样。」'],
      development: ['「摸摸这里，做工都压在暗处。」', '「洗过几回，倒比刚拿时更服帖。」'],
      climax: ['「原来差的就是这一寸。」', '「这一下，我心里有数了。」'],
      ending: ['「留着吧，往后天天用得上。」', '「不用特意照顾它，照常就好。」'],
    },
    structureHint: '「3 秒钩子—痛点/卖点—情绪峰值—品牌落版」，每一镜都要推进转化信息',
    searchTerms: ['广告分镜 黄金三秒', '商业广告 镜头设计', '品牌影片 节奏'],
    lightingBias: '精致商业布光，高光干净、主体突出、色彩通透',
    colorBias: '贴合品牌识别色，干净明亮且高饱和点缀',
  },
  纪录片: {
    label: '纪录片',
    en: 'Documentary',
    desc: '真实客观、克制不干预，以同期声与长镜头记录事实，信息密度高',
    pace: 'slow',
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['固定机位', '手持跟拍', '横摇', '横移', '缓推'],
    editingStyle: '以平稳长镜与客观硬切为主，少量叠化标示时间流逝，拒绝炫技特效',
    preferEditingKind: '转场',
    audioStyle: '同期声优先，采访人声清晰，配乐仅作轻量情绪衬底',
    narrationStyle: '客观、准确、有据可依的解说式旁白，不煽情不臆断',
    narrationLines: {
      opening: [
        '在{setting}，关于{theme}的记录，从这里开始。',
        '镜头对准{setting}，记录下{theme}真实发生的样子。',
        '要理解{theme}，先要回到它发生的现场。',
      ],
      development: [
        '镜头不打扰，只忠实记录{detail}与每一个真实发生的瞬间。',
        '{setting}里的日常，构成了{theme}最可靠的注脚。',
        '沿着时间线向前，线索在反复核实中逐渐清晰。',
      ],
      climax: [
        '这些细节共同指向一个不容忽视的事实。',
        '当多方证据在此交汇，{theme}的全貌终于显现。',
        '这一处{detail}，是整个记录中最关键的转折。',
      ],
      ending: [
        '关于{theme}，画面本身已给出最诚实的回答。',
        '记录或许会结束，但{setting}里的故事仍在继续。',
        '我们把观察留在镜头里，把判断交给时间。',
      ],
    },
    dialogueLines: {
      opening: ['「那时候，我们每天都守在这里。」', '「从头说起，得回到{setting}。」'],
      development: ['「每一道工序，都留着手工的痕迹。」', '「这些记录，都是亲历者亲口说的。」'],
      climax: ['「我们核对了三遍，确认无误。」', '「这一处{detail}，是最关键的证据。」'],
      ending: ['「故事还在继续，我们只是记录到这里。」', '「把判断交给后来的人。」'],
    },
    structureHint: '「主题引入—事实铺陈—关键证据—开放收束」，以真实素材与信息逻辑驱动，不虚构情节',
    searchTerms: ['纪录片 拍摄手法', '纪实摄影 构图', '纪录片 剪辑原则'],
    lightingBias: '自然光与现场可用光，保留真实光比与质感，不额外造光',
    colorBias: '真实还原、克制调色，不拔高饱和不美化',
  },
  宣传片: {
    label: '宣传片',
    en: 'Brand Promo',
    desc: '气势恢弘、格局开阔，以宏大叙事与排比递进塑造形象与价值感',
    pace: 'medium',
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '特写', '大特写'],
    cameraMoves: ['航拍俯冲', '升降', '环绕', '缓推', '急拉', '轨道平移'],
    editingStyle: '宏大全景起势、节奏递进，配合光晕泄漏转场与色彩匹配转场层层拔高',
    preferEditingKind: '转场',
    audioStyle: '史诗管弦与大气人声，声场开阔、层层推向高潮',
    narrationStyle: '庄重凝练、富有排比与号召力的形象化旁白',
    narrationLines: {
      opening: [
        '从{setting}出发，看见{theme}更辽阔的想象。',
        '一座{setting}，承载起关于{theme}的更长目光。',
        '以格局为起点，向更远处生长。',
      ],
      development: [
        '一处{detail}，见证一份坚持；每一次前行，都在改写高度。',
        '从细节到整体，{theme}把标准写进每一道工序。',
        '时间沉淀实力，行动回应期待。',
      ],
      climax: [
        '以匠心致敬时代，以行动定义未来。',
        '当无数微光汇于一处，{theme}便有了照亮前路的力量。',
        '不止于抵达，更在于不断重新定义高度。',
      ],
      ending: [
        '{theme}——与光同行，共赴新程。',
        '面向未来，我们继续同行。',
        '{theme}，让每一份信任都值得托付。',
      ],
    },
    dialogueLines: {
      opening: ['「从这里出发，我们把目光放得更远。」', '「一座{setting}，见证一路前行。」'],
      development: ['「每一处{detail}，都写着对品质的坚持。」', '「一步一个脚印，把标准做成习惯。」'],
      climax: ['「以匠心致敬时代，以行动定义未来。」', '「微光汇聚，便是照亮前路的力量。」'],
      ending: ['「与光同行，共赴新程。」', '「{theme}，让每一份信任都值得托付。」'],
    },
    structureHint: '「格局开篇—实力铺陈—价值升华—愿景收束」，层层递进建立信任与认同',
    searchTerms: ['宣传片 分镜脚本', '企业宣传片 运镜', '航拍 宏大镜头'],
    lightingBias: '大气逆光与体积光，画面通透明亮、气势充足',
    colorBias: '庄重高级的主色调，金/蓝等高质感配色统一',
  },
  短视频: {
    label: '短视频',
    en: 'Short Video',
    desc: '前 1 秒强钩子、信息密集、情绪外放，适配竖屏与碎片化观看',
    pace: 'fast',
    shotSizes: ['中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['急推', '手持跟拍', '甩镜', '前跟', '环绕'],
    editingStyle: '极快节奏跳切，卡点变焦、遮罩擦除与闪白转场，全程无冷场',
    preferEditingKind: '特效',
    audioStyle: '热门节奏音乐、强音效点缀与清晰人声，卡点紧凑',
    narrationStyle: '口语化、强钩子、带互动感的短句旁白，直给不绕弯',
    narrationLines: {
      opening: [
        '别划走，{theme}的这一幕你一定没见过。',
        '一分钟讲透{theme}，看到最后有惊喜。',
        '先说结论：{theme}关键就在这三点。',
      ],
      development: [
        '注意看{setting}里的这个{detail}，关键就在这里。',
        '很多人第一步就做错了，正确做法其实很简单。',
        '重点来了，这一步直接决定结果。',
      ],
      climax: [
        '下一秒，反转来了。',
        '看到这里，是不是和你想的完全不一样？',
        '就是这一下，整个{theme}都变简单了。',
      ],
      ending: [
        '你觉得{theme}该如何收尾？评论区聊聊。',
        '收藏这条，下次用得上。',
        '关注我，带你继续拆解更多{theme}。',
      ],
    },
    dialogueLines: {
      opening: ['「别划走，这个{theme}你一定没见过。」', '「一分钟，带你看懂{theme}。」'],
      development: ['「注意看这个{detail}，关键就在这。」', '「很多人第一步就做错了。」'],
      climax: ['「下一秒，反转来了。」', '「就是这一下，全变简单了。」'],
      ending: ['「你觉得怎么样？评论区聊聊。」', '「收藏一下，下次用得上。」'],
    },
    structureHint: '「1 秒钩子—快速铺垫—反转/爆点—互动收尾」，每 1–2 秒必须给到新信息',
    searchTerms: ['短视频 黄金一秒', '竖屏构图 技巧', '短视频 剪辑节奏'],
    lightingBias: '明亮通透、主体突出，补光充足适配移动端观看',
    colorBias: '高饱和、高对比的抓眼配色，情绪鲜明',
  },
  音乐MV: {
    label: '音乐MV',
    en: 'Music Video',
    desc: '以音乐节拍与意象蒙太奇驱动，重氛围、重情绪、重视觉隐喻',
    pace: 'medium',
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['环绕', '缓推', '轨道平移', '升降', '前跟', '手持跟拍'],
    editingStyle: '节拍卡点剪辑，配合升格慢动作、叠化转场与光斑/色差特效营造迷离感',
    preferEditingKind: '特效',
    audioStyle: '音乐为绝对主导，画面严格踩点，弱化同期声',
    narrationStyle: '极少旁白或完全留白，以意象化短句点缀情绪',
    narrationLines: {
      opening: [
        '{setting}，随第一个音符醒来。',
        '光，落在{theme}开始的地方。',
      ],
      development: [
        '光掠过{detail}，像一段没唱完的旋律。',
        '在节拍之间，{setting}慢慢换了颜色。',
      ],
      climax: [
        '让情绪，跟着节拍彻底释放。',
        '这一刻，所有画面都汇成同一个副歌。',
      ],
      ending: [
        '余音散去，{theme}停在最后一个画面里。',
        '当音乐停下，{setting}仍轻轻回响。',
      ],
    },
    dialogueLines: {
      opening: ['「{setting}，随第一个音符醒来。」', '「光落在开始的地方。」'],
      development: ['「在节拍之间，慢慢换了颜色。」', '「这一段，留给{detail}。」'],
      climax: ['「跟着节拍，彻底释放。」', '「所有画面，汇成同一段副歌。」'],
      ending: ['「余音散去，{theme}停在最后一帧。」', '「音乐停下，回声还在。」'],
    },
    structureHint: '「前奏定调—主歌铺陈—副歌爆发—尾声余韵」，镜头运动与剪辑点严格对齐音乐结构',
    searchTerms: ['MV 分镜 创意', '音乐影片 蒙太奇', '卡点剪辑 技巧'],
    lightingBias: '风格化造型光与彩色氛围光，光斑、逆光与投影参与叙事',
    colorBias: '强风格化调色，按歌曲情绪统一色系与对比',
  },
  预告片: {
    label: '预告片',
    en: 'Trailer',
    desc: '悬念先行、信息控制，以快切与留白吊足胃口，不泄露关键结局',
    pace: 'fast',
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '特写', '大特写'],
    cameraMoves: ['急推', '缓推', '甩镜', '固定机位', '希区柯克变焦'],
    editingStyle: '渐进加速的快切蒙太奇，黑场停顿、闪白与声音先入制造悬念与期待',
    preferEditingKind: '转场',
    audioStyle: '低频铺底、心跳与骤停静默交替，片尾标题音效震撼落点',
    narrationStyle: '悬念化、留半句的钩子式旁白，只给疑问不给答案',
    narrationLines: {
      opening: [
        '有些{setting}，一旦踏入，便再难回头。',
        '关于{theme}，你以为知道了全部。',
      ],
      development: [
        '关于{theme}，你看到的，或许只是真相的一角。',
        '{detail}出现的那一秒，一切开始偏离轨道。',
      ],
      climax: [
        '当{detail}被揭开，一切都将改变。',
        '别眨眼，答案就在下一次呼吸之间。',
      ],
      ending: [
        '{theme}——即将揭晓。',
        '有些真相，值得亲眼见证。',
      ],
    },
    dialogueLines: {
      opening: ['「你以为，已经知道了全部。」', '「有些{setting}，踏进去就再难回头。」'],
      development: ['「看到的，或许只是真相的一角。」', '「{detail}出现的那一秒，一切开始偏离。」'],
      climax: ['「当{detail}被揭开，谁都躲不掉。」', '「别眨眼，答案就在下一秒。」'],
      ending: ['「{theme}，即将揭晓。」', '「有些真相，值得亲眼见证。」'],
    },
    structureHint: '「氛围钩子—片段闪现—节奏升温—骤停留白—标题落版」，严格保留核心悬念',
    searchTerms: ['电影预告片 剪辑', '预告片 悬念设计', 'trailer 节奏'],
    lightingBias: '高对比低调光影，明暗反差与剪影制造未知感',
    colorBias: '压暗统一色调，片尾 TITLE 前保持克制',
  },
  剧情短片: {
    label: '剧情短片',
    en: 'Short Film',
    desc: '篇幅精炼、人物聚焦，围绕单一冲突完成一次完整的情感起落',
    pace: 'medium',
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '固定机位', '手持跟拍', '前跟', '环绕'],
    editingStyle: '以人物动作与视线匹配的连贯剪辑为主，关键时刻用定格与静默留白',
    preferEditingKind: '转场',
    audioStyle: '贴近人物的细节拟音与克制配乐，突出呼吸与静默',
    narrationStyle: '贴合人物内心的独白式旁白，克制、有温度',
    narrationLines: {
      opening: [
        '那天在{setting}，{theme}还没有变成后来那样。',
        '如果可以重来，她或许仍会走进那间{setting}。',
      ],
      development: [
        '有些决定，是在一瞬间、连自己都没察觉时做出的。',
        '{detail}被轻轻放下，像放下一个迟迟不愿面对的念头。',
      ],
      climax: [
        '这一次，她终于不再回避。',
        '所有犹豫，在看清{setting}的那一刻散了。',
      ],
      ending: [
        '短短几分钟，足够改变一个人很久以后回望的方式。',
        '门轻轻合上，{theme}留在了转身之后。',
      ],
    },
    dialogueLines: {
      opening: ['「那天在{setting}，我还以为一切照旧。」', '「如果重来一次，我大概还是会走进来。」'],
      development: ['「有些决定，连自己都没察觉就做了。」', '「我把{detail}放下，像放下一个念头。」'],
      climax: ['「这一次，我不再回避。」', '「看清{setting}的那一刻，犹豫全散了。」'],
      ending: ['「几分钟，够改变很久以后的回望。」', '「门合上了，{theme}留在转身之后。」'],
    },
    structureHint: '「单一冲突切入—人物抉择—情绪转折—余韵收尾」，不铺支线，集中打磨一次情感弧光',
    searchTerms: ['剧情短片 剧本结构', '短片 分镜设计', '人物特写 表演调度'],
    lightingBias: '贴合人物情绪的写实光影，随转折微调光比与色温',
    colorBias: '克制统一，用细微色温变化映照情绪转折',
  },
  教程科普: {
    label: '教程科普',
    en: 'Explainer',
    desc: '逻辑清晰、准确易懂，以图解与演示把复杂信息讲明白',
    pace: 'medium',
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['固定机位', '缓推', '横移', '升降', '轨道平移'],
    editingStyle: '以信息点为剪辑单元，遮罩擦除、图形叠加与匹配剪辑衔接步骤',
    preferEditingKind: '特效',
    audioStyle: '清晰人声讲解为主，配乐轻柔不抢话，重点处加提示音效',
    narrationStyle: '准确、条理分明、循序渐进的解说式旁白，配合「第一/第二/最后」逻辑词',
    narrationLines: {
      opening: [
        '今天我们用几分钟，把{theme}讲清楚。',
        '关于{theme}，先建立一个最核心的认识。',
      ],
      development: [
        '先看{setting}里的这个关键{detail}——它是理解全貌的起点。',
        '第二步，把注意力放在最容易忽略的环节上。',
      ],
      climax: [
        '把这几步连起来，核心原理其实就一目了然了。',
        '关键点在于：{detail}与整体之间的因果关系。',
      ],
      ending: [
        '掌握这一点，{theme}便不再是难题。',
        '最后回顾一遍要点，试着自己动手验证一次。',
      ],
    },
    dialogueLines: {
      opening: ['「今天我们用几分钟，把{theme}讲清楚。」', '「先建立一个最核心的认识。」'],
      development: ['「第一步，看清{setting}里的这个{detail}。」', '「第二步，注意最容易忽略的环节。」'],
      climax: ['「把这几步连起来，原理就一目了然。」', '「关键在于{detail}与整体的因果关系。」'],
      ending: ['「掌握这一点，{theme}便不再是难题。」', '「回顾一遍要点，动手验证一次。」'],
    },
    structureHint: '「提出疑问—分步拆解—关键演示—总结回顾」，每镜只承载一个信息点，强调准确与可复现',
    searchTerms: ['科普视频 分镜', '教学视频 镜头设计', '信息可视化 手法'],
    lightingBias: '均匀清晰、无阴影干扰的功能性布光，保证演示内容可读',
    colorBias: '干净中性、高辨识度，重点信息用统一强调色标注',
  },
  Vlog: {
    label: 'Vlog',
    en: 'Lifestyle Vlog',
    desc: '第一人称、亲切自然，以真实日常与陪伴感建立共鸣',
    pace: 'medium',
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['手持跟拍', '固定机位', '横摇', '前跟', '缓推'],
    editingStyle: '生活化跳切与轻快转场，穿插空镜与字幕点缀，节奏松弛自然',
    preferEditingKind: '转场',
    audioStyle: '现场环境声、第一人称同期声与轻快 BGM 自然交织',
    narrationStyle: '第一人称、松弛亲切的分享式旁白，像对朋友说话',
    narrationLines: {
      opening: [
        '今天带大家看看{setting}里的{theme}。',
        '久等啦，今天想和你聊聊{theme}。',
      ],
      development: [
        '沿着{detail}慢慢走，随手记录下这一刻的样子。',
        '这一路的小细节，其实比目的地更让我喜欢。',
      ],
      climax: [
        '最喜欢的，其实是这种不赶时间的松弛感。',
        '站在这里一会儿，忽然觉得{theme}格外真实。',
      ],
      ending: [
        '就把这段{theme}，留给同样喜欢生活细节的你。',
        '今天就到这里，下次再一起去别的地方逛逛。',
      ],
    },
    dialogueLines: {
      opening: ['「今天带大家看看{setting}里的{theme}。」', '「久等啦，今天想和你聊聊{theme}。」'],
      development: ['「沿着{detail}慢慢走，随手记下这一刻。」', '「这一路的小细节，比我预想的更有意思。」'],
      climax: ['「最喜欢的，就是这种不赶时间的松弛感。」', '「站一会儿，忽然觉得{theme}格外真实。」'],
      ending: ['「把这段{theme}，留给同样喜欢生活细节的你。」', '「今天就到这里，下次再一起去别处逛逛。」'],
    },
    structureHint: '「开场打招呼—日常片段串联—一个记忆亮点—温柔收尾」，以真实流程与陪伴感为主线',
    searchTerms: ['Vlog 拍摄技巧', '生活记录 运镜', 'Vlog 剪辑风格'],
    lightingBias: '自然光为主、轻便补光为辅，保留真实生活质感',
    colorBias: '温暖明亮、生活化调色，画面亲切不刻意',
  },
}

export function resolveVideoCategory(category?: VideoCategory): VideoCategoryProfile {
  return PROFILES[category || '电影'] || PROFILES['电影']
}
