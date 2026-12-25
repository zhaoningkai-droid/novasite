import { matrixPages } from './content'
import { guides } from './guides'
import { cover } from './guide-cover'
export const sections: Record<string, string> = {
  products: '产品中心',
  materials: '材料与饰面',
  solutions: '应用方案',
  specs: '规格选型',
  guides: '工程指南',
}
export const pages: Record<string, string> = {
  '': '首页',
  ...sections,
  about: '关于我们',
  faqs: '常见问题',
  contact: '联系我们',
}
const rows = `glazed-roof-tiles|中式琉璃瓦|二至九样|选样时将筒瓦、板瓦、勾头和滴水排成一组。对照檐口总长核算整垄数量，避免边垄过窄。
grey-clay-roof-tiles|传统小青瓦|烧成温度 1120–1150°C|自然灰度会随窑位变化。先做混批试铺，干湿两种状态都看过后再确定允许色差。
barrel-and-pan-roof-tiles|筒瓦与板瓦|筒瓦 105–180 × 300–420 mm|板瓦形成排水槽，筒瓦覆盖接缝。用试排后的垄距和露明长度算量，不能直接使用外形尺寸。
fish-scale-and-leaf-roof-tiles|鱼鳞瓦与叶形瓦|280 × 150 或 300 × 180 mm|弧形屋面先试排转角。记录每排错缝位置，单独列出边部裁切件和收口件。
roof-ridge-ornaments-and-beasts|正吻与屋脊走兽|龙吻高度 300–1800 mm|按正脊、垂脊和戗脊分别编号。大型吻兽分段运输时，要求工厂提供拼缝近照及预拼视频。
traditional-chinese-grey-bricks|传统青砖|240 × 115 × 53 或 216 × 105 × 43 mm|量取旧墙连续十皮砖的高度，把灰缝计入模数。进场后抽查翘曲、缺角和泛碱。
thin-grey-brick-veneer|仿古青砖贴片|240 × 53 × 12–18 mm|先确定基层、粘结层和饰面总厚度。外角宜同时确认转角件，避免露出切边。
chinese-brick-carving|中式砖雕|单元 300 × 300 至 1200 × 1200 mm|先审批线稿和浮雕深度，再按运输尺寸拆分。分缝尽量避开人物面部和连续纹样。
chinese-screen-walls|装配式影壁墙|常用宽度 2.2–6.0 m|按中轴定位壁心、边框与底座。现场复核基础和吊装通道，按预拼照片逐块验收。
clay-lattice-windows|陶制花窗|方窗边长 400–1000 mm|分别测量洞口上、中、下三处净宽。确认边框、安装缝和透空图案的朝向。
aluminum-and-copper-antique-tiles|铝合金与铜仿古瓦|3003/3004 铝板厚 0.8–1.5 mm|金属瓦需确定板厚、涂层、热伸缩缝和固定方式。铜与其他金属交接处要核对隔离构造。
asa-synthetic-resin-roof-tiles|ASA 合成树脂瓦|板宽 880 或 1050 mm|总宽不等于有效宽度。下单前确认搭接波数、檩距、热胀余量和配套脊瓦。
reduction-fired-grey-clay|还原烧制青陶|1120–1150°C|核对断面色泽与表面是否一致。色泽只能辅助判断，吸水率和抗冻性仍须按批次检测。
high-temp-mineral-glaze|高温矿物釉|釉烧温度 1080–1180°C|在散射光下比较釉面光泽与颜色，斜光检查针孔、缩釉和龟裂。
imperial-yellow-glaze|明黄釉|适配二至九样瓦|屋面大面积铺设前，应把脊饰、筒瓦与滴水同框比色，确认不同曲面上的明暗差异。
peacock-blue-and-emerald-green-glaze|孔雀蓝釉与翠绿釉|适配二至九样瓦|提供目标色样并约定观察光源。深浅变化较明显时，先批准一组上下限样板。
matte-black-and-antique-grey-glaze|哑黑釉与仿古灰釉|按瓦型定尺|确认哑光程度与做旧纹理。打样时保留未处理对照件，区分设计效果和表面污染。
hand-carved-sintered-clay|手工烧结砖雕|浮雕深度 30–50 mm|细部越深，薄弱凸起越需保护。核对烧成收缩后的尺寸，包装时避开凸起受力。
pvdf-aluminum-and-pure-copper|氟碳铝板与纯铜|铝板厚 0.8–1.5 mm|铝板需明确基材、涂层及切口处理。纯铜会自然氧化，验收前先约定可接受的表面状态。
bluestone-and-granite-carving|青石与花岗岩雕刻|柱础、抱鼓石、栏板按图加工|先按纹理和色差排版，标明可见面与接缝。石材重量及连接节点由项目结构人员复核。
chinese-temple-roofs|寺庙殿堂屋面|按坡面面积与脊线长度核算|把正身、翼角、檐口和屋脊分开算量。曲面屋顶需提供各段剖面，平面投影不能代替实铺面积。
chinatown-archways-paifang|唐人街牌坊|按立面与各层出檐尺寸定制|多层檐口分别记录跨度和起翘。按楼层与安装方向装箱，减少现场重复搬运。
chinese-courtyard-siheyuan|四合院修建|按屋面和墙体模数选型|先确定院落主次屋面的瓦色和规格，再用门窗洞口校核墙砖排布。
suzhou-gardens-and-pavilions|苏式园林与亭廊|按亭顶、窗洞和铺地分别计量|攒尖顶的瓦垄会向顶端汇聚。按每个坡面试排，花窗与洞口另做尺寸表。
heritage-restoration-replication|古建修缮与复刻|提供 1–2 件残样或测绘图|记录原件弧度、边缘厚度和搭接痕迹。先试烧新件，与旧瓦干拼确认后再开批量订单。
cold-climate-antique-roofs|寒冷地区屋面|琉璃瓦吸水率参考 3%–6%|吸水率不能替代冻融试验。按目的地要求约定试验方法、循环次数和破坏判定。
typhoon-resistant-metal-roofs|沿海大风区金属屋面|系统参考重量 4–7 kg/m²|屋角、边区和中区的风吸力不同。采购前由当地工程师确定固定件、基层与抗拔验算要求。
chinese-restaurant-and-hotel-facades|中式餐厅与酒店立面|砖贴片厚 12–18 mm|在门窗、招牌和转角位置复核完成面。样板应包含勾缝颜色与灯光照射效果。
garden-wall-capping-coping|园林围墙压顶|墙宽 180–600 mm|按完成墙宽确定两侧挑出量。直段、阴阳角和端头分开统计，确认滴水线连续。
courtyard-entrance-screen-walls|庭院入口影壁|常用宽度 2.2–6.0 m|结合门洞视线和通行净宽确定影壁位置。确认壁心朝向、壁帽排水和背面做法。
size-6-imperial-glazed-tile|六样琉璃瓦|六样配套筒瓦与板瓦|同为六样的不同模具未必通配。先核对底瓦弧度、盖瓦口径和勾头接口。
size-7-8-courtyard-barrel-tile|七样及八样庭院筒瓦|七样 / 八样|小尺度屋面需比较两种瓦型的垄数和檐口节奏。用同一段檐长试排，比较边部收口。
200x180mm-small-grey-tile|200 × 180 mm 小青瓦|200 × 180 × 8–12 mm|逐片量取厚度和曲率，试铺后记录有效搭接。包装内分层隔离，抽检薄边破损。
300x400mm-s-shape-glazed-tile|300 × 400 mm S 形琉璃瓦|300 × 400 mm|核对左右锁边方向与上下搭接长度。固定孔和挂瓦条位置应以实样背面为准。
240x115x53mm-standard-grey-brick|240 × 115 × 53 mm 标准青砖|240 × 115 × 53 mm|顺砖与丁砖组合时把竖缝计入墙厚。先排一皮，检查洞口两侧能否对缝。
216x105x43mm-traditional-grey-brick|216 × 105 × 43 mm 仿古青砖|216 × 105 × 43 mm|用于旧墙补配时先测砖皮累计高度，再反推灰缝，避免新旧段错台。
240x53x15mm-thin-brick-veneer|240 × 53 × 15 mm 青砖贴片|240 × 53 × 15 mm|按可见面加水平和竖向灰缝计算面积。转角按延米另列，避免与平片重复计量。
300x300-450x450mm-antique-floor-paver|仿古方砖与铺地砖|边长 300、450 或 600 mm|结合场地分格和排水方向选尺寸。室外项目需约定湿态防滑与耐候检测要求。
180-600mm-wall-coping-cap-tile|180–600 mm 围墙压顶瓦|常见墙宽 180、240、370、500 mm|提供含饰面的实测宽度。按单件有效长度核算直段，转角应先确认拼接方向。
3200mm-modular-brick-screen-wall|3200 mm 模块化砖雕影壁|设计宽度 3200 mm|先确认总宽是否包括边柱，再分配壁心、边框和接缝。装箱编号与安装立面逐一对应。
chinese-roof-tile-calculator-and-bom-guide|如何计算古建屋面瓦量|按有效覆盖面积计算|以 300 m² 坡面为例，假设每组试铺覆盖 0.05 m²，净用量为 6000 组。若项目约定预留 5%，则采购 6300 组。勾头、滴水和脊件按延米另计。
astm-c1167-en-1304-vs-chinese-clay-roof-tiles|中欧美陶瓦检测标准怎么选|先确定项目采用的标准版本|按 ASTM C1167 一级作参考时，区分 24 小时冷水吸水率平均值和单件值。欧洲项目则按 EN 1304 与 EN 539-2 确认抗冻等级，不能把不同方法的结果直接互换。
clay-vs-glazed-vs-aluminum-vs-asa-resin-tiles|陶瓦、琉璃瓦、铝瓦与树脂瓦对比|比较完整屋面系统|先按结构允许荷载筛选，再比较外观、维修与运输。以 120 m² 屋面为例，若两种方案每平方米相差 10 kg，总重量就相差 1.2 吨。支撑与固定件也应计入。
how-to-install-chinese-barrel-and-pan-roof-tiles|筒瓦与板瓦如何试排|先排底瓦，再核盖瓦|选取一段含檐口的代表性坡面，按批准节点干排。测量连续十垄的宽度并除以十，得到平均垄距。按此复核整面排布，边垄过窄时调整起排线。
how-to-spot-real-reduction-fired-grey-bricks|如何验收还原烧制青砖|外观、断面、检测报告分开核验|从不同托盘抽样，编号后对比干态颜色和断面。记录缺角、裂纹与尺寸偏差。保留封样，在报告上核对送检批号，不以敲击声代替检测。
chinese-screen-wall-yingbi-sizing-and-installation|影壁尺寸与安装准备|从完成面反推模块尺寸|例如总宽 3.2 m，两侧边柱各 0.3 m，中间净宽为 2.6 m。扣除边框和拼缝后才是壁心尺寸。基础、连接件和吊装方案须由项目团队确认。
chinese-roof-ridge-ornaments-and-beasts-guide|屋脊装饰与走兽选型|从脊线图生成配件清单|将每条脊线编号并标记两端构件。若一条脊长 6 m，两端各占 0.3 m，剩余 5.4 m。假设每节有效长度 0.3 m，则需 18 节直脊件。
importing-chinese-roof-tiles-container-and-crating|出口装柜与木箱验收|按毛重和尺寸双重复核|例如每箱毛重 850 kg，20 箱共 17 吨。先核对箱门净空和装载限制，再检查托盘、防震衬垫与箱号。受管制实木包装须按目的地要求核对 ISPM 15 处理标识。`
const bySlug = new Map(
  rows.split('\n').map((r) => {
    const [slug, ...data] = r.split('|')
    return [slug, data] as const
  }),
)
export const items = [
  ...matrixPages,
  ...guides.map((g) => ({
    ...g,
    dimension: 'guides',
    image: '/sites/sinotile/products/' + cover[g.slug] + '.webp',
  })),
].map((p) => {
  const [title, spec, summary] = bySlug.get(p.slug)!
  return {
    slug: p.slug,
    dimension: p.dimension,
    image: p.image,
    path: '/' + p.dimension + '/' + p.slug,
    title,
    spec,
    summary,
  }
})
