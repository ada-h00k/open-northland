import type { ArticleGroup } from '../article.js';

export const WORLD: ArticleGroup = {
  group: '世界',
  items: [
    {
      id: 'goals',
      name: '任务目标与游戏结束',
      lead: '你一个成年男性都没有时就输了。英雄算数，妇女、希拉和儿童不算。',
      blocks: [
        {
          h: '地图怎么结束',
        },
        {
          table: {
            head: ['地图', '胜利', '失败'],
            rows: [
              ['多人地图，单人游玩也算', '地图目标，见下表', '没有成年男性，或任务宣布失败'],
              ['剧情任务', '任务宣布', '任务宣布，或没有成年男性'],
              ['无任务地图', '最后的幸存者', '没有成年男性'],
              ['排位赛', '地图目标，或击败对手', '没有成年男性，或对手获胜'],
            ],
          },
        },
        {
          h: '多人地图目标',
        },
        {
          table: {
            head: ['目标', '计入范围', '结果'],
            rows: [
              ['物资', '建筑里的库存。地面堆垛、货舱和手上的物资不算', '全部达到要求数量时胜利'],
              ['“居民”', '玩家的所有人，包括儿童', '达到要求人数时胜利'],
              ['“士兵”', '士兵职业的成年男性，不含英雄', '达到要求人数时胜利'],
              ['任务宣布', '任务宣布玩家胜利或失败', '胜利或失败'],
              [
                '最后的幸存者',
                '至少一名玩家出局，其余玩家互相友好：[[article:diplomacy|外交]]',
                '其余玩家全部胜利',
              ],
            ],
            foot: '物资、“居民”和“士兵”的进度显示为当前/要求。只有地图没有物资或人数目标、任务也不宣布胜利时，“最后的幸存者”才生效。被任务宣布失败的玩家出局。',
          },
        },
        {
          list: [
            '游戏开始后的前{{match.graceSeconds}}秒内，没有男性不算失败。',
            '结果只判定一次，之后不再改变。赢了的玩家之后就算失去所有人，也不会输。',
            '一名玩家获胜，其他玩家继续游戏，但排位赛除外：[[article:ranked|排位赛]]。',
            '在网络游戏中，你可以从游戏菜单投降。你的部族会像失去最后一名男性一样失败，你可以继续观看剩下的游戏。排位赛则会立即结束。',
          ],
        },
        {
          h: '战败者留下什么',
        },
        {
          p: '在多人地图上，战败者的建筑、载具和路标消失，他在陆地上的人变成野鸡，动物变为野生。在剧情任务和无任务地图中，只有载具消失，电脑停止行动。',
        },
        {
          h: '比赛结束后的总结',
        },
        {
          p: '比赛结束时，结果窗口会显示所有玩家：一张整局的图表，以及一张包含分数、最高分、人口、损失、击杀和建筑的表格。将鼠标移到图表上可查看那一分钟所有玩家的数值，点击一行可隐藏或显示它的线条。“保存截图”会下载这份总结的图片。在排位赛中，同一窗口还会显示两位玩家的排位赛积分和名次。',
        },
        {
          list: [
            '军事：活着的士兵，按武器、护甲和经验计算，加上他们杀死的敌方士兵和摧毁的敌方建筑。',
            '经济：定居点在最近{{match.scoreEconomyMinutes}}分钟内生产的东西，每种货物按其所需的劳动计算。',
            '定居点：成人、儿童、仍矗立的建筑（岗位有人时价值更高）和已发现的技术。',
          ],
        },
        {
          p: '分数不决定任何事：谁获胜只由地图的目标决定。排位赛积分另行计算。',
        },
      ],
      see: ['article:ranked', 'article:diplomacy', 'article:family', 'article:heroes'],
    },
    {
      id: 'vehicles',
      name: '载具与船只',
      lead: '没有指挥官，载具哪儿也去不了。船载人更多，大船载货更多。',
      blocks: [
        {
          p: '每种载具的货舱、乘客数、生命值和造价见其卡片：[[vehicle:handcart|手推车]]、[[vehicle:oxcart|牛车]]、[[vehicle:caravan|骆驼商队]]、[[vehicle:ship_small|船]]、[[vehicle:ship_big|大船]]、[[vehicle:catapult|投石机]]。哪座工坊造什么，见[[building:work_joinery_02|三级木匠坊]]和[[building:work_joinery_03|四级]]的卡片。',
        },
        {
          table: {
            head: ['载具', '谁能上'],
            rows: [
              [
                '[[good:handcart|手推车]]、[[good:oxcart|牛车]]、[[good:caravan|骆驼商队]]',
                '[[job:carrier|搬运工]]、[[job:trader|商人]]',
              ],
              ['[[good:ship_small|船]]、[[good:ship_big|大船]]', '任何成人'],
              ['[[good:catapult|投石机]]', '最多{{catapult.crew}}名士兵或英雄'],
            ],
          },
        },
        {
          list: [
            '卡片上的乘客数不含指挥官。第一个被分配的人成为指挥官，他离开后由下一名乘客接任。',
            '[[job:joiner|木匠]]在工坊旁的车场造载具，在工坊范围内的水面造船。没有这样的水面时，建造窗口会提示“附近没有可造船的水域”。',
            '上载具的人失去工作场所。只有有工作场所的搬运工和商人自己拉车，保留工作。',
            '指挥官和船上任何成年男性都会装货，但士兵、英雄、[[job:scout|侦察兵]]和[[job:druid|德鲁伊]]只在当指挥官时才装。没人装货时显示“无搬运工”。',
          ],
        },
        {
          h: '选哪种车',
        },
        {
          list: [
            '[[good:handcart|手推车]]适合短途，[[good:oxcart|牛车]]适合长途：它能装{{haul.oxcart}}件，装满后几乎不减速。',
            '撒拉逊人还能造[[good:caravan|骆驼商队]]：一头背着驮鞍的骆驼，造价与牛车相同。它能装{{haul.caravan}}件，在道路和普通地面上满载也不减速。',
            '给[[job:carrier|搬运工]]配手推车：在建筑之间的短途往返中，同样时间能运更多。',
            '给[[job:trader|商人]]配牛车：在长途贸易路线上能运更多。路线多长才划算：[[article:trade|贸易]]。',
          ],
        },
        {
          h: '载重与速度',
        },
        {
          table: {
            head: ['载具', '道路：空载', '道路：满载'],
            rows: [
              ['[[good:handcart|手推车]]', '{{pace.cartRoad}}', '{{pace.handcartRoadFull}}'],
              ['[[good:oxcart|牛车]]', '{{pace.cartRoad}}', '{{pace.oxcartRoadFull}}'],
              ['[[good:caravan|骆驼商队]]（撒拉逊人）', '{{pace.cartRoad}}', '{{pace.caravanRoadFull}}'],
              ['[[good:catapult|投石机]]', '{{pace.catapultRoad}}', '-'],
            ],
            num: [1, 2],
            foot: '单位为格/秒。满载指手推车{{haul.handcart}}份、牛车{{haul.oxcart}}份、骆驼商队{{haul.caravan}}份。陆地上的速度见下表。路线选车见[[article:trade|贸易]]。',
          },
        },
        {
          h: '载货多少，慢多少',
        },
        {
          table: {
            head: ['装载', '手推车：速度损失', '手推车：陆地格/秒', '牛车：速度损失', '牛车：陆地格/秒'],
            rows: [
              [
                '{{vehicle.fill.0}}%',
                '{{vehicle.handcartLoss.0}}%',
                '{{pace.handcartLand.0}}',
                '{{vehicle.oxcartLoss.0}}%',
                '{{pace.oxcartLand.0}}',
              ],
              [
                '{{vehicle.fill.25}}%',
                '{{vehicle.handcartLoss.25}}%',
                '{{pace.handcartLand.25}}',
                '{{vehicle.oxcartLoss.25}}%',
                '{{pace.oxcartLand.25}}',
              ],
              [
                '{{vehicle.fill.50}}%',
                '{{vehicle.handcartLoss.50}}%',
                '{{pace.handcartLand.50}}',
                '{{vehicle.oxcartLoss.50}}%',
                '{{pace.oxcartLand.50}}',
              ],
              [
                '{{vehicle.fill.75}}%',
                '{{vehicle.handcartLoss.75}}%',
                '{{pace.handcartLand.75}}',
                '{{vehicle.oxcartLoss.75}}%',
                '{{pace.oxcartLand.75}}',
              ],
              [
                '{{vehicle.fill.100}}%',
                '{{vehicle.handcartLoss.100}}%',
                '{{pace.handcartLand.100}}',
                '{{vehicle.oxcartLoss.100}}%',
                '{{pace.oxcartLand.100}}',
              ],
            ],
            num: [0, 1, 2, 3, 4],
            foot: '装载指货舱占用的比例。速度损失随装载均匀增加：满载的手推车慢{{vehicle.handcartLoss.100}}%，半载慢{{vehicle.handcartLoss.50}}%。满载的牛车慢{{vehicle.oxcartLoss.100}}%。作为对比：穿鞋的居民在陆地上每秒走{{pace.walkerLand}}格（每步{{step.landBrief}}秒）。',
          },
        },
        {
          list: [
            '这是有指挥官的车辆的速度。鞋子在这里没有影响。',
            '自己拉车的搬运工和商人按自己的步速走，穿鞋更快。载重让他们减速的比例相同：穿鞋的商人拉满载手推车在陆地上每步{{step.traderFullCart}}秒。',
            '[[good:catapult|投石机]]在陆地上的速度为{{pace.catapultLand}}格/秒。',
            '船装了货也不减速，约{{pace.ship}}格/秒。',
          ],
        },
        {
          h: '牛车用牛',
        },
        {
          p: '造好的牛车会等待役畜，牵走同一陆地上最近的成年[[good:cattle|牛]]。每座畜牧场给自己留下{{draught.kept}}头成年牛，没有畜牧场的牛群也留下这么多，所以牛车只能牵走超出这个数的牛。[[good:caravan|骆驼商队]]同样等待一头[[good:camels|骆驼]]。[[good:goats|山羊]]什么都不拉。',
        },
        {
          h: '船只',
        },
        {
          table: {
            head: ['船只', '载具位', '可载载具'],
            rows: [
              ['[[good:ship_small|船]]', '{{vehicle.shipSlots}}', '手推车、牛车、骆驼商队、投石机'],
              ['[[good:ship_big|大船]]', '{{vehicle.bigShipSlots}}', '手推车、牛车、骆驼商队'],
            ],
            num: [1],
          },
        },
        {
          list: [
            '载具的乘员上得了船，载具才能上船。指定给商人路线的船不载载具。',
            '“靠岸”：指定岸边，船停在离它{{vehicle.mooringDistance}}格处。不需要港口。',
            '海上不能上下船。',
            'Ctrl/Cmd + 右键：靠岸并让指挥官以外的乘员登陆，船只可以立即离开。Alt + 右键：靠岸并全员登陆。',
          ],
        },
        {
          h: '货舱',
        },
        {
          list: [
            '“目标”是你想让货舱里有多少份。目标总和不超过容量。',
            '“由搬运工”：搬运工拉车，每趟自己挑货。这时不能设目标。',
            '装货的人每次拿{{haul.carry}}份，埃及搬运工每次拿{{haul.egyptCarry}}份同种物资。先找车{{vehicle.cargoSearch}}格内的物资，再找路标覆盖的所有地方。',
            '物资必须和车或船在同一片陆地上。没人拿民居里的食物。',
            '调低目标时，多余的运到车{{vehicle.cargoSearch}}格内最近的有空位的仓库或大本营。没有就卸在地上。',
          ],
        },
        {
          h: '船只作战',
        },
        {
          list: [
            '能载投石机的[[vehicle:ship_small|船]]上，最多{{deck.archers}}名持弓士兵会从甲板上射击你能看到的敌人，优先射敌船。大船上没有甲板弓手。',
            '维京人的船是龙头战船：航速快{{drakkar.fasterPct}}%，生命值多{{drakkar.healthPct}}%，可载{{drakkar.seats}}名乘客（普通船为{{ship.seats}}名），最多{{drakkar.archers}}名弓手可从甲板上射击。',
            '在甲板上，弓的射程比岸上短{{deck.rangeLoss}}格，两次射击的间隔长{{deck.slowerPct}}%，散布更大：[[article:aim|命中与射击]]。',
            '投石机的石头对船造成的伤害是对其他载具的{{ship.stoneFactor}}倍。',
            '生命值低于{{ship.firePct}}%时船会着火，每秒损失{{ship.fireLoss}}点生命值，直到沉没。建筑工人会像修建筑一样修理靠岸的船，生命值回到{{ship.firePct}}%火就会熄灭。',
          ],
        },
        {
          h: '失去载具',
        },
        {
          table: {
            head: ['载具', '船上乘员', '载运的载具', '货物'],
            rows: [
              ['车辆、[[good:catapult|投石机]]', '在旁边下车', '-', '散落在周围{{vehicle.spill}}格内'],
              ['船已靠岸', '登岸', '停在岸上', '消失'],
              ['船在海上', '溺亡', '连同乘员沉没', '消失'],
            ],
            foot: '载具没毁时，谁也打不到里面的乘员。',
          },
        },
      ],
      see: ['article:hauling', 'article:trade', 'article:catapult', 'article:livestock', 'good:handcart'],
    },
    {
      id: 'diplomacy',
      name: '外交',
      lead: '立场是单向的：你对他们和他们对你是两项独立设置。',
      blocks: [
        {
          h: '立场的作用',
        },
        {
          table: {
            head: ['行为', '敌对', '中立', '友好'],
            rows: [
              ['攻击对方人员和建筑', '是', '否', '否'],
              ['[[job:scout|侦察兵]]收服对方的牲畜', '是', '否', '否'],
              ['[[job:trader|商人]]在对方有报价的建筑交易', '否', '否', '是，需双方'],
              ['共享地图视野', '否', '否', '是，需双方'],
              ['“最后的幸存者”共同胜利', '否', '否', '是，需双方'],
            ],
            foot: '共享视野还需要在对局设置中打开“盟友共享地图”，并且双方在地图上相遇。',
          },
        },
        {
          h: '什么会改变立场',
        },
        {
          table: {
            head: ['事件', '结果'],
            rows: [
              ['地图开始', '地图设定立场，未设定的双方为中立'],
              ['有人攻击你', '你对他的立场自动变为敌对'],
              ['你对中立的电脑设为敌对', '电脑也转为敌对'],
              ['岛屿地图上中立的电脑', '自己转为对玩家敌对'],
              ['你调低对友好电脑的立场', '电脑也调低到你的水平'],
              ['敌对的电脑', '不会主动讲和'],
              ['任务', '可能改变立场，支付贡品后也可能'],
              ['“立场由剧本设定”', '无法在外交窗口更改'],
            ],
          },
        },
        {
          h: '和平时间',
        },
        {
          list: [
            '“和平时间”在开局前设置，排位赛中由服务器决定。受和平保护的玩家之间不能交战。',
            '不能派人到该玩家建筑{{peace.keepOut}}格内，也不能在那里建造，除非那里离你的建筑更近。',
            '结束前{{peace.noticeFirstMinutes}}分钟和{{peace.noticeLastMinutes}}分钟发出提醒。',
          ],
        },
        {
          h: '初次接触',
        },
        {
          p: '迷雾之下，你看见某民族的人、建筑或载具，或被其攻击后，它就出现在外交窗口里，之后一直留在那里。',
        },
        {
          h: '贡品',
        },
        {
          p: '只有任务会索要贡品。外交窗口的“支付”立即扣除物资，没人需要搬运，“最低库存”也挡不住。',
        },
        {
          p: '物资从[[building:headquarters|大本营]]、仓库和工坊扣除，工坊只扣自产产品。民居、箭塔、[[building:barracks|兵营]]、[[building:school|学校]]和地面堆垛不参与支付。',
        },
      ],
      see: ['article:trade', 'article:fog', 'article:walls'],
    },
    {
      id: 'fog',
      name: '迷雾与视野',
      lead: '侦察兵能看{{vision.scout}}格，大本营{{vision.headquarters}}格。工地什么也看不见。',
      blocks: [
        {
          h: '地图模式',
        },
        {
          table: {
            head: ['设置', '开局', '视野外的地面'],
            rows: [
              ['已揭示', '全部可见', '无迷雾'],
              ['经典', '全黑地图', '探明后保持可见'],
              ['经典 + 战争迷雾', '全黑地图', '灰色地面，不显示人和动物'],
              ['侦察', '灰色地面，不显示人和动物', '探明后保持可见'],
              ['侦察 + 战争迷雾', '灰色地面，不显示人和动物', '灰色地面，不显示人和动物'],
            ],
          },
        },
        {
          p: '灰色地面上的建筑、物资、资源和载具保持你最后一次看见时的样子，人和动物不显示。',
        },
        {
          h: '视野范围',
        },
        {
          figure: {
            id: 'vision',
            caption: '视野范围',
          },
        },
        {
          table: {
            head: ['对象', '范围（格）'],
            rows: [
              ['[[job:scout|侦察兵]]', '{{vision.scout}}'],
              ['[[building:headquarters|大本营]]', '{{vision.headquarters}}'],
              ['英雄', '{{vision.hero}}'],
              ['[[good:ship_small|船]]、[[good:ship_big|大船]]', '{{vision.ship}}'],
              ['士兵', '{{vision.soldier}}'],
              ['其他建筑', '{{vision.building}}'],
              [
                '[[good:handcart|手推车]]、[[good:oxcart|牛车]]、[[good:caravan|骆驼商队]]',
                '{{vision.cart}}',
              ],
              ['[[good:catapult|投石机]]', '{{vision.siege}}'],
              ['其余成人、你的动物', '{{vision.adult}}'],
              ['儿童', '{{vision.child}}'],
              ['工地', '0'],
            ],
            num: [1],
            foot: '木栅栏、道路和路标不揭开迷雾。士兵和[[job:hunter|猎人]]在迷雾中也能找到目标，[[good:catapult|投石机]]却只会自动打看得见的目标。',
          },
        },
        {
          p: '撒拉逊的[[job:scout|侦察兵]]能看{{nation.saracen.scoutSight}}格：[[tribe:4|撒拉逊人]]。',
          when: 'nation.saracen.scoutSight',
        },
      ],
      see: ['article:scout', 'article:stances', 'article:catapult', 'article:diplomacy', 'job:scout'],
    },
    {
      id: 'scout',
      name: '侦察兵',
      lead: '侦察兵没有工作场所，没有命令就什么也不做。',
      blocks: [
        {
          p: '他竖立[[article:roads|路标]]不花材料，从野生牛和绵羊身旁走过就能收服它们，撒拉逊人的侦察兵还能收服山羊和骆驼：[[article:livestock|畜牧]]。他不受路标限制，可以走遍全图。',
        },
        {
          h: '“探索”',
        },
        {
          list: [
            '从你指定的位置向外越探越远。',
            '他不离开自己所在的陆地。去别处要靠[[article:vehicles|船]]送。',
            '跳过沿海岸和地图边缘的窄条，零碎小块可能保持未探明。',
          ],
        },
        {
          h: '何时结束',
        },
        {
          table: {
            head: ['事件', '结果'],
            rows: [
              ['已没有可探索的地方', '通知“探索完毕”，侦察兵等待'],
              ['连续超过{{explore.maxFailedLegs}}次没能走到', '其余视为不可达，“探索完毕”'],
              ['新命令或更换职业', '探索结束'],
              ['按住Shift下令', '探索结束后执行'],
            ],
          },
        },
      ],
      see: ['article:roads', 'article:livestock', 'article:fog', 'job:scout'],
    },
    {
      id: 'wildlife',
      name: '野生动物与狩猎',
      lead: '攻击性兽群会扑向吃草处{{wild.aggro}}格内的人。最远追{{wild.giveUp}}格，然后返回。',
      blocks: [
        {
          p: '生命值、兽群大小以及能否驯服，见百科中该动物的卡片。',
        },
        {
          h: '攻击性',
        },
        {
          table: {
            head: ['类型', '动物', '行为'],
            rows: [
              ['攻击性', '狼、狮子、母狮、北极熊', '主动攻击'],
              [
                '受击后反击',
                '熊、大象',
                '最后一次受击后{{wild.angrySeconds}}秒内有危险。已开始的攻击持续到目标死亡或躲起来',
              ],
              ['胆小', '其余动物', '头领受击后逃开最多{{wild.flight}}格，兽群跟随'],
            ],
            foot: '野山羊既不攻击也不逃跑。',
          },
        },
        {
          list: ['你打一只动物时，{{wild.kinAlarm}}格内的同种动物也有反应。', '动物不攻击建筑和载具。'],
        },
        {
          h: '兽群增长',
        },
        {
          p: '大约每{{wild.breedingShare}}群里只有1群会增长。这样的兽群至少有2只、且少于动物卡片上“兽群”的数量时，每{{wild.growthMinutes}}分钟增加1只成年动物。',
        },
        {
          h: '猎人的猎物',
        },
        {
          list: [
            '猎场是工作旗帜或工作场所周围{{flag.hunter}}格。追击时猎人最多超出猎场{{wild.huntChase}}格。',
            '他先猎最弱的动物，哪怕很远。',
            '猎人一箭打掉动物{{wild.hunterShot}}点生命值，射程{{hunterBow.min}}-{{hunterBow.max}}格。',
            '他不会主动猎成年野山羊，但会猎它的幼崽。',
            '他不猎有主人的动物，也不猎其他陆地上的动物。',
            '动物卡片上“猎人：自动”是他自己会去猎的，“需下令”是只有你下令才会打的。',
          ],
        },
        {
          h: '猎物产出',
        },
        {
          p: '成年动物留下什么见其卡片。猎人猎到的幼崽只给一半，幼马只给1份[[good:leather|皮革]]。被其他人杀死的幼崽什么也不留。',
        },
        {
          p: '经验丰富的猎人能从猎物身上得到更多，经验满时多{{wild.skillCadaver}}%。在[[building:work_hunter_hut|猎人小屋]]里，他则追踪得更快，处理猎物时也像工匠一样产出更多。',
        },
        {
          p: '法兰克猎人从每只猎物多得{{nation.frank.cadaverPct}}%的件数，向下取整：[[tribe:2|法兰克人]]。',
          when: 'nation.frank.cadaverPct',
        },
        { h: '猎人小屋', when: 'hut.hunters' },
        {
          p: '法兰克人能建造[[building:work_hunter_hut|猎人小屋]]。小屋的猎人会自己追踪永远不会耗尽的猎物，并就地处理：[[article:hunter-hut|猎人小屋]]。',
          when: 'hut.hunters',
        },
      ],
      see: ['article:damage', 'article:gathering', 'article:livestock', 'job:hunter'],
    },
    {
      id: 'hunter-hut',
      name: '猎人小屋',
      lead: '法兰克人的猎人会自己为小屋追踪猎物，猎物永远不会耗尽。不需要野生兽群，也不需要畜牧场。',
      blocks: [
        {
          p: '只有[[tribe:2|法兰克人]]能建造[[building:work_hunter_hut|猎人小屋]]。小屋里最多有{{hut.hunters}}名[[job:hunter|猎人]]和一名[[job:carrier|搬运工]]。每名猎人各自追踪。',
        },
        { h: '从踪迹到肉' },
        {
          steps: [
            '猎人走到定居点外，离小屋门口{{hut.near}}-{{hut.far}}格。他在那里布设套索（约{{hut.snareSeconds}}秒），或者四处张望寻找足迹（约{{hut.trackSeconds}}秒）。做哪一种由运气决定，但时间一长两种大致各占一半。',
            '然后他去下一个地点。每做一次这样的记号，他就离猎物更近一步，他的窗口会显示已经追踪了百分之几。远离建筑、只有一名猎人时，新手大约需要{{hut.signsNovice}}次记号，大师大约{{hut.signsMaster}}次。',
            '追踪完成后，附近会出现一只猎物，通常在离最后一个记号{{hut.gameFar}}格以内。猎人会去猎取，你的其他猎人会把它留给他。',
            '他把猎物整只搬回小屋。再小的动物也算一整只：[[good:game|整只猎物]]。',
            '他在小屋里亲自把它处理成{{hut.meat}}份[[good:meat|肉]]和{{hut.leather}}份[[good:leather|皮革]]，再由搬运工送到仓库。',
          ],
        },
        { h: '他先做什么' },
        {
          list: [
            '他先处理小屋里等着的猎物，然后去猎取离小屋{{flag.hunter}}格以内的野生动物。没有可猎的动物时，他才去寻找踪迹。',
            '命令、受到攻击、警报、饥饿或疲劳都会让他离开记号。已有的追踪进度不会丢失，除非他改换职业。',
            '他不需要[[article:roads|路标]]。',
          ],
        },
        { h: '地上的套索和足迹' },
        {
          list: [
            '套索留在猎人布设的地方，足迹则在几格之外，位于他张望的方向。',
            '它们把猎人引到猎物后就会消失，最迟{{hut.signMinutes}}分钟后消失。追踪进度不受影响。',
            '可以在上面建造。',
          ],
        },
        { h: '小屋建在哪里' },
        {
          table: {
            head: ['最近的建筑', '一个记号的价值'],
            rows: [
              ['{{hut.wild}}格或更远', '100%'],
              ['{{hut.halfGap}}格', '{{hut.halfSign}}%'],
              ['紧挨着', '{{hut.townSign}}%'],
            ],
            num: [1],
            foot: '所有玩家的建筑都算在内。',
          },
        },
        {
          list: [
            '最好建在定居点边缘。房屋把小屋围住后，猎人要走得更远，最远离门口{{hut.outermost}}格，追踪得也更久。那里也没有空地时，他们才在房屋之间寻找踪迹。',
            '需要绕很远的路才能到的地方，猎人不会去追踪，例如浅滩很远的河对岸。',
            '猎物出现在远离建筑的地方。如果四周全是房屋，猎人会到定居点外去猎取。',
            '猎物也取决于当地环境：沙漠是山羊，山地是山羊和鹿，草地和雪地是鹿。',
            '状态“附近无处寻找踪迹”表示小屋周围没有空地，或者走不过去。把工作旗帜插在离建筑更远的地方会有帮助。',
          ],
        },
        { h: '工作旗帜' },
        {
          p: '可以给猎人一面[[article:work-flag|工作旗帜]]。他会改在旗帜周围追踪，尽量在{{hut.flagNear}}格以内。猎物仍要搬回小屋，所以旗帜越远，带回猎物的次数越少。插在定居点中间也可以，但那里的记号价值较低。',
        },
        { h: '多少名猎人' },
        { p: '你的所有小屋共享猎物。每多一名猎人，增加的就更少，从第{{hut.pastLast}}名起不再增加。' },
        {
          table: {
            head: ['所有小屋的猎人', '每人追踪', '合计'],
            rows: [
              ['{{hut.countOne}}', '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              ['{{hut.countTwo}}', '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              ['{{hut.countFour}}', '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              ['{{hut.countEight}}', '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: '经验' },
        {
          list: [
            '经验丰富的猎人每个记号的价值最多高{{hut.skill}}%，因此能更快遇到猎物。',
            '处理猎物时，经验和工具会让他像作坊里的工匠一样产出更多。',
            '法兰克人打猎时收获更多的优势，不影响在小屋里处理猎物的产出。',
          ],
        },
        { h: '货架已满' },
        {
          list: [
            '小屋能存放{{hut.bodies}}只整只猎物，以及肉和皮革各{{hut.shelf}}份。',
            '放不下肉或皮革时，猎人会自己把它们搬到仓库。',
            '如果仓库也放不下其中一种，这一种多出的部分会丢失，狩猎照常进行。两种都放不下时，猎人会停止狩猎。',
          ],
        },
      ],
      see: [
        'building:work_hunter_hut',
        'job:hunter',
        'article:wildlife',
        'article:work-flag',
        'article:exp-work',
      ],
    },
    {
      id: 'livestock',
      name: '畜牧',
      lead: '某种牲畜正好有{{livestock.pair}}头成年时，畜牧师才繁殖。多出第三头时，他先把它宰了。',
      blocks: [
        {
          figure: {
            id: 'livestock-cycle',
            caption: '畜牧循环',
          },
        },
        {
          h: '牲畜来源',
        },
        {
          table: {
            head: ['对象', '做法', '范围（格）'],
            rows: [
              [
                '[[job:scout|侦察兵]]',
                '经过时收服野生牛和绵羊（撒拉逊人还有山羊和骆驼），以及敌人的动物。稍远一些的会四散跑开',
                '收服{{livestock.captureRange}}，四散{{livestock.scatterRange}}',
              ],
              [
                '[[job:breeder|畜牧师]]',
                '把离得最近、不在畜牧场里的你的牲畜带进畜牧场。凑不够一对时，也会从你另一座畜牧场牵走多余的一头',
                '同一片陆地',
              ],
            ],
            foot: '站着不动的侦察兵收服不了动物。',
          },
        },
        {
          h: '屠宰',
        },
        {
          table: {
            head: ['牲畜', '屠宰产出'],
            rows: [
              [
                '[[good:sheep|绵羊]]',
                '[[good:wool|羊毛]]{{livestock.sheepWool}}份，[[good:meat|肉]]{{livestock.sheepMeat}}份',
              ],
              [
                '[[good:cattle|牛]]',
                '[[good:leather|皮革]]{{livestock.cattleLeather}}份，[[good:meat|肉]]{{livestock.cattleMeat}}份',
              ],
              [
                '[[good:goats|山羊]]（撒拉逊人）',
                '[[good:leather|皮革]]{{livestock.goatsLeather}}份，[[good:meat|肉]]{{livestock.goatsMeat}}份',
              ],
              [
                '[[good:camels|骆驼]]（撒拉逊人）',
                '[[good:leather|皮革]]{{livestock.camelsLeather}}份，[[good:meat|肉]]{{livestock.camelsMeat}}份',
              ],
            ],
            foot: '畜牧师的生产选择决定养哪些牲畜。幼崽的成本和用时，以及畜牧场能存多少物资，见[[building:work_animal_farm|畜牧场]]卡片。',
          },
        },
        {
          list: [
            '[[building:work_animal_farm|畜牧场]]总共容纳{{livestock.farmHerd}}头，含所有牲畜和待出生的幼崽（撒拉逊畜牧场为{{livestock.mixedHerd}}头）。',
            '幼崽{{livestock.growMinutes}}分钟长大，长大前不算在一对里。',
          ],
        },
        {
          h: '撒拉逊人',
        },
        {
          p: '撒拉逊人的畜牧场最好。它总共容纳{{livestock.mixedHerd}}头，同一种最多{{livestock.farmHerd}}头。他们的[[job:breeder|畜牧师]]喂一次，凑成一对的几种牲畜都可能生幼崽：除了被喂的那种，第二种的几率是{{livestock.alongSecond}}%，第三种{{livestock.alongThird}}%，第四种{{livestock.alongFourth}}%。所以第三种增加的产出比第二种少，第四种更少。只有他们的[[job:scout|侦察兵]]能收服[[good:goats|山羊]]和[[good:camels|骆驼]]。撒拉逊畜牧师先宰掉各群多出的牲畜，从最大的一群开始，然后再喂养。新的撒拉逊畜牧师一开始养全部牲畜，在他的生产中关掉的牲畜不繁殖。',
        },
        {
          h: '畜牧场状态',
        },
        {
          table: {
            head: ['提示', '含义'],
            rows: [
              ['“没有动物”', '一头都没有，需要侦察兵'],
              ['“只有一只动物”', '需要第二头'],
              ['“幼崽正在长大”', '一对长大后恢复繁殖'],
              ['“畜群已满”', '畜牧师等待幼崽长大'],
            ],
          },
        },
      ],
      see: ['article:vehicles', 'article:wildlife', 'article:food', 'building:work_animal_farm'],
    },
    {
      id: 'religion',
      name: '信仰与神庙',
      lead: '信仰只在制造武器和护甲时下降。降到0%时，工匠不制造武器和护甲。',
      blocks: [
        {
          h: '每件消耗多少信仰',
        },
        {
          table: {
            head: ['职业', '每件消耗{{piety.lowPct}}%信仰', '每件消耗{{piety.highPct}}%信仰'],
            rows: [
              [
                '[[job:armorer|武器匠]]',
                '[[good:bow_short|短弓]]、[[good:spear_wooden|木矛]]',
                '[[good:bow_long|长弓]]、[[good:crossbow|弩]]',
              ],
              [
                '[[job:smith|铁匠]]',
                '[[good:spear_iron|铁矛]]、[[good:sword_short|短剑]]',
                '[[good:sword_long|长剑]]、[[good:armor_chain|锁甲]]、[[good:armor_plate|板甲]]',
              ],
              ['[[job:sewer|裁缝]]', '[[good:armor_wool|布甲]]、[[good:armor_leather|皮甲]]', '-'],
            ],
            foot: '所有民族相同。这些职业的其他产品不消耗信仰。',
          },
        },
        {
          list: [
            '低于{{need.drivePct}}%时，武器匠、铁匠和裁缝自己去祈祷。无处可去时，到{{need.criticalPct}}%显示“想要祈祷”。',
            '已经开始的那件到0%也会做完。',
          ],
        },
        {
          h: '在哪里祈祷',
        },
        {
          table: {
            head: ['地点', '条件'],
            rows: [
              [
                '民居',
                '燃着圣火时，居民先回家。每次走进自己的民居，不论吃饭、睡觉还是别的原因，信仰都立刻恢复到100%，不用祈祷',
              ],
              ['[[building:work_temple|神庙]]、[[building:headquarters|大本营]]', '已建成且属于你'],
            ],
            foot: '在神庙或大本营祈祷{{pray.seconds}}秒，信仰+{{pray.pct}}%。',
          },
        },
        {
          h: '圣火',
        },
        {
          p: '三级及以上民居可以点燃。1份[[good:holy_oil|油]]能烧{{oil.burnTime}}，满油能烧{{oil.fullBurnTime}}。没人回家时火也一直烧着，进门不耗油。',
        },
        {
          h: '祭司的赐福',
        },
        {
          p: '神庙里有{{blessing.priests}}名[[job:priest|祭司]]和一名[[job:carrier|搬运工]]工作。祭司取[[good:holy_oil|油]]后走到士兵身边。他跪在他们中间时，士兵和旁边平民的生命值都会上升。他不会去找正在战斗的人，也不会去找在建筑里或船上的人。',
        },
        {
          table: {
            head: ['项目', '数值'],
            rows: [
              [
                '范围',
                '祭司寻找距神庙{{blessing.range}}格以内的士兵，为周围{{blessing.radius}}格内的所有人赐福',
              ],
              ['生命值', '每秒+{{blessing.health}}，上限{{blessing.ceiling}}'],
              ['信仰', '信仰条不超过{{need.satedPct}}%时每秒+{{blessing.pietyPct}}%'],
              ['对象', '你和[[article:diplomacy|盟友]]的所有人，儿童只加生命值'],
              [
                '油',
                '1份提供{{blessing.oilHealth}}点生命值。神庙满储（{{blessing.oilUnits}}份）约够{{blessing.army}}名健康士兵',
              ],
            ],
            foot: '超过{{health.human}}的生命值一直保留，直到被伤害扣除。',
          },
        },
        {
          p: '神庙的油由自己的祭司和搬运工送来，[[job:trader|商人]]也能送油。新建的神庙自带建造费用里的那份油。你可以在神庙面板里熄灭圣火：在你重新点燃之前，祭司不会取油。经验丰富的[[job:druid|德鲁伊]]可以成为祭司，第一位祭司会解锁神庙。',
        },
        {
          h: '拜占庭人的仪式',
        },
        {
          p: '拜占庭神庙的祭司献上[[good:coin|金币]]来积攒恩典，金币由他们自己和搬运工送来。每枚金币可得 {{nation.byzantine.graceCoin}} 恩典。你的所有神庙共用一份储备，最多 {{nation.byzantine.graceMax}}。可以在每名祭司自己的面板里，在“生产”中选择他祝福士兵还是积攒恩典。如果两样都做，则先祝福。你可以随时用恩典举行仪式：使用“行动”里的按钮。受仪式影响的人身边会有光晕。',
        },
        {
          table: {
            head: ['仪式', '效果'],
            rows: [
              [
                '神佑',
                '在 {{nation.byzantine.careTime}} 内，你在地图上的每名士兵和英雄都能承受一次致命打击而不死，并保留 {{nation.byzantine.carePct}}% 生命值',
              ],
              [
                '黄金时代',
                '在 {{nation.byzantine.ageTime}} 内，作坊用同样的原料多产出基础产量的 {{nation.byzantine.agePct}}%。金币除外',
              ],
              [
                '神佑的费用',
                '聚落有 20 人时为 {{nation.byzantine.careCost20}}，100 人时为 {{nation.byzantine.careCost100}}，300 人时为 {{nation.byzantine.careCost300}}',
              ],
              [
                '黄金时代的费用',
                '聚落有 20 人时为 {{nation.byzantine.ageCost20}}，100 人时为 {{nation.byzantine.ageCost100}}，300 人时为 {{nation.byzantine.ageCost300}}',
              ],
            ],
            foot: '每增加 {{nation.byzantine.riteStep}} 人费用就上升，但越来越慢。两种仪式可以同时生效，但同一种仪式要等结束后才能再次举行。',
          },
        },
      ],
      see: [
        'article:needs',
        'article:health',
        'building:work_temple',
        'job:priest',
        'good:holy_oil',
        'good:coin',
      ],
    },
    {
      id: 'chests',
      name: '箱子与文书',
      lead: '箱子里的文书能直接放下建筑，无需建造、材料和发现条件。',
      blocks: [
        {
          p: '箱子任何成人都能打开，魔法箱子只有[[job:druid|德鲁伊]]和英雄能打开。命令是“打开箱子”。居民要能走到箱子跟前。',
        },
        {
          h: '内容',
        },
        {
          table: {
            head: ['奖励', '箱子', '魔法箱子'],
            rows: [
              ['药水或护符', '{{chest.singleWooden}}', '{{chest.singleMagical}}'],
              ['治疗药水或大型药水，1种', '{{chest.bulkWooden}}', '{{chest.bulkMagical}}'],
              [
                '[[good:armor_chain|锁甲]]、[[good:armor_plate|板甲]]或[[good:shoes|鞋子]]',
                '{{chest.wearWooden}}',
                '{{chest.wearMagical}}',
              ],
              ['[[good:bread|食物]]', '{{chest.foodWooden}}', '{{chest.foodMagical}}'],
              ['[[good:catapult|投石机]]', '1', '1'],
              ['平民、妇女、长剑兵或长弓手', '{{chest.settlers}}', '{{chest.settlers}}'],
              [
                '狼或狮子。它们是野生的，一出来就攻击',
                '{{chest.wolves}}或{{chest.lions}}',
                '{{chest.wolves}}或{{chest.lions}}',
              ],
            ],
            num: [1, 2],
            foot: '每个箱子的内容由地图决定，不是随机的。',
          },
        },
        {
          h: '文书',
        },
        {
          table: {
            head: ['文书', '效果'],
            rows: [
              ['放置一座你选择的建筑', '建筑列表中任选一座，立即建成'],
              ['放置“名称”', '指定建筑，立即建成'],
              ['放置“名称”并装满库存', '指定建筑，所需原料全满'],
            ],
            foot: '文书用后消失，位置不合适时则保留。你的文书在建造窗口的“文书”下。有多种样式的建筑（如[[building:headquarters|大本营]]）可选择建成哪一种。',
          },
        },
        {
          h: '带工坊的文书',
        },
        {
          table: {
            head: ['带库存的建筑', '居民', '永久发现'],
            rows: [
              ['[[building:work_smithy_01|二级铁匠铺]]', '1名[[job:smith|铁匠]]', '[[good:sword_long|长剑]]'],
              [
                '[[building:work_armory_00|一级武器坊]]',
                '1名[[job:armorer|武器匠]]',
                '[[good:bow_short|短弓]]',
              ],
              ['[[building:work_coin_mint|铸币厂]]', '1名[[job:coin_maker|铸币师]]', '[[good:coin|金币]]'],
              ['[[building:work_druid_00|一级炼金小屋]]', '1名[[job:druid|德鲁伊]]', '[[good:holy_oil|油]]'],
              ['[[building:work_druid_01|二级炼金小屋]]', '1名[[job:druid|德鲁伊]]', '[[good:holy_oil|油]]'],
            ],
            foot: '这种箱子还会给一名该职业的居民，并解锁该职业。',
          },
        },
        {
          p: '开局前的高级设置“文书”可以关闭文书。关闭后谁都不会从箱子或地图得到文书；带工坊的箱子照样给出居民和发现，只是没有文书。玩家只保留地图开局给的[[building:headquarters|大本营]]文书。',
        },
      ],
      see: ['article:construction', 'article:trades', 'article:draughts'],
    },
    {
      id: 'match-rules',
      name: '对局规则',
      lead: '开局前，房主可以在高级设置中更改下列规则。排位赛始终采用标准游戏。知识中其他地方的数字描述的是标准游戏。',
      blocks: [
        {
          table: {
            head: ['设置', '改变什么'],
            rows: [
              ['AI单位伤害', '电脑玩家和地图AI的单位每次攻击和射击造成的伤害。'],
              ['玩家单位伤害', '人类玩家的单位每次攻击和射击造成的伤害。'],
              ['建筑耐久', '建筑、城墙和城门的生命值。'],
              ['AI单位耐久', '电脑玩家和地图AI的单位的生命值。'],
              ['玩家单位耐久', '人类玩家的单位的生命值。'],
              [
                '建造成本',
                '成倍提高建筑、升级、城墙、城门、道路以及船坞建造的船只和车辆所需的材料。拆除返还成倍后费用的一半。',
              ],
              [
                '生产成本',
                '成倍提高工坊配方消耗的每种货物，食物、冶炼和繁殖也包括在内。产品和一批的时间不变。',
              ],
              ['需求增长速度', '饥饿、疲劳和对陪伴的需求自行上升的速度。'],
              [
                '工作减速',
                '采集、捕鱼、工坊的一批生产、田地、树木和蘑菇的生长、水井、蜂箱和家畜所需时间成倍延长。走路、搬运、建造、战斗、学校和野生动物保持原来的速度。',
              ],
              ['人口上限', '一名玩家最多可以拥有的人数，包括孩子和正在进行的生育。达到上限时不会再生孩子。'],
              ['职业学习减速', '职业所需经验成倍增加，学校的课程也成倍延长。'],
              [
                '每个孩子的食物',
                '一对夫妻为一个孩子花费的食物，对每名玩家都适用。标准游戏为{{family.childFood}}。有些民族花得更多，总共最多{{family.childFoodMax}}份：[[article:nations|民族比较]]。',
              ],
              ['儿童成长时间', '婴儿和儿童的成长时间成倍延长。显示的年龄仍然达到同样的岁数。'],
            ],
            foot: '仓库容量见[[article:hauling|搬运工与仓库]]，基础资源和矿藏见[[article:gathering|采集与种植]]。',
          },
        },
      ],
      see: ['article:ranked', 'article:workshops', 'article:family', 'article:needs'],
    },
    {
      id: 'ranked',
      name: '排位赛',
      lead: '一对一的比赛，争夺赛季排名中的积分。需要账号。',
      blocks: [
        { h: '比赛' },
        {
          table: {
            head: ['规则', '说明'],
            rows: [
              ['获胜', '对手放弃，或失去最后一名成年男性，或你先达成地图目标'],
              ['平局与时间限制', '没有'],
              ['“地图禁选”', '双方各自秘密禁用地图，再从其余地图中随机抽取一张'],
              ['“指定地图”', '由房间创建者选择地图'],
              ['民族', '自己选定一个，或从勾选的几个中随机抽取。对手在开始时才知道'],
              ['地图上的位置', '随机'],
              ['速度', '由房间创建者决定，比赛中不会改变'],
              [
                '暂停',
                '每名玩家{{ranked.pauses}}次，时长不限。任何一方都能恢复，{{ranked.resumeSeconds}}秒后继续',
              ],
              ['[[article:chests|文书]]', '没有'],
              ['存档与观战', '没有'],
              ['放弃或离开', '判负，载入时也一样'],
              ['其他设置', '与标准游戏相同：[[article:match-rules|对局规则]]'],
            ],
            foot: '地图、民族、可禁用的数量、速度和“和平时间”由服务器决定。当前的规定显示在房间里。',
          },
        },
        {
          list: [
            '想和特定的人对战，请使用带密码的房间。',
            '所有地区共用聊天和游戏列表。到某个地区的延迟越低，命令生效越快。',
          ],
        },
        { h: '积分' },
        { p: '赛季开始时你有{{ranked.startPoints}}分，打完第一场比赛后获得名次。' },
        {
          table: {
            head: ['对手', '获胜', '失败'],
            rows: [
              ['比你低{{ranked.largeGap}}分', '+{{ranked.farWeakerWin}}', '−{{ranked.farWeakerLoss}}'],
              ['低{{ranked.smallGap}}分', '+{{ranked.weakerWin}}', '−{{ranked.weakerLoss}}'],
              ['相同', '+{{ranked.equalWin}}', '−{{ranked.equalLoss}}'],
              ['高{{ranked.smallGap}}分', '+{{ranked.strongerWin}}', '−{{ranked.strongerLoss}}'],
              ['高{{ranked.largeGap}}分', '+{{ranked.farStrongerWin}}', '−{{ranked.farStrongerLoss}}'],
            ],
            num: [1, 2],
            foot: '这是打过几十场比赛之后的变化。起初变化更大：两名新玩家的第一场比赛为+{{ranked.firstWin}}或−{{ranked.firstLoss}}。房间会显示你这场比赛的得失。',
          },
        },
        {
          list: [
            '奖励：赛季前{{ranked.bonusGames}}场比赛每场+{{ranked.bonus}}，输了也有。',
            '即使战胜弱得多的玩家，也至少得到+{{ranked.leastWin}}。',
            '{{ranked.repeatDays}}天内与同一个人的前{{ranked.fullRepeats}}场比赛全额计分，之后每场按{{ranked.repeatPercent}}%计分。奖励不减少。',
            '没有结果的比赛和停止游戏都不会改变积分。',
          ],
        },
        { h: '断线' },
        {
          table: {
            head: ['情况', '结果'],
            rows: [
              [
                '你断线了',
                '比赛等待{{ranked.awaySeconds}}秒。这是整场比赛的总时间，每进行一分钟恢复{{ranked.refillSeconds}}秒',
              ],
              [
                '你回来了',
                '整场比赛中你共有{{ranked.loadingMinutes}}分钟用来载入游戏并追上进度，然后倒计时{{ranked.resumeSeconds}}秒',
              ],
              [
                '时间用完',
                '对手可以领取胜利或继续等待。如果不作选择，{{ranked.claimMinutes}}分钟后对手获胜。在此之前你可以回来',
              ],
              ['你的电脑跟不上', '游戏变慢。只有速度低于×{{ranked.crawlSpeed}}时才消耗你的时间'],
              [
                '双方都断线，并且没有人回来',
                '时间先用完的一方落败。如果双方断线相隔不超过{{ranked.togetherSeconds}}秒，则没有结果',
              ],
              ['服务器停止', '没有结果'],
              ['一方连接正常，但游戏无法载入', '没有结果'],
            ],
          },
        },
        { h: '赛季' },
        {
          p: '新赛季由管理员开始，届时所有人回到{{ranked.startPoints}}分。以前的排名和比赛保留在“排行榜”标签页中，前三名保留奖牌。',
        },
        { h: '录像与举报' },
        {
          list: [
            '所有人都能看到账号名称、积分和比赛。没有人能看到你禁用的地图。',
            '服务器会录制每场比赛和其中的聊天。只有管理员能打开录像，用来核查作弊。',
            '“举报玩家”在比赛后的画面上，也在排行榜中你自己的比赛旁。对于作弊，管理员可以将比赛作废并收回积分。',
            '如果双方的游戏出现不一致，或者回来的玩家用了对手的游戏副本，服务器会根据录像核查结果，稍后再计算积分。',
            '你自己的录像在主菜单的“录像”中，只能在相同的游戏版本中播放。',
            '删除账号后，你的比赛会以“已删除的玩家”的名称保留，你写过的内容之后会从录像中删除。',
          ],
        },
      ],
      see: ['article:goals', 'article:match-rules', 'article:diplomacy'],
    },
  ],
};
