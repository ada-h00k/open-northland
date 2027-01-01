import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族比較',
      lead: '以維京人為基準。詳情見各民族的頁面。',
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
      name: '獵人小屋',
      lead: '法蘭克人獨有的建築。他們曾是出色的獵人，小屋為他們提供無窮無盡的獵物，因此不建畜牧場也能玩。',
      blocks: [
        { h: '運作方式' },
        {
          steps: [
            '[[job:hunter|獵人]]在離小屋{{hut.near}}-{{hut.far}}格的地方佈設套索、尋找足跡。',
            '大約嘗試{{hut.signsNovice}}次後遇到一隻獵物，大師只需{{hut.signsMaster}}次。進度顯示在他的視窗中。',
            '他把獵物搬回小屋，處理成{{hut.meat}}份[[good:meat|肉]]和{{hut.leather}}份[[good:leather|皮革]]。',
          ],
        },
        { p: '附近有野生動物時，他會先去獵取牠們。' },
        { h: '建在哪裡' },
        {
          list: [
            '建在定居點邊緣。離建築{{hut.wild}}格的嘗試全額計算，緊挨建築時只算{{hut.townSign}}%。',
            '定居點在小屋周圍擴展後，獵人要走得更遠，追蹤得更久。',
            '[[article:work-flag|工作旗幟]]可以把追蹤移到別處，但獵物仍會搬回小屋。',
            '草地和雪地有鹿，沙漠有山羊，山地兩者都有。',
          ],
        },
        { h: '多少名獵人' },
        {
          p: '小屋裡最多有{{hut.hunters}}名獵人和一名[[job:carrier|搬運工]]。所有小屋共享同一批獵物：每多一名獵人，增加的就更少，從第{{hut.pastLast}}名起不再增加。',
        },
        {
          table: {
            head: ['所有小屋的獵人', '每人追蹤', '合計'],
            rows: [
              ['{{hut.countOne}}', '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              ['{{hut.countTwo}}', '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              ['{{hut.countFour}}', '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              ['{{hut.countEight}}', '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: '經驗' },
        { p: '大師的每次嘗試多算{{hut.skill}}%。經驗和工具還能讓每隻獵物產出更多。' },
        { h: '小屋已滿' },
        {
          p: '放不下肉或皮革時，獵人會把它們搬到倉庫。如果倉庫也放不下其中一種，多出的部分會遺失。兩種都放不下時，狩獵停止。',
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: '拜占庭人的儀式',
      lead: '拜占庭祭司在神廟裡把金幣變成恩典。恩典用來舉行儀式，保護軍隊或提高產量。',
      blocks: [
        { h: '運作方式' },
        {
          steps: [
            '[[job:priest|祭司]]在[[building:work_temple|神廟]]獻上[[good:coin|金幣]]。每枚可得{{nation.byzantine.graceCoin}}點恩典，滿經驗的祭司可得{{nation.byzantine.graceCoinFull}}點。',
            '你的所有神廟共用一份恩典儲備，最多{{nation.byzantine.graceMax}}點。',
            '恩典夠舉行儀式時，你會收到通知。何時舉行由你決定，按鈕在「行動」裡。',
          ],
        },
        { h: '儀式' },
        {
          table: {
            head: ['儀式', '效果', '時間'],
            rows: [
              [
                '神佑',
                '舉行儀式時你擁有的每名士兵和英雄都能承受一次致命打擊而不死，並保留{{nation.byzantine.carePct}}%生命值',
                '{{nation.byzantine.careTime}}',
              ],
              [
                '黃金時代',
                '作坊每完成一批，就用同樣的原料多產出{{nation.byzantine.agePct}}%件。金幣除外',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: '兩種儀式可以同時生效。同一種儀式要等結束後才能再次舉行。受儀式影響的人身邊會有光暈。',
          },
        },
        { h: '恩典花費' },
        {
          table: {
            head: ['聚落人數', '神佑', '黃金時代'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: '每增加{{nation.byzantine.riteStep}}人，花費就上升，但越來越慢。',
          },
        },
        { h: '祭司' },
        {
          list: [
            '在每名祭司自己的面板裡，可以在「生產」中選擇他祝福士兵還是積攢恩典。兩樣都選時，他先祝福。',
            '金幣由神廟自己的祭司和[[job:carrier|搬運工]]送來。',
            '祭司怎樣治療士兵：[[article:religion|信仰與神廟]]。',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: '市集',
      lead: '撒拉遜人是商人民族，市集是他們獨有的建築。它把你多餘的貨物換成缺少的。',
      blocks: [
        { h: '交易方式' },
        {
          steps: [
            '在市集面板裡，把貨物設為出售或購買。',
            '[[job:trader|商人]]沿著攤位來回走動，附近的人會自己過來交談。每次交談帶來{{market.talk}}點貿易價值，即使沒有選擇任何買賣的貨物。',
            '談成的交易由離門最近的商人辦理。他進入建築，常常一次辦理幾筆，每筆用{{market.dealTime}}：賣出貨架上的一件貨物，貿易價值足夠時再買進一件選定的貨物。其他商人繼續交談。長時間沒有人來時，不經交談也會有交易，但次數較少。',
            '[[job:carrier|搬運工]]負責運進和運出貨物，沒有東西可賣時商人也會幫忙。',
          ],
        },
        {
          p: '市集容納{{market.purse}}點貿易價值，你每有一名居民再多{{market.pursePerPerson}}點。滿了以後停止出售，直到商人買入貨物。',
        },
        { h: '價格' },
        { data: 'market' },
        {
          list: [
            '購買價格是出售價格的{{market.buyPct}}%，所以倒賣賺不到錢。',
            '每售出一件，該貨物的價格就下降；每買入一件，價格就上升。停止交易後，價格會恢復平常：{{market.recovery}}後差距約剩三分之一。',
            '價格低於平常的{{market.floorPct}}%時商人不出售，高於{{market.ceilingPct}}%時不購買。他們會等價格好轉。',
            '在你的[[building:work_tailor_02|三級裁縫鋪]]能製作之前，可以在這裡買到[[good:desert_cloak|沙漠斗篷]]。它是最貴的貨物，而且沒有人回購。',
          ],
        },
        { h: '戰利品' },
        {
          p: '市集也能從戰爭中獲利。無論你的軍隊在哪裡作戰，擊殺敵人和摧毀建築都會立刻帶來貿易價值。',
        },
        {
          list: [
            '士兵或英雄：{{market.spoilsSoldier}}。成年居民：{{market.spoilsCivilian}}。建築：每{{market.spoilsHitpoints}}生命值{{market.spoilsBuilding}}，即{{market.spoilsWeakest}}到{{market.spoilsStrongest}}。兒童、怪物、柵欄和未完工的建築不帶來任何東西。',
            '每次戰利品都會降低下一次的比率。一次擊殺{{market.spoilsHalf}}名士兵會讓它減半。平靜{{market.recovery}}後，只有約三分之一仍計算在內，之後比率恢復到最高。',
            '分幾次進行較小的進攻，比一場大戰得到的更多。',
            '只有建成的市集才能得到戰利品，裝不下的部分會丟失。在開戰前建好市集，並及時花掉貿易價值。',
          ],
        },
        { h: '怎樣賺得最多' },
        {
          list: [
            '同時出售多種貨物。每種貨物的價格各自下降。',
            '把市集建在熱鬧且靠近倉庫的地方。附近沒人時，商人獨自出售，但慢得多，也得不到交談的點數。',
            '陶器、傢俱、鞋子和羊皮紙交給經驗豐富的工匠做：他們用同樣的原料能做出更多件來賣。',
            '讓同一批商人一直留在市集。經驗豐富的商人一次能成交{{haul.pair}}筆，經驗50%時每兩次一次。',
          ],
        },
        { h: '建造與工作' },
        {
          list: [
            '你只能擁有一座市集。建造需要一名商人、[[good:tile|瓦片]]和[[good:ornament|大理石]]。最多{{market.merchants}}名商人和{{market.carriers}}名搬運工在此工作。',
            '市集的商人不跑[[article:trade|貿易路線]]。',
            '市集不會動用[[article:hauling|最低庫存]]，也不會從盟友與你共享的倉庫取貨。',
            '與商人交談會恢復人們的[[article:needs|社交]]。同一個人每{{market.idleRest}}最多來一次；放下工作過來的人則是每{{market.workRest}}一次。',
            '空閒的人從入口周圍{{market.idleReach}}格內過來，正在工作的人從{{market.workReach}}格內過來。士兵、兒童，以及正在搬運、砍伐或建造的人不會來。',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: '賽特金字塔',
      lead: '埃及人的最後一座建築。它召喚沙塵暴來拖慢戰鬥，讓毒藥和治療藥膏有時間起效。',
      blocks: [
        { h: '運作方式' },
        {
          steps: [
            '[[job:priest|祭司]]每次祈禱消耗{{storm.oil}}份[[good:holy_oil|油]]和{{storm.coins}}枚[[good:coin|金幣]]，讓[[good:wrath_of_set|賽特之怒]]增加{{storm.step}}%。一次祈禱需要{{storm.prayer}}秒。經驗豐富的祭司用同樣的代價能得到更多。',
            '充滿後，在「行動」裡點擊沙塵暴。',
            '選擇一個地點，距你的某名戰士不超過{{storm.near}}格。召喚會耗盡全部充能。',
          ],
        },
        { h: '沙塵暴的效果' },
        {
          table: {
            head: ['影響', '埃及人', '其他戰士'],
            rows: [
              ['行走', '慢{{storm.kinWalk}}%', '慢{{storm.walk}}%'],
              ['攻擊', '慢{{storm.kinAttack}}%', '慢{{storm.attack}}%'],
              ['箭、標槍和飛斧', '{{storm.shots}}%會偏離目標', '{{storm.shots}}%會偏離目標'],
            ],
          },
        },
        {
          table: {
            head: ['項目', '說明'],
            rows: [
              ['時間', '先用{{storm.gather}}秒積蓄力量，再全力肆虐{{storm.seconds}}秒'],
              ['範圍', '距中心{{storm.core}}格以內效果最強，再往外減弱，到{{storm.radius}}格處消失'],
              ['移動', '隨機遊走，距所選地點最遠{{storm.wander}}格'],
            ],
          },
        },
        {
          list: [
            '看的是戰士的民族，而不是他為誰而戰：敵方的埃及人與你的埃及人受到同樣的減速。平民不會變慢。',
            '英雄和箭塔射出的箭同樣會被吹偏。',
            '投石機的石彈不受影響。',
            '兩場沙塵暴疊在一處，效果不會更強。離開沙塵暴的人會恢復速度。',
          ],
        },
        { h: '建造與工作' },
        {
          list: [
            '你只能擁有一座金字塔。[[job:druid|德魯伊]]完成{{storm.works}}次工作後解鎖它，而且聚落裡必須已有第一位祭司。',
            '裡面有{{storm.priests}}名祭司和一名[[job:carrier|搬運工]]工作。充滿後，祭司不再祈禱，也不消耗貨物。',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};
