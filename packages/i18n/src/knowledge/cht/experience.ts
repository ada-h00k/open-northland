import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: '經驗',
  items: [
    {
      id: 'exp-work',
      name: '工作經驗',
      lead: '經驗按職業計算：鐵匠打劍的經驗也算在鎖子甲上。採集例外，每種材料分開算：木材100%不會加快毛石。',
      blocks: [
        {
          h: '經驗的作用',
        },
        {
          figure: {
            id: 'exp-curve',
            caption: '最初幾份提升最多，之後越來越少，直到100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: '表中按一般工作計算，例如收割一塊田。第一份工作教的是最後一份的{{exp.firstWorkTimes}}倍。其他勞動相當於多少份一般工作，見下面的表。每個百分點都有用：做完一份後剩下的零頭算進下一份。',
        },
        {
          h: '滿經驗帶來什麼',
        },
        {
          table: {
            head: ['職業', '到100%時'],
            rows: [
              ['[[job:collector|採集者]]、[[job:builder|建築工人]]', '工作速度加倍'],
              ['[[good:mushroom|蘑菇]]', '每次採摘都多得一個蘑菇'],
              ['[[job:fisher|漁夫]]', '捕魚速度加倍，每{{exp.secondFishIn}}次捕獲多得一條魚'],
              ['[[job:farmer|農夫]]、[[job:herb_mush_guy|草藥師]]', '每塊田都收雙份'],
              ['工坊、屠宰', '每批多出{{exp.masteryBonusUnits}}份'],
              ['[[job:hunter|獵人]]', '每頭獵物多得{{wild.skillCadaver}}%'],
              ['[[job:carrier|搬運工]]', '每趟都一次搬{{haul.pair}}份'],
              [
                '[[job:trader|商人]]',
                '在車和自己的建築之間一次搬{{haul.pair}}份，在市集每次交談成交{{haul.pair}}筆',
              ],
              ['[[job:scout|偵察兵]]', '能看{{vision.scoutFull}}格，而不是{{vision.scout}}格'],
              [
                '[[job:priest|祭司]]',
                '為周圍{{blessing.radiusFull}}格賜福，而不是{{blessing.radius}}格，每秒給{{blessing.healthFull}}點生命值，而不是{{blessing.health}}點',
              ],
            ],
            foot: '一半的經驗帶來其中的一半，例如每兩塊田有一塊收雙份。經驗與工具的配合見[[article:tools|工具]]。建造見[[article:construction|建造、升級與修理]]。',
          },
        },
        {
          p: '第二個[[good:mushroom|蘑菇]]掉在地上，第二條魚留在岸邊。[[job:collector|採集者]]和漁夫先送走第一份，再回來取第二份，除非別人已經撿走。魚群只少一條魚。',
        },
        {
          p: '選中自己的居民時會看到職業星標。他在本職業最好的技能達到{{star.step}}%時出現，每{{star.step}}%變大一級，到{{star.full}}%為止。',
        },
        {
          p: '[[tribe:2|法蘭克人]]在作坊裡學得快{{nation.frank.workshopLessonPct}}%。別人做到100%的工作量，他們能到{{nation.frank.workshopMaxPct}}%，加成為每週期+{{nation.frank.workshopMaxBonusUnits}}件。解鎖新職業的經驗和別人漲得一樣快。',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: '需要多少工作量',
        },
        {
          table: {
            head: ['工作', '按什麼計', '到一半（{{exp.quotedPct}}%）', '到100%'],
            rows: [
              ['木材', '工作分鐘', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                '黏土、毛石、鐵礦、金礦',
                '工作分鐘',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['捕魚', '工作分鐘', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                '工坊',
                '用一份原料做的產品',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              ['偵察、商人的路線', '行走分鐘', '{{exp.walk.minutesQuoted}}', '{{exp.walk.minutesFull}}'],
              [
                '草藥、小麥、狩獵',
                '收割一塊田、從屍體上取一份',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['蘑菇', '一個蘑菇', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              ['建造、修理', '敲一錘', '{{exp.build.repeatsQuoted}}', '{{exp.build.repeatsFull}}'],
              ['搬運', '運送一次', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: '一分鐘工作指敲擊或拋竿的時間，每份送回家的貨物再加{{exp.carrySeconds}}秒。在居民面板的「經驗」頁裡，每項技能有自己的一行：顯示百分比，提示中寫明它帶來什麼。',
          },
        },
        {
          p: '在工坊裡，每件產品教的相當於一份一般工作，第一份以外的每份原料再加{{exp.furtherInputPct}}%。[[good:water|水]]和[[good:honey|蜂蜜]]各只加{{exp.selfFilledPct}}%。所以用三份原料做的[[good:sword_long|長劍]]教的是用一份原料做的[[good:flour|麵粉]]的兩倍。[[job:baker|麵包師]]學得慢些：每件產品只算{{exp.bakerPct}}%，[[job:brewer|釀酒師]]算{{exp.brewerPct}}%。[[job:breeder|畜牧師]]也學得慢些，按{{exp.breederPct}}%計：屠宰一頭牲畜相當於用一份原料做的產品，養出一頭則按所耗原料計算。載具每敲一鎚都教一點。',
        },
        {
          p: '採集木材、黏土、毛石和礦石以及捕魚時，經驗按工作時間計算。技能和更好的工具讓每份更快做完，所以每份學到的少一些，但每分鐘學到的一樣多。[[job:builder|建築工人]]每敲一錘都學到東西，一段道路或柵欄教給他的，與在建築上做同樣久的活一樣多。',
        },
        {
          p: '新職業由另一職業的經驗解鎖，採集則由某種材料的經驗解鎖：農業解鎖[[job:miller|磨坊工]]，採集 - 木材解鎖[[job:joiner|木匠]]。對解鎖條件來說，每份都算一樣，不管它的工作花多久。條件見[[article:trades|職業與學校]]。換職業不丟經驗。',
        },
        {
          h: '羊皮紙',
        },
        {
          list: [
            '包裡有[[good:parchment|羊皮紙]]時，攜帶者本職業的每項工作和每場戰鬥按×{{parchment.factor}}計算。金幣操練和[[building:school|學校]]不受影響。造載具時只提高效率，解鎖條件照常計算。',
            '它按教會的多少消耗，而不是按時間：所加的經驗相當於{{parchment.works}}份一般工作，通常夠用半小時到一個多小時的工作。在戰鬥中它約增加{{parchment.fight}}點。對於工作已無法再增加經驗的人，羊皮紙相當於一件比木製工具更弱的工具，並與手中的工具疊加：作坊每輪多得{{parchment.pieces}}份，{{parchment.fieldPct}}%的[[good:wheat|小麥]]田再多得一份，敲擊、拋竿和建造加快徒手速度的{{parchment.pacePct}}%。此時它的消耗與學習時相同。工具不起作用的地方，如採蘑菇或搬運，羊皮紙也不起作用，也不會消耗。同一個包裡的第二張羊皮紙要等第一張用完。',
            '[[job:sewer|裁縫]]在[[building:work_tailor_00|一級裁縫鋪]]即可用{{parchment.leather}}份[[good:leather|皮革]]製作，無需經驗，與[[good:shoes|鞋子]]相同。每個民族都能製作。助手的羊皮紙開關把它發給平民、士兵和工人，但從不發給[[job:scout|偵察兵]]。開關下的經驗上限預設為{{assistant.experienceLimit}}%，即凡是它仍有用處的人都會領取；調低後，經驗已達上限的工人和士兵不再領取。',
          ],
        },
        {
          h: '其他職業如何累積經驗',
        },
        {
          list: [
            '[[job:carrier|搬運工]]每次運送都累積經驗，運送{{exp.carrierTrader}}次解鎖[[job:trader|商人]]。',
            '偵察兵靠行走和豎立路標累積經驗，每行走一分鐘最多算一個路標。商人靠走自己的路線累積經驗，不論在那裡買賣什麼；在市集則靠每一筆成交。',
            '[[job:priest|祭司]]靠賜福、把油送進自己的神廟和獻祭累積經驗。經驗豐富的祭司每次獻祭得到更多恩典，在[[building:work_pyramid|賽特金字塔]]裡用同樣的油能得到更多[[good:wrath_of_set|賽特之怒]]。',
            '[[job:woman|婦女]]和兒童不累積經驗。',
            '種植、澆水、[[building:school|學校]]和[[building:barracks|兵營]]的訓練都不給經驗。用金幣操練會給戰鬥經驗：[[article:exp-combat|戰鬥經驗]]。拜占庭人學校的大師課程能讓職業學得更快：[[article:trades|職業與學校]]。',
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: '戰鬥經驗',
      lead: '每個人只有一份戰鬥經驗，從 0 到 {{combat.fightCapPoints}} 點，所有武器通用。',
      blocks: [
        {
          h: '經驗的作用',
        },
        {
          p: '達到 {{combat.fightCapPoints}} 點時，近戰攻擊的傷害提高 {{combat.fightDealtPct}}%，而擊中這名戰士的每次攻擊和每支箭傷害降低 {{combat.fightTakenPct}}%。兩者都隨每一點均勻增長。',
        },
        {
          table: {
            head: ['點數', '近戰造成', '{{combat.sampleBlow}} 的一擊變為', '受到'],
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
            foot: '超過 {{combat.fightCapPoints}} 點後不再增長。',
          },
        },
        {
          p: '造成傷害的加成適用於對人、動物和建築的近戰攻擊。對[[article:walls|木柵欄]]和[[article:vehicles|載具]]無效，對箭矢和[[article:catapult|投石機]]也無效。弓手的經驗帶來準頭和更少的受到傷害，而不是更強的箭。',
        },
        {
          h: '搭配護符',
        },
        {
          p: '[[good:amulet_strength|力量護符]]的加成與經驗加成相加：經驗滿時近戰攻擊為 ×{{combat.fightStrengthFactor}}。[[good:amulet_defense|防禦護符]]與經驗相乘：經驗滿時戰士受到 ×{{combat.fightDefenseFactor}} 的傷害。護符：[[article:draughts|飲品與護符]]。',
        },
        {
          p: '沒有經驗的弓手有 {{aim.basePct}}% 的射擊命中，{{aim.noSpreadPoints}} 點起每一箭都落在目標上。[[article:catapult|投石機]]單獨累計自己的命中。詳情：[[article:aim|命中與射擊]]。',
        },
        {
          h: '怎樣獲得',
        },
        {
          list: [
            '戰鬥：造成傷害的近戰攻擊按揮擊的時長每秒得 {{combat.fightMeleePerSecond}} 點，射擊按拉弓的時長每秒得 {{combat.fightShotPerSecond}} 點。慢武器和快武器漲得一樣快，弓每秒得點較少。維京人的短劍和埃及人的矛出手更快，但每次攻擊仍按完整的揮擊計點，所以漲得更快。',
            '打在建築、[[article:walls|柵欄]]和[[article:vehicles|載具]]上的攻擊和射擊只得其中的 {{combat.fightStructurePct}}%。',
            '動物最多只能讓人練到{{exp.animalFightPoints}}點：對牠們的攻擊和射擊，以及牠們造成的傷。再往上只有與人交戰才算數。',
            '受到攻擊：被任何對手打傷的人，無論對手是人、野獸、塔樓還是投石機，都按對手一擊的時間每秒得 {{combat.fightTakenPerSecond}} 點。',
            '金幣操練：士兵，無論有沒有武器，花一枚[[good:coin|金幣]]在你的[[building:barracks|兵營]]裡操練 {{coinDrill.termSeconds}} 秒，練完得 {{coinDrill.points}} 點。選中士兵後右鍵點擊自己的兵營。',
          ],
        },
        {
          p: '點數越多，戰鬥中漲得越慢：到 {{combat.fightGainSamplePoints}} 點時，出手和挨打的每一擊、每一箭只給原來 {{combat.fightGainSamplePct}}% 的點數，快滿時只給 {{combat.fightGainAtFullPct}}%。金幣操練始終給足 {{coinDrill.points}} 點。',
        },
        {
          p: '包裡有[[good:parchment|羊皮紙]]時，戰鬥所得點數為×{{parchment.factor}}，直到羊皮紙用完：它約增加{{parchment.fight}}點。金幣操練不受影響。',
        },
        {
          p: '[[tribe:1|維京人]]在戰鬥中獲得 ×{{nation.viking.fightXpFactor}} 的點數。',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '[[tribe:3|拜占庭人]]在戰鬥中只獲得 ×{{nation.byzantine.fightXpFactor}} 的點數，但在兵營裡可以一直操練到 {{nation.byzantine.drillLimit}} 點。',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: '拜占庭士兵每枚金幣操練得 {{nation.byzantine.coinPoints}} 點。',
          when: 'nation.byzantine.coinPoints',
        },
        {
          p: '拳頭和任何武器都一樣，[[job:hunter|獵人]]的射擊也算。更換武器或職業後經驗保留。達到 {{coinDrill.limit}} 點及以上的人不再操練，其餘的要在戰鬥中獲得。戰鬥或新命令打斷操練時，金幣退回，不得點數。兵營有幾枚空閒金幣就去幾名士兵，離得最近的先去；其餘的留在原地。',
        },
        {
          p: '在居民面板中這是「戰鬥」一行：顯示計數佔滿值的百分比，提示中列出加成：用近戰武器或徒手時造成更多傷害，用弓時的命中率，以及受到的傷害減少多少。戰鬥不會提高英雄的經驗，除非任務開啟。',
        },
        {
          p: '更好的武器靠製造解鎖，不靠戰鬥。要求寫在武器卡片上，例如[[good:sword_long|長劍]]。誰拿什麼武器：[[article:equip|士兵裝備]]。',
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
      name: '職業與學校',
      lead: '發現的職業歸整個聚落，就算發現它的居民死了也不會失去。',
      blocks: [
        {
          p: '大廳選項「職業發展：一開始全部解鎖」取消平民職業和產品的條件。地圖禁令不受影響。無論哪種設定，平民只能透過[[building:barracks|兵營]]成為士兵；士兵或曾經當過士兵的村民可以不受條件限制地選擇任何士兵職業。',
        },
        {
          h: '解鎖職業',
        },
        {
          data: 'jobs',
        },
        {
          p: '條件列出兩項技能時按總和計算。[[job:builder|建築工人]]、採集者、[[job:farmer|農夫]]、[[job:hunter|獵人]]、[[job:fisher|漁夫]]、[[job:carrier|搬運工]]和[[job:scout|偵察兵]]一開始就可用。',
        },
        {
          p: '產品也是這樣發現的，例如[[good:furniture|傢俱]]需要木工：{{exp.furnitureNeed}} 次。',
        },
        {
          p: '滿足條件的居民可以馬上擔任這個職業。其他人要去[[building:school|學校]]上課，或透過工作達到同樣的條件。',
        },
        {
          h: '學校與兵營',
        },
        {
          table: {
            head: ['項目', '學校', '兵營'],
            rows: [
              ['名額', '{{school.seats}}', '{{barracks.seats}}'],
              ['教授', '平民職業或產品', '士兵職業'],
              ['時長', '見下表', '{{barracks.drillSeconds}}秒'],
              ['對象', '成年男性', '成年男性'],
              ['結業後', '獲得新職業，在學校旁等待指派', '成為徒手士兵，原職業保留為已知'],
            ],
            foot: '名額滿了，後來的學員就在門口等。',
          },
        },
        {
          list: [
            '學員去吃飯或睡覺不會丟進度。把他從課程中撤下，進度就清零。',
            '派往在建學校的學員會運材料，然後等到學校建好。',
            '結業的課程永久有效，換職業也不丟。',
            '課程也會教沿途的內容，只要聚落已經發現：之前的職業，以及同一職業中所需工作量不更多的貨物。學完[[good:armor_plate|板甲]]的鐵匠也會做[[good:sword_long|長劍]]，反過來不行。貨物所需的工作量越多，課程越長。學校本身不會帶來任何發現，也不給經驗。',
          ],
        },
        {
          h: '拜占庭人的學校',
        },
        {
          p: '上過大師課程的人，此後學習自己的職業×{{practice.factor}}。只有拜占庭人的學校開設這門課。選中工人，右鍵點擊學校，選擇「大師課程」。課程免費。',
        },
        {
          list: [
            '課程約 {{practice.courseSeconds}} 秒，每個職業只上一次。工作崗位會等著他。',
            '只有經驗增長更快。發現仍按做出的每一件計算，和沒上課時一樣。包裡有[[good:parchment|羊皮紙]]時，學習×{{practice.withParchment}}。',
            '做過的每項職業技能都已達到 100% 的工人，上課沒有收穫。士兵沒有這門課。',
            '助手的「學校的大師課程」開關只派在建築裡製造貨物（作坊、農場或草藥屋）且職業經驗低於 {{practice.belowPct}}% 的人去上課。先派已閒置 {{practice.idleSeconds}} 秒的，工作中的每次最多派 {{practice.atOnce}} 人。學校留 {{practice.seatsKeptFree}} 個名額給你的命令。採集者、搬運工和其他人可以由你自己派去。',
            '開關打開時，剛在學校學會這些職業之一的人會直接留下來上大師課程，除非有你的命令在等他。',
          ],
        },
        {
          h: '課程時長',
        },
        {
          p: '課程同時教授一門職業及其一種產品。時長包含這兩部分，即使學員已掌握該職業。',
        },
        {
          table: {
            head: ['課程', '時長'],
            rows: [
              ['職業加一種基礎產品', '{{course.tradeSeconds}}秒'],
              ['[[job:collector|採集者]]加[[good:iron|鐵礦]]或[[good:gold|金礦]]', '{{course.oreSeconds}}秒'],
              [
                '[[good:armor_leather|皮甲]]、[[good:spear_iron|鐵矛]]、[[good:sword_long|長劍]]、[[good:javelin|標槍]]、[[good:throwing_axe|飛斧]]',
                '{{course.shortSeconds}}秒',
              ],
              ['職業加大多數其他產品', '{{course.commonSeconds}}秒'],
              [
                '[[good:potion_heal_big|治療藥水]]、[[good:crockery|陶器]]、[[good:armor_chain|鎖甲]]、[[good:armor_plate|板甲]]',
                '{{course.healSeconds}}秒',
              ],
              ['[[good:handcart|手推車]]、[[good:crossbow|弩]]、護身符', '{{course.handcartSeconds}}秒'],
              ['[[good:oxcart|牛車]]、[[good:caravan|駱駝商隊]]', '{{course.oxcartSeconds}}秒'],
              [
                '[[good:ship_small|船]]、[[good:ship_big|大船]]、[[good:catapult|投石機]]',
                '{{course.shipSeconds}}秒',
              ],
            ],
            num: [1],
          },
        },
        {
          h: '職業與工作地點',
        },
        {
          p: '「更換職業」後居民會失去工作地點，也不會自動得到新的。例外是畢業生，前提是在[[article:assistant|助手]]裡打開了他們的開關。',
        },
        {
          table: {
            head: ['職業', '建築', '沒有建築時'],
            rows: [
              ['[[job:builder|建築工人]]', '不需要', '自己去工地。'],
              ['[[job:scout|偵察兵]]', '不需要', '聽命令行動。'],
              ['[[job:trader|商人]]', '不需要', '跑自己的[[article:trade|路線]]。'],
              ['[[job:civilian|平民]]', '不需要', '不工作，等待指派。'],
              [
                '[[job:collector|採集者]]、[[job:hunter|獵人]]、[[job:fisher|漁夫]]',
                '可選',
                '圍繞[[article:work-flag|工作旗幟]]工作，轉職時旗幟插在腳下。',
              ],
              ['[[job:farmer|農夫]]、[[job:herb_mush_guy|草藥師]]', '必需', '不耕種。'],
              ['[[job:carrier|搬運工]]', '必需', '什麼也不運。'],
              ['其他平民職業', '必需', '閒著。'],
            ],
          },
        },
        {
          list: [
            '右鍵點擊建築（「在此工作」）會立即換職業並指派工作地點。',
            '建築雇用其現有職業的居民會保留職業並佔用該職位，採集者也一樣。',
            '但採集者、獵人或漁夫若符合該建築手藝職業的條件，就改當這門手藝的工匠。',
            '不滿足該建築職業條件的居民，會佔用那裡空著的搬運工職位，如果有的話。',
            '士兵只接受本職業的職位。',
            '「移除工作地點」和拆除建築都不會讓他失去職業。',
            '婦女、兒童和英雄永遠不會獲得職業。',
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
