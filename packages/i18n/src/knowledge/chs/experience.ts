import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: '经验',
  items: [
    {
      id: 'exp-work',
      name: '工作经验',
      lead: '经验按职业计算：铁匠打剑的经验也算在锁子甲上。采集例外，每种材料单独计算：木材100%不会加快毛石。',
      blocks: [
        {
          h: '经验的作用',
        },
        {
          figure: {
            id: 'exp-curve',
            caption: '最初几份提升最多，之后越来越少，直到100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: '表里按普通工作计算，例如收割一块田。第一份工作教的是最后一份的{{exp.firstWorkTimes}}倍。其他劳动相当于多少份普通工作，见下面的表。每个百分点都有用：做完一份后剩下的零头算进下一份。',
        },
        {
          h: '满经验带来什么',
        },
        {
          table: {
            head: ['职业', '到100%时'],
            rows: [
              ['[[job:collector|采集者]]、[[job:builder|建筑工人]]', '工作速度加倍'],
              ['[[good:mushroom|蘑菇]]', '每次采摘都多得一个蘑菇'],
              ['[[job:fisher|渔夫]]', '捕鱼速度加倍，每{{exp.secondFishIn}}次捕获多得一条鱼'],
              ['[[job:farmer|农夫]]、[[job:herb_mush_guy|草药师]]', '每块田都收双份'],
              ['工坊、屠宰', '每批多出{{exp.masteryBonusUnits}}份'],
              ['[[job:hunter|猎人]]', '每头猎物多得{{wild.skillCadaver}}%'],
              ['[[job:carrier|搬运工]]', '每趟都一次搬{{haul.pair}}份'],
              [
                '[[job:trader|商人]]',
                '在推车和自己的建筑之间一次搬{{haul.pair}}份，在集市每次交谈成交{{haul.pair}}笔',
              ],
              ['[[job:scout|侦察兵]]', '能看{{vision.scoutFull}}格，而不是{{vision.scout}}格'],
              [
                '[[job:priest|祭司]]',
                '为周围{{blessing.radiusFull}}格赐福，而不是{{blessing.radius}}格，每秒给{{blessing.healthFull}}点生命值，而不是{{blessing.health}}点',
              ],
            ],
            foot: '一半的经验带来其中的一半，例如每两块田有一块收双份。经验与工具的配合见[[article:tools|工具]]，建造见[[article:construction|建造、升级与修理]]。',
          },
        },
        {
          p: '第二个[[good:mushroom|蘑菇]]掉在地上，第二条鱼留在岸边。[[job:collector|采集者]]和渔夫先送走第一份，再回来取第二份，除非别人已经捡走。鱼群只少一条鱼。',
        },
        {
          p: '选中自己的居民时，他身上有职业星标。他在本职业最好的技能到{{star.step}}%时出现，每{{star.step}}%变大一级，到{{star.full}}%为止。',
        },
        {
          p: '[[tribe:2|法兰克人]]在作坊里学得快{{nation.frank.workshopLessonPct}}%。别人做到100%的工作量，他们能到{{nation.frank.workshopMaxPct}}%，加成为每周期+{{nation.frank.workshopMaxBonusUnits}}件。解锁新职业的经验和别人涨得一样快。',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: '需要多少工作量',
        },
        {
          table: {
            head: ['工作', '按什么计', '到一半（{{exp.quotedPct}}%）', '到100%'],
            rows: [
              ['木材', '工作分钟', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                '黏土、毛石、铁矿、金矿',
                '工作分钟',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['捕鱼', '工作分钟', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                '工坊',
                '用一份原料做的产品',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              ['侦察、商人的路线', '行走分钟', '{{exp.walk.minutesQuoted}}', '{{exp.walk.minutesFull}}'],
              [
                '草药、小麦、狩猎',
                '收割一块田、从尸体上取一份',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['蘑菇', '一个蘑菇', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              ['建造、修理', '敲一锤', '{{exp.build.repeatsQuoted}}', '{{exp.build.repeatsFull}}'],
              ['搬运', '运送一次', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: '一分钟工作指敲击或抛竿的时间，每份送回家的物资再加{{exp.carrySeconds}}秒。居民面板的“经验”页里，每项技能占一行：显示百分比，提示中写明它带来什么。',
          },
        },
        {
          p: '在工坊里，每件产品教的相当于一份普通工作，第一份以外的每份原料再加{{exp.furtherInputPct}}%。[[good:water|水]]和[[good:honey|蜂蜜]]各只加{{exp.selfFilledPct}}%。所以用三份原料做的[[good:sword_long|长剑]]教的是用一份原料做的[[good:flour|面粉]]的两倍。[[job:baker|面包师]]学得慢些：每件产品只算{{exp.bakerPct}}%，[[job:brewer|酿酒师]]算{{exp.brewerPct}}%。[[job:breeder|畜牧师]]也学得慢些，按{{exp.breederPct}}%计：屠宰一头牲畜相当于用一份原料做的产品，养出一头则按所耗原料计算。载具每敲一锤都教一点。',
        },
        {
          p: '采集木材、黏土、毛石和矿石以及捕鱼时，经验按工作时间计算。技能和更好的工具让每份更快做完，所以每份学到的少一些，但每分钟学到的一样多。[[job:builder|建筑工人]]每敲一锤都学到东西，一段道路或栅栏教给他的，与在建筑上干同样久的活一样多。',
        },
        {
          p: '新职业由另一职业的经验解锁，采集则由某种材料的经验解锁：“农业”解锁[[job:miller|磨坊工]]，“采集 - 木材”解锁[[job:joiner|木匠]]。对解锁条件来说，每份都算一样，不管它的工作花多久。条件见[[article:trades|职业与学校]]。换职业后经验还在。',
        },
        {
          h: '羊皮纸',
        },
        {
          list: [
            '包里有[[good:parchment|羊皮纸]]时，携带者本职业的每项工作和每场战斗按×{{parchment.factor}}计算。金币操练和[[building:school|学校]]不受影响。造载具时只提高效率，解锁条件照常计算。',
            '它按教会的多少消耗，而不是按时间：所加的经验相当于{{parchment.works}}份普通工作，通常够用半小时到一个多小时的工作。在战斗中它约增加{{parchment.fight}}点。对于工作已无法再增加经验的人，羊皮纸相当于一件比木制工具更弱的工具，并与手中的工具叠加：作坊每轮多得{{parchment.pieces}}份，{{parchment.fieldPct}}%的[[good:wheat|小麦]]田再多得一份，敲击、抛竿和建造加快徒手速度的{{parchment.pacePct}}%。此时它的消耗与学习时相同。工具不起作用的地方，如采蘑菇或搬运，羊皮纸也不起作用，也不会消耗。同一个包里的第二张羊皮纸要等第一张用完。',
            '[[job:sewer|裁缝]]在[[building:work_tailor_00|一级裁缝铺]]即可用{{parchment.leather}}份[[good:leather|皮革]]制作，无需经验，与[[good:shoes|鞋子]]相同。每个民族都能制作。助手的羊皮纸开关把它发给平民、士兵和工人，但从不发给[[job:scout|侦察兵]]。开关下的经验上限默认为{{assistant.experienceLimit}}%，即凡是它仍有用处的人都会领取；调低后，经验已达上限的工人和士兵不再领取。',
          ],
        },
        {
          h: '其他职业如何积累经验',
        },
        {
          list: [
            '[[job:carrier|搬运工]]每次运送都积累经验，运送{{exp.carrierTrader}}次解锁[[job:trader|商人]]。',
            '侦察兵靠行走和竖立路标积累经验，每行走一分钟最多算一个路标。商人靠走自己的路线积累经验，不论在那里买卖什么；在集市则靠每一笔成交。',
            '[[job:priest|祭司]]靠赐福、把油送进自己的神庙和献祭积累经验。经验丰富的祭司每次献祭得到更多恩典，在[[building:work_pyramid|赛特金字塔]]里用同样的油能得到更多[[good:wrath_of_set|赛特之怒]]。',
            '[[job:woman|妇女]]和儿童不积累经验。',
            '种植、浇水、[[building:school|学校]]和[[building:barracks|兵营]]的训练都不给经验。用金币操练会给战斗经验：[[article:exp-combat|战斗经验]]。拜占庭人学校的大师课程能让职业学得更快：[[article:trades|职业与学校]]。',
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: '战斗经验',
      lead: '每个人只有一份战斗经验，从 0 到 {{combat.fightCapPoints}} 点，所有武器通用。',
      blocks: [
        {
          h: '经验的作用',
        },
        {
          p: '达到 {{combat.fightCapPoints}} 点时，近战攻击的伤害提高 {{combat.fightDealtPct}}%，而击中这名战士的每次攻击和每支箭伤害降低 {{combat.fightTakenPct}}%。两者都随每一点均匀增长。',
        },
        {
          table: {
            head: ['点数', '近战造成', '{{combat.sampleBlow}} 的一击变为', '受到'],
            rows: [
              [0, '×1', '{{combat.sampleBlow}}', '×1'],
              [10, '×{{fight.factor.10}}', '{{fight.blow.10}}', '×{{fight.taken.10}}'],
              [25, '×{{fight.factor.25}}', '{{fight.blow.25}}', '×{{fight.taken.25}}'],
              [50, '×{{fight.factor.50}}', '{{fight.blow.50}}', '×{{fight.taken.50}}'],
              [75, '×{{fight.factor.75}}', '{{fight.blow.75}}', '×{{fight.taken.75}}'],
              [
                '{{combat.fightCapPoints}}',
                '×{{combat.fightCapFactor}}',
                '{{combat.fightCapBlow}}',
                '×{{combat.fightTakenFactor}}',
              ],
            ],
            num: [0, 1, 2, 3],
            foot: '超过 {{combat.fightCapPoints}} 点后不再增长。',
          },
        },
        {
          p: '造成伤害的加成适用于对人、动物和建筑的近战攻击。对[[article:walls|木栅栏]]和[[article:vehicles|载具]]无效，对箭矢和[[article:catapult|投石机]]也无效。弓箭手的经验带来准头和更少的受到伤害，而不是更强的箭。',
        },
        {
          h: '配合护符',
        },
        {
          p: '[[good:amulet_strength|力量护符]]的加成与经验加成相加：经验满时近战攻击为 ×{{combat.fightStrengthFactor}}。[[good:amulet_defense|防御护符]]与经验相乘：经验满时战士受到 ×{{combat.fightDefenseFactor}} 的伤害。护符：[[article:draughts|饮品与护符]]。',
        },
        {
          p: '没有经验的弓箭手有 {{aim.basePct}}% 的射击命中，{{aim.noSpreadPoints}} 点起每一箭都落在目标上。[[article:catapult|投石机]]单独累计自己的命中。详情：[[article:aim|命中与射击]]。',
        },
        {
          h: '怎样获得',
        },
        {
          list: [
            '战斗：造成伤害的近战攻击按挥击的时长每秒得 {{combat.fightMeleePerSecond}} 点，射击按拉弓的时长每秒得 {{combat.fightShotPerSecond}} 点。慢武器和快武器涨得一样快，弓每秒得点较少。维京人的短剑和埃及人的矛出手更快，但每次攻击仍按完整的挥击计点，所以涨得更快。',
            '打在建筑、[[article:walls|栅栏]]和[[article:vehicles|载具]]上的攻击和射击只得其中的 {{combat.fightStructurePct}}%。',
            '动物最多只能让人练到{{exp.animalFightPoints}}点：对它们的攻击和射击，以及它们造成的伤。再往上只有与人交战才算数。',
            '受到攻击：被任何对手打伤的人，无论对手是人、野兽、塔楼还是投石机，都按对手一击的时间每秒得 {{combat.fightTakenPerSecond}} 点。',
            '金币操练：士兵，无论有没有武器，花一枚[[good:coin|金币]]在你的[[building:barracks|兵营]]里操练 {{coinDrill.termSeconds}} 秒，练完得 {{coinDrill.points}} 点。选中士兵后右键点击自己的兵营。',
          ],
        },
        {
          p: '点数越多，战斗中涨得越慢：到 {{combat.fightGainSamplePoints}} 点时，出手和挨打的每一击、每一箭只给原来 {{combat.fightGainSamplePct}}% 的点数，快满时只给 {{combat.fightGainAtFullPct}}%。金币操练始终给足 {{coinDrill.points}} 点。',
        },
        {
          p: '包里有[[good:parchment|羊皮纸]]时，战斗所得点数为×{{parchment.factor}}，直到羊皮纸用完：它约增加{{parchment.fight}}点。金币操练不受影响。',
        },
        {
          p: '[[tribe:1|维京人]]在战斗中获得 ×{{nation.viking.fightXpFactor}} 的点数。',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '[[tribe:3|拜占庭人]]在战斗中只获得 ×{{nation.byzantine.fightXpFactor}} 的点数，但在兵营里可以一直操练到 {{nation.byzantine.drillLimit}} 点。',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: '拜占庭士兵每枚金币操练得 {{nation.byzantine.coinPoints}} 点。',
          when: 'nation.byzantine.coinPoints',
        },
        {
          p: '拳头和任何武器都一样，[[job:hunter|猎人]]的射击也算。更换武器或职业后经验保留。达到 {{coinDrill.limit}} 点及以上的人不再操练，其余的要在战斗中获得。战斗或新命令打断操练时，金币退回，不得点数。兵营有几枚空闲金币就去几名士兵，离得最近的先去；其余的留在原地。',
        },
        {
          p: '在居民面板中这是“战斗”一行：显示计数占满值的百分比，提示中列出加成：用近战武器或徒手时造成更多伤害，用弓时的命中率，以及受到的伤害减少多少。战斗不会提高英雄的经验，除非任务开启。',
        },
        {
          p: '更好的武器靠制造解锁，不靠战斗。要求写在武器卡片上，例如[[good:sword_long|长剑]]。谁拿什么武器：[[article:equip|士兵装备]]。',
        },
      ],
      see: [
        'article:damage',
        'article:aim',
        'article:equip',
        'article:heroes',
        'article:exp-work',
        'article:trades',
        'building:barracks',
      ],
    },
    {
      id: 'trades',
      name: '职业与学校',
      lead: '发现的职业归整个聚落所有，发现它的居民死了也还在。',
      blocks: [
        {
          p: '大厅选项“职业发展：开局全部解锁”取消平民职业和产品的条件。地图禁令不受影响。无论哪种设置，平民只能通过[[building:barracks|兵营]]成为士兵；士兵或曾经当过士兵的村民可以不受条件限制地选择任何士兵职业。',
        },
        {
          h: '解锁职业',
        },
        {
          data: 'jobs',
        },
        {
          p: '条件列出两项技能时按总和计算。[[job:builder|建筑工人]]、采集者、[[job:farmer|农夫]]、[[job:hunter|猎人]]、[[job:fisher|渔夫]]、[[job:carrier|搬运工]]和[[job:scout|侦察兵]]一开始就可用。',
        },
        {
          p: '产品的解锁方式相同，例如[[good:furniture|家具]]需要木工：{{exp.furnitureNeed}} 次。',
        },
        {
          p: '满足条件的居民可以马上担任这个职业。其他人要去[[building:school|学校]]上课，或通过工作达到同样的条件。',
        },
        {
          h: '学校与兵营',
        },
        {
          table: {
            head: ['项目', '学校', '兵营'],
            rows: [
              ['名额', '{{school.seats}}', '{{barracks.seats}}'],
              ['教授', '平民职业或产品', '士兵职业'],
              ['时长', '见下表', '{{barracks.drillSeconds}}秒'],
              ['对象', '成年男性', '成年男性'],
              ['结业后', '获得新职业，在学校旁等待分配', '成为徒手士兵，原职业保留为已知'],
            ],
            foot: '名额满了，后来的学员就在门口等。',
          },
        },
        {
          list: [
            '学员去吃饭或睡觉不会丢进度。把他从课程中撤下，进度就清零。',
            '派往在建学校的学员会运材料，然后等到学校建好。',
            '结业的课程永久有效，换职业也不丢。',
            '课程也会教沿途的内容，只要聚落已经发现：之前的职业，以及同一职业中所需工作量不更多的物资。学完[[good:armor_plate|板甲]]的铁匠也会做[[good:sword_long|长剑]]，反过来不行。物资所需的工作量越多，课程越长。学校本身不会带来任何发现，也不给经验。',
          ],
        },
        {
          h: '拜占庭人的学校',
        },
        {
          p: '上过大师课程的人，此后学习自己的职业×{{practice.factor}}。只有拜占庭人的学校开设这门课。选中工人，右键点击学校，选择“大师课程”。课程免费。',
        },
        {
          list: [
            '课程约 {{practice.courseSeconds}} 秒，每个职业只上一次。工作岗位会等着他。',
            '只有经验增长更快。发现仍按做出的每一件计算，和没上课时一样。包里有[[good:parchment|羊皮纸]]时，学习×{{practice.withParchment}}。',
            '做过的每项职业技能都已达到 100% 的工人，上课没有收获。士兵没有这门课。',
            '助手的“学校的大师课程”开关只派在建筑里制造货物（作坊、农场或草药屋）且职业经验低于 {{practice.belowPct}}% 的人去上课。先派已空闲 {{practice.idleSeconds}} 秒的，工作中的每次最多派 {{practice.atOnce}} 人。学校留 {{practice.seatsKeptFree}} 个名额给你的命令。采集者、搬运工和其他人可以由你自己派去。',
            '开关打开时，刚在学校学会这些职业之一的人会直接留下来上大师课程，除非有你的命令在等他。',
          ],
        },
        {
          h: '课程时长',
        },
        {
          p: '课程同时教授一门职业及其一种产品。时长包含这两部分，即使学员已掌握该职业。',
        },
        {
          table: {
            head: ['课程', '时长'],
            rows: [
              ['职业加一种基础产品', '{{course.tradeSeconds}}秒'],
              ['[[job:collector|采集者]]加[[good:iron|铁矿]]或[[good:gold|金矿]]', '{{course.oreSeconds}}秒'],
              [
                '[[good:armor_leather|皮甲]]、[[good:spear_iron|铁矛]]、[[good:sword_long|长剑]]、[[good:javelin|标枪]]、[[good:throwing_axe|飞斧]]',
                '{{course.shortSeconds}}秒',
              ],
              ['职业加大多数其他产品', '{{course.commonSeconds}}秒'],
              [
                '[[good:potion_heal_big|治疗药水]]、[[good:crockery|陶器]]、[[good:armor_chain|锁甲]]、[[good:armor_plate|板甲]]',
                '{{course.healSeconds}}秒',
              ],
              ['[[good:handcart|手推车]]、[[good:crossbow|弩]]、护身符', '{{course.handcartSeconds}}秒'],
              ['[[good:oxcart|牛车]]、[[good:caravan|骆驼商队]]', '{{course.oxcartSeconds}}秒'],
              [
                '[[good:ship_small|船]]、[[good:ship_big|大船]]、[[good:catapult|投石机]]',
                '{{course.shipSeconds}}秒',
              ],
            ],
            num: [1],
          },
        },
        {
          h: '职业与工作场所',
        },
        {
          p: '“更换职业”后居民会失去工作场所，也不会自动得到新的。例外是毕业生，前提是在[[article:assistant|助手]]里打开了他们的开关。',
        },
        {
          table: {
            head: ['职业', '建筑', '没有建筑时'],
            rows: [
              ['[[job:builder|建筑工人]]', '不需要', '自己去工地。'],
              ['[[job:scout|侦察兵]]', '不需要', '听命令行动。'],
              ['[[job:trader|商人]]', '不需要', '跑自己的[[article:trade|路线]]。'],
              ['[[job:civilian|平民]]', '不需要', '不工作，等待分配。'],
              [
                '[[job:collector|采集者]]、[[job:hunter|猎人]]、[[job:fisher|渔夫]]',
                '可选',
                '围绕[[article:work-flag|工作旗帜]]工作，转职时旗帜插在脚下。',
              ],
              ['[[job:farmer|农夫]]、[[job:herb_mush_guy|草药师]]', '必需', '不耕种。'],
              ['[[job:carrier|搬运工]]', '必需', '什么也不运。'],
              ['其他平民职业', '必需', '闲着。'],
            ],
          },
        },
        {
          list: [
            '右键点击建筑（“在此工作”），立即换职业并分配工作场所。',
            '建筑雇用其现有职业的居民会保留职业并占用该岗位，采集者也一样。',
            '但采集者、猎人或渔夫若满足该建筑手艺职业的条件，就改当这门手艺的工匠。',
            '不满足该建筑职业的条件时，居民会占用那里空着的搬运工岗位，如果有的话。',
            '士兵只接受本职业的岗位。',
            '“移除工作场所”和拆除建筑都不会让他失去职业。',
            '妇女、儿童和英雄永远不会获得职业。',
          ],
        },
      ],
      see: [
        'article:exp-work',
        'article:exp-combat',
        'article:assistant',
        'article:work-flag',
        'building:school',
        'building:barracks',
      ],
    },
  ],
};
