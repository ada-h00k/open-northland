import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族比较',
      lead: '以维京人为基准。详情见各民族的页面。',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: [
        'article:hunter-hut',
        'article:rites',
        'article:bazaar',
        'article:pyramid',
        'article:exp-work',
        'article:exp-combat',
        'article:family',
        'article:damage',
      ],
    },
    {
      id: 'hunter-hut',
      name: '猎人小屋',
      lead: '法兰克人独有的建筑。他们曾是出色的猎人，小屋为他们提供无穷无尽的猎物，因此不建畜牧场也能玩。',
      blocks: [
        { h: '运作方式' },
        {
          steps: [
            '[[job:hunter|猎人]]在离小屋{{hut.near}}-{{hut.far}}格的地方布设套索、寻找足迹。',
            '大约尝试{{hut.signsNovice}}次后遇到一只猎物，大师只需{{hut.signsMaster}}次。进度显示在他的窗口中。',
            '他把猎物搬回小屋，处理成{{hut.meat}}份[[good:meat|肉]]和{{hut.leather}}份[[good:leather|皮革]]。',
          ],
        },
        { p: '附近有野生动物时，他会先去猎取它们。' },
        { h: '建在哪里' },
        {
          list: [
            '建在定居点边缘。离建筑{{hut.wild}}格的尝试全额计算，紧挨建筑时只算{{hut.townSign}}%。',
            '定居点在小屋周围扩展后，猎人要走得更远，追踪得更久。',
            '[[article:work-flag|工作旗帜]]可以把追踪移到别处，但猎物仍会搬回小屋。',
            '草地和雪地有鹿，沙漠有山羊，山地两者都有。',
          ],
        },
        { h: '多少名猎人' },
        {
          p: '小屋里最多有{{hut.hunters}}名猎人和一名[[job:carrier|搬运工]]。所有小屋共享同一批猎物：每多一名猎人，增加的就更少，从第{{hut.pastLast}}名起不再增加。',
        },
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
        { p: '大师的每次尝试多算{{hut.skill}}%。经验和工具还能让每只猎物产出更多。' },
        { h: '小屋已满' },
        {
          p: '放不下肉或皮革时，猎人会把它们搬到仓库。如果仓库也放不下其中一种，多出的部分会丢失。两种都放不下时，狩猎停止。',
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: '拜占庭人的仪式',
      lead: '拜占庭祭司在神庙里把金币变成恩典。恩典用来举行仪式，保护军队或提高产量。',
      blocks: [
        { h: '运作方式' },
        {
          steps: [
            '[[job:priest|祭司]]在[[building:work_temple|神庙]]献上[[good:coin|金币]]。每枚可得{{nation.byzantine.graceCoin}}点恩典，满经验的祭司可得{{nation.byzantine.graceCoinFull}}点。',
            '你的所有神庙共用一份恩典储备，最多{{nation.byzantine.graceMax}}点。',
            '恩典够举行仪式时，你会收到通知。何时举行由你决定，按钮在“行动”里。',
          ],
        },
        { h: '仪式' },
        {
          table: {
            head: ['仪式', '效果', '时间'],
            rows: [
              [
                '神佑',
                '举行仪式时你拥有的每名士兵和英雄都能承受一次致命打击而不死，并保留{{nation.byzantine.carePct}}%生命值',
                '{{nation.byzantine.careTime}}',
              ],
              [
                '黄金时代',
                '作坊每完成一批，就用同样的原料多产出{{nation.byzantine.agePct}}%件。金币除外',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: '两种仪式可以同时生效。同一种仪式要等结束后才能再次举行。受仪式影响的人身边会有光晕。',
          },
        },
        { h: '恩典花费' },
        {
          table: {
            head: ['聚落人数', '神佑', '黄金时代'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: '每增加{{nation.byzantine.riteStep}}人，花费就上升，但越来越慢。',
          },
        },
        { h: '祭司' },
        {
          list: [
            '在每名祭司自己的面板里，可以在“生产”中选择他祝福士兵还是积攒恩典。两样都选时，他先祝福。',
            '金币由神庙自己的祭司和[[job:carrier|搬运工]]送来。',
            '祭司怎样治疗士兵：[[article:religion|信仰与神庙]]。',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: '集市',
      lead: '撒拉逊人是商人民族，集市是他们独有的建筑。它把你多余的物资换成缺少的。',
      blocks: [
        { h: '交易方式' },
        {
          steps: [
            '在集市面板里，把物资设为出售或购买。',
            '[[job:trader|商人]]沿着摊位来回走动，附近的人会自己过来交谈。每次交谈带来{{market.talk}}点贸易价值，即使没有选择任何买卖的物资。',
            '谈成的交易由离门最近的商人办理。他进入建筑，常常一次办理几笔，每笔用{{market.dealTime}}：卖出货架上的一件物资，贸易价值足够时再买进一件选定的物资。其他商人继续交谈。长时间没有人来时，不经交谈也会有交易，但次数较少。',
            '[[job:carrier|搬运工]]负责运进和运出物资，没有东西可卖时商人也会帮忙。',
          ],
        },
        {
          p: '集市容纳{{market.purse}}点贸易价值，你每有一名居民再多{{market.pursePerPerson}}点。满了以后停止出售，直到商人买入物资。',
        },
        { h: '价格' },
        { data: 'market' },
        {
          list: [
            '购买价格是出售价格的{{market.buyPct}}%，所以倒卖赚不到钱。',
            '每售出一件，该物资的价格就下降；每买入一件，价格就上升。停止交易后，价格会恢复平常：{{market.recovery}}后差距约剩三分之一。',
            '价格低于平常的{{market.floorPct}}%时商人不出售，高于{{market.ceilingPct}}%时不购买。他们会等价格好转。',
            '在你的[[building:work_tailor_02|三级裁缝铺]]能制作之前，可以在这里买到[[good:desert_cloak|沙漠斗篷]]。它是最贵的货物，而且没有人回购。',
          ],
        },
        { h: '战利品' },
        {
          p: '集市也能从战争中获利。无论你的军队在哪里作战，击杀敌人和摧毁建筑都会立刻带来贸易价值。',
        },
        {
          list: [
            '士兵或英雄：{{market.spoilsSoldier}}。成年居民：{{market.spoilsCivilian}}。建筑：每{{market.spoilsHitpoints}}生命值{{market.spoilsBuilding}}，即{{market.spoilsWeakest}}到{{market.spoilsStrongest}}。儿童、怪物、栅栏和未完工的建筑不带来任何东西。',
            '每次战利品都会降低下一次的比率。一次击杀{{market.spoilsHalf}}名士兵会让它减半。平静{{market.recovery}}后，只有约三分之一仍计算在内，之后比率恢复到最高。',
            '分几次进行较小的进攻，比一场大战得到的更多。',
            '只有建成的集市才能得到战利品，装不下的部分会丢失。在开战前建好集市，并及时花掉贸易价值。',
          ],
        },
        { h: '怎样赚得最多' },
        {
          list: [
            '同时出售多种物资。每种物资的价格各自下降。',
            '把集市建在热闹且靠近仓库的地方。附近没人时，商人独自出售，但慢得多，也得不到交谈的点数。',
            '陶器、家具、鞋子和羊皮纸交给经验丰富的工匠做：他们用同样的原料能做出更多件来卖。',
            '让同一批商人一直留在集市。经验丰富的商人一次能成交{{haul.pair}}笔，经验50%时每两次一次。',
          ],
        },
        { h: '建造与工作' },
        {
          list: [
            '你只能拥有一座集市。建造需要一名商人、[[good:tile|瓦片]]和[[good:ornament|大理石]]。最多{{market.merchants}}名商人和{{market.carriers}}名搬运工在此工作。',
            '集市的商人不跑[[article:trade|贸易路线]]。',
            '集市不会动用[[article:hauling|最低库存]]，也不会从盟友与你共享的仓库取货。',
            '与商人交谈会恢复人们的[[article:needs|社交]]。同一个人每{{market.idleRest}}最多来一次；放下工作过来的人则是每{{market.workRest}}一次。',
            '空闲的人从入口周围{{market.idleReach}}格内过来，正在工作的人从{{market.workReach}}格内过来。士兵、儿童，以及正在搬运、砍伐或建造的人不会来。',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: '赛特金字塔',
      lead: '埃及人的最后一座建筑。它召唤沙尘暴来拖慢战斗，让毒药和治疗药膏有时间起效。',
      blocks: [
        { h: '运作方式' },
        {
          steps: [
            '[[job:priest|祭司]]每次祈祷消耗{{storm.oil}}份[[good:holy_oil|油]]和{{storm.coins}}枚[[good:coin|金币]]，让[[good:wrath_of_set|赛特之怒]]增加{{storm.step}}%。一次祈祷需要{{storm.prayer}}秒。经验丰富的祭司用同样的代价能得到更多。',
            '充满后，在“行动”里点击沙尘暴。',
            '选择一个地点，距你的某名战士不超过{{storm.near}}格。召唤会耗尽全部充能。',
          ],
        },
        { h: '沙尘暴的效果' },
        {
          table: {
            head: ['影响', '埃及人', '其他战士'],
            rows: [
              ['行走', '慢{{storm.kinWalk}}%', '慢{{storm.walk}}%'],
              ['攻击', '慢{{storm.kinAttack}}%', '慢{{storm.attack}}%'],
              ['箭、标枪和飞斧', '{{storm.shots}}%会偏离目标', '{{storm.shots}}%会偏离目标'],
            ],
          },
        },
        {
          table: {
            head: ['项目', '说明'],
            rows: [
              ['时间', '先用{{storm.gather}}秒积蓄力量，再全力肆虐{{storm.seconds}}秒'],
              ['范围', '距中心{{storm.core}}格以内效果最强，再往外减弱，到{{storm.radius}}格处消失'],
              ['移动', '随机游走，距所选地点最远{{storm.wander}}格'],
            ],
          },
        },
        {
          list: [
            '看的是战士的民族，而不是他为谁而战：敌方的埃及人与你的埃及人受到同样的减速。平民不会变慢。',
            '英雄和箭塔射出的箭同样会被吹偏。',
            '投石机的石弹不受影响。',
            '两场沙尘暴叠在一处，效果不会更强。离开沙尘暴的人会恢复速度。',
          ],
        },
        { h: '建造与工作' },
        {
          list: [
            '你只能拥有一座金字塔。[[job:druid|德鲁伊]]完成{{storm.works}}次工作后解锁它，而且聚落里必须已有第一位祭司。',
            '里面有{{storm.priests}}名祭司和一名[[job:carrier|搬运工]]工作。充满后，祭司不再祈祷，也不消耗货物。',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};
