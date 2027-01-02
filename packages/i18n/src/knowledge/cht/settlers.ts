import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: '居民',
  items: [
    {
      id: 'needs',
      name: '需求',
      lead: '需求條降到{{need.drivePct}}%時，居民會丟下工作去補足。',
      blocks: [
        {
          p: '大廳選項「居民需求：停用」會凍結需求條，也不會再有人挨餓。',
        },
        {
          h: '需求條',
        },
        {
          table: {
            head: ['需求條', '隨時間下降', '工作時下降', '補充方式', '降到0%時'],
            rows: [
              [
                '體力',
                '每分鐘{{need.energyMinutePct}}%',
                '是',
                '[[article:food|進餐]]',
                '[[article:health|{{health.starveTime}}後死亡]]',
              ],
              [
                '耐力',
                '每分鐘{{need.staminaMinutePct}}%',
                '是',
                '睡覺',
                '攻擊慢{{fatigue.spentAttackPct}}%，射準的機率降低{{fatigue.spentAimPct}}個百分點；步子從{{need.drivePct}}%起就已變慢',
              ],
              ['社交', '每分鐘{{need.companyMinutePct}}%', '否', '交談', '無懲罰'],
              ['信仰', '否', '僅武器和護甲', '[[article:religion|禱告]]', '不製作武器和護甲'],
            ],
            foot: '開局時每條需求隨機為{{need.startMinPct}}-100%。',
          },
        },
        {
          h: '工作、走路與戰鬥',
        },
        {
          table: {
            head: ['在做什麼', '體力每分鐘', '耐力每分鐘'],
            rows: [
              ['站著', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['走路', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['工作，各行各業都一樣', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              ['戰鬥：每一次攻擊和射擊，獵人的射擊也算', '{{combat.energyPct}}%', '{{combat.staminaPct}}%'],
            ],
            num: [1, 2],
            foot: '這些數字已包括隨時間的下降。',
          },
        },
        {
          list: [
            '穿著[[good:shoes|鞋子]]的居民不會因為負重多消耗。',
            '赤腳走路每分鐘多掉體力：道路上{{barefoot.roadPct}}%，普通地面{{barefoot.landPct}}%，沙地、山地和雪地{{barefoot.roughPct}}%。負重時為{{barefoot.roadLadenPct}}%、{{barefoot.landLadenPct}}%和{{barefoot.roughLadenPct}}%。',
            '女性不穿鞋，但走路和站著消耗的體力一樣：每分鐘{{need.energyMinutePct}}%。',
          ],
        },
        {
          p: '[[tribe:1|維京人]]戰鬥時的消耗比別人少：每分鐘{{nation.viking.combatPct}}%體力和{{nation.viking.combatStaminaPct}}%耐力。獵人的射擊對他們的消耗和別人一樣。',
          when: 'nation.viking.combatPct',
        },
        {
          h: '閾值',
        },
        {
          figure: {
            id: 'need-bar',
            caption: '需求條各段的含義',
          },
        },
        {
          table: {
            head: ['數值', '發生什麼'],
            rows: [
              [
                '{{need.criticalPct}}%',
                '發出體力、耐力或信仰通知。體力或耐力到此值時，貨物不再等待：放在地上，或留在停好的車裡。',
              ],
              [
                '{{need.drivePct}}%',
                '做完手頭動作、送完搬運的貨物後丟下工作。體力到此值時，空手走路途中也會停下，搬運的食物則當場吃掉。耐力到此值時，每步慢{{step.tiredExtra}}秒，攻擊慢{{fatigue.tiredAttackPct}}%，射準的機率降低{{fatigue.tiredAimPct}}個百分點。',
              ],
              ['{{need.satedPct}}%', '居民在家先補耐力，再補體力，補到此值後出門。'],
              ['{{need.overfillPct}}%', '需求條最多到這裡。在家進餐或睡覺可以存下超過100%的部分。'],
            ],
          },
        },
        {
          h: '睡眠',
        },
        {
          table: {
            head: ['對象', '睡眠時長', '每次睡眠恢復耐力：在外', '在家'],
            rows: [
              ['男性', '{{sleep.manSeconds}}秒', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|婦女]]',
                '{{sleep.womanSeconds}}秒',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              ['商人、偵察兵（總按在家算）', '{{sleep.manSeconds}}秒', '+{{sleep.manHomePct}}%', '-'],
              ['士兵（無論睡在哪裡）', '{{sleep.soldierSeconds}}秒', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: '例外',
        },
        {
          table: {
            head: ['對象', '需求條'],
            rows: [
              ['嬰兒、兒童', '沒有。成年時每條都是100%。'],
              ['[[article:heroes|英雄]]', '沒有。'],
              ['怪物、動物', '沒有。'],
              ['士兵', '沒有社交。'],
              [
                '配戴[[good:amulet_wanderer|旅者護符]]的人',
                '體力和耐力不會隨時間、工作、走路或赤腳行走下降。吃飯和睡覺照樣補充它們，社交和信仰照常。',
              ],
              ['車輛乘客', '需求條不下降，生命值不變。'],
              [
                '船上乘客',
                '先喝隨身帶的飲品。船靠岸時上岸吃飯，在海上吃貨艙裡的食物。按在外睡覺，可以交談。上岸後才去禱告。',
              ],
            ],
          },
        },
        {
          h: '信仰與社交',
        },
        {
          p: '居民會一直禱告，直到信仰到100%，或體力、耐力降到{{need.drivePct}}%。誰會禱告、在哪裡禱告、能回多少：[[article:religion|信仰與神廟]]。',
        },
        {
          table: {
            head: ['活動', '時長', '效果'],
            rows: [
              ['交談', '{{talk.shortSeconds}}-{{talk.longSeconds}}秒', '社交最多+{{talk.pct}}%。'],
              ['生育孩子，父母雙方', '-', '社交+{{family.coupleCompanyPct}}%。'],
              ['喝一口[[good:beer|啤酒]]', '-', '{{draught.beerHold}}內社交不下降。'],
            ],
            num: [1],
          },
        },
        {
          list: [
            '居民會找附近閒著或同樣想交談的人交談。社交越低，他走得越遠，也越容易把別人從工作中叫走。',
            '社交低於{{need.passingChatPct}}%時，他在兩件工作之間也會和這樣的鄰居聊上幾句，最多走開幾步。',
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
      name: '飲食',
      lead: '食物包括麵包、肉和魚。在家吃的一餐，體力為{{home.factor}}倍。',
      blocks: [
        {
          h: '進餐效果',
        },
        {
          table: {
            head: ['食物', '在外體力', '在家體力', '社交'],
            rows: [
              ['[[good:bread|食物]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|餅乾]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['成熟的灌木', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: '一餐{{meal.seconds}}秒，吃掉1份。士兵不在家吃飯，餅乾對他和普通食物一樣：+{{meal.plainPct}}%。',
          },
        },
        {
          p: '行囊裡帶著[[good:spice|香料]]的居民，每吃一頓飯，無論在家還是在外，包括吃灌木果子，都會用掉一撮香料，並額外獲得體力+{{spice.energyPct}}%、耐力+{{spice.staminaPct}}%。如果體力條已經放不下全部加成，他就把這一撮留到下一頓：一條最多到{{need.overfillPct}}%。',
        },
        {
          p: '居民去最近的地方吃飯，也包括存有食物的工坊。同一處既有蛋糕又有食物時，他拿蛋糕。',
        },
        {
          h: '在哪裡吃',
        },
        {
          steps: [
            '自家存糧，住所門口最多{{reach.walk}}格遠。',
            '{{reach.goods}}格內最近的倉庫、工坊或地面貨堆，或{{reach.bushAtHand}}格內的成熟灌木。',
            '{{reach.goods}}格內最近的成熟灌木。',
            '居民能走到的任何地方最近的食物，包括較遠的自家。',
          ],
        },
        {
          p: '別家的存糧和其他玩家的儲備都吃不到，灌木不歸任何人。[[article:roads|路標]]能擴大這些範圍。低於[[article:hauling|最低庫存]]的貨物，沒人會吃，也沒人會拿回家。',
        },
        {
          p: '士兵還可以把食物帶在行囊裡，就地食用：[[article:draughts|飲品與護符]]。',
        },
        {
          h: '往家裡運糧',
        },
        {
          steps: [
            '有已完工住所的[[job:woman|婦女]]先取最近的[[building:work_animal_farm|畜牧場]]裡的[[good:meat|肉]]，否則取住所以外最近的食物。',
            '拿{{haul.carry}}份回家。',
            '家裡有[[good:crockery|陶器]]時，每次運回都算{{haul.crockeryDelivery}}份存糧。',
          ],
        },
        {
          p: '婦女會一直運食物，直到存糧滿。上限見[[article:family|家庭與住所]]。',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: '生命與治療',
      lead: '人有{{health.human}}點生命值，{{health.regenMinutes}}分鐘可自動回滿。',
      blocks: [
        {
          h: '生命值的增減',
        },
        {
          table: {
            head: ['來源', '變化', '條件', '{{health.human}}點生命值所需時間'],
            rows: [
              [
                '自動恢復',
                '+{{health.regenPerSecond}}/秒',
                '體力高於0%，戰鬥中也有效',
                '{{health.regenTime}}',
              ],
              [
                '[[article:religion|祭司的賜福]]',
                '+{{blessing.health}}/秒',
                '祭司在附近跪禱',
                '{{blessing.healTime}}',
              ],
              ['飢餓', '-{{health.starvePerSecond}}/秒', '體力0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: '自動恢復到{{health.human}}為止，但賜福可超過上限治療到{{blessing.ceiling}}。',
          },
        },
        {
          p: '生命值到{{health.nearDeath}}時，遊戲會通知該居民瀕臨死亡，除非治療藥水正在為他療傷。',
        },
        {
          h: '治療藥水',
        },
        {
          list: [
            '[[good:potion_heal_big|治療藥水]]有{{draught.healUses}}口，德魯伊只釀造這一種。[[good:potion_heal_small|小型治療藥水]]有{{draught.healSmallUses}}口，效果相同，已不再製作：只能在地圖上找到，或通過貿易和貢品獲得。',
            '受傷後生命值低於{{draught.healBelow}}時，居民會喝一口，在{{draught.healSeconds}}秒內恢復{{draught.healSip}}點生命值。這一口的效果結束後若仍低於該值，才會喝下一口。',
            '致命一擊不會被藥水擋下，沒喝完的藥水會留在陣亡者身邊。因此，身穿克制敵方武器的護甲時藥水最有用，面對重擊或多名敵人時作用最小。',
            '餓到生命值低於{{draught.healBelow}}時也會喝。',
          ],
        },
        {
          h: '治療藥膏',
        },
        {
          list: [
            '[[good:balm_heal|治療藥膏]]放在背包裡，可用{{balm.uses}}次。每次持續{{balm.seconds}}秒，每秒恢復{{balm.perSecond}}點生命值，與自然恢復疊加。',
            '當傷害使定居者的生命值低於{{balm.below}}時，他會開始使用一次；這一次用完後若仍低於該值，就開始下一次。藥膏超出滿生命值的部分會作廢。它無法擋下致命一擊。',
            '藥膏和藥水各自生效，可以同時治療。任意一種生效時，定居者腳下會有一片淡淡的暖光，生命條會變成青綠色，把滑鼠移到上面可看到兩者一共恢復多少。',
            '只有埃及的[[job:druid|德魯伊]]能製作，用[[good:water|水]]和[[good:herb|草藥]]，在[[building:work_druid_01|二級鍊金小屋]]或[[building:work_druid_02|三級鍊金小屋]]裡調製。任何民族都可以攜帶得到的藥膏。',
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
      name: '居民狀態',
      lead: '居民面板中，裝備旁的圖示顯示他正受到什麼影響。把滑鼠移到圖示上，可以看到何時結束。',
      blocks: [
        { h: '有害' },
        {
          table: {
            head: ['狀態', '效果', '來源'],
            rows: [
              [
                '[[state:frozen|冰凍]]',
                '無法移動、戰鬥或工作。',
                '多次受到寒霜攻擊：來自[[good:amulet_frost|寒霜護符]]或地圖設定的敵人',
              ],
              [
                '[[state:shocked|觸電]]',
                '無法移動或戰鬥。',
                '[[good:amulet_thunder|雷霆護符]]召來的閃電，持續 {{thunder.holdSeconds}} 秒',
              ],
              [
                '[[state:stunned|暈眩]]',
                '無法移動或戰鬥。',
                '[[good:throwing_axe|飛斧]]，持續{{throwingAxe.stun}}秒；[[good:amulet_crithit|精準護符]]的暴擊，持續{{amulet.stunSeconds}}秒',
              ],
              [
                '[[state:poisoned|中毒]]',
                '在{{poison.seconds}}秒內，再失去該次攻擊傷害的{{poison.pct}}%，藥水和藥膏的治療減少{{poison.healingLostPct}}%。',
                '埃及人的[[good:poison|毒藥]]',
              ],
              [
                '[[state:ablaze|輕微或猛烈燃燒]]',
                '小火在{{fire.smallSeconds}}秒內奪去{{fire.small}}點生命，大火在{{fire.bigSeconds}}秒內奪去{{fire.big}}點。詳見[[article:draughts|點燃]]。',
                '[[good:amulet_fire|火焰護符]]、[[good:greek_fire|希臘火]]、[[building:catapult_byzantine|拜占庭投石機]]',
              ],
              [
                '[[state:burning|身處火中]]',
                '每秒最多失去{{groundFire.perSecond}}點生命值，直到離開火焰。',
                '[[building:catapult_byzantine|拜占庭投石機]]的石彈：地面燃燒{{groundFire.seconds}}秒',
              ],
              [
                '[[state:starving|挨餓中]]',
                '每秒失去{{health.starvePerSecond}}點生命值，直到吃上東西。',
                '體力0%：[[article:health|生命與治療]]',
              ],
              [
                '[[state:spent|精疲力竭]]',
                '攻擊慢{{fatigue.spentAttackPct}}%，命中率降低{{fatigue.spentAimPct}}個百分點，行走也變慢。',
                '耐力0%：[[article:needs|需求]]',
              ],
              [
                '[[state:weakened|虛弱]]',
                '攻擊慢{{brew.spentAttackPct}}%，行軍慢{{brew.spentWalkPct}}%。',
                '[[good:potion_berserker|狂戰士藥劑]]：狂暴結束後持續{{brew.spentSeconds}}秒',
              ],
              [
                '[[state:tired|疲勞]]',
                '攻擊慢{{fatigue.tiredAttackPct}}%，命中率降低{{fatigue.tiredAimPct}}個百分點，行走也變慢。',
                '耐力不超過{{need.drivePct}}%：[[article:needs|需求]]',
              ],
              ['[[state:chilled|受寒]]', '行走、戰鬥和工作變慢。', '寒霜攻擊，來源與冰凍相同'],
              [
                '[[state:sandBlown|身處沙塵暴]]',
                '行走最多慢{{storm.walk}}%，攻擊最多慢{{storm.attack}}%，箭會偏離目標。',
                '[[article:pyramid|賽特金字塔]]',
              ],
              [
                '[[state:faithless|信仰耗盡]]',
                '不製作武器和護甲。',
                '信仰0%：[[article:religion|信仰與神廟]]',
              ],
            ],
          },
        },
        { h: '有益' },
        {
          table: {
            head: ['狀態', '效果', '來源'],
            rows: [
              [
                '[[state:hidden|隱身]]',
                '敵人看不見也不會攻擊他。',
                '[[good:desert_cloak|沙漠斗篷]]，靜止{{cloak.seconds}}秒後',
              ],
              [
                '[[state:ambush|隱身一擊]]',
                '他的下一次近戰攻擊或投擲造成×{{cloak.ambushFactor}}傷害。持近戰武器時，在此之前移動快{{cloak.rushPct}}%。',
                '[[good:desert_cloak|沙漠斗篷]]，現身後{{cloak.ambushSeconds}}秒內',
              ],
              [
                '[[state:blessed|受到祝福]]',
                '生命值每秒+{{blessing.health}}到{{blessing.healthFull}}，上限{{blessing.ceiling}}。',
                '祭司在附近跪禱：[[article:religion|信仰與神廟]]',
              ],
              ['[[state:cared|神佑]]', '能承受一次致命打擊而不死。', '[[article:rites|拜占庭人的儀式]]'],
              [
                '[[state:raging|狂暴]]',
                '攻擊快{{brew.attackPct}}%，行軍快{{brew.walkPct}}%，受到的傷害減少{{brew.takenPct}}%。',
                '[[good:potion_berserker|狂戰士藥劑]]，持續{{brew.rageSeconds}}秒',
              ],
              [
                '[[state:agile|朦朧]]',
                '{{agility.dodgePct}}%的箭和弩箭會插進他腳邊的地裡。',
                '[[good:potion_agility|朦朧藥水]]，持續{{agility.seconds}}秒',
              ],
              [
                '[[state:hastened|加速]]',
                '行走最多快{{agility.walkPct}}%。',
                '[[good:potion_agility|朦朧藥水]]，最初{{agility.hasteSeconds}}秒',
              ],
              [
                '[[state:potionMending|藥水治療中]]',
                '生命值每秒+{{draught.healPerSecond}}，與自然恢復疊加。',
                '[[good:potion_heal_big|治療藥水]]，持續{{draught.healSeconds}}秒',
              ],
              [
                '[[state:mending|藥膏治療中]]',
                '生命值每秒+{{balm.perSecond}}，與自然恢復疊加。',
                '[[good:balm_heal|治療藥膏]]，持續{{balm.seconds}}秒',
              ],
              [
                '[[state:relief|精神振奮]]',
                '體力和耐力下降減慢{{draught.meadReliefPct}}%。',
                '[[good:mead|蜂蜜酒]]',
              ],
              ['[[state:merry|愉快]]', '社交不會下降。', '[[good:beer|啤酒]]，持續{{draught.beerHold}}'],
              [
                '[[state:practised|大師課程]]',
                '學習現在的職業×{{practice.factor}}。',
                '拜占庭人的[[building:school|學校]]，永久',
              ],
            ],
          },
        },
        { h: '地圖設定' },
        {
          table: {
            head: ['狀態', '效果'],
            rows: [
              ['[[state:frostBlows|寒霜攻擊]]', '他的攻擊和射擊會讓目標受寒，多次命中會將其冰凍。'],
              ['[[state:needsNothing|沒有需求]]', '各項需求條都不變化。'],
              ['[[state:unharmable|無敵]]', '不會失去生命值。'],
              ['[[state:slow|減速]]', '行走變慢。'],
              ['[[state:fast|加速]]', '行走變快。'],
              ['[[state:noExperience|沒有經驗]]', '工作和戰鬥都不會獲得經驗。'],
              ['[[state:shoesLast|不會磨損的鞋]]', '鞋子不會磨損。'],
              ['[[state:ageless|不會長大]]', '一直是孩子。'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: '家庭與住所',
      lead: '生孩子需要家中有存糧。你的人口越多，需要的食物越多。',
      blocks: [
        {
          table: {
            head: ['你的人口', '每個孩子的食物', '家裡有陶器時'],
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
            foot: '所有人都計入，包括孩子和士兵。家裡有[[good:crockery|陶器]]時，每個孩子還會用掉陶器的一次使用次數。',
          },
        },
        {
          p: '之後父母一起在家裡待{{family.coupleTime}}，父親這段時間不工作。孩子出生時，父母雙方各得+{{family.coupleCompanyPct}}%[[article:needs|社交]]。同一住所裡可以有幾對夫妻同時生孩子。',
        },
        {
          h: '指派住所',
        },
        {
          list: [
            '只有「指派住所」命令能給人住所。沒人會自己搬進去，結婚也只會搬動伴侶。',
            '一座住所能住幾戶，看等級表的「家庭」列，有[[good:furniture|傢俱]]時更多。住滿後命令無效。',
            '重新指派會搬走全家：本人、伴侶和未成年的孩子。',
          ],
        },
        {
          h: '結婚',
        },
        {
          list: [
            '只有「結婚」命令才能結婚。',
            '命令把居民和最近的異性成人配對，須同一民族、同一玩家。婦女優先選有職業的男人，其次才是平民。',
            '對象必須在該居民的[[article:roads|路標]]範圍內。找不到對象時命令作廢，顯示「找不到對象」。',
            '士兵、英雄、偵察兵，以及被派往[[building:barracks|兵營]]或[[building:school|學校]]的居民不能結婚。',
            '夫妻住在妻子家。妻子沒有住所時住在丈夫家。',
          ],
        },
        {
          h: '成長',
        },
        {
          table: {
            head: ['階段', '年齡', '出生後'],
            rows: [
              ['嬰兒', '未滿{{age.childYears}}歲', '0-{{age.childTime}}'],
              ['兒童', '{{age.childYears}}-{{age.adultYears}}歲', '{{age.childTime}}-{{age.adultTime}}'],
              ['成人', '{{age.adultYears}}歲起', '{{age.adultTime}}起'],
            ],
            foot: '一歲等於{{age.yearSeconds}}秒，居民面板按整歲顯示年齡。兒童在家附近活動。成年後男孩成為[[job:civilian|平民]]，女孩成為[[job:woman|婦女]]。沒有人會老死。',
          },
        },
        {
          h: '住所等級',
        },
        {
          figure: {
            id: 'home-levels',
            caption: '住所等級',
          },
        },
        {
          data: 'homes',
        },
        {
          p: '存糧的食物和蛋糕分開計算：一級民居可存{{home.larder}} + {{home.candyLarder}}份。居民可以住在同一玩家其他民族的住所裡。',
        },
        {
          h: '家中用品',
        },
        {
          table: {
            head: ['貨物', '起始等級', '效果', '1份可用', '婦女補貨線'],
            rows: [
              [
                '[[good:crockery|陶器]]',
                '1級民居',
                '每次運糧算{{haul.crockeryDelivery}}份，生孩子少用{{childFood.crockerySaving}}份食物',
                '{{home.crockeryUses}}次運糧或生孩子',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|傢俱]]',
                '1級民居',
                '可多住幾戶家庭',
                '{{home.furnitureChildren}}個孩子、{{home.furnitureSleeps}}次睡眠或{{home.furnitureMeals}}頓飯',
                '缺少備用傢俱時',
              ],
              [
                '[[good:holy_oil|油]]',
                '3級民居',
                '[[article:religion|聖火]]：進門信仰即滿',
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: '陶器和油每種最多存{{home.wareUnits}}份。民居能多住幾戶家庭，就備存幾件傢俱。油一直燃燒，沒人回家時也一樣。',
          },
        },
        {
          list: [
            '每件傢俱可多住一戶家庭。能多住幾戶，見等級表的「有傢俱時」列。最後搬進來的家庭算多住的家庭。',
            '每戶多住的家庭消耗自己的那件傢俱：懷上孩子、在家睡覺和從存糧裡吃飯都會用掉一些。其他家庭不消耗傢俱。一件用完後，這戶家庭從民居的存貨裡取下一件。',
          ],
        },
        {
          p: '在住所面板可以為全聚落關閉陶器、傢俱的使用和油的運送。已存入的油繼續燃燒。',
        },
        {
          h: '誰會失去住所',
        },
        {
          table: {
            head: ['對象', '結果'],
            rows: [
              ['鰥夫', '孩子成年或夭折後失去住所。'],
              ['寡婦', '留在家中。'],
              ['成年子女', '成年時失去住所。'],
              [
                '超出基礎戶數的家庭',
                '自己的傢俱用完而民居沒有存貨時，或玩家禁止傢俱時搬走，遊戲會顯示「搬出」。開啟「組建家庭」時，[[article:assistant|助手]]會把它安排到有空位的住所。',
              ],
              ['商人、偵察兵、士兵', '住所留給家人，但他本人不在家吃住。'],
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
      lead: '計數器用來下訂單：還要生幾個孩子、再訓練幾名新兵。訂單每完成一次，計數器就減少。開關把庫存裝備發下去。',
      blocks: [
        {
          h: '計數器',
        },
        {
          table: {
            head: ['計數器', '帶來', '執行者', '何時減少', '可設為∞'],
            rows: [
              ['女兒', '女孩', '有住所的已婚婦女', '出生時', '否'],
              ['兒子', '男孩', '有住所的已婚婦女', '出生時', '是'],
              ['徒手士兵', '新兵', '[[job:civilian|平民]]', '訓練完成後', '是'],
              ['劍兵、矛兵、弓手', '武器，然後新兵', '徒手士兵，然後平民', '拿到武器時', '是'],
            ],
            foot: '計數器可設為0到{{assistant.counterMax}}。對單個人下的命令優先於助手。武器和護甲的順序見[[article:equip|士兵裝備]]。',
          },
        },
        {
          h: '開關',
        },
        {
          table: {
            head: ['開關', '發給誰'],
            rows: [
              ['[[good:shoes|鞋子]]', '成年男性'],
              ['鐵質工具、木質工具', '除士兵、祭司和[[job:scout|偵察兵]]外所有有職業的人'],
              ['鐵質工具：替換木質工具', '拿著木質工具的在職者，前提是鐵質工具開關已開'],
              ['[[good:javelin|標槍]]', '持劍或持矛的士兵；啟用其武器後的弓箭手和弩手'],
              ['[[good:throwing_axe|飛斧]]', '持劍或持矛的士兵；啟用其武器後的弓箭手和弩手'],
              ['[[good:food_simple|食物]]', '士兵'],
              ['[[good:mead|蜂蜜酒]]', '平民、工人、士兵'],
              ['[[good:spice|香料]]', '平民、工人、士兵'],
              ['治療藥水', '平民、工人、士兵'],
              ['[[good:balm_heal|治療藥膏]]', '平民、工人、士兵'],
              [
                '[[good:parchment|羊皮紙]]',

                '平民、工人（不含偵察兵）、士兵；可為工人和士兵設定經驗上限',
              ],
              ['[[good:potion_berserker|狂戰士藥劑]]', '近戰士兵'],
              ['[[good:potion_agility|朦朧藥水]]', '近戰士兵'],
              ['[[good:greek_fire|希臘火]]', '弓箭手和弩手'],
              ['[[good:poison|毒藥]]', '士兵'],
              ['[[good:desert_cloak|沙漠斗篷]]', '士兵'],
              ['護符：旅者、力量、防禦、精準、疾風', '平民、工人、士兵'],
              ['[[good:beer|啤酒]]', '平民、工人（士兵從不）'],
              ['學校畢業生自動分派到工坊', '[[building:school|學校]]畢業生'],
              ['學校的大師課程（拜占庭人）', '經驗少的工人：[[article:trades|職業與學校]]'],
              ['採集者自動移動旗幟', '插了旗的[[job:collector|採集者]]'],
              ['組建家庭', '無家的婦女、有住所的婦女、搬出去的家庭'],
            ],
          },
        },
        {
          list: [
            '遊戲開始時只有「替換木質工具」是開著的。',
            '表中寫有平民、工人和士兵的，可用同名按鈕選擇發放對象。平民是沒有職業的男子。三個都關時，整個開關即為關。',
            '關掉開關後，居民會留著已經領到的東西。',
            '開關關著，而貨物在倉庫裡、又有人缺它時，會有通知提醒你。採集者的旗幟旁採空時，會提醒旗幟開關。',
            '你的民族不生產的貨物，只有倉庫裡有存貨時才會出現在清單中。',
            '視窗頂部的「記住」會把這些設定留給之後的新遊戲。計數器只保留 ∞，視窗裡沒有顯示的貨物保持原來記住的設定。',
          ],
        },
        {
          h: '生育',
        },
        {
          list: [
            '先生女兒，再生兒子。所以女兒計數器不能設為∞，否則永遠生不出兒子。',
            '計數器為3時，最多3對夫妻同時等著生孩子。',
          ],
        },
        {
          h: '家庭',
        },
        {
          list: [
            '開啟「組建家庭」後，無家可歸的成年[[job:woman|婦女]]會搬進她能走到的、最近的有空位的住所。',
            '有住所的婦女在有單身男人時會收到「結婚」命令。助手不會讓無家可歸的婦女結婚。',
            '因缺少[[good:furniture|傢俱]]而搬出的家庭也會搬到空位上，有傢俱的空位也算：[[article:family|家庭與住所]]。',
          ],
        },
        {
          h: '徵兵去兵營',
        },
        {
          list: [
            '只有沒工作、閒著的未婚成年平民才去兵營。助手不會把人從工作中抽走。',
            '「劍兵」「矛兵」「弓手」計數器優先武裝範圍內有武器可拿的徒手士兵。之後他會到最近的兵營集合。',
            '只有兵營範圍內的倉庫裡有這種武器留給他時，這類計數器才會徵新兵。武器用完的新兵會轉到另一個他能拿到武器的計數器。',
          ],
        },
        {
          table: {
            head: ['徵兵停止的原因', '解決辦法'],
            rows: [
              ['沒有建成的[[building:barracks|兵營]]', '建完兵營。'],
              ['沒有空閒平民', '手動派人去兵營。'],
              ['徒手士兵在等這種武器', '提供武器。在此之前他佔著新兵的名額。'],
              ['兵營範圍內的倉庫沒有這種武器', '製造武器，或把它運近一些。'],
            ],
            foot: '去兵營路上的新兵已計入計數器。',
          },
        },
        {
          h: '發放',
        },
        {
          list: [
            '助手不給婦女、兒童和[[article:heroes|英雄]]發裝備。箭塔駐軍只發[[good:mead|蜂蜜酒]]、[[good:spice|香料]]和[[good:greek_fire|希臘火]]。',
            '低於[[article:hauling|最低庫存]]的貨物助手不會發放。',
            '開啟「食物」後，每名士兵攜帶一份；再開啟下方的「第二份」，則攜帶兩份。他先領[[good:food_simple|食物]]，再領蜂蜜酒和香料，吃掉後還會補上。',
            '帶著旅者護符的人不會領食物、蜂蜜酒或香料，帶著營養藥水的人不會領食物。已有[[good:potion_heal_small|小型治療藥水]]的人不會再去領[[good:potion_heal_big|大的]]。',
            '助手只補空位，不會把東西換成更好的。[[article:tools|工具]]是例外：開了「替換木質工具」後，它會讓拿著木質工具的在職者去換鐵質工具。鐵質工具也先於木質工具發放。',
            '[[good:potion_berserker|狂戰士藥劑]]、[[good:potion_agility|朦朧藥水]]、[[good:greek_fire|希臘火]]、[[good:poison|毒藥]]、[[good:javelin|標槍]]、[[good:throwing_axe|飛斧]]和[[good:desert_cloak|沙漠斗篷]]只發給士兵。武器順序在開關下方設定：庫存不足時，武器排在前面的先領，持有劃掉武器的士兵領不到。',
            '你的民族不製造的武器，例如繳獲的[[good:crossbow|弩]]，只有在你擁有時才會出現在武器順序中，並排在最後。',
          ],
        },
        {
          h: '畢業生',
        },
        {
          list: [
            '畢業生去本職業的空缺。他先選建好的工坊，再選在建的。其中優先選還沒有本職業工人的，其次是能做他所學產品的，最後是最近的。',
            '沒有空缺就在學校旁等待。助手不給[[job:collector|採集者]]、[[job:hunter|獵人]]、[[job:fisher|漁夫]]和士兵指派工作。',
          ],
        },
        {
          p: '採集者如何自己移動旗幟：[[article:work-flag|工作旗幟]]。',
        },
        {
          p: '「臣民」視窗顯示有多少居民缺少住所、工作、工具、鞋子、羊皮紙、伴侶、孩子或武器。在「選擇物品」清單裡選一件東西，就能看到誰用得上卻沒有（「缺少」），或誰隨身帶著（「持有」）。',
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
      name: '飲品與護符',
      lead: '藥水居民原地飲用，手上的事不停。喝蜂蜜酒時會像吃飯一樣在路上停下來。蜂蜜酒不恢復任何數值，只減緩體力和耐力的下降，所以居民仍然要吃飯和睡覺。護符不會耗損。',
      blocks: [
        {
          h: '飲品',
        },
        {
          table: {
            head: ['飲品', '口數', '每口效果', '何時飲用'],
            rows: [
              [
                '[[good:mead|蜂蜜酒]]',
                '{{draught.meadUses}}',
                '{{draught.meadReliefTime}}內體力和耐力下降速度減慢{{draught.meadReliefPct}}%',
                '體力或耐力降到{{draught.meadDrinkPct}}%，且上一口的效果已過',
              ],
              [
                '[[good:beer|啤酒]]',
                '{{draught.beerUses}}',
                '{{draught.beerHold}}內社交不下降',
                '社交降到{{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|小型]] / [[good:potion_food_big|大型營養藥水]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '體力+{{draught.foodPotionPct}}%',
                '體力降到{{need.drivePct}}%',
              ],
              [
                '[[good:potion_stamina_small|小型]] / [[good:potion_stamina_big|大型耐力藥水]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '耐力+{{draught.staminaPotionPct}}%',
                '耐力降到{{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: '營養藥水和耐力藥水已無人釀造：只能在地圖上找到，或通過貿易和貢品獲得。治療藥水：[[article:health|生命與治療]]。',
          },
        },
        {
          p: '[[good:beer|啤酒]]只有法蘭克人能釀，在[[building:work_brewery|釀酒坊]]或[[building:work_brewery_01|二級釀酒坊]]用[[good:wheat|小麥]]和[[good:water|水]]釀成。攜帶方式和蜂蜜酒一樣。喝一口不會提高社交，只是讓它在一段時間內不再下降。士兵不喝啤酒，因為他們的社交不會下降。',
        },
        {
          p: '撒拉遜人和埃及人沒有蜂蜜酒，而是使用[[good:spice|香料]]。他們的[[job:dryer|晾曬工]]在[[building:work_drying_house|晾曬房]]裡用[[good:honey|蜂蜜]]和[[good:herb|草藥]]製作。一份有{{spice.uses}}撮，每頓飯用一撮：[[article:food|飲食]]。任何民族得到香料都能攜帶。',
        },
        {
          h: '士兵的口糧',
        },
        {
          list: [
            '士兵可以在行囊裡攜帶食物。他像取蜂蜜酒一樣從倉庫領取：在他的面板裡下令，或在[[article:assistant|助手]]視窗開啟「食物」。體力降到{{need.drivePct}}%時，他會停下來就地吃掉一份：體力+{{draught.foodPct}}%，與[[article:food|在外用餐]]相同。',
            '士兵行囊裡的食物、蜂蜜酒和[[good:spice|香料]]就是他的[[good:provisions|乾糧]]：合起來只佔一個欄位，哪怕只有其中一樣，也顯示為乾糧。乾糧最多裝{{draught.provisionsMeals}}份食物、一瓶蜂蜜酒和一份香料。每名士兵最多帶一份乾糧，裝不下的佔用普通欄位。',
            '乾糧裡的每樣東西分別生效、分別消耗，和單獨攜帶時一樣。用完的東西，即使行囊已滿，士兵也會補上。裡面什麼都不剩時，乾糧才會消失。在士兵面板裡把游標移到乾糧上，可查看剩餘情況。按住 Alt 時卡片不會消失，可以把游標移到其中每樣東西上。',
            '如果{{draught.cakeWalk}}格以內有[[good:candy|蛋糕]]，飢餓的士兵會省下行囊裡的食物：他走過去吃蛋糕，把食物留給行軍。箭塔守軍和附近有敵人的士兵則吃行囊裡的。',
            '只有士兵攜帶食物和乾糧。士兵放下裝有多樣東西的乾糧或陣亡時，裡面的每樣東西分別留在地上。如果放下時裡面只有一樣東西，就送回倉庫。士兵轉行時把食物留在地上，蜂蜜酒和香料只要有空欄位就留在身上。已開封的仍是已開封的，快用完的則會遺失。',
          ],
        },
        {
          h: '護符',
        },
        {
          table: {
            head: ['護符', '效果', '觸發時機'],
            rows: [
              [
                '[[good:amulet_food|營養護符]]',
                '體力+{{amulet.needPct}}%',
                '每次體力降到{{need.drivePct}}%時',
              ],
              [
                '[[good:amulet_stamina|耐力護符]]',
                '耐力+{{amulet.needPct}}%',
                '每次耐力降到{{need.drivePct}}%時',
              ],
              ['[[good:amulet_wanderer|旅者護符]]', '體力和耐力不下降，工作、走路和赤腳時也一樣', '始終'],
              ['[[good:amulet_strength|力量護符]]', '造成傷害×{{amulet.strengthFactor}}', '每次攻擊'],
              [
                '[[good:amulet_crithit|精準護符]]',
                '{{amulet.critChancePct}}%機率傷害×{{amulet.critFactor}}',
                '每次攻擊',
              ],
              ['[[good:amulet_fire|火焰護符]]', '額外傷害，並可能使被擊中者著火', '每次攻擊'],
              ['[[good:amulet_frost|寒霜護符]]', '減慢被擊中者，繼續攻擊會將其凍結', '每次攻擊'],
              [
                '[[good:amulet_thunder|雷霆護符]]',
                '額外傷害，並有機率召來閃電，定住被擊中者{{thunder.holdSeconds}}秒',
                '每次攻擊',
              ],
              ['[[good:amulet_defense|防禦護符]]', '受到傷害×{{amulet.defenseFactor}}', '每次受擊'],
              [
                '[[good:amulet_speed|疾風護符]]',
                '每步快{{step.amuletSaved}}秒，步行懲罰僅計{{step.amuletPenaltyPct}}%',
                '每一步',
              ],
            ],
            foot: '鑄幣廠不製作火焰護符、寒霜護符和雷霆護符，也已不再製作營養護符和耐力護符：只能在地圖上找到，或通過貿易和貢品獲得。',
          },
        },
        {
          h: '同時佩戴',
        },
        {
          list: [
            '相同護符第二枚無效。',
            '不同護符同時生效：力量加精準，暴擊時×{{amulet.comboFactor}}。',
            '暴擊可能使目標暈眩{{amulet.stunSeconds}}秒，並打斷其正在做的事，包括攻擊。機率為{{amulet.stunBasePct}}%加上這一擊奪走的生命值百分比。對載具無效。',
            '有營養護符的居民從不去吃飯，有耐力護符的從不去睡覺。',
            '有旅者護符的居民不喝蜂蜜酒。',
          ],
        },
        {
          h: '沙漠斗篷',
        },
        {
          list: [
            '[[good:desert_cloak|沙漠斗篷]]和護符一樣佔背包一格。穿著它靜止{{cloak.seconds}}秒，不行走、不工作、不戰鬥，就會隱身：敵人看不見也不會攻擊他，野獸也一樣。',
            '站在相鄰六角格上的人能看見他，那人的整個陣營也隨之看見。那人離開後，斗篷再次隱藏他。',
            '細心的玩家仍能找到他：他站立之處的空氣會極輕微地晃動。士兵察覺不到，小地圖也不顯示。',
            '邁步、工作、出手和每次被擊中都會立刻暴露，{{cloak.seconds}}秒重新計算。進食和睡覺不受影響。',
            '己方和盟友始終看得見他，只是顏色變淡。',
            '隱身後的第一次打擊、射擊或投擲造成×{{cloak.ambushFactor}}傷害。弓必須在隱身時拉開。劍、矛、[[good:javelin|標槍]]或[[good:throwing_axe|飛斧]]在現身後{{cloak.ambushSeconds}}秒內出手仍算。在此期間，持近戰武器的戰士移動還快{{cloak.rushPct}}%。再次隱身後才有下一次。[[good:amulet_crithit|精準護符]]的暴擊不會再提高它。斗篷本身不會使人暈眩，但護符和飛斧仍可以。',
            '處於防守或進攻姿態的隱身者不會從遠處衝向敵人。持劍或矛時，他等敵人走到{{cloak.springs}}格以內；持弓時，等敵人進入射程。附近的自己人被打，他會立刻現身。',
            '只有撒拉遜[[job:sewer|裁縫]]能在[[building:work_tailor_02|三級裁縫鋪]]用{{cloak.wool}}份[[good:wool|羊毛]]製作。所需經驗與建造該裁縫鋪相同：本行工作{{cloak.works}}次。',
            '也可以在[[article:bazaar|市集]]購買。任何民族得到斗篷後都能穿。',
            '[[article:assistant|助手]]只派士兵去領，弓箭手優先。武器順序在開關下方設定。',
          ],
        },
        {
          h: '毒藥',
        },
        {
          p: '[[good:poison|毒藥]]和藥水、護符一樣佔一個背包欄位，可用於{{poison.uses}}次帶毒攻擊。只有埃及的[[job:druid|德魯伊]]能在[[building:work_druid_01|二級鍊金小屋]]或[[building:work_druid_02|三級鍊金小屋]]裡用[[good:water|水]]、[[good:mushroom|蘑菇]]、[[good:herb|草藥]]和[[good:crockery|陶器]]熬製。任何民族都可以攜帶得到的毒藥。',
        },
        {
          list: [
            '傷到人或動物的攻擊和箭矢會使其中毒：在{{poison.seconds}}秒內再次失去該次攻擊傷害的{{poison.pct}}%。中毒者可能因此死亡。',
            '後續每次攻擊都會疊加毒量，全部毒量重新在{{poison.seconds}}秒內生效。',
            '毒發作期間，[[good:potion_heal_big|治療藥水]]和[[good:balm_heal|治療藥膏]]對中毒者的治療減少{{poison.healingLostPct}}%。',
            '毒藥增加的傷害比[[good:amulet_strength|力量護符]]少，而且來得慢。敵人當場死亡時，剩下的毒會作廢。',
            '箭矢在射出時就耗掉毒藥，射空就浪費了。',
            '毒藥對建築、柵欄和載具無效。',
          ],
        },
        {
          h: '狂戰士藥劑',
        },
        {
          p: '[[good:potion_berserker|狂戰士藥劑]]和藥水、護符一樣佔一個背包欄位，共{{brew.uses}}口。只有維京人能在[[building:work_druid_01|二級鍊金小屋]]釀製。',
        },
        {
          list: [
            '只有近戰者會喝，弓箭手從不喝。英雄可以攜帶。',
            '自己的攻擊造成傷害或自己受到傷害的那一刻，他會原地自動喝一口。',
            '一口帶來{{brew.rageSeconds}}秒狂暴：攻擊快{{brew.attackPct}}%，行軍快{{brew.walkPct}}%，每次受擊傷害減少{{brew.takenPct}}%。',
            '狂暴結束後虛弱{{brew.spentSeconds}}秒：攻擊比平時慢{{brew.spentAttackPct}}%，行軍比平時慢{{brew.spentWalkPct}}%。虛弱時不喝。若換上弓或弩，狂暴立即結束。',
            '如果在狂暴的最後{{brew.renewSeconds}}秒內有攻擊命中（打出或挨到）且還剩一口，他會喝掉：狂暴延長完整的{{brew.rageSeconds}}秒，中間沒有虛弱。',
            '狂暴者身體泛紅光，虛弱者顯得暗淡。',
          ],
        },
        {
          h: '朦朧藥水',
        },
        {
          p: '[[good:potion_agility|朦朧藥水]]和藥水、護符一樣佔一個背包欄位。口數：{{agility.uses}}。各族的德魯伊都在[[building:work_druid_01|二級鍊金小屋]]裡釀造它，埃及的德魯伊還可以在[[building:work_druid_02|三級鍊金小屋]]裡釀造，用料和治療藥水相同。',
        },
        {
          list: [
            '攜帶者在箭即將射傷他時會自己原地喝下一口。他已經可能躲開這支箭，即使它足以致命。弓箭手和弩手從不飲用。英雄可以攜帶。',
            '喝下後 {{agility.seconds}} 秒內，每支將要射中他的箭，不論來自哪一側，都有 {{agility.dodgePct}}% 的機率插進他腳邊的地裡而傷不到他。短劍的盾牌單獨起作用，並且先判定。',
            '喝下後最初 {{agility.hasteSeconds}} 秒內，他行走最多快 {{agility.walkPct}}%。',
            '他只能躲開箭和弩箭。近戰的打擊、投擲的標槍和飛斧以及投石機的石頭照常命中。',
            '藥效結束後，下一支即將射傷他的箭會讓他再喝一口。',
          ],
        },
        {
          h: '希臘火',
        },
        {
          p: '[[good:greek_fire|希臘火]]和藥水、護符一樣佔一個背包欄位，可用於{{greekFire.uses}}次射擊。只有拜占庭人能在[[building:work_druid_01|二級鍊金小屋]]用[[good:mushroom|蘑菇]]、[[good:crockery|陶器]]和[[good:wood|木材]]製作。任何民族都可以攜帶得到的希臘火。',
        },
        {
          list: [
            '攜帶它的弓箭手或弩手射出火箭，對人的傷害提高{{greekFire.bodyPct}}%，對建築、柵欄和載具提高{{greekFire.structurePct}}%。',
            '它們還可能點燃射中的目標。',
            '如果目標在箭射出前已經死亡，這一箭不計。',
            '拜占庭人建造[[building:catapult_byzantine|拜占庭投石機]]代替普通投石機。它多花{{catapultByzantine.greekFire}}份希臘火，發射燃燒的石彈，行駛也更快。',
          ],
        },
        {
          h: '點燃',
        },
        {
          table: {
            head: [
              '點燃機率',
              '[[good:amulet_fire|火焰護符]]',
              '[[good:greek_fire|希臘火]]',
              '[[building:catapult_byzantine|拜占庭投石機]]',
            ],
            rows: [
              [
                '無甲、束腰外衣、皮甲、動物',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              ['鎖子甲和板甲', '{{fire.amuletMetal}}%', '{{fire.jarMetal}}%', '{{fire.stoneMetal}}%'],
              [
                '建築和載具',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['奪去的生命', '小火', '大火'],
            rows: [
              ['人和動物', '{{fire.smallSeconds}}秒內{{fire.small}}', '{{fire.bigSeconds}}秒內{{fire.big}}'],
              [
                '載具',
                '{{fire.vehicleSmallSeconds}}秒內{{fire.vehicleSmall}}',
                '{{fire.vehicleBigSeconds}}秒內{{fire.vehicleBig}}',
              ],
              [
                '建築',
                '{{fire.houseSmallSeconds}}秒內{{fire.houseSmall}}',
                '{{fire.houseBigSeconds}}秒內{{fire.houseBig}}',
              ],
            ],
          },
        },
        {
          list: [
            '攻擊越重，越容易點燃。奪去{{fire.doublesPct}}%生命的攻擊，機率翻倍。',
            '攻擊奪去的生命越多，人和動物越容易燃起大火；建築和載具則是受損越重越容易。',
            '同一時間只有一處火在燒。木柵欄與柵門不會著火。',
          ],
        },
        {
          h: '誰能佩戴',
        },
        {
          table: {
            head: ['對象', '可攜帶'],
            rows: [
              ['成年男性', '飲品和護符共{{amulet.slots}}個欄位，任何職業都一樣。'],
              ['士兵', '這些欄位還可以放食物和[[good:provisions|乾糧]]。'],
              ['婦女、兒童', '無。'],
            ],
            foot: '英雄能帶什麼：[[article:heroes|英雄]]。',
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
