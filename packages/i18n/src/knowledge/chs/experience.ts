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
          p: '表里按每份{{exp.standardWorkSeconds}}秒的普通工作计算。其他工作的增长速度不同，见下表。[[article:gathering|采集]]时经验让每份少敲几下。在工坊和屠宰时，经验会多出几份：到100%时，每批多出{{exp.masteryBonusUnits}}份。在[[job:farmer|农夫]]和[[job:herb_mush_guy|草药师]]的田里，经验的百分比就是收成翻倍的几率：到100%时，每块收割的田都收双份。经验与工具的配合见[[article:tools|工具]]，建造见[[article:construction|建造、升级与修理]]。',
        },
        {
          p: '[[good:mushroom|蘑菇]]一下就能采起，没有可以少敲的次数。这里经验的百分比就是得到第二个蘑菇的几率，第二个掉在地上。[[job:collector|采集者]]先送走第一个，再回来捡第二个。',
        },
        {
          p: '选中自己的居民时，他身上有职业星标。他在本职业最好的技能到{{star.step}}%时出现，每{{star.step}}%变大一级，到{{star.full}}%为止。搬运工没有星标。',
        },
        {
          p: '[[tribe:2|法兰克人]]在作坊里的经验最高可达{{nation.frank.workshopMaxPct}}%，而不是100%，加成最高为每周期+{{nation.frank.workshopMaxBonusUnits}}件。所需的工作量和别人一样。超出正常水平的部分随工作均匀增长：起初很小，满经验时才全部到手。解锁新职业的经验和别人涨得一样快。',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: '需要多少工作量',
        },
        {
          table: {
            head: ['工作', '按什么计', '到一半（{{exp.quotedPct}}%）', '到100%'],
            rows: [
              ['木材', '砍树的一下', '{{exp.wood.strokesQuoted}}', '{{exp.wood.strokesFull}}'],
              [
                '黏土、毛石、铁矿、金矿',
                '敲一下',
                '{{exp.craft.strokesQuoted}}',
                '{{exp.craft.strokesFull}}',
              ],
              ['捕鱼', '抛一次竿', '{{exp.fish.strokesQuoted}}', '{{exp.fish.strokesFull}}'],
              ['狩猎', '从尸体上取一份', '{{exp.hunt.repeatsQuoted}}', '{{exp.hunt.repeatsFull}}'],
              [
                '蘑菇、草药、小麦、屠宰',
                '一个蘑菇、收割一块田、一头牲畜',
                '{{exp.pick.repeatsQuoted}}',
                '{{exp.pick.repeatsFull}}',
              ],
              ['工坊', '工作分钟', '{{exp.workshop.minutesQuoted}}', '{{exp.workshop.minutesFull}}'],
              ['建造、修理', '在工地上敲一锤', '{{exp.build.repeatsQuoted}}', '{{exp.build.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: '后两列数的是敲击、抛竿、份数、工作分钟或锤击。经验到{{build.bareGainPct}}%后，无工具的[[job:builder|建筑工人]]每份材料少敲一半。居民面板的“经验”页里，每项技能占一行：做过几次，带来多少加成。',
          },
        },
        {
          p: '在工坊里，一份产品教的经验与它花的工作时间相当：制作周期，加上每份原料和运出成品各{{exp.carrySeconds}}秒。所以用一个蘑菇做的[[good:holy_oil|油]]比用七样原料做的[[good:potion_heal_big|治疗药水]]教得少，但按工作分钟算差不多。载具每敲一锤都教一点，总共与同样费时的产品大致相当。',
        },
        {
          p: '采集木材、黏土、毛石和矿石以及捕鱼时，每敲一下、每抛一次竿都长经验。熟练工每份敲得少，所以每份得的经验少，但每分钟工作得的一样多。',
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
            '它随所加经验消耗，因此在各职业中持续得一样久：{{parchment.wood}}棵树、{{parchment.craft}}份黏土或石料、{{parchment.workshop}}个作坊周期或{{parchment.build}}次锤击。在战斗中它约增加{{parchment.fight}}点。同一个包里的第二张羊皮纸要等第一张用完。',
            '[[job:sewer|裁缝]]在[[building:work_tailor_00|一级裁缝铺]]即可用{{parchment.leather}}份[[good:leather|皮革]]制作，无需经验，与[[good:shoes|鞋子]]相同。每个民族都能制作。助手的羊皮纸开关把它发给平民、士兵和会积累经验的职业的工人，但不发给经验已达上限（默认{{assistant.experienceLimit}}%）的工人和士兵，也从不发给[[job:carrier|搬运工]]、[[job:trader|商人]]、[[job:priest|祭司]]或[[job:scout|侦察兵]]。',
          ],
        },
        {
          h: '不加快工作的经验',
        },
        {
          list: [
            '[[job:carrier|搬运工]]积累“搬运”。工作不会变快，但运送{{exp.carrierTrader}}次解锁[[job:trader|商人]]。',
            '商人每卸1份、在集市每成交一笔都积累“贸易”，但“贸易”没有任何效果。',
            '[[job:priest|祭司]]的经验不影响赐福，只在[[building:work_pyramid|赛特金字塔]]里有用：经验丰富的祭司用同样的油能得到更多[[good:wrath_of_set|赛特之怒]]。',
            '[[job:scout|侦察兵]]、[[job:woman|妇女]]和儿童不积累经验。',
            '种植、浇水、[[building:school|学校]]和[[building:barracks|兵营]]的训练都不给经验。用金币操练会给战斗经验：[[article:exp-combat|战斗经验]]。例外是在拜占庭人的学校精进职业：[[article:trades|职业与学校]]。',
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
          ],
        },
        {
          h: '拜占庭人的学校',
        },
        {
          p: '只有在拜占庭人的学校里，工人才能精进他现在的职业。选中他，右键点击学校，选择“精进手艺”。精进是免费的。',
        },
        {
          list: [
            '一次课给职业最多增加 {{practice.session}} 个百分点的经验。之后工人回到等着他的工作岗位，{{practice.cooldownMinutes}} 分钟内不能开始下一次课。',
            '学校最多把职业提升到 {{practice.cap}}%。再往上只能靠工作。工作加精进已让他做过的每项职业技能达到 100% 的工人，学校不再接收。',
            '精进把它的百分点加在工作给这个职业每种方法带来的经验之上，最多到 100%。它不解锁任何东西：新职业和新产品仍然只来自工作和普通课程。',
            '[[job:carrier|搬运工]]、[[job:trader|商人]]、[[job:hunter|猎人]]、[[job:scout|侦察兵]]、[[job:priest|祭司]]、[[job:druid|德鲁伊]]和士兵不能在学校精进。',
            '助手的“空闲工人去学校精进手艺”开关只派已经 {{practice.idleSeconds}} 秒无事可做的工人，并在学校留 {{practice.seatsKeptFree}} 个名额给你的命令。',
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
              ['[[good:armor_leather|皮甲]]', '{{course.shortSeconds}}秒'],
              ['职业加大多数其他产品', '{{course.commonSeconds}}秒'],
              ['[[good:potion_heal_big|治疗药水]]', '{{course.healSeconds}}秒'],
              ['[[good:handcart|手推车]]', '{{course.handcartSeconds}}秒'],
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
