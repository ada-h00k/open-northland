import type { ArticleGroup } from '../article.js';

export const MILITARY: ArticleGroup = {
  group: '军事',
  items: [
    {
      id: 'damage',
      name: '伤害计算器',
      lead: '人有{{health.human}}点生命值。表里是一次攻击扣掉的数值。',
      blocks: [
        {
          data: 'matrix',
        },
        {
          figure: {
            id: 'direction',
            caption: '攻击从哪边来',
          },
        },
        {
          h: '影响伤害的因素',
        },
        {
          table: {
            head: ['倍率', '数值'],
            rows: [
              ['攻击者的[[article:exp-combat|战斗经验]]（仅近战）', '最高×{{combat.fightCapFactor}}'],
              ['目标的[[article:exp-combat|战斗经验]]', '最低×{{combat.fightTakenFactor}}'],
              ['从后侧攻击', '×{{combat.backSideFactor}}'],
              ['从背后攻击', '×{{combat.behindFactor}}'],
            ],
            foot: '从正面和前侧攻击，伤害不变。 力量、精准和防御护符见[[article:draughts|饮品与护符]]。',
          },
        },
        {
          list: [
            '攻击者的经验不加强箭矢、石弹，也不加强对载具和木栅栏的攻击。目标的经验会减少打在人身上的每次攻击和射击。',
            '攻击方向对人和怪物起作用，防御护符只对人起作用。箭矢的方向按射出的位置算。',
            '维京人、法兰克人、拜占庭人和埃及人的[[good:sword_short|短剑]]士兵带着盾牌：从正面和侧面挨的一击只受{{combat.shieldTakenPct}}%的伤害，还能挡住从这些方向射来的{{combat.shieldPct}}%箭矢，建筑射出的箭也算。盾牌护不住背后，也挡不住投石机的石弹。被挡住的箭不造成伤害，也不给任何人经验。撒拉逊人的短剑没有盾牌。',
            '投石机不能使用力量护符。',
            '木栅栏按“建筑”列受伤：[[article:walls|木栅栏与栅门]]。',
            '儿童不会受伤。',
          ],
        },
        {
          h: '各民族的武器',
        },
        {
          p: '表格按你在窗口顶部选中徽章的民族计算武器。各民族武器和士兵的差别见[[article:nations|民族比较]]。英雄有自己的数值。',
        },
        {
          h: '动物与怪物',
        },
        {
          p: '“动物”一列是野生动物受到的伤害，“怪物”一列是蛇人或狼人受到的伤害。龙没有兽皮，受到“无甲”一列的伤害，和不穿护甲的人一样。怪物不穿护甲、不戴护符，也没有战斗经验；攻击方向和对人一样起作用。龙有{{dragon.hitpoints}}点生命值。没有民族能训练龙：龙只出现在地图放置它的地方。',
        },
        {
          h: '护甲',
        },
        {
          data: 'armour',
        },
        {
          p: '重武器和重护甲会拖慢步速：[[article:walking|步速]]。',
        },
      ],
      see: [
        'article:exp-combat',
        'article:aim',
        'article:walking',
        'good:spear_iron',
        'good:sword_long',
        'good:armor_chain',
        'good:armor_plate',
      ],
    },
    {
      id: 'equip',
      name: '士兵装备',
      lead: '军队用助手窗口里的计数器来武装。单个居民的装备在他自己的面板里更换。',
      blocks: [
        {
          p: '军队计数器和兵营征兵见[[article:assistant|助手]]。',
        },
        {
          h: '武器和护甲排序栏',
        },
        {
          p: '每个兵种有自己的排序栏。士兵从左起取仓库里有的第一件，跳过划掉的。一开始最强的装备排在左边。单击可划掉某件装备，拖动可调整顺序。',
        },
        {
          list: [
            '没有武器时，士兵会等待，窗口显示“人在等待武器”。',
            '没有护甲时，他不穿护甲就出发，之后只有你下令才会穿上。',
          ],
        },
        {
          h: '新兵训练后',
        },
        {
          table: {
            head: ['兵营里有', '新兵'],
            rows: [
              ['武器和护甲', '穿戴整齐出营'],
              ['只有武器或只有护甲', '拿上现有的，再去仓库取另一样'],
              ['都没有', '先取武器，再取护甲'],
            ],
            foot: '范围内的仓库有排位更高的装备时，新兵会去取它，而不拿兵营里较差的。',
          },
        },
        {
          h: '集结点',
        },
        {
          list: [
            '在[[building:barracks|兵营]]面板里可以插上集结旗，也可以只选中兵营时右键点击地面。',
            '此后兵营训练出的士兵会走到旗帜处，各自在旗帜周围的队列中占一个位置作为岗位守着。先去取武器的新兵会在旗帜处结束这趟路。',
            '没有旗帜时，新士兵留在兵营门口。',
          ],
        },
        {
          h: '兵营存放',
        },
        {
          table: {
            head: ['物资', '数量'],
            rows: [
              [
                '各种武器、护甲、[[good:shoes|鞋子]]、[[good:mead|蜂蜜酒]]、[[good:spice|香料]]、各种药水和护符',
                '{{barracks.gearStock}}',
              ],
              ['食物', '{{barracks.foodStock}}'],
              ['[[good:coin|金币]]', '{{barracks.coinStock}}'],
            ],
            num: [1],
            foot: '你设为优先的物资，兵营的搬运工会自己从仓库运来：[[article:hauling|搬运工与仓库]]。',
          },
        },
        {
          h: '手动更换',
        },
        {
          table: {
            head: ['对象', '可更换'],
            rows: [
              ['士兵', '武器、护甲、鞋子、随身物品'],
              ['有职业的男性', '工具、鞋子、随身物品'],
              ['英雄', '仅背包：[[article:heroes|英雄]]'],
              ['妇女、儿童', '无'],
            ],
          },
        },
        {
          list: [
            '换上新武器会立即改变士兵的兵种。卸下武器后，他就成为普通[[job:soldier_unarmed|士兵]]。',
            '用过的物品保留磨损。换下或卸下后回到仓库，主人死亡时则留在地上。剩余不到 {{gear.keptPct}}% 的会消失。',
            '在仓库和地上的货堆里，同一种物资用过的部分会合并：两双旧鞋可以合成一双新鞋，多出的部分仍是一双旧鞋，不到 {{gear.keptPct}}% 则消失。居民身上也一样：他取来的旧物品会补足已有的那件，两瓶各剩一半的药水合成一瓶满的，只占一个栏位。居民先拿完整的。工坊、建造和贸易只用完整的。',
            '武器、护甲和护符不会耗损，总会回到仓库。',
          ],
        },
        {
          h: '谁能用更好的武器',
        },
        {
          p: '不管经验多少，士兵都能拿仓库里的任何武器。限制在生产环节：[[good:spear_iron|铁矛]]和[[good:sword_long|长剑]]只有有经验的[[job:smith|铁匠]]做得出，[[good:bow_long|长弓]]只有有经验的[[job:armorer|武器匠]]做得出。[[good:crossbow|弩]]需要更多经验，而且只有法兰克人能制作。需要多少经验，写在这几种武器各自的卡片上。',
        },
      ],
      see: [
        'article:damage',
        'article:assistant',
        'article:exp-combat',
        'article:hauling',
        'building:barracks',
      ],
    },
    {
      id: 'aim',
      name: '命中与射击',
      lead: '近战只有在目标已经走出武器范围超过{{aim.meleeFollow}}格时才会落空。弓手命中的次数越多，射得越准。',
      blocks: [
        {
          h: '远程武器',
        },
        {
          table: {
            head: ['武器', '普通射程', '塔上射程', '停下射击的距离'],
            rows: [
              [
                '[[good:bow_short|短弓]]',
                '{{shortBow.min}}-{{shortBow.max}}',
                '0-{{shortBow.towerMax}}',
                '{{shortBow.min}}-{{shortBow.standoff}}',
              ],
              [
                '[[good:bow_long|长弓]]',
                '{{longBow.min}}-{{longBow.max}}',
                '0-{{longBow.towerMax}}',
                '{{longBow.min}}-{{longBow.standoff}}',
              ],
              [
                '[[good:crossbow|弩]]',
                '{{crossbow.min}}-{{crossbow.max}}',
                '0-{{crossbow.towerMax}}',
                '{{crossbow.min}}-{{crossbow.standoff}}',
              ],
              [
                '[[job:heroine_bow_xena|希拉]]',
                '{{heroBow.min}}-{{heroBow.max}}',
                '-',
                '{{heroBow.min}}-{{heroBow.standoff}}',
              ],
            ],
            num: [1, 2, 3],
            foot: '射程单位为格。弓手走向目标时会停在比射程稍近的地方，免得目标跑出射程。目标近于射程下限时，弓手不射击，站在箭塔上时除外。射击间隔，包括猎人的弓和投石机，见[[article:damage|伤害计算器]]里的表。',
          },
        },
        {
          h: '命中率',
        },
        {
          table: {
            head: ['点数', '射准的几率'],
            rows: [
              ['0', '{{aim.basePct}}%'],
              ['50', '{{aim.samplePct}}%'],
              ['{{aim.noSpreadPoints}}+', '总落在目标上'],
            ],
            num: [0, 1],
            foot: '每一点[[article:exp-combat|战斗经验]]增加1%，操练和用其他武器战斗得到的点数也算。{{aim.noSpreadPoints}}点起，打偏的箭也落在目标上。[[article:catapult|投石机]]单独累计自己的命中，但用同一张表。英雄总能射中。弩再加{{crossbow.aimPct}}个百分点。疲劳的射手几率降低{{fatigue.tiredAimPct}}个百分点，耐力耗尽的降低{{fatigue.spentAimPct}}个：[[article:needs|需求]]。',
          },
        },
        {
          h: '打偏的箭落在哪',
        },
        {
          list: [
            '打偏的箭落在目标附近：[[good:bow_short|短弓]]最多偏{{aim.spreadShort}}格，[[good:bow_long|长弓]]最多{{aim.spreadLong}}格，[[good:crossbow|弩]]最多{{aim.spreadCrossbow}}格，塔上的长弓最多{{aim.spreadTower}}格。距离越远，偏得越多。',
            '打偏的箭可能伤到落点处的其他敌人。',
            '如果目标在弓箭手拉弓时死亡，箭仍会飞向它倒下的地方，并可能伤到那里的其他敌人。这样的箭不消耗[[good:greek_fire|希腊火]]和[[good:poison|毒药]]。',
            '箭不会伤到己方、盟友和中立单位。',
            '弓手会瞄准行走敌人的前方，而建筑射向敌人射击瞬间所在的位置。',
            '[[article:pyramid|沙尘暴]]会吹偏一部分箭，百发百中的射手也不例外。',
          ],
        },
        {
          h: '弩',
        },
        {
          list: [
            '[[good:crossbow|弩]]比长弓高一级。只有法兰克人能制作：他们的[[job:armorer|武器匠]]在[[building:work_armory_01|二级武器坊]]用{{crossbow.wood}}份[[good:wood|木材]]和{{crossbow.iron}}份[[good:iron|铁矿]]做一把，所需经验比长弓更多。任何民族都能存放并使用得到的弩。',
            '弩威力大但射得慢：每{{crossbow.seconds}}秒一次，长弓每{{longBow.seconds}}秒一次。弩手平时带着上好弦的弩，所以瞄准后第一箭立刻射出。之后要用{{crossbow.reloadSeconds}}秒重新装填：这时他毫无防备，行军命令要等装填完才执行。',
            '弩最适合对付钢甲。穿[[good:armor_chain|锁甲]]的敌人中弩箭失去{{crossbow.chainDamage}}点生命，中长弓的箭失去{{longBow.chainDamage}}点；无甲敌人分别为{{crossbow.damage}}点和{{longBow.damage}}点。弩箭比箭飞得更快，而且几乎笔直，命中率比弓高{{crossbow.aimPct}}个百分点。',
            '其余方面弩手与弓箭手相同：可能射偏，携带[[good:greek_fire|希腊火]]时弩箭燃烧，携带[[good:poison|毒药]]时使目标中毒；能防箭的也能防弩箭：盾牌、民族的挡箭和[[good:potion_agility|敏捷药水]]。',
          ],
        },
        {
          h: '标枪',
        },
        {
          list: [
            '[[good:javelin|标枪]]放在背包格里。士兵或英雄走向敌人时，会在相距{{javelin.min}}-{{javelin.max}}格处停下投出，然后再上前近战。',
            '一次投掷让无甲敌人失去{{javelin.damage}}点生命，有护甲时更少。对建筑、木栅栏和载具无效。一支标枪可投{{javelin.throws}}次，两次之间间隔{{javelin.cooldown}}秒。',
            '只有撒拉逊人能制作：他们的铁匠在铁匠铺用{{javelin.wood}}份[[good:wood|木材]]和{{javelin.iron}}份[[good:iron|铁矿]]打造一支。任何民族都能存放、携带并投掷得到的标枪。',
            '助手的“标枪”开关让每个持剑或持矛的士兵去领取一支；弓箭手和弩手只有在你于其下方列表中启用他们的武器后才会领取。使用[[good:bow_short|短弓]]的士兵近距离也能射击，因此从不投掷。不制作标枪的民族在仓库里有标枪时才会看到这个开关。',
            '标枪只投向人和动物，不投向建筑、栅栏和车辆。弓能射到敌人的弓箭手会改用弓，塔上的士兵不投掷。',
            '投掷必定命中，在[[article:pyramid|沙尘暴]]中也一样，除非目标先倒下或躲进建筑。投掷不给战斗经验。',
            '投掷者携带[[good:poison|毒药]]时，投掷会让目标中毒，但从不因[[good:greek_fire|希腊火]]而燃烧，希腊火也不会消耗。盾牌、民族的挡箭和[[good:potion_agility|敏捷药水]]都防不住投掷。',
          ],
        },
        {
          h: '飞斧',
        },
        {
          list: [
            '[[good:throwing_axe|飞斧]]放在背包格里。士兵或英雄走向敌人时，会在相距{{throwingAxe.min}}-{{throwingAxe.max}}格处停下投出，然后再上前近战。',
            '一次投掷让无甲敌人失去{{throwingAxe.damage}}点生命，有护甲时更少。对建筑、木栅栏和载具无效。一把飞斧可投{{throwingAxe.throws}}次，两次之间间隔{{throwingAxe.cooldown}}秒。同时携带[[good:javelin|标枪]]的人对两者分别等待。',
            '每次命中都会让存活的人或动物眩晕{{throwingAxe.stun}}秒：它既不能行走也不能战斗，投掷者趁此机会逼近。原本在逃跑或奉命行走的目标清醒后会继续前进。每次命中都会让眩晕重新计时，但两次投掷之间的间隔更长，所以一名投掷者无法一直困住任何人。车辆从不眩晕，冻住的身体保持冻住。',
            '只有维京人能制作：他们的铁匠在铁匠铺用{{throwingAxe.wood}}份[[good:wood|木材]]和{{throwingAxe.iron}}份[[good:iron|铁矿]]打造一把。任何民族都能存放、携带并投掷得到的飞斧。',
            '助手的“飞斧”开关让每个持剑或持矛的士兵去领取一把；弓箭手和弩手只有在你于其下方列表中启用他们的武器后才会领取。使用[[good:bow_short|短弓]]的士兵近距离也能射击，因此从不投掷。不制作飞斧的民族在仓库里有飞斧时才会看到这个开关。',
            '其余与标枪相同：只投向人和动物，塔上不投；必定命中，不给战斗经验，投掷者携带[[good:poison|毒药]]时使目标中毒，从不因[[good:greek_fire|希腊火]]燃烧，盾牌、民族的挡箭和[[good:potion_agility|敏捷药水]]都防不住。',
          ],
        },
        {
          h: '箭塔岗位',
        },
        {
          list: [
            '岗位上的弓手打不到，敌人只能射箭塔。',
            '塔上的射程从箭塔最近的墙算起。塔上的每种弓至少能射到地面上射得最远的弓那么远。',
            '塔上的弓手射击速度是地面上的{{tower.paceTimes}}倍。经验相同时，他造成的伤害是躲在里面的平民的好几倍。驻守的弓手获得经验和变饿的速度与在地面上相同。',
          ],
        },
      ],
      see: [
        'article:exp-combat',
        'article:defence',
        'building:tower_00',
        'building:tower_01',
        'building:tower_02',
        'building:tower',
      ],
    },
    {
      id: 'stances',
      name: '姿态',
      lead: '姿态决定士兵会不会自己找敌人，以及追多远。新的士兵和英雄处于防御姿态。',
      blocks: [
        {
          figure: {
            id: 'leash',
            caption: '追击距离',
          },
        },
        {
          p: '无视姿态下，目标离驻守点超过{{stance.ignoreLeash}}格时，士兵就放过它。',
        },
        {
          table: {
            head: ['姿态', '索敌位置', '半径', '放弃条件', '受击时'],
            rows: [
              [
                '进攻',
                '自身周围',
                '{{stance.search}}，武器射程更远时按射程',
                '目标死亡或无法到达',
                '冲向攻击者',
              ],
              [
                '防御',
                '驻守点周围',
                '{{stance.search}}，武器射程更远时按射程',
                '目标离驻守点超过{{stance.defendLeash}}',
                '冲向攻击者',
              ],
              [
                '无视',
                '仅武器范围内，不接近',
                '武器范围',
                '目标离驻守点超过{{stance.ignoreLeash}}',
                '留在原地',
              ],
              ['待命', '不索敌', '无', '从不主动战斗', '留在原地，不还手'],
            ],
            foot: '距离单位为格。驻守点是你更换姿态时士兵所站的位置。移动或攻击命令会重新设定它。',
          },
        },
        {
          list: [
            '进攻姿态的士兵打完仗时若离驻守点超过{{stance.attackReturn}}格，就返回驻守点。',
            '士兵在[[article:fog|迷雾]]里也能发现敌人。',
            '攻击命令在任何姿态下都有效。',
            '除待命外，岗位上的弓手在任何姿态下都会射击范围内的所有目标。',
            '只有士兵和英雄可以待命。它适合伏击：在你下令之前，没有人会暴露。',
            '下达普通移动命令后，士兵即使挨打也继续走。下达“沿途攻击”命令后，他会和攻击者交战。',
          ],
        },
        {
          h: '先打谁',
        },
        {
          p: '士兵先打能还手的目标：士兵、英雄、投石机、箭塔和会射击的建筑。平民、其他建筑和无武装载具放到后面。',
        },
        {
          p: '士兵不会主动攻击木栅栏和防御墙：[[article:walls|木栅栏与栅门]]。',
        },
        {
          h: '谁会响应攻击',
        },
        {
          table: {
            head: ['对象', '与伤者的距离', '做什么'],
            rows: [
              ['进攻或防御姿态的士兵和英雄', '{{stance.soldierAlarm}}', '冲向攻击者'],
              ['无视姿态的士兵和英雄', '-', '只打武器范围内的目标'],
              [
                '平民和侦察兵',
                '{{stance.peopleAlarm}}',
                '逃开{{stance.fleeMin}}-{{stance.fleeMax}}格后回去工作',
              ],
            ],
            num: [1],
            foot: '距离单位为格。只有人挨打才会惊动别人，建筑或动物挨打不会。',
          },
        },
        {
          h: '平民',
        },
        {
          list: [
            '平民不参与战斗。只有士兵和英雄能设置姿态。',
            '平民不会一看见敌人就逃跑。',
            '平民逃跑时会扔下携带的物资，搬运工会丢下推车。',
          ],
        },
        {
          h: '“进食与睡眠”开关',
        },
        {
          p: '设为“禁止”时，士兵不会自己去吃饭、睡觉或祈祷，连随身带的和箭塔存的食物也不吃，饥饿也不会打断长命令。只有附近没有敌人时，他才会停下来喝蜂蜜酒。行囊里的食物和干粮也是如此。蜂蜜酒只能减缓饥饿，没有药水或行囊里的食物的话，他最后会挨饿。下“进食”命令或改回“允许”就能解决。',
        },
        {
          p: '药水、护符以及进食、睡觉、祈祷命令在两种设置下都有效。命令菜单里这两种设置叫“允许休整”和“禁止休整”。',
        },
        {
          h: '战斗附近的休息',
        },
        {
          table: {
            head: ['附近情况', '格数', '士兵'],
            rows: [
              ['战斗', '{{alert.restClearance}}以内', '不睡觉、不祈祷、不聊天'],
              ['进攻或防御姿态的敌方士兵，地图上可见', '{{alert.standTo}}以内', '同上'],
            ],
            foot: '体力降到{{need.criticalPct}}%时才去吃饭。无视姿态下士兵照常休息。',
          },
        },
      ],
      see: ['article:defence', 'article:aim', 'article:fog', 'article:needs'],
    },
    {
      id: 'heroes',
      name: '英雄',
      lead: '英雄由地图提供，不能训练，也不能换职业。',
      blocks: [
        {
          table: {
            head: ['项目', '士兵', '英雄'],
            rows: [
              ['视野（格）', '{{vision.soldier}}', '{{vision.hero}}'],
              ['弓箭准头', '随战斗经验上升', '总是打得准'],
              ['战斗经验', '增长', '只有任务允许时才增长'],
              ['吃饭和睡觉', '需要', '不需要'],
              ['武器、护甲、鞋子', '可更换，鞋子会磨损', '固定，鞋子不磨损'],
              ['装备重量', '减速', '不减速'],
              ['住所和工作场所', '可以有', '没有'],
              ['魔法箱子', '打不开', '能打开'],
            ],
          },
        },
        {
          h: '英雄的武器',
        },
        {
          table: {
            head: ['英雄', '武器', '护甲'],
            rows: [
              ['[[job:hero_spear_siegfried|西格德]]', '矛', '[[good:armor_plate|板甲]]'],
              ['[[job:hero_sword_bjarni|比亚尼]]', '剑', '[[good:armor_chain|锁甲]]'],
              ['[[job:hero_saber_hatschi|哈奇]]', '弯刀', '[[good:armor_chain|锁甲]]'],
              ['[[job:heroine_bow_xena|希拉]]', '弓', '[[good:armor_leather|皮甲]]'],
            ],
            foot: '射程、攻击间隔和伤害见[[article:damage|伤害计算器]]里的表，打开“英雄”即可。其他民族的英雄打法略有不同：在窗口顶部选择该民族的徽章。',
          },
        },
        {
          h: '背包',
        },
        {
          list: [
            '英雄的背包只装：[[good:amulet_strength|力量护符]]、[[good:amulet_defense|防御护符]]、[[good:amulet_crithit|精准护符]]、[[good:amulet_speed|疾风护符]]、[[good:amulet_frost|寒霜护符]]、[[good:amulet_fire|火焰护符]]、[[good:amulet_thunder|雷霆护符]]、[[good:desert_cloak|沙漠斗篷]]、[[good:balm_heal|治疗药膏]]、[[good:poison|毒药]]、[[good:potion_heal_small|小型治疗药水]]、[[good:potion_heal_big|治疗药水]]、[[good:potion_berserker|狂战士药剂]]、[[good:potion_agility|敏捷药水]]、[[good:javelin|标枪]]、[[good:throwing_axe|飞斧]]。',
          ],
        },
      ],
      see: ['article:damage', 'article:chests', 'article:fog', 'article:exp-combat'],
    },
    {
      id: 'defence',
      name: '箭塔与防御模式',
      lead: '防御模式下建筑会自己向敌人射击。里面每多躲一个人，每秒多射{{shelter.shotsPerSeat}}箭。',
      blocks: [
        {
          h: '防御模式',
        },
        {
          list: [
            '“开启防御模式”作用于一座建筑，“全城”作用于所有防御建筑。',
            '防御模式由你自己开启。聚落遭到攻击也不会自动开启。',
            '防御模式不会自己关闭，会一直持续到你点“关闭防御模式”或建筑被毁。',
          ],
        },
        {
          h: '谁去避难',
        },
        {
          list: [
            '平民、妇女和儿童跑向最近的、走得到的有空位的建筑。',
            '士兵、英雄和[[job:scout|侦察兵]]留在外面。',
            '找不到位置的人继续工作。',
            '防御模式开启时，居民会中断吃饭和睡觉。在里面不工作，吃随身带的或建筑库存里的食物。',
            '躲进去的居民不会受到攻击。',
            '建筑被毁时，躲在里面的人会出来。',
          ],
        },
        {
          h: '防御建筑',
        },
        {
          table: {
            head: ['建筑', '名额', '每秒箭数'],
            rows: [
              ['[[building:headquarters|大本营]]', '{{shelter.hq}}', '{{shelter.hqShots}}'],
              ['[[building:tower_02|三级箭塔]]（拜占庭人）', '{{shelter.tower3}}', '{{shelter.tower3Shots}}'],
              ['[[building:tower_01|二级箭塔]]', '{{shelter.tower2}}', '{{shelter.tower2Shots}}'],
              ['[[building:tower|箭塔]]（撒拉逊人）', '{{shelter.tower}}', '{{shelter.towerShots}}'],
              ['[[building:tower_00|一级箭塔]]', '{{shelter.tower1}}', '{{shelter.tower1Shots}}'],
              ['[[building:barracks|兵营]]', '{{shelter.barracks}}', '{{shelter.barracksShots}}'],
            ],
            num: [1, 2],
            foot: '每秒箭数按建筑住满计算。弓手岗位见箭塔卡片，不占避难名额。箭塔里雇用的弓手自己射击，无需防御模式：[[article:aim|命中与射击]]。',
          },
        },
        {
          h: '建筑射出的箭',
        },
        {
          p: '一支箭造成多少伤害，见[[article:damage|伤害计算器]]表中“建筑射出的箭”这一行。',
        },
        {
          list: [
            '射程为从建筑最近的墙起{{shelter.range}}格，贴着墙根的敌人也打得到。',
            '建筑也会射击迷雾中的敌人。',
            '箭不花东西。',
            '建筑先射士兵和英雄，平民排在最后。',
          ],
        },
        {
          h: '防守经验',
        },
        {
          list: [
            '建筑射出的每一箭都由躲在里面的某个人射出。没有经验时，他的箭有{{aim.basePct}}%正中目标。每一点防守经验增加1%，满{{defence.capPoints}}点时为{{defence.capPct}}%。',
            '对靠近建筑中心的敌人，每一箭都会射中。离得更远就要看命中率，大型建筑的外墙边也是如此。',
            '射伤目标的一箭给射手{{defence.arrowPoints}}点，射中建筑、[[article:walls|木栅栏]]或[[article:vehicles|载具]]的给其中的{{combat.fightStructurePct}}%。点数越多，增长越慢。包里有[[good:parchment|羊皮纸]]时，射手得×{{parchment.factor}}点。',
            '[[article:exp-combat|战斗经验]]更高的人，例如[[job:hunter|猎人]]或退役士兵，用战斗经验瞄准。',
            '防守经验显示在居民窗口的“防守”一行，不会变成战斗经验。',
            '疲劳不影响躲藏者的命中率。',
          ],
        },
        {
          p: '[[tribe:1|维京人]]获得×{{nation.viking.fightXpFactor}}防守经验点数。其他民族按正常速度学习防守。',
          when: 'nation.viking.fightXpFactor',
        },
        {
          h: '箭塔储备',
        },
        {
          table: {
            head: ['箭塔', '可存蜂蜜酒', '可存食物', '每种武器可存'],
            rows: [
              ['[[building:tower_00|一级箭塔]]', '{{tower1.mead}}', '{{tower1.food}}', '{{tower1.weapon}}'],
              ['[[building:tower_01|二级箭塔]]', '{{tower2.mead}}', '{{tower2.food}}', '{{tower2.weapon}}'],
              [
                '[[building:tower_02|三级箭塔]]（拜占庭人）',
                '{{tower3.mead}}',
                '{{tower3.food}}',
                '{{tower3.weapon}}',
              ],
              ['[[building:tower|箭塔]]（撒拉逊人）', '{{tower.mead}}', '{{tower.food}}', '{{tower.weapon}}'],
            ],
            num: [1, 2, 3],
            foot: '岗位和搬运工名额见箭塔卡片。箭塔存放的[[good:spice|香料]]与蜂蜜酒一样多。',
          },
        },
        {
          h: '箭塔',
        },
        {
          data: 'towers',
        },
        {
          h: '箭塔驻军',
        },
        {
          list: [
            '岗位由所有弓手共用：[[job:soldier_bow_short|短弓手]]、[[job:soldier_bow_long|长弓手]]和[[job:soldier_crossbow|弩手]]可以任意占用，怎么搭配都行。分配方式与工作场所相同。',
            '岗位上的弓手可以换另一种弓或弩。拿起剑或矛就会失去岗位。',
            '驻军吃箭塔的存粮，在岗位上睡觉。存粮吃完了才下塔找吃的。',
            '助手只会派弓手下箭塔去取[[good:mead|蜂蜜酒]]、[[good:spice|香料]]和[[good:greek_fire|希腊火]]，取希腊火时每座箭塔一次只派一人。其他装备由你亲自下令。',
            '“撤出驻军”会让弓手离开箭塔并选中他们，方便你马上下命令。移动命令也能让弓手离岗。',
          ],
        },
      ],
      see: [
        'article:aim',
        'article:stances',
        'building:tower_00',
        'building:tower_01',
        'building:tower_02',
        'building:tower',
        'building:headquarters',
        'building:barracks',
        'article:equip',
      ],
    },
    {
      id: 'walls',
      name: '木栅栏与栅门',
      lead: '木栅栏承受攻击在“建筑”列的全部伤害，不除也不取整。所以凡是能伤到建筑的攻击和射击，都能伤到它。',
      blocks: [
        {
          table: {
            head: ['部件', '生命值', '每次敲击修复', '成本'],
            rows: [
              ['木栅栏段', '{{wall.segmentHp}}', '{{wall.segmentRepair}}', '1份[[good:wood|木材]]'],
              ['栅门', '{{wall.gateHp}}', '{{wall.gateRepair}}', '免费，由栅栏段改建'],
            ],
            num: [1, 2],
            foot: '修理不花东西。一段栅栏同时只能由一名建筑工人修理。',
          },
        },
        {
          h: '建造栅门',
        },
        {
          list: [
            '栅门占用{{wall.gateSegments}}段连成直线的自家已完工栅栏。每段至少有{{wall.gateMinHealthPct}}%生命值，且在平地上，通道内不能有人。',
            '栅门立即建成，处于关闭状态，生命值是满的，即使原来的栅栏段受过损。',
          ],
        },
        {
          h: '栅门模式',
        },
        {
          table: {
            head: ['模式', '效果'],
            rows: [
              ['开启', '谁都能过，包括敌人'],
              ['关闭', '谁也过不去，包括自己人'],
              ['自动', '保持开启。敌人走近到{{wall.gateEnemyNear}}格内时关闭，敌人离开后再打开'],
            ],
            foot: '和你交战的玩家的人或载具都会让栅门关闭，平民也算。动物不会。',
          },
        },
        {
          list: ['通道内没人时栅门才关闭。'],
        },
        {
          h: '木栅栏倒得多快',
        },
        {
          table: {
            head: ['武器', '每击生命值', '带力量护符', '栅栏段击数', '栅门击数', '栅栏段用时'],
            rows: [
              [
                '[[building:catapult|投石机]]',
                '{{wall.catapult.blow}}',
                '-',
                '{{wall.catapult.segmentHits}}',
                '{{wall.catapult.gateHits}}',
                '{{wall.catapult.segmentSeconds}}',
              ],
              [
                '英雄近战',
                '{{wall.hero.blow}}',
                '{{wall.hero.strongBlow}}',
                '{{wall.hero.segmentHits}}',
                '{{wall.hero.gateHits}}',
                '{{wall.hero.segmentSeconds}}',
              ],
              [
                '[[good:spear_iron|铁矛]]',
                '{{wall.ironSpear.blow}}',
                '{{wall.ironSpear.strongBlow}}',
                '{{wall.ironSpear.segmentHits}}',
                '{{wall.ironSpear.gateHits}}',
                '{{wall.ironSpear.segmentSeconds}}',
              ],
              [
                '[[good:sword_long|长剑]]',
                '{{wall.longSword.blow}}',
                '{{wall.longSword.strongBlow}}',
                '{{wall.longSword.segmentHits}}',
                '{{wall.longSword.gateHits}}',
                '{{wall.longSword.segmentSeconds}}',
              ],
              [
                '[[good:sword_short|短剑]]',
                '{{wall.shortSword.blow}}',
                '{{wall.shortSword.strongBlow}}',
                '{{wall.shortSword.segmentHits}}',
                '{{wall.shortSword.gateHits}}',
                '{{wall.shortSword.segmentSeconds}}',
              ],
              [
                '[[good:spear_wooden|木矛]]',
                '{{wall.woodenSpear.blow}}',
                '{{wall.woodenSpear.strongBlow}}',
                '{{wall.woodenSpear.segmentHits}}',
                '{{wall.woodenSpear.gateHits}}',
                '{{wall.woodenSpear.segmentSeconds}}',
              ],
              [
                '[[good:crossbow|弩]]',
                '{{wall.crossbow.blow}}',
                '{{wall.crossbow.strongBlow}}',
                '{{wall.crossbow.segmentHits}}',
                '{{wall.crossbow.gateHits}}',
                '{{wall.crossbow.segmentSeconds}}',
              ],
              [
                '[[good:bow_long|长弓]]',
                '{{wall.longBow.blow}}',
                '{{wall.longBow.strongBlow}}',
                '{{wall.longBow.segmentHits}}',
                '{{wall.longBow.gateHits}}',
                '{{wall.longBow.segmentSeconds}}',
              ],
              [
                '[[good:bow_short|短弓]]',
                '{{wall.shortBow.blow}}',
                '{{wall.shortBow.strongBlow}}',
                '{{wall.shortBow.segmentHits}}',
                '{{wall.shortBow.gateHits}}',
                '{{wall.shortBow.segmentSeconds}}',
              ],
              [
                '拳头',
                '{{wall.fist.blow}}',
                '{{wall.fist.strongBlow}}',
                '{{wall.fist.segmentHits}}',
                '{{wall.fist.gateHits}}',
                '{{wall.fist.segmentSeconds}}',
              ],
              ['建筑射出的箭', '{{wall.houseBow.blow}}', '-', '-', '-', '-'],
            ],
            num: [1, 2, 3, 4, 5],
            foot: '用时按一名士兵计算。建筑不会射击栅栏，只有流矢会射中它。投石机和建筑不能使用力量护符。希拉每箭扣栅栏{{wall.heroBow.blow}}点生命值，法兰克人的希拉扣{{wall.frankHeroBow.blow}}点。',
          },
        },
        {
          list: [
            '战斗经验不会加强对木栅栏的攻击。',
            '士兵不会主动攻击木栅栏。只有下令或栅栏挡住去敌人的路时才会打。',
            '一段栅栏倒下后，士兵会穿过缺口，不再打旁边的栅栏。',
            '被摧毁的木栅栏或栅门会留下其所有者的地基。只有在该所有者的敌人不在{{wall.foundationEnemyNear}}格内时，建筑工人才会重建；即使敌人就在附近，也会留下地基。',
          ],
        },
        {
          h: '石墙',
        },
        {
          table: {
            head: ['部件', '生命值', '每次敲击修复', '成本'],
            rows: [
              [
                '直段或拐角',
                '{{stoneWall.wallHp}}',
                '{{stoneWall.wallRepair}}',
                '[[good:stone|毛石]] ×{{stoneWall.wallStone}}',
              ],
              [
                '大门',
                '{{stoneWall.gateHp}}',
                '{{stoneWall.gateRepair}}',
                '[[good:stone|毛石]] ×{{stoneWall.gateStone}}, [[good:iron|铁矿]] ×{{stoneWall.gateIron}}',
              ],
            ],
            num: [1, 2],
          },
        },
        {
          list: [
            '石墙要一段一段地砌：两个方向的直段、四种拐角和大门。可在工具提示条里的一排图标中或用旋转键选择墙段。下一段会自动接到城墙空着的一端。',
            '如果一段墙的末端会落在城墙另一端旁边却对不上，工具会显示能把城墙合拢的几段墙，点一下就全部放下。',
            '建筑工像盖房子一样砌墙：几个人同时砌一段，一段要做的活和它的造价一样多。',
            '石墙大门是单独的一段，开关方式和栅门一样。建好的大门一开始就是自动模式。',
            '石墙和木栅栏一样受伤，伤害看“建筑”列，士兵对待它的方式也一样。被摧毁的墙段或城门也会像木栅栏一样留下地基。',
            '地图上作为建筑摆放的防御墙仍是建筑。地图上的地牢墙是布景，无法拆毁。',
          ],
        },
      ],
      see: [
        'article:damage',
        'article:catapult',
        'article:construction',
        'good:stone',
        'good:iron',
        'good:wood',
      ],
    },
    {
      id: 'catapult',
      name: '投石机',
      lead: '石弹伤及落点和周围六格内的一切，你自己的人也不例外。',
      blocks: [
        {
          figure: {
            id: 'catapult-splash',
            caption: '石弹落点',
          },
        },
        {
          p: '投石机最多可坐{{catapult.crew}}名士兵或英雄，拿什么武器都行。一个人就能驾驶和射击。没有指挥官就不能移动也不能射击。石弹不花东西。生命值、射程、射击间隔和造价见[[building:catapult|投石机]]卡片。',
        },
        {
          list: [
            '满员时行驶速度快{{catapult.fullCrewFasterPct}}%。',
            '乘员在投石机里也会饿。饥饿的士兵先吃背包里的食物，然后下车吃饭，吃完自己回来。这期间另一人继续驾驶和射击。',
            '只有一人驾驶时，他去吃饭投石机就停下，回来后继续执行最后的命令。',
          ],
        },
        {
          tribes: ['byzantine'],
          p: '拜占庭人改建[[building:catapult_byzantine|拜占庭投石机]]。它多花{{catapultByzantine.greekFire}}份[[good:greek_fire|希腊火]]，行驶快{{catapultByzantine.fasterPct}}%，石弹伤害高{{catapultByzantine.strongerPct}}%，射击间隔不变，但发射燃烧的石弹：石弹落地处会燃起持续{{groundFire.seconds}}秒的火焰。站在火里的人，包括你自己的人，每秒最多失去{{groundFire.perSecond}}点生命值，穿护甲时会少一些。',
        },
        {
          h: '石弹',
        },
        {
          p: '石弹对人、载具和建筑的伤害，见[[article:damage|伤害计算器]]表中投石机这一行。木栅栏受到的和建筑一样：[[article:walls|木栅栏与栅门]]。',
        },
        {
          table: {
            head: ['建筑', '生命值', '摧毁所需石弹', '1台投石机用时'],
            rows: [
              [
                '[[building:tower_00|一级箭塔]]，维京人',
                '{{hp.tower1}}',
                '{{stone.tower1}}',
                '{{stone.tower1Seconds}}',
              ],
              [
                '[[building:tower_01|二级箭塔]]，维京人',
                '{{hp.tower2}}',
                '{{stone.tower2}}',
                '{{stone.tower2Seconds}}',
              ],
              [
                '[[building:tower_02|三级箭塔]]（拜占庭人）',
                '{{hp.tower3}}',
                '{{stone.tower3}}',
                '{{stone.tower3Seconds}}',
              ],
              [
                '[[building:tower|箭塔]]（撒拉逊人）',
                '{{hp.tower}}',
                '{{stone.tower}}',
                '{{stone.towerSeconds}}',
              ],
              [
                '[[building:headquarters|大本营]]，维京人',
                '{{hp.hq}}',
                '{{stone.hq}}',
                '{{stone.hqSeconds}}',
              ],
            ],
            num: [1, 2, 3],
            foot: '法兰克人大本营：{{hp.frankHq}}点生命值，{{stone.frankHq}}发石弹，{{stone.frankHqSeconds}}。拜占庭人大本营：{{hp.byzantineHq}}点生命值，{{stone.byzantineHq}}发石弹，{{stone.byzantineHqSeconds}}。',
          },
        },
        {
          h: '谁会被砸中',
        },
        {
          table: {
            head: ['石弹下方', '结果'],
            rows: [
              ['敌人', '受伤'],
              ['己方人员、载具、建筑、木栅栏', '受伤'],
              ['中立方和盟友', '受伤，不影响立场'],
              ['大厅设定为和平的玩家', '避开'],
              ['儿童', '避开'],
              ['建筑内的人', '避开'],
              ['树木', '砸倒'],
            ],
          },
        },
        {
          h: '命中率',
        },
        {
          p: '准头和弓手一样随命中上升：[[article:aim|命中与射击]]。在{{catapult.max}}格处，打偏的石弹落在目标周围：0次命中时最多{{stone.spread.0}}格，25次{{stone.spread.25}}格，50次{{stone.spread.50}}格。石弹不会落到射程之外：本会飞出射程的石弹改为落在目标前方。{{aim.noSpreadPoints}}次命中起落在目标上。命中次数归指挥官：每发打坏了东西的石弹都算，建筑也算，但即使打中多个目标也只算一次。指挥官包里有[[good:parchment|羊皮纸]]时，每发按×{{parchment.factor}}计算。',
        },
        {
          h: '投石机的姿态',
        },
        {
          table: {
            head: ['姿态', '索敌位置', '半径', '是否移动'],
            rows: [
              ['进攻', '自身周围', '{{catapult.searchRadius}}', '是'],
              ['防御', '驻守位置周围', '{{catapult.searchRadius}}', '是，离驻守位置最多{{catapult.leash}}格'],
              ['无视', '驻守位置周围', '{{catapult.min}}-{{catapult.max}}', '否'],
            ],
            foot: '新投石机为无视姿态。它只会主动攻击看得见的目标。攻击命令在任何姿态下都有效。',
          },
        },
        {
          list: [
            '在{{catapult.min}}-{{catapult.max}}格射程内，它先打箭塔、大本营、兵营、有人从里面射击的房屋和敌方投石机，再打弓箭手等射手，然后是其他士兵，最后才是其他房屋和人。',
            '不在无视姿态时，如果射程内没有前两类目标，{{catapult.priorityReach}}格内的这类目标会把它吸引过去：箭塔、大本营、兵营、有人从里面射击的房屋、敌方投石机，或弓箭手和其他远程士兵。即使射程内还有其他士兵，或身边围着敌人，它也会开过去。',
            '射程内没有目标时，它会从近于{{catapult.min}}格的单个敌人身边后撤；若有两个或更多敌人这么近，它就原地不动。目标远于{{catapult.max}}格时，它会开到{{catapult.bandMin}}-{{catapult.max}}格处。',
            '只在静止时射击。互相接触的投石机中只有一台射击：已经在那里射击的那一台。其余的会开到空位上，没有空位时就在原地等待。',
            '可以命令它射击地面上的任意位置。只有下令它才会打木栅栏。',
          ],
        },
        {
          h: '什么能摧毁投石机',
        },
        {
          table: {
            head: ['武器', '伤害', '摧毁所需命中'],
            rows: [
              ['另一台投石机', '{{stone.vehicle}}', '{{stone.vehicleKills}}'],
              ['[[good:crossbow|弩]]', '{{vs.catapult.crossbow}}', '{{vs.catapult.crossbowHits}}'],
              ['矛、[[good:sword_long|长剑]]', '{{vs.catapult.spear}}', '{{vs.catapult.spearHits}}'],
              ['[[good:bow_long|长弓]]', '{{vs.catapult.longBow}}', '{{vs.catapult.longBowHits}}'],
              ['[[good:sword_short|短剑]]', '{{vs.catapult.shortSword}}', '{{vs.catapult.shortSwordHits}}'],
              [
                '撒拉逊人的[[good:sword_short|短剑]]',
                '{{vs.catapult.saracenShortSword}}',
                '{{vs.catapult.saracenShortSwordHits}}',
              ],
              ['[[good:bow_short|短弓]]', '{{vs.catapult.shortBow}}', '{{vs.catapult.shortBowHits}}'],
              ['拳头', '{{vs.catapult.fist}}', '{{vs.catapult.fistHits}}'],
              ['建筑射出的箭', '{{arrow.vehicle}}', '{{vs.catapult.arrowHits}}'],
            ],
            num: [1, 2],
            foot: '经验对载具无效，攻击者的护符有效。',
          },
        },
      ],
      see: ['article:vehicles', 'article:walls', 'article:aim', 'article:exp-combat', 'building:catapult'],
    },
  ],
};
