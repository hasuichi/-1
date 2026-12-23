import type { CameraMove, ShotSize, VisualStyle } from '../types'

export interface StyleProfile {
  keywords: string[]
  colorTone: string
  lighting: string
  negativePrompt: string
  shotSizes: ShotSize[]
  cameraMoves: CameraMove[]
  lightings: string[]
  editingTips: string[]
  audioStyle: string
  sceneHint: string
}

const BASE_NEGATIVE = '低画质, 模糊, 变形, 多余肢体, 错乱五官, 文字水印, 风格跳变'

const PROFILES: Record<Exclude<VisualStyle, '自定义'>, StyleProfile> = {
  写实: {
    keywords: ['photorealistic', 'high detail', 'natural lighting', '8k', 'realistic texture'],
    colorTone: '自然写实色彩，低饱和高动态范围，肤色与材质真实可信',
    lighting: '自然天光与柔和体积光，明暗过渡真实',
    negativePrompt: `${BASE_NEGATIVE}, 卡通, 过度渲染`,
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['固定机位', '缓推', '侧跟', '轨道平移', '横移'],
    lightings: ['自然侧光 5500K', '柔光漫射', '窗光 45°', '黄昏暖光 3200K', '阴天散射光 6500K'],
    editingTips: ['动作接动作匹配剪辑', 'J-cut 声音先入', '交叉叠化转场', '局部景深虚化'],
    audioStyle: '环境同期声为主，配乐克制',
    sceneHint: '场景透视与材质细节符合真实物理逻辑',
  },
  动画: {
    keywords: ['anime style', 'cel shading', 'vibrant colors', 'clean lineart', 'stylized'],
    colorTone: '高饱和明快配色，色块清晰，层次轻盈',
    lighting: '通透平涂光与柔和轮廓高光',
    negativePrompt: `${BASE_NEGATIVE}, 写实照片, 脏乱噪点`,
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '前跟', '横摇', '横移', '环绕'],
    lightings: ['通透天光 5600K', '柔光漫射', '高光轮廓', '夕阳暖光 3200K', '清亮顶光'],
    editingTips: ['甩镜模糊转场', '卡点 Hit Point 缩放', '交叉叠化转场', '定格帧加淡出'],
    audioStyle: '节奏明快的配乐，音效夸张有弹性',
    sceneHint: '线条干净、色块分明，带有动画演出张力',
  },
  国风: {
    keywords: ['Chinese traditional aesthetics', 'guofeng', 'elegant composition', 'ornate details', 'silk texture'],
    colorTone: '朱砂、青黛与宣纸米白相映，典雅沉静',
    lighting: '柔和天光与灯笼暖光，光影含蓄',
    negativePrompt: `${BASE_NEGATIVE}, 现代霓虹, 西式建筑`,
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写'],
    cameraMoves: ['横摇', '缓拉', '横移', '固定机位', '纵摇'],
    lightings: ['晨雾柔光 5200K', '灯笼暖光 2700K', '檐下侧光', '月色清辉 7000K', '窗棂透光'],
    editingTips: ['交叉叠化转场', '色彩匹配转场', '粒子消散转场', '黑场停顿转场'],
    audioStyle: '古筝、箫等民族乐器与留白式拟音',
    sceneHint: '飞檐、水墨山水与古典器物细节前后一致',
  },
  赛博朋克: {
    keywords: ['cyberpunk', 'neon glow', 'futuristic city', 'high contrast', 'wet reflections', 'hologram'],
    colorTone: '青紫霓虹与湿冷暗部形成高对比，潮湿反光',
    lighting: '霓虹灯牌反射、全息辉光与雨夜高光',
    negativePrompt: `${BASE_NEGATIVE}, 田园风光, 低对比`,
    shotSizes: ['远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['侧跟', '缓推', '环绕', '横摇', '手持跟拍'],
    lightings: ['霓虹双色对撞光 青8000K/品红', '全息辉光', '雨夜湿面反光', '冷调顶光'],
    editingTips: ['甩镜模糊转场', '卡点 Hit Point 缩放', '轻微色差 Chromatic', '光晕泄漏转场'],
    audioStyle: '合成器电子乐、雨声与机械电流声',
    sceneHint: '高密度霓虹街景、全息广告与湿滑路面贯穿全片',
  },
  水墨: {
    keywords: ['Chinese ink wash', 'sumi-e', 'minimalist brushwork', 'rice paper texture', 'monochrome'],
    colorTone: '墨色浓淡层次与宣纸留白，极简克制',
    lighting: '弱化实体光源，以墨韵明暗营造意境',
    negativePrompt: `${BASE_NEGATIVE}, 高饱和霓虹, 写实照片`,
    shotSizes: ['大远景', '远景', '全景', '中景', '中近景', '特写'],
    cameraMoves: ['固定机位', '横摇', '缓拉', '横移'],
    lightings: ['墨韵渐变光', '留白漫射', '宣纸透光', '淡墨侧影'],
    editingTips: ['交叉叠化转场', '粒子消散转场', '色彩匹配转场', '定格帧加淡出'],
    audioStyle: '留白极简，古琴与水滴声点缀',
    sceneHint: '远山、留白与飞白笔触构成东方意境',
  },
  日系动画: {
    keywords: ['Japanese anime', 'cel shading', 'luminous sky', 'detailed backgrounds', 'soft bloom'],
    colorTone: '清澈天空蓝与暖阳金，通透明亮',
    lighting: '逆光光晕、丁达尔效应与柔和天光',
    negativePrompt: `${BASE_NEGATIVE}, 暗黑压抑, 写实照片`,
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '前跟', '固定机位', '缓拉'],
    lightings: ['逆光光晕', '丁达尔光束', '晴空天光 5600K', '夕阳暖光 3200K', '柔光漫射'],
    editingTips: ['卡点 Hit Point 缩放', '交叉叠化转场', '镜头光斑 Bloom', 'L-cut 声音延续'],
    audioStyle: '清澈钢琴与弦乐，风声与环境中细响',
    sceneHint: '细腻手绘背景与云层光影统一，充满青春气息',
  },
  '3D渲染': {
    keywords: ['3D render', 'Unreal Engine 5', 'global illumination', 'octane render', 'physically based materials'],
    colorTone: '物理真实材质色彩，柔和高级灰与精准高光',
    lighting: '全局光照、实时反射与柔和区域光',
    negativePrompt: `${BASE_NEGATIVE}, 平面插画, 手绘线稿`,
    shotSizes: ['远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '缓拉', '轨道平移', '横摇', '环绕'],
    lightings: ['全局光照 GI', '体积光', '柔光箱', '边缘轮廓光', '环境反射光'],
    editingTips: ['动作接动作匹配剪辑', '卡点 Hit Point 缩放', '镜头光斑 Bloom', '景深焦点转场'],
    audioStyle: '空间感电子配乐与精准拟音',
    sceneHint: '材质反射、景深与几何结构严谨统一',
  },
  复古胶片: {
    keywords: ['vintage 35mm film', 'Kodak Portra', 'film grain', 'halation', 'faded colors'],
    colorTone: '褪色暖黄与柔和低对比，胶片颗粒质感',
    lighting: '柔光晕影、自然漏光与暖调侧光',
    negativePrompt: `${BASE_NEGATIVE}, 数码锐利, 现代霓虹`,
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写'],
    cameraMoves: ['固定机位', '后跟', '缓推', '横摇'],
    lightings: ['暖调侧光 3200K', '漏光晕影', '黄昏柔光', '窗边自然光', '柔光漫射'],
    editingTips: ['胶片颗粒与光晕', '交叉叠化转场', 'J-cut 声音先入', '黑场停顿转场'],
    audioStyle: '复古配乐与轻微磁带底噪',
    sceneHint: '泛黄记忆色调与颗粒感贯穿全片',
  },
  油画: {
    keywords: ['oil painting', 'impasto brushstrokes', 'classical composition', 'rich pigment', 'museum quality'],
    colorTone: '厚重油彩与古典明暗对照，色彩浓郁',
    lighting: '伦勃朗式侧光与温暖烛光层次',
    negativePrompt: `${BASE_NEGATIVE}, 数码摄影, 扁平色块`,
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写'],
    cameraMoves: ['固定机位', '缓推', '环绕'],
    lightings: ['伦勃朗侧光 45°', '烛光暖影 2400K', '古典顶光', '明暗对照光'],
    editingTips: ['交叉叠化转场', '色彩匹配转场', '局部景深虚化', '定格帧加淡出'],
    audioStyle: '古典弦乐与克制环境声',
    sceneHint: '可见笔触肌理与古典构图法则统一',
  },
  蒸汽波: {
    keywords: ['vaporwave', 'retro 80s', 'pastel neon', 'synthwave', 'grid horizon', 'palm silhouettes'],
    colorTone: '粉紫青渐变与复古霓虹，梦幻迷离',
    lighting: '落日网格辉光与柔光霓虹',
    negativePrompt: `${BASE_NEGATIVE}, 写实纪实, 灰暗低饱和`,
    shotSizes: ['大远景', '远景', '全景', '中景', '中近景', '特写', '大特写'],
    cameraMoves: ['缓推', '横移', '横摇', '固定机位'],
    lightings: ['落日渐变光', '粉紫霓虹', '网格辉光', '柔光漫射'],
    editingTips: ['卡点 Hit Point 缩放', '光晕泄漏转场', '镜头光斑 Bloom', '定格帧加淡出'],
    audioStyle: 'slowed synthwave、复古合成器与回声',
    sceneHint: '复古未来主义几何、棕榈剪影与网格地平线',
  },
  暗黑哥特: {
    keywords: ['dark gothic', 'chiaroscuro', 'desaturated', 'dramatic shadows', 'moody atmosphere'],
    colorTone: '低饱和冷灰与深黑，压抑神秘',
    lighting: '高对比硬光与大面积深阴影',
    negativePrompt: `${BASE_NEGATIVE}, 明亮糖果色, 欢快氛围`,
    shotSizes: ['远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '固定机位', '后跟', '急拉'],
    lightings: ['低调硬光', '烛光摇曳 2200K', '冷调侧光', '窗缝光束', '轮廓光'],
    editingTips: ['黑场停顿转场', 'J-cut 声音先入', '冷暖 LUT 分级', '定格帧加淡出'],
    audioStyle: '低频氛围音、心跳与阴郁弦乐',
    sceneHint: '尖拱、石墙与浓重阴影构成哥特空间',
  },
  极简主义: {
    keywords: ['minimalist', 'negative space', 'clean geometry', 'soft gradient', 'modern design'],
    colorTone: '克制的低饱和高级灰与大面积留白，主色单一纯粹',
    lighting: '均匀柔和的漫射光，弱化阴影与杂乱反射',
    negativePrompt: `${BASE_NEGATIVE}, 繁复装饰, 杂乱纹理, 堆砌元素`,
    shotSizes: ['大远景', '远景', '全景', '中景', '特写', '大特写'],
    cameraMoves: ['固定机位', '缓推', '横移', '轨道平移'],
    lightings: ['均匀柔光 5500K', '留白漫射', '纯净侧光', '柔和顶光'],
    editingTips: ['交叉叠化转场', '色彩匹配转场', '黑场停顿转场', '定格帧加淡出'],
    audioStyle: '极简氛围音与少量留白，克制配乐',
    sceneHint: '以几何秩序、负空间与精准比例构成高级感',
  },
  波普艺术: {
    keywords: ['pop art', 'bold outlines', 'halftone dots', 'saturated primary colors', 'comic style'],
    colorTone: '高饱和红黄蓝三原色撞色，明快跳跃',
    lighting: '平涂硬光与高对比色块，弱化渐变',
    negativePrompt: `${BASE_NEGATIVE}, 低调灰暗, 写实柔光`,
    shotSizes: ['全景', '中全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '横摇', '甩镜', '环绕'],
    lightings: ['平涂硬光', '高对比平面光', '纯色块补光', '波普撞色光'],
    editingTips: ['卡点 Hit Point 缩放', '闪白转场', '遮罩擦除转场', '轻微色差 Chromatic'],
    audioStyle: '明快复古流行节奏与漫画式音效',
    sceneHint: '网点、粗描边与波普拼贴构成鲜明的卡通视觉张力',
  },
  像素风: {
    keywords: ['pixel art', '8-bit retro', 'dithered shading', 'crisp pixels', 'retro game aesthetic'],
    colorTone: '有限调色板与抖动渐变，复古游戏机色彩',
    lighting: '像素化块面光影，硬边分层明暗',
    negativePrompt: `${BASE_NEGATIVE}, 平滑写实, 抗锯齿照片, 高分辨率噪点`,
    shotSizes: ['大远景', '远景', '全景', '中景', '特写', '大特写'],
    cameraMoves: ['横移', '固定机位', '纵摇', '轨道平移'],
    lightings: ['分层块面光', '像素点阵光', '硬边平涂光', '有限色阶光'],
    editingTips: ['卡点 Hit Point 缩放', '遮罩擦除转场', '定格帧加淡出', '闪白转场'],
    audioStyle: '8-bit 芯片音乐与复古游戏拟音',
    sceneHint: '严格像素网格与有限色板，复刻经典横版游戏美学',
  },
  水彩: {
    keywords: ['watercolor painting', 'soft wash', 'paper texture', 'delicate pigment bleed', 'hand-painted'],
    colorTone: '通透清浅的晕染色系，留白与颜料自然渗透',
    lighting: '轻盈漫射光，色彩随水痕自然过渡',
    negativePrompt: `${BASE_NEGATIVE}, 厚重油彩, 高对比数码感, 金属反光`,
    shotSizes: ['大远景', '远景', '全景', '中景', '中近景', '特写'],
    cameraMoves: ['固定机位', '缓推', '横摇', '缓拉'],
    lightings: ['柔光漫射 5600K', '水彩晕染光', '通透天光', '宣纸透光'],
    editingTips: ['交叉叠化转场', '粒子消散转场', '色彩匹配转场', '黑场停顿转场'],
    audioStyle: '轻柔钢琴、拨弦与水滴般细腻拟音',
    sceneHint: '纸纹、水痕与晕染边缘营造温润手绘质感',
  },
  黑白影调: {
    keywords: ['black and white', 'monochrome', 'film noir', 'high contrast chiaroscuro', 'silver gelatin'],
    colorTone: '纯黑白银盐灰阶，以明暗层次与质感取胜',
    lighting: '高对比硬光与大面积深影，伦勃朗式明暗对照',
    negativePrompt: `${BASE_NEGATIVE}, 彩色, 高饱和, 糖果色`,
    shotSizes: ['远景', '全景', '中景', '中近景', '近景', '特写', '大特写'],
    cameraMoves: ['缓推', '固定机位', '后跟', '横摇', '急拉'],
    lightings: ['低调硬光', '百叶窗条纹光', '伦勃朗侧光', '轮廓光', '窗缝光束'],
    editingTips: ['黑场停顿转场', '交叉叠化转场', 'J-cut 声音先入', '胶片颗粒与光晕'],
    audioStyle: '低频氛围、雨声与爵士/悬疑弦乐',
    sceneHint: '以光影切割、条纹投影与浓重暗部塑造黑色电影质感',
  },
  超现实主义: {
    keywords: ['surrealism', 'dreamlike', 'impossible geometry', 'melting forms', 'magical realism'],
    colorTone: '介于梦境与现实间的迷离色调，局部反常色点缀',
    lighting: '非逻辑光源与漂浮投影，制造不真实的空间感',
    negativePrompt: `${BASE_NEGATIVE}, 平淡写实, 日常纪实`,
    shotSizes: ['大远景', '远景', '全景', '中全景', '中景', '特写', '大特写'],
    cameraMoves: ['希区柯克变焦', '环绕', '升降', '缓推', '固定机位'],
    lightings: ['非自然光源', '悬浮光斑', '错位投影', '梦魇逆光', '渐变氛围光'],
    editingTips: ['遮罩擦除转场', '景深焦点转场', '交叉叠化转场', '光晕泄漏转场'],
    audioStyle: '迷离环境音、倒放声与超现实氛围配乐',
    sceneHint: '违背物理常识的尺度、悬浮物与错位空间构成梦境逻辑',
  },
}

export const VISUAL_STYLES: VisualStyle[] = [
  '写实', '动画', '国风', '赛博朋克', '水墨',
  '日系动画', '3D渲染', '复古胶片', '油画', '蒸汽波',
  '暗黑哥特', '极简主义', '波普艺术', '像素风', '水彩',
  '黑白影调', '超现实主义', '自定义',
]

interface CustomHint {
  test: RegExp
  keywords: string[]
  colorTone: string
  lighting: string
  lightings: string[]
  editingTips: string[]
}

const CUSTOM_HINTS: CustomHint[] = [
  {
    test: /水彩|watercolor|水粉/i,
    keywords: ['watercolor', 'soft wash', 'paper texture'],
    colorTone: '清透水彩晕染与柔和过渡',
    lighting: '柔光漫射与留白高光',
    lightings: ['柔光漫射', '水彩晕染光', '通透天光'],
    editingTips: ['叠化转场', '静默留白'],
  },
  {
    test: /吉卜力|ghibli|日系|宫崎骏|anime/i,
    keywords: ['Japanese anime', 'cel shading', 'soft bloom'],
    colorTone: '清澈明亮的自然色系',
    lighting: '柔和天光与逆光光晕',
    lightings: ['逆光光晕', '晴空天光', '柔光漫射'],
    editingTips: ['节奏卡点', '叠化转场'],
  },
  {
    test: /赛博|霓虹|cyber|neon|科幻|sci-?fi/i,
    keywords: ['neon glow', 'futuristic', 'high contrast'],
    colorTone: '霓虹高对比与冷调反光',
    lighting: '霓虹反射与全息辉光',
    lightings: ['霓虹反射', '冷调顶光', '湿面反光'],
    editingTips: ['快切跳剪', '节奏卡点'],
  },
  {
    test: /暗黑|黑暗|哥特|压抑|dark|gothic|noir/i,
    keywords: ['dark moody', 'chiaroscuro', 'low key'],
    colorTone: '低饱和冷暗色调',
    lighting: '高对比硬光与大面积阴影',
    lightings: ['低调硬光', '冷调侧光', '轮廓光'],
    editingTips: ['静默留白', '缓推留白'],
  },
  {
    test: /暖|黄昏|日落|夕阳|golden|sunset|warm/i,
    keywords: ['golden hour', 'warm tone'],
    colorTone: '暖金橙调与柔和余晖',
    lighting: '黄昏侧逆光与暖调漫射',
    lightings: ['黄昏暖光', '暖调逆光', '柔光漫射'],
    editingTips: ['缓推留白', '叠化转场'],
  },
  {
    test: /冷|蓝|雪|冰|cold|blue|snow/i,
    keywords: ['cool tone', 'crisp blue'],
    colorTone: '清冷蓝灰调',
    lighting: '冷调顶光与清透散射',
    lightings: ['冷调顶光', '雪面反光', '阴天散射光'],
    editingTips: ['静默留白', '拉远收束'],
  },
  {
    test: /黑白|monochrome|black and white/i,
    keywords: ['black and white', 'monochrome', 'high contrast'],
    colorTone: '纯黑白灰阶，高对比',
    lighting: '硬光与浓重阴影',
    lightings: ['低调硬光', '轮廓光', '窗缝光束'],
    editingTips: ['静默留白', '定格收尾'],
  },
  {
    test: /油画|厚涂|oil|impasto/i,
    keywords: ['oil painting', 'impasto brushstrokes'],
    colorTone: '厚重浓郁油彩质感',
    lighting: '伦勃朗式侧光',
    lightings: ['伦勃朗侧光', '烛光暖影'],
    editingTips: ['缓推留白', '叠化转场'],
  },
  {
    test: /极简|留白|minimal|clean/i,
    keywords: ['minimalist', 'negative space'],
    colorTone: '克制低饱和与大量留白',
    lighting: '均匀柔光',
    lightings: ['柔光漫射', '留白漫射'],
    editingTips: ['静默留白', '平稳长镜'],
  },
  {
    test: /3D|CG|渲染|render|unreal|blender/i,
    keywords: ['3D render', 'global illumination', 'PBR materials'],
    colorTone: '物理真实材质与柔和高级灰',
    lighting: '全局光照与实时反射',
    lightings: ['全局光照', '体积光', '边缘轮廓光'],
    editingTips: ['长镜推进', '匹配剪辑'],
  },
  {
    test: /胶片|复古|film|retro|vintage/i,
    keywords: ['35mm film', 'film grain', 'halation'],
    colorTone: '褪色暖黄与胶片颗粒',
    lighting: '柔光晕影与漏光',
    lightings: ['暖调侧光', '漏光晕影', '黄昏柔光'],
    editingTips: ['平稳长镜', '叠化转场'],
  },
  {
    test: /国风|古风|水墨|汉服|ink|Chinese/i,
    keywords: ['Chinese traditional aesthetics', 'ink wash'],
    colorTone: '宣纸米白与青黛墨色',
    lighting: '柔和天光与灯笼暖光',
    lightings: ['晨雾柔光', '灯笼暖光', '月色清辉'],
    editingTips: ['叠化转场', '诗意长镜'],
  },
]

function resolveCustomProfile(customStyle: string): StyleProfile {
  const parts = customStyle
    .split(/[,，、\n]+/)
    .map(s => s.trim())
    .filter(Boolean)
  const keywords = Array.from(new Set(parts))
  if (!keywords.length) keywords.push('custom artistic style')

  const matched = CUSTOM_HINTS.filter(h => h.test.test(customStyle))
  return {
    keywords: Array.from(new Set([...keywords, ...matched.flatMap(h => h.keywords)])),
    colorTone: matched.length
      ? matched.map(h => h.colorTone).join('；')
      : '自定义风格色调，主辅色层次分明且跨镜统一',
    lighting: matched.length
      ? matched.map(h => h.lighting).join('；')
      : '柔和主光与轮廓光，突出风格质感',
    negativePrompt: `${BASE_NEGATIVE}, 风格偏离「${customStyle.slice(0, 24)}」`,
    shotSizes: ['全景', '中景', '近景', '特写'],
    cameraMoves: ['缓推', '缓拉', '横摇', '轨道平移', '前跟', '固定机位', '环绕'],
    lightings: matched.length
      ? Array.from(new Set(matched.flatMap(h => h.lightings)))
      : ['柔光漫射 5500K', '侧逆光 135°', '轮廓光', '黄昏暖光 3200K'],
    editingTips: matched.length
      ? Array.from(new Set(matched.flatMap(h => h.editingTips)))
      : ['动作接动作匹配剪辑', '交叉叠化转场', '镜头光斑 Bloom', '定格帧加淡出'],
    audioStyle: '贴合自定义风格的氛围配乐与拟音',
    sceneHint: `整体视觉严格遵循「${customStyle.slice(0, 30)}」的质感与美学`,
  }
}

export function resolveStyleProfile(style: VisualStyle, customStyle?: string): StyleProfile {
  if (style === '自定义') return resolveCustomProfile(customStyle || '')
  return PROFILES[style] || PROFILES['写实']
}
