import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: '居民',
  items: [
    {
      id: 'needs',
      name: '需求',
      lead: '需求条降到{{need.drivePct}}%时，居民会丢下工作去补足。',
      blocks: [
        {
          p: '大厅选项“居民需求：关闭”会冻结所有需求条，也不会再有人挨饿。',
        },
        {
          h: '需求条',
        },
        {
          table: {
            head: ['需求条', '随时间下降', '工作时下降', '补充方式', '降到0%时'],
            rows: [
              [
                '体力',
                '每分钟{{need.energyMinutePct}}%',
                '是',
                '[[article:food|进餐]]',
                '[[article:health|{{health.starveTime}}后死亡]]',
              ],
              [
                '耐力',
                '每分钟{{need.staminaMinutePct}}%',
                '是',
                '睡觉',
                '攻击慢{{fatigue.spentAttackPct}}%，射准的几率降低{{fatigue.spentAimPct}}个百分点；步子从{{need.drivePct}}%起就已变慢',
              ],
              ['社交', '每分钟{{need.companyMinutePct}}%', '否', '聊天', '无惩罚'],
              ['信仰', '否', '仅武器和护甲', '[[article:religion|祈祷]]', '不制作武器和护甲'],
            ],
            foot: '地图开始时每条需求随机为{{need.startMinPct}}-100%。',
          },
        },
        {
          h: '工作、走路与战斗',
        },
        {
          table: {
            head: ['在做什么', '体力每分钟', '耐力每分钟'],
            rows: [
              ['站着', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['走路', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['工作，各行各业都一样', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              ['战斗：每一次攻击和射击，猎人的射击也算', '{{combat.energyPct}}%', '{{combat.staminaPct}}%'],
            ],
            num: [1, 2],
            foot: '这些数字已包括随时间的下降。',
          },
        },
        {
          list: [
            '穿着[[good:shoes|鞋子]]的居民不会因为负重多消耗。',
            '赤脚走路每分钟多掉体力：道路上{{barefoot.roadPct}}%，普通地面{{barefoot.landPct}}%，沙地、山地和雪地{{barefoot.roughPct}}%。负重时为{{barefoot.roadLadenPct}}%、{{barefoot.landLadenPct}}%和{{barefoot.roughLadenPct}}%。',
            '女性不穿鞋，但走路和站着消耗的体力一样：每分钟{{need.energyMinutePct}}%。',
          ],
        },
        {
          p: '[[tribe:1|维京人]]战斗时的消耗比别人少：每分钟{{nation.viking.combatPct}}%体力和{{nation.viking.combatStaminaPct}}%耐力。猎人的射击对他们的消耗和别人一样。',
          when: 'nation.viking.combatPct',
        },
        {
          h: '阈值',
        },
        {
          figure: {
            id: 'need-bar',
            caption: '需求条各段的含义',
          },
        },
        {
          table: {
            head: ['数值', '发生什么'],
            rows: [
              [
                '{{need.criticalPct}}%',
                '发出体力、耐力或信仰通知。体力或耐力到此值时，货物不再等待：放在地上，或留在停好的车里。',
              ],
              [
                '{{need.drivePct}}%',
                '做完手头动作、送完搬运的货物后丢下工作。体力到此值时，空手走路途中也会停下，搬运的食物则当场吃掉。耐力到此值时，每步慢{{step.tiredExtra}}秒，攻击慢{{fatigue.tiredAttackPct}}%，射准的几率降低{{fatigue.tiredAimPct}}个百分点。',
              ],
              ['{{need.satedPct}}%', '居民在家先补耐力，再补体力，补到此值后出门。'],
              ['{{need.overfillPct}}%', '需求条上限。在家进餐或睡觉可以存下超过100%的部分。'],
            ],
          },
        },
        {
          h: '睡眠',
        },
        {
          table: {
            head: ['对象', '睡眠时长', '每次睡眠恢复耐力：在外', '在家'],
            rows: [
              ['男性', '{{sleep.manSeconds}}秒', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|妇女]]',
                '{{sleep.womanSeconds}}秒',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              ['商人、侦察兵（总按在家算）', '{{sleep.manSeconds}}秒', '+{{sleep.manHomePct}}%', '-'],
              ['士兵（无论睡在哪里）', '{{sleep.soldierSeconds}}秒', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: '例外',
        },
        {
          table: {
            head: ['对象', '需求条'],
            rows: [
              ['婴儿、儿童', '没有。成年时每条都是100%。'],
              ['[[article:heroes|英雄]]', '没有。'],
              ['怪物、动物', '没有。'],
              ['士兵', '没有社交。'],
              [
                '佩戴[[good:amulet_wanderer|旅者护符]]的人',
                '体力和耐力不会随时间、工作、走路或赤脚行走下降。吃饭和睡觉照样补充它们，社交和信仰照常。',
              ],
              ['车上乘客', '需求条不下降，生命值不变。'],
              [
                '船上乘客',
                '先喝随身带的饮品。船靠岸时上岸吃饭，在海上吃货舱里的食物。按在外睡觉，可以聊天。上岸后才去祈祷。',
              ],
            ],
          },
        },
        {
          h: '信仰与社交',
        },
        {
          p: '居民会一直祈祷，直到信仰到100%，或体力、耐力降到{{need.drivePct}}%。谁会祈祷、在哪里祈祷、能回多少：[[article:religion|信仰与神庙]]。',
        },
        {
          table: {
            head: ['活动', '时长', '效果'],
            rows: [
              ['聊天', '{{talk.shortSeconds}}-{{talk.longSeconds}}秒', '社交最多+{{talk.pct}}%。'],
              ['生育孩子，父母双方', '-', '社交+{{family.coupleCompanyPct}}%。'],
              ['喝一口[[good:beer|啤酒]]', '-', '{{draught.beerHold}}内社交不下降。'],
            ],
            num: [1],
          },
        },
        {
          list: [
            '居民会找附近闲着或同样想聊天的人聊天。社交越低，他走得越远，也越容易把别人从工作中叫走。',
            '社交低于{{need.passingChatPct}}%时，他在两件活之间也会和这样的邻居聊上几句，最多走开几步。',
          ],
        },
      ],
      see: [
        'article:food',
        'article:health',
        'article:draughts',
        'article:religion',
        'article:walking',
        'article:stances',
      ],
    },
    {
      id: 'food',
      name: '饮食',
      lead: '食物包括面包、肉和鱼。在家吃的一餐，体力为{{home.factor}}倍。',
      blocks: [
        {
          h: '进餐效果',
        },
        {
          table: {
            head: ['食物', '在外体力', '在家体力', '社交'],
            rows: [
              ['[[good:bread|食物]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|蛋糕]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['成熟的灌木', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: '一餐{{meal.seconds}}秒，吃掉1份。士兵不在家吃饭，蛋糕对他和普通食物一样：+{{meal.plainPct}}%。',
          },
        },
        {
          p: '行囊里带着[[good:spice|香料]]的居民，每吃一顿饭，无论在家还是在外，包括吃灌木果子，都会用掉一撮香料，并额外获得体力+{{spice.energyPct}}%、耐力+{{spice.staminaPct}}%。如果体力条已经放不下全部加成，他就把这一撮留到下一顿：一条最多到{{need.overfillPct}}%。',
        },
        {
          p: '居民去最近的地方吃饭，也包括存有食物的工坊。同一处既有蛋糕又有食物时，他拿蛋糕。',
        },
        {
          h: '在哪里吃',
        },
        {
          steps: [
            '自家存粮，住所门口最多{{reach.walk}}格远。',
            '{{reach.goods}}格内最近的仓库、工坊或地面堆垛，或{{reach.bushAtHand}}格内的成熟灌木。',
            '{{reach.goods}}格内最近的成熟灌木。',
            '居民走得到的任何地方最近的食物，包括较远的自家。',
          ],
        },
        {
          p: '别家的存粮和其他玩家的储备都吃不到，灌木不归任何人。[[article:roads|路标]]能扩大这些范围。低于[[article:hauling|最低库存]]的物资，没人会吃，也没人会拿回家。',
        },
        {
          p: '士兵还可以把食物带在行囊里，就地食用：[[article:draughts|饮品与护符]]。',
        },
        {
          h: '往家里运粮',
        },
        {
          steps: [
            '有已建成住所的[[job:woman|妇女]]先取最近的[[building:work_animal_farm|畜牧场]]里的[[good:meat|肉]]，否则取住所以外最近的食物。',
            '拿{{haul.carry}}份回家。',
            '家里有[[good:crockery|陶器]]时，每次运回都算{{haul.crockeryDelivery}}份存粮。',
          ],
        },
        {
          p: '妇女一直运，直到存粮满。存粮上限见[[article:family|家庭与住所]]。',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: '生命与治疗',
      lead: '人有{{health.human}}点生命值，{{health.regenMinutes}}分钟可自动回满。',
      blocks: [
        {
          h: '生命值的增减',
        },
        {
          table: {
            head: ['来源', '变化', '条件', '{{health.human}}点生命值所需时间'],
            rows: [
              [
                '自动恢复',
                '+{{health.regenPerSecond}}/秒',
                '体力高于0%，战斗中也有效',
                '{{health.regenTime}}',
              ],
              [
                '[[article:religion|祭司的赐福]]',
                '+{{blessing.health}}/秒',
                '祭司在附近跪祷',
                '{{blessing.healTime}}',
              ],
              ['饥饿', '-{{health.starvePerSecond}}/秒', '体力0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: '自动恢复到{{health.human}}为止，但赐福可超上限治疗到{{blessing.ceiling}}。',
          },
        },
        {
          p: '生命值到{{health.nearDeath}}时，游戏会通知该居民濒临死亡，除非治疗药水正在为他疗伤。',
        },
        {
          h: '治疗药水',
        },
        {
          list: [
            '[[good:potion_heal_big|治疗药水]]有{{draught.healUses}}口，德鲁伊只酿造这一种。[[good:potion_heal_small|小型治疗药水]]有{{draught.healSmallUses}}口，效果相同，已不再制作：只能在地图上找到，或通过贸易和贡品获得。',
            '受伤后生命值低于{{draught.healBelow}}时，居民会喝一口，在{{draught.healSeconds}}秒内恢复{{draught.healSip}}点生命值。这一口的效果结束后若仍低于该值，才会喝下一口。',
            '致命一击不会被药水挡下，没喝完的药水会留在阵亡者身边。因此，身穿克制敌方武器的护甲时药水最有用，面对重击或多名敌人时作用最小。',
            '饿到生命值低于{{draught.healBelow}}时也会喝。',
          ],
        },
        {
          h: '治疗药膏',
        },
        {
          list: [
            '[[good:balm_heal|治疗药膏]]放在背包里，可用{{balm.uses}}次。每次持续{{balm.seconds}}秒，每秒恢复{{balm.perSecond}}点生命值，与自然恢复叠加。',
            '当伤害使定居者的生命值低于{{balm.below}}时，他会开始使用一次；这一次用完后若仍低于该值，就开始下一次。药膏超出满生命值的部分会作废。它无法挡下致命一击。',
            '药膏和药水各自生效，可以同时治疗。任意一种生效时，定居者脚下会有一片淡淡的暖光，生命条会变成青绿色，把鼠标移到上面可看到两者一共恢复多少。',
            '只有埃及的[[job:druid|德鲁伊]]能制作，用[[good:water|水]]和[[good:herb|草药]]，在[[building:work_druid_01|二级炼金小屋]]或[[building:work_druid_02|三级炼金小屋]]里调制。任何民族都可以携带得到的药膏。',
          ],
        },
      ],
      see: [
        'article:draughts',
        'article:needs',
        'article:religion',
        'good:potion_heal_big',
        'good:balm_heal',
      ],
    },
    {
      id: 'states',
      name: '居民状态',
      lead: '居民面板中，装备旁的图标显示他正受到什么影响。把鼠标移到图标上，可以看到何时结束。',
      blocks: [
        { h: '有害' },
        {
          table: {
            head: ['状态', '效果', '来源'],
            rows: [
              [
                '[[state:frozen|冰冻]]',
                '无法移动、战斗或工作。',
                '多次受到寒霜攻击：来自[[good:amulet_frost|寒霜护符]]或地图设定的敌人',
              ],
              [
                '[[state:shocked|触电]]',
                '无法移动或战斗。',
                '[[good:amulet_thunder|雷霆护符]]召来的闪电，持续 {{thunder.holdSeconds}} 秒',
              ],
              [
                '[[state:stunned|眩晕]]',
                '无法移动或战斗。',
                '[[good:throwing_axe|飞斧]]，持续{{throwingAxe.stun}}秒；[[good:amulet_crithit|精准护符]]的暴击，持续{{amulet.stunSeconds}}秒',
              ],
              [
                '[[state:poisoned|中毒]]',
                '在{{poison.seconds}}秒内，再失去该次攻击伤害的{{poison.pct}}%，药水和药膏的治疗减少{{poison.healingLostPct}}%。',
                '埃及人的[[good:poison|毒药]]',
              ],
              [
                '[[state:ablaze|轻微或猛烈燃烧]]',
                '小火在{{fire.smallSeconds}}秒内夺去{{fire.small}}点生命，大火在{{fire.bigSeconds}}秒内夺去{{fire.big}}点。详见[[article:draughts|点燃]]。',
                '[[good:amulet_fire|火焰护符]]、[[good:greek_fire|希腊火]]、[[building:catapult_byzantine|拜占庭投石机]]',
              ],
              [
                '[[state:burning|身处火中]]',
                '每秒最多失去{{groundFire.perSecond}}点生命值，直到离开火焰。',
                '[[building:catapult_byzantine|拜占庭投石机]]的石弹：地面燃烧{{groundFire.seconds}}秒',
              ],
              [
                '[[state:starving|挨饿]]',
                '每秒失去{{health.starvePerSecond}}点生命值，直到吃上东西。',
                '体力0%：[[article:health|生命与治疗]]',
              ],
              [
                '[[state:spent|精疲力竭]]',
                '攻击慢{{fatigue.spentAttackPct}}%，命中率降低{{fatigue.spentAimPct}}个百分点，行走也变慢。',
                '耐力0%：[[article:needs|需求]]',
              ],
              [
                '[[state:weakened|虚弱]]',
                '攻击慢{{brew.spentAttackPct}}%，行军慢{{brew.spentWalkPct}}%。',
                '[[good:potion_berserker|狂战士药剂]]：狂暴结束后持续{{brew.spentSeconds}}秒',
              ],
              [
                '[[state:tired|疲劳]]',
                '攻击慢{{fatigue.tiredAttackPct}}%，命中率降低{{fatigue.tiredAimPct}}个百分点，行走也变慢。',
                '耐力不超过{{need.drivePct}}%：[[article:needs|需求]]',
              ],
              ['[[state:chilled|受寒]]', '行走、战斗和工作变慢。', '寒霜攻击，来源与冰冻相同'],
              [
                '[[state:sandBlown|身处沙尘暴]]',
                '行走最多慢{{storm.walk}}%，攻击最多慢{{storm.attack}}%，箭会偏离目标。',
                '[[article:pyramid|赛特金字塔]]',
              ],
              [
                '[[state:faithless|信仰耗尽]]',
                '不制作武器和护甲。',
                '信仰0%：[[article:religion|信仰与神庙]]',
              ],
            ],
          },
        },
        { h: '有益' },
        {
          table: {
            head: ['状态', '效果', '来源'],
            rows: [
              [
                '[[state:hidden|隐身]]',
                '敌人看不见也不会攻击他。',
                '[[good:desert_cloak|沙漠斗篷]]，静止{{cloak.seconds}}秒后',
              ],
              [
                '[[state:ambush|隐身一击]]',
                '他的下一次近战攻击或投掷造成×{{cloak.ambushFactor}}伤害。持近战武器时，在此之前移动快{{cloak.rushPct}}%。',
                '[[good:desert_cloak|沙漠斗篷]]，现身后{{cloak.ambushSeconds}}秒内',
              ],
              [
                '[[state:blessed|受到祝福]]',
                '生命值每秒+{{blessing.health}}到{{blessing.healthFull}}，上限{{blessing.ceiling}}。',
                '祭司在附近跪祷：[[article:religion|信仰与神庙]]',
              ],
              ['[[state:cared|神佑]]', '能承受一次致命打击而不死。', '[[article:rites|拜占庭人的仪式]]'],
              [
                '[[state:raging|狂暴]]',
                '攻击快{{brew.attackPct}}%，行军快{{brew.walkPct}}%，受到的伤害减少{{brew.takenPct}}%。',
                '[[good:potion_berserker|狂战士药剂]]，持续{{brew.rageSeconds}}秒',
              ],
              [
                '[[state:agile|朦胧]]',
                '{{agility.dodgePct}}%的箭和弩箭会插进他脚边的地里。',
                '[[good:potion_agility|朦胧药水]]，持续{{agility.seconds}}秒',
              ],
              [
                '[[state:hastened|加速]]',
                '行走最多快{{agility.walkPct}}%。',
                '[[good:potion_agility|朦胧药水]]，最初{{agility.hasteSeconds}}秒',
              ],
              [
                '[[state:potionMending|药水治疗中]]',
                '生命值每秒+{{draught.healPerSecond}}，与自然恢复叠加。',
                '[[good:potion_heal_big|治疗药水]]，持续{{draught.healSeconds}}秒',
              ],
              [
                '[[state:mending|药膏治疗中]]',
                '生命值每秒+{{balm.perSecond}}，与自然恢复叠加。',
                '[[good:balm_heal|治疗药膏]]，持续{{balm.seconds}}秒',
              ],
              [
                '[[state:relief|精神振奋]]',
                '体力和耐力下降减慢{{draught.meadReliefPct}}%。',
                '[[good:mead|蜂蜜酒]]',
              ],
              ['[[state:merry|愉快]]', '社交不会下降。', '[[good:beer|啤酒]]，持续{{draught.beerHold}}'],
              [
                '[[state:practised|大师课程]]',
                '学习现在的职业×{{practice.factor}}。',
                '拜占庭人的[[building:school|学校]]，永久',
              ],
            ],
          },
        },
        { h: '地图设定' },
        {
          table: {
            head: ['状态', '效果'],
            rows: [
              ['[[state:frostBlows|寒霜攻击]]', '他的攻击和射击会让目标受寒，多次命中会将其冰冻。'],
              ['[[state:needsNothing|没有需求]]', '各项需求条都不变化。'],
              ['[[state:unharmable|无敌]]', '不会失去生命值。'],
              ['[[state:slow|减速]]', '行走变慢。'],
              ['[[state:fast|加速]]', '行走变快。'],
              ['[[state:noExperience|没有经验]]', '工作和战斗都不会获得经验。'],
              ['[[state:shoesLast|不会磨损的鞋]]', '鞋子不会磨损。'],
              ['[[state:ageless|不会长大]]', '一直是孩子。'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: '家庭与住所',
      lead: '生孩子需要家中有存粮。你的人口越多，需要的食物越多。',
      blocks: [
        {
          table: {
            head: ['你的人口', '每个孩子的食物', '家里有陶器时'],
            rows: [
              ['最多{{childFood.tier1.to}}', '{{childFood.tier1.food}}', '{{childFood.tier1.withCrockery}}'],
              [
                '{{childFood.tier2.from}}-{{childFood.tier2.to}}',
                '{{childFood.tier2.food}}',
                '{{childFood.tier2.withCrockery}}',
              ],
              [
                '{{childFood.tier3.from}}-{{childFood.tier3.to}}',
                '{{childFood.tier3.food}}',
                '{{childFood.tier3.withCrockery}}',
              ],
              [
                '{{childFood.tier4.from}}-{{childFood.tier4.to}}',
                '{{childFood.tier4.food}}',
                '{{childFood.tier4.withCrockery}}',
              ],
              ['{{childFood.tier5.from}}起', '{{childFood.tier5.food}}', '{{childFood.tier5.withCrockery}}'],
            ],
            num: [1, 2],
            foot: '所有人都计入，包括孩子和士兵。家里有[[good:crockery|陶器]]时，每个孩子还会用掉陶器的一次使用次数。',
          },
        },
        {
          p: '之后父母一起在家里待{{family.coupleTime}}，父亲这段时间不工作。孩子出生时，父母双方各得+{{family.coupleCompanyPct}}%[[article:needs|社交]]。同一住所里可以有几对夫妻同时生孩子。',
        },
        {
          h: '分配住所',
        },
        {
          list: [
            '只有“分配住所”命令能给人住所。没人会自己搬进去，结婚也只会搬动配偶。',
            '一座住所能住几户，看等级表的“家庭”列，有[[good:furniture|家具]]时更多。住满后命令无效。',
            '重新分配会搬走全家：本人、配偶和未成年的孩子。',
          ],
        },
        {
          h: '结婚',
        },
        {
          list: [
            '结婚要下“结婚”命令。',
            '命令把居民和最近的异性成人配对，须同一民族、同一玩家。妇女优先选有职业的男人，其次才是平民。',
            '对象必须在该居民的[[article:roads|路标]]范围内。找不到对象时命令作废，显示“无人可婚”。',
            '士兵、英雄、侦察兵，以及被派往[[building:barracks|兵营]]或[[building:school|学校]]的居民不能结婚。',
            '夫妇住在妻子家。妻子没有住所时住在丈夫家。',
          ],
        },
        {
          h: '成长',
        },
        {
          table: {
            head: ['阶段', '年龄', '出生后'],
            rows: [
              ['婴儿', '不满{{age.childYears}}岁', '0-{{age.childTime}}'],
              ['儿童', '{{age.childYears}}-{{age.adultYears}}岁', '{{age.childTime}}-{{age.adultTime}}'],
              ['成人', '{{age.adultYears}}岁起', '{{age.adultTime}}起'],
            ],
            foot: '一岁等于{{age.yearSeconds}}秒，居民面板按整岁显示年龄。儿童在家附近活动。成年后男孩成为[[job:civilian|平民]]，女孩成为[[job:woman|妇女]]。没有人会老死。',
          },
        },
        {
          h: '住所等级',
        },
        {
          figure: {
            id: 'home-levels',
            caption: '住所等级',
          },
        },
        {
          data: 'homes',
        },
        {
          p: '存粮的食物和蛋糕分开计算：一级民居可存{{home.larder}} + {{home.candyLarder}}份。居民可以住在同一玩家其他民族的住所里。',
        },
        {
          h: '家中用品',
        },
        {
          table: {
            head: ['物资', '起始等级', '效果', '1份可用', '妇女补货线'],
            rows: [
              [
                '[[good:crockery|陶器]]',
                '1级民居',
                '每次运粮算{{haul.crockeryDelivery}}份，生孩子少用{{childFood.crockerySaving}}份食物',
                '{{home.crockeryUses}}次运粮或生孩子',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|家具]]',
                '1级民居',
                '可多住几户家庭',
                '{{home.furnitureChildren}}个孩子、{{home.furnitureSleeps}}次睡眠或{{home.furnitureMeals}}顿饭',
                '缺少备用家具时',
              ],
              [
                '[[good:holy_oil|油]]',
                '3级民居',
                '[[article:religion|圣火]]：进门信仰即满',
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: '陶器和油每种最多存{{home.wareUnits}}份。民居能多住几户家庭，就备存几件家具。油一直燃烧，没人回家时也一样。',
          },
        },
        {
          list: [
            '每件家具可多住一户家庭。能多住几户，见等级表的“有家具时”列。最后搬进来的家庭算多住的家庭。',
            '每户多住的家庭消耗自己的那件家具：怀上孩子、在家睡觉和从存粮里吃饭都会用掉一些。其他家庭不消耗家具。一件用完后，这户家庭从民居的存货里取下一件。',
          ],
        },
        {
          p: '在住所面板可以为全聚落关闭陶器、家具的使用和油的运送。已存入的油继续燃烧。',
        },
        {
          h: '谁会失去住所',
        },
        {
          table: {
            head: ['对象', '结果'],
            rows: [
              ['鳏夫', '孩子成年或夭折后失去住所。'],
              ['寡妇', '留在家中。'],
              ['成年子女', '成年时失去住所。'],
              [
                '超出基础户数的家庭',
                '自己的家具用完而民居没有存货时，或玩家禁止家具时搬走，游戏会显示“搬出”。开启“组建家庭”时，[[article:assistant|助手]]会把它安排到有空位的住所。',
              ],
              ['商人、侦察兵、士兵', '住所留给家人，但他本人不在家吃住。'],
            ],
          },
        },
      ],
      see: [
        'article:food',
        'article:religion',
        'article:assistant',
        'building:home_level_00',
        'good:crockery',
        'good:furniture',
      ],
    },
    {
      id: 'assistant',
      name: '助手',
      lead: '计数器用来下订单：还要生几个孩子、再训练几名新兵。订单每完成一次，计数器就减少。开关把库存装备发下去。',
      blocks: [
        {
          h: '计数器',
        },
        {
          table: {
            head: ['计数器', '带来', '执行者', '何时减少', '可设为∞'],
            rows: [
              ['女儿', '女孩', '有住所的已婚妇女', '出生时', '否'],
              ['儿子', '男孩', '有住所的已婚妇女', '出生时', '是'],
              ['徒手士兵', '新兵', '[[job:civilian|平民]]', '训练完成后', '是'],
              ['剑兵、矛兵、弓箭手', '武器，然后新兵', '徒手士兵，然后平民', '拿到武器时', '是'],
            ],
            foot: '计数器可设为0到{{assistant.counterMax}}。对单个人下的命令优先于助手。武器和护甲的顺序见[[article:equip|士兵装备]]。',
          },
        },
        {
          h: '开关',
        },
        {
          table: {
            head: ['开关', '发给谁'],
            rows: [
              ['[[good:shoes|鞋子]]', '成年男性'],
              ['铁质工具、木质工具', '除士兵、祭司和[[job:scout|侦察兵]]外所有有职业的人'],
              ['铁质工具：替换木质工具', '拿着木质工具的在职者，前提是铁质工具开关已开'],
              ['[[good:javelin|标枪]]', '持剑或持矛的士兵；启用其武器后的弓箭手和弩手'],
              ['[[good:throwing_axe|飞斧]]', '持剑或持矛的士兵；启用其武器后的弓箭手和弩手'],
              ['[[good:food_simple|食物]]', '士兵'],
              ['[[good:mead|蜂蜜酒]]', '平民、工人、士兵'],
              ['[[good:spice|香料]]', '平民、工人、士兵'],
              ['治疗药水', '平民、工人、士兵'],
              ['[[good:balm_heal|治疗药膏]]', '平民、工人、士兵'],
              [
                '[[good:parchment|羊皮纸]]',

                '平民、工人（不含侦察兵）、士兵；可为工人和士兵设定经验上限',
              ],
              ['[[good:potion_berserker|狂战士药剂]]', '近战士兵'],
              ['[[good:potion_agility|朦胧药水]]', '近战士兵'],
              ['[[good:greek_fire|希腊火]]', '弓箭手和弩手'],
              ['[[good:poison|毒药]]', '士兵'],
              ['[[good:desert_cloak|沙漠斗篷]]', '士兵'],
              ['护符：旅者、力量、防御、精准、疾风', '平民、工人、士兵'],
              ['[[good:beer|啤酒]]', '平民、工人（士兵从不）'],
              ['学校毕业生自动分配到工坊', '[[building:school|学校]]毕业生'],
              ['学校的大师课程（拜占庭人）', '经验少的工人：[[article:trades|职业与学校]]'],
              ['采集者自动移动旗帜', '插了旗的[[job:collector|采集者]]'],
              ['组建家庭', '无家的妇女、有住所的妇女、搬出去的家庭'],
            ],
          },
        },
        {
          list: [
            '游戏开始时只有“替换木质工具”是开着的。',
            '表中写有平民、工人和士兵的，可用同名按钮选择发放对象。平民是没有职业的男子。三个都关时，整个开关即为关。',
            '关掉开关后，居民会留着已经领到的东西。',
            '开关关着，而货物在仓库里、又有人缺它时，会有通知提醒你。采集者的旗帜旁采空时，会提醒旗帜开关。',
            '你的民族不生产的货物，只有仓库里有存货时才会出现在列表中。',
            '窗口顶部的“记住”会把这些设置留给之后的新游戏。计数器只保留 ∞，窗口里没有显示的货物保持原来记住的设置。',
          ],
        },
        {
          h: '生育',
        },
        {
          list: [
            '先生女儿，再生儿子。所以女儿计数器不能设为∞，否则永远生不出儿子。',
            '计数器为3时，最多3对夫妇同时等着生孩子。',
          ],
        },
        {
          h: '家庭',
        },
        {
          list: [
            '开启“组建家庭”后，无家可归的成年[[job:woman|妇女]]会搬进她能走到的、最近的有空位的住所。',
            '有住所的妇女在有单身男人时会收到“结婚”命令。助手不会让无家可归的妇女结婚。',
            '因缺少[[good:furniture|家具]]而搬出的家庭也会搬到空位上，有家具的空位也算：[[article:family|家庭与住所]]。',
          ],
        },
        {
          h: '征兵去兵营',
        },
        {
          list: [
            '只有没工作、闲着的未婚成年平民才去兵营。助手不会把人从工作中抽走。',
            '剑兵、矛兵或弓箭手计数器优先武装范围内有武器可拿的徒手士兵。之后他会到最近的兵营集合。',
            '只有兵营范围内的仓库里有这类武器留给他时，这类计数器才会征新兵。武器用完的新兵会转到另一个他能拿到武器的计数器。',
          ],
        },
        {
          table: {
            head: ['征兵停止的原因', '解决办法'],
            rows: [
              ['没有建成的[[building:barracks|兵营]]', '建完兵营。'],
              ['没有空闲平民', '手动派人去兵营。'],
              ['徒手士兵在等这类武器', '提供武器。在此之前他占着新兵的名额。'],
              ['兵营范围内的仓库没有这类武器', '制造武器，或把它运近一些。'],
            ],
            foot: '去兵营路上的新兵已计入计数器。',
          },
        },
        {
          h: '发放',
        },
        {
          list: [
            '助手不给妇女、儿童和[[article:heroes|英雄]]发东西。箭塔驻军只发[[good:mead|蜂蜜酒]]、[[good:spice|香料]]和[[good:greek_fire|希腊火]]。',
            '低于[[article:hauling|最低库存]]的物资助手不会发放。',
            '开启“食物”后，每名士兵携带一份；再开启下方的“第二份”，则携带两份。他先领[[good:food_simple|食物]]，再领蜂蜜酒和香料，吃掉后还会补上。',
            '带着旅者护符的人不会领食物、蜂蜜酒或香料，带着营养药水的人不会领食物。已有[[good:potion_heal_small|小型治疗药水]]的人不会再去领[[good:potion_heal_big|大的]]。',
            '助手只补空位，不会把东西换成更好的。[[article:tools|工具]]是例外：开了“替换木质工具”后，它会让拿着木质工具的在职者去换铁质工具。铁质工具也先于木质工具发放。',
            '[[good:potion_berserker|狂战士药剂]]、[[good:potion_agility|朦胧药水]]、[[good:greek_fire|希腊火]]、[[good:poison|毒药]]、[[good:javelin|标枪]]、[[good:throwing_axe|飞斧]]和[[good:desert_cloak|沙漠斗篷]]只发给士兵。武器顺序在开关下方设定：库存不足时，武器排在前面的先领，持有划掉武器的士兵领不到。',
            '你的民族不制造的武器，例如缴获的[[good:crossbow|弩]]，只有在你拥有时才会出现在武器顺序中，并排在最后。',
          ],
        },
        {
          h: '毕业生',
        },
        {
          list: [
            '毕业生去本职业的空缺。他先选建好的工坊，再选在建的。其中优先选还没有本职业工人的，其次是能做他所学产品的，最后是最近的。',
            '没有空缺就在学校旁等待。助手不给[[job:collector|采集者]]、[[job:hunter|猎人]]、[[job:fisher|渔夫]]和士兵分配工作。',
          ],
        },
        {
          p: '采集者如何自己移动旗帜：[[article:work-flag|工作旗帜]]。',
        },
        {
          p: '“臣民”窗口显示有多少居民缺少住所、工作、工具、鞋子、羊皮纸、配偶、孩子或武器。在“选择物品”列表里选一件东西，就能看到谁用得上却没有（“缺少”），或谁随身带着（“持有”）。',
        },
      ],
      see: [
        'article:family',
        'article:equip',
        'article:draughts',
        'article:tools',
        'article:work-flag',
        'building:barracks',
      ],
    },
    {
      id: 'draughts',
      name: '饮品与护符',
      lead: '药水居民原地饮用，手上的事不停。喝蜂蜜酒时会像吃饭一样在路上停下来。蜂蜜酒不恢复任何数值，只减缓体力和耐力的下降，所以居民仍然要吃饭和睡觉。护符不会耗损。',
      blocks: [
        {
          h: '饮品',
        },
        {
          table: {
            head: ['饮品', '口数', '每口效果', '何时饮用'],
            rows: [
              [
                '[[good:mead|蜂蜜酒]]',
                '{{draught.meadUses}}',
                '{{draught.meadReliefTime}}内体力和耐力下降速度减慢{{draught.meadReliefPct}}%',
                '体力或耐力降到{{draught.meadDrinkPct}}%，且上一口的效果已过',
              ],
              [
                '[[good:beer|啤酒]]',
                '{{draught.beerUses}}',
                '{{draught.beerHold}}内社交不下降',
                '社交降到{{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|小型]] / [[good:potion_food_big|大型营养药水]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '体力+{{draught.foodPotionPct}}%',
                '体力降到{{need.drivePct}}%',
              ],
              [
                '[[good:potion_stamina_small|小型]] / [[good:potion_stamina_big|大型耐力药水]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '耐力+{{draught.staminaPotionPct}}%',
                '耐力降到{{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: '营养药水和耐力药水已无人酿造：只能在地图上找到，或通过贸易和贡品获得。治疗药水：[[article:health|生命与治疗]]。',
          },
        },
        {
          p: '[[good:beer|啤酒]]只有法兰克人能酿，在[[building:work_brewery|酿酒坊]]或[[building:work_brewery_01|二级酿酒坊]]用[[good:wheat|小麦]]和[[good:water|水]]酿成。携带方式和蜂蜜酒一样。喝一口不会提高社交，只是让它在一段时间内不再下降。士兵不喝啤酒，因为他们的社交不会下降。',
        },
        {
          p: '撒拉逊人和埃及人没有蜂蜜酒，而是使用[[good:spice|香料]]。他们的[[job:dryer|晾晒工]]在[[building:work_drying_house|晾晒房]]里用[[good:honey|蜂蜜]]和[[good:herb|草药]]制作。一份有{{spice.uses}}撮，每顿饭用一撮：[[article:food|饮食]]。任何民族得到香料都能携带。',
        },
        {
          h: '士兵的口粮',
        },
        {
          list: [
            '士兵可以在行囊里携带食物。他像取蜂蜜酒一样从仓库领取：在他的面板里下令，或在[[article:assistant|助手]]窗口开启“食物”。体力降到{{need.drivePct}}%时，他会停下来就地吃掉一份：体力+{{draught.foodPct}}%，与[[article:food|在外用餐]]相同。',
            '士兵行囊里的食物、蜂蜜酒和[[good:spice|香料]]就是他的[[good:provisions|干粮]]：合起来只占一个栏位，哪怕只有其中一样，也显示为干粮。干粮最多装{{draught.provisionsMeals}}份食物、一瓶蜂蜜酒和一份香料。每名士兵最多带一份干粮，装不下的占用普通栏位。',
            '干粮里的每样东西分别生效、分别消耗，和单独携带时一样。用完的东西，即使行囊已满，士兵也会补上。里面什么都不剩时，干粮才会消失。在士兵面板里把光标移到干粮上，可查看剩余情况。按住 Alt 时卡片不会消失，可以把光标移到其中每样东西上。',
            '如果{{draught.cakeWalk}}格以内有[[good:candy|蛋糕]]，饥饿的士兵会省下行囊里的食物：他走过去吃蛋糕，把食物留给行军。箭塔守军和附近有敌人的士兵则吃行囊里的。',
            '只有士兵携带食物和干粮。士兵放下装有多样东西的干粮或阵亡时，里面的每样东西分别留在地上。如果放下时里面只有一样东西，就送回仓库。士兵转行时把食物留在地上，蜂蜜酒和香料只要有空栏位就留在身上。已开封的仍是已开封的，快用完的则会丢失。',
          ],
        },
        {
          h: '护符',
        },
        {
          table: {
            head: ['护符', '效果', '触发时机'],
            rows: [
              [
                '[[good:amulet_food|营养护符]]',
                '体力+{{amulet.needPct}}%',
                '每次体力降到{{need.drivePct}}%时',
              ],
              [
                '[[good:amulet_stamina|耐力护符]]',
                '耐力+{{amulet.needPct}}%',
                '每次耐力降到{{need.drivePct}}%时',
              ],
              ['[[good:amulet_wanderer|旅者护符]]', '体力和耐力不下降，工作、走路和赤脚时也一样', '始终'],
              ['[[good:amulet_strength|力量护符]]', '造成伤害×{{amulet.strengthFactor}}', '每次攻击'],
              [
                '[[good:amulet_crithit|精准护符]]',
                '{{amulet.critChancePct}}%几率伤害×{{amulet.critFactor}}',
                '每次攻击',
              ],
              ['[[good:amulet_fire|火焰护符]]', '额外伤害，并可能使被击中者着火', '每次攻击'],
              ['[[good:amulet_frost|寒霜护符]]', '减慢被击中者，继续攻击会将其冻结', '每次攻击'],
              [
                '[[good:amulet_thunder|雷霆护符]]',
                '额外伤害，并有几率召来闪电，定住被击中者{{thunder.holdSeconds}}秒',
                '每次攻击',
              ],
              ['[[good:amulet_defense|防御护符]]', '受到伤害×{{amulet.defenseFactor}}', '每次受击'],
              [
                '[[good:amulet_speed|疾风护符]]',
                '每步快{{step.amuletSaved}}秒，步行惩罚仅计{{step.amuletPenaltyPct}}%',
                '每一步',
              ],
            ],
            foot: '铸币厂不制作火焰护符、寒霜护符和雷霆护符，也已不再制作营养护符和耐力护符：只能在地图上找到，或通过贸易和贡品获得。',
          },
        },
        {
          h: '同时佩戴',
        },
        {
          list: [
            '相同护符第二枚无效。',
            '不同护符同时生效：力量加精准，触发时×{{amulet.comboFactor}}。',
            '暴击可能使目标眩晕{{amulet.stunSeconds}}秒，并打断其正在做的事，包括攻击。几率为{{amulet.stunBasePct}}%加上这一击夺走的生命值百分比。对载具无效。',
            '有营养护符的居民从不去吃饭，有耐力护符的从不去睡觉。',
            '有旅者护符的居民不喝蜂蜜酒。',
          ],
        },
        {
          h: '沙漠斗篷',
        },
        {
          list: [
            '[[good:desert_cloak|沙漠斗篷]]和护符一样占背包一格。穿着它静止{{cloak.seconds}}秒，不行走、不工作、不战斗，就会隐身：敌人看不见也不会攻击他，野兽也一样。',
            '站在相邻六角格上的人能看见他，那人的整个阵营也随之看见。那人离开后，斗篷再次隐藏他。',
            '细心的玩家仍能找到他：他站立之处的空气会极轻微地晃动。士兵察觉不到，小地图也不显示。',
            '迈步、工作、出手和每次被击中都会立刻暴露，{{cloak.seconds}}秒重新计算。进食和睡觉不受影响。',
            '己方和盟友始终看得见他，只是颜色变淡。',
            '隐身后的第一次打击、射击或投掷造成×{{cloak.ambushFactor}}伤害。弓必须在隐身时拉开。剑、矛、[[good:javelin|标枪]]或[[good:throwing_axe|飞斧]]在现身后{{cloak.ambushSeconds}}秒内出手仍算。在此期间，持近战武器的战士移动还快{{cloak.rushPct}}%。再次隐身后才有下一次。[[good:amulet_crithit|精准护符]]的暴击不会再提高它。斗篷本身不会使人眩晕，但护符和飞斧仍可以。',
            '处于防守或进攻姿态的隐身者不会从远处冲向敌人。持剑或矛时，他等敌人走到{{cloak.springs}}格以内；持弓时，等敌人进入射程。附近的自己人被打，他会立刻现身。',
            '只有撒拉逊[[job:sewer|裁缝]]能在[[building:work_tailor_02|三级裁缝铺]]用{{cloak.wool}}份[[good:wool|羊毛]]制作。所需经验与建造该裁缝铺相同：本行工作{{cloak.works}}次。',
            '也可以在[[article:bazaar|集市]]购买。任何民族得到斗篷后都能穿。',
            '[[article:assistant|助手]]只派士兵去领，弓箭手优先。武器顺序在开关下方设定。',
          ],
        },
        {
          h: '毒药',
        },
        {
          p: '[[good:poison|毒药]]和药水、护符一样占一个背包栏位，可用于{{poison.uses}}次带毒攻击。只有埃及的[[job:druid|德鲁伊]]能在[[building:work_druid_01|二级炼金小屋]]或[[building:work_druid_02|三级炼金小屋]]里用[[good:water|水]]、[[good:mushroom|蘑菇]]、[[good:herb|草药]]和[[good:crockery|陶器]]熬制。任何民族都可以携带得到的毒药。',
        },
        {
          list: [
            '伤到人或动物的攻击和箭矢会使其中毒：在{{poison.seconds}}秒内再次失去该次攻击伤害的{{poison.pct}}%。中毒者可能因此死亡。',
            '后续每次攻击都会叠加毒量，全部毒量重新在{{poison.seconds}}秒内生效。',
            '毒发作期间，[[good:potion_heal_big|治疗药水]]和[[good:balm_heal|治疗药膏]]对中毒者的治疗减少{{poison.healingLostPct}}%。',
            '毒药增加的伤害比[[good:amulet_strength|力量护符]]少，而且来得慢。敌人当场死亡时，剩下的毒会作废。',
            '箭矢在射出时就耗掉毒药，射空就浪费了。',
            '毒药对建筑、栅栏和载具无效。',
          ],
        },
        {
          h: '狂战士药剂',
        },
        {
          p: '[[good:potion_berserker|狂战士药剂]]和药水、护符一样占一个背包栏位，共{{brew.uses}}口。只有维京人能在[[building:work_druid_01|二级炼金小屋]]酿制。',
        },
        {
          list: [
            '只有近战者会喝，弓箭手从不喝。英雄可以携带。',
            '自己的攻击造成伤害或自己受到伤害的那一刻，他会原地自动喝一口。',
            '一口带来{{brew.rageSeconds}}秒狂暴：攻击快{{brew.attackPct}}%，行军快{{brew.walkPct}}%，每次受击伤害减少{{brew.takenPct}}%。',
            '狂暴结束后虚弱{{brew.spentSeconds}}秒：攻击比平时慢{{brew.spentAttackPct}}%，行军比平时慢{{brew.spentWalkPct}}%。虚弱时不喝。若换上弓或弩，狂暴立即结束。',
            '如果在狂暴的最后{{brew.renewSeconds}}秒内有攻击命中（打出或挨到）且还剩一口，他会喝掉：狂暴延长完整的{{brew.rageSeconds}}秒，中间没有虚弱。',
            '狂暴者身体泛红光，虚弱者显得暗淡。',
          ],
        },
        {
          h: '朦胧药水',
        },
        {
          p: '[[good:potion_agility|朦胧药水]]和药水、护符一样占一个背包栏位。口数：{{agility.uses}}。各族的德鲁伊都在[[building:work_druid_01|二级炼金小屋]]里酿造它，埃及的德鲁伊还可以在[[building:work_druid_02|三级炼金小屋]]里酿造，用料和治疗药水相同。',
        },
        {
          list: [
            '携带者在箭即将射伤他时会自己原地喝下一口。他已经可能躲开这支箭，即使它足以致命。弓箭手和弩手从不饮用。英雄可以携带。',
            '喝下后 {{agility.seconds}} 秒内，每支将要射中他的箭，不论来自哪一侧，都有 {{agility.dodgePct}}% 的几率插进他脚边的地里而伤不到他。短剑的盾牌单独起作用，并且先判定。',
            '喝下后最初 {{agility.hasteSeconds}} 秒内，他行走最多快 {{agility.walkPct}}%。',
            '他只能躲开箭和弩箭。近战的打击、投掷的标枪和飞斧以及投石机的石头照常命中。',
            '药效结束后，下一支即将射伤他的箭会让他再喝一口。',
          ],
        },
        {
          h: '希腊火',
        },
        {
          p: '[[good:greek_fire|希腊火]]和药水、护符一样占一个背包栏位，可用于{{greekFire.uses}}次射击。只有拜占庭人能在[[building:work_druid_01|二级炼金小屋]]用[[good:mushroom|蘑菇]]、[[good:crockery|陶器]]和[[good:wood|木材]]制作。任何民族都可以携带得到的希腊火。',
        },
        {
          list: [
            '携带它的弓箭手或弩手射出火箭，对人的伤害提高{{greekFire.bodyPct}}%，对建筑、栅栏和载具提高{{greekFire.structurePct}}%。',
            '它们还可能点燃射中的目标。',
            '如果目标在箭射出前已经死亡，这一箭不计。',
            '拜占庭人建造[[building:catapult_byzantine|拜占庭投石机]]代替普通投石机。它多花{{catapultByzantine.greekFire}}份希腊火，发射燃烧的石弹，行驶也更快。',
          ],
        },
        {
          h: '点燃',
        },
        {
          table: {
            head: [
              '点燃概率',
              '[[good:amulet_fire|火焰护符]]',
              '[[good:greek_fire|希腊火]]',
              '[[building:catapult_byzantine|拜占庭投石机]]',
            ],
            rows: [
              [
                '无甲、束腰外衣、皮甲、动物',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              ['锁子甲和板甲', '{{fire.amuletMetal}}%', '{{fire.jarMetal}}%', '{{fire.stoneMetal}}%'],
              [
                '建筑和载具',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['夺去的生命', '小火', '大火'],
            rows: [
              ['人和动物', '{{fire.smallSeconds}}秒内{{fire.small}}', '{{fire.bigSeconds}}秒内{{fire.big}}'],
              [
                '载具',
                '{{fire.vehicleSmallSeconds}}秒内{{fire.vehicleSmall}}',
                '{{fire.vehicleBigSeconds}}秒内{{fire.vehicleBig}}',
              ],
              [
                '建筑',
                '{{fire.houseSmallSeconds}}秒内{{fire.houseSmall}}',
                '{{fire.houseBigSeconds}}秒内{{fire.houseBig}}',
              ],
            ],
          },
        },
        {
          list: [
            '攻击越重，越容易点燃。夺去{{fire.doublesPct}}%生命的攻击，概率翻倍。',
            '攻击夺去的生命越多，人和动物越容易燃起大火；建筑和载具则是受损越重越容易。',
            '同一时间只有一处火在烧。木栅栏与栅门不会着火。',
          ],
        },
        {
          h: '谁能佩戴',
        },
        {
          table: {
            head: ['对象', '可携带'],
            rows: [
              ['成年男性', '饮品和护符共{{amulet.slots}}个栏位，任何职业都一样。'],
              ['士兵', '这些栏位还可以放食物和[[good:provisions|干粮]]。'],
              ['妇女、儿童', '无。'],
            ],
            foot: '英雄能带什么：[[article:heroes|英雄]]。',
          },
        },
      ],
      see: [
        'article:needs',
        'article:health',
        'article:states',
        'article:heroes',
        'article:damage',
        'article:walking',
      ],
    },
  ],
};
