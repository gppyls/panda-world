import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
mkdirSync('work',{recursive:true});
const chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true});
const page=await browser.newPage({viewport:{width:1280,height:840},deviceScaleFactor:1});
async function pickMapCity(page, id) {
  const point = await page.evaluate(async city => {
    const { position } = await import('/src/campaign-view.ts');
    return position(city);
  }, id);
  await page.mouse.click(point.x, point.y);
}
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
await page.addInitScript(() => {
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.fillText;
  const transform = proto.setTransform;
  proto.setTransform = function (...args) {
    window.campaignLabels = {};
    return transform.apply(this, args);
  };
  window.campaignLabels = {};
  proto.fillText = function (label, x, y, ...args) {
    window.campaignLabels[`${x},${y}`] = label;
    return original.call(this, label, x, y, ...args);
  };
});
await page.goto('http://127.0.0.1:5173');
await page.screenshot({path:'work/game-home.png'});
await page.mouse.click(300, 303); // 新野教学
const cityPanel = () => page.evaluate(() => {
  const labels = window.campaignLabels;
  return ['156,172', '223,352', '369,352', '515,352', '634,252'].map(key => labels[key]);
});
const mapLabels = () => page.evaluate(() => Object.fromEntries(
  Object.entries(window.campaignLabels).filter(([key]) => {
    const [x, y] = key.split(',').map(Number);
    return x >= 16 && x <= 1264 && y >= 104 && y <= 746;
  })
));
assert.equal((await cityPanel())[0], undefined); // HUD contains no persistent details panel.
const initialLabels = await mapLabels();
for (const city of ['襄平', '成都', '洛阳', '新野', '交趾', '秣陵', '常山', '南阳', '合淝']) {
  assert.ok(Object.values(initialLabels).includes(city), city);
}
assert.ok(Object.keys(initialLabels).some(point => Number(point.split(',')[0]) > 1000));
assert.ok(!Object.values(await page.evaluate(() => window.campaignLabels)).some(label => /^(系统设置|选择剧本)$/.test(label)));
await page.screenshot({path:'work/campaign-map.png'});
await page.mouse.click(334, 781);
assert.deepEqual(await cityPanel(), ['新野', '600', '960', '720', '关羽']);
await page.screenshot({path:'work/city-popup.png'});
await page.mouse.click(693, 567);
assert.deepEqual(await cityPanel(), ['博望坡', '240', '400', '240', '曹仁']);
await page.mouse.click(693, 567);
assert.deepEqual(await cityPanel(), ['宛城', '780', '1200', '480', '夏侯渊']);
assert.match(await page.evaluate(() => window.campaignLabels['156,596']), /南阳郡治/);
await page.mouse.click(1080, 144);
assert.equal((await cityPanel())[0], undefined);
const chengdu = Object.entries(initialLabels).find(([, value]) => value === '成都')[0].split(',').map(Number);
await page.mouse.click(chengdu[0], chengdu[1] - 5);
assert.equal((await cityPanel())[0], '成都');
await page.mouse.click(1190, 650); // outside closes without selecting whatever is under it
assert.equal((await cityPanel())[0], undefined);
await page.mouse.move(430, 400);
await page.mouse.down();
await page.mouse.move(630, 485, {steps: 5});
await page.mouse.up();
assert.equal((await cityPanel())[0], undefined);
await page.mouse.click(1124, 65); // 首页
await page.mouse.click(300, 484); // 独立战斗
await page.screenshot({path:'work/battle-initial.png'});
const state=()=>page.evaluate(()=>window.pandaSnapshot);
const tap=(x,y)=>page.mouse.click(x,y);
const confirm=()=>tap(870,468);
// Move Guan Yu from (1,2) to (2,2); cancel leaves state unchanged.
await tap(220,308);
assert.match(await page.evaluate(() => [window.campaignLabels['988,376'], window.campaignLabels['988,404']].join('')), /移动 1 格，消耗 1 点/);
await page.screenshot({path:'work/movement-preview.png'});
await tap(1041,474);
assert.equal((await state()).units[0].x,1);
await tap(220,308);await tap(1178,474);
assert.equal((await state()).units[0].x,2);
assert.equal((await state()).units[0].moved,true);
const before=await state();
await tap(1036, 804); // 返回首页
await tap(300,484);
assert.deepEqual(await state(),before);
await page.reload();
await tap(300,484);
assert.deepEqual(await state(),before);
// Reject overwriting progress until restart is confirmed.
await tap(1190,55);await tap(710,468);assert.deepEqual(await state(),before);
// Complete the phase and observe AI finish without hanging.
await tap(1050,580);await confirm();
await page.waitForFunction(()=>window.pandaSnapshot.side==='blue'&&window.pandaSnapshot.round===2,{timeout:15000});
assert.equal((await state()).round,2);
// Corrupt primary save: previous valid snapshot must recover.
await page.addInitScript(()=>localStorage.setItem('panda-world.battle.v1','broken-json'));
await page.reload();assert.equal((await state()).version,1);
// Use a valid close-combat fixture to exercise attack confirmation and counter UI.
const fixture=await state();await page.addInitScript((s)=>{s.side='blue';s.round=1;s.winner=null;for(const u of s.units){u.acted=false;u.moved=false;u.counterUsed=false;}s.units[0].x=3;s.units[0].y=3;s.units[3].x=4;s.units[3].y=3;localStorage.setItem('panda-world.battle.v1',JSON.stringify(s));},fixture);
await page.reload();await tap(300,484);await tap(1110,318);await tap(374,385);
assert.match(await page.evaluate(() => window.campaignLabels['332,386']), /将反击/);
await page.screenshot({path:'work/attack-preview.png'});await confirm();
assert.match(await page.evaluate(() => window.campaignLabels['297.5,366']), /反击 −/);
let s=await state();assert.equal(s.units[0].acted,true);assert.ok(s.units[0].troops<240);assert.ok(s.units[3].troops<240);
await page.screenshot({path:'work/battle-after-attack.png'});
// Mobile landscape touch and high DPI layout.
const mobile=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true});
mobile.on('pageerror',e=>errors.push(String(e)));await mobile.goto('http://127.0.0.1:5173');
const scale=390/840,wide=844/1280;
await mobile.touchscreen.tap(300*wide,303*scale);
await mobile.screenshot({path:'work/campaign-mobile.png'});
await mobile.touchscreen.tap(1124*wide,65*scale);
await mobile.touchscreen.tap(300*wide,484*scale);
await mobile.touchscreen.tap(220*wide,308*scale);
await mobile.touchscreen.tap(1178*wide,474*scale);
assert.equal(await mobile.evaluate(()=>window.pandaSnapshot.units[0].x),2);
await mobile.screenshot({path:'work/mobile-landscape.png'});
await mobile.touchscreen.tap(1183*wide,804*scale); // 返回首页
await mobile.touchscreen.tap(300*wide,572*scale); // 系统设置
await mobile.touchscreen.tap(1064*wide,397*scale); // 敌军快速行动
assert.equal(await mobile.evaluate(() => localStorage.getItem('panda-world.enemy-fast')), 'on');
await mobile.screenshot({path:'work/battle-settings.png'});
await mobile.touchscreen.tap(1135*wide,73*scale); // 返回首页
await mobile.touchscreen.tap(300*wide,484*scale); // 继续独立战斗
assert.equal(await mobile.evaluate(() => window.pandaSnapshot.units[0].x),2);
await mobile.touchscreen.tap(570*wide,68*scale);
assert.equal(await mobile.evaluate(() => localStorage.getItem('panda-world.sound')), 'off');
await mobile.reload();
await mobile.touchscreen.tap(300*wide,484*scale);
await mobile.touchscreen.tap(570*wide,68*scale);
assert.equal(await mobile.evaluate(() => localStorage.getItem('panda-world.sound')), 'on');
// Finish a close fight with touch. Use a saved fixture to keep the smoke check short.
await mobile.addInitScript(seed => {
  Object.assign(seed.units[0], { x: 3, y: 3 });
  Object.assign(seed.units[3], { x: 4, y: 3, troops: 1 });
  seed.units[4].troops = 0;
  seed.units[5].troops = 0;
  localStorage.setItem('panda-world.battle.v1', JSON.stringify(seed));
}, before);
await mobile.reload();
await mobile.touchscreen.tap(300*wide,484*scale);
await mobile.touchscreen.tap(1110*wide,318*scale);
await mobile.touchscreen.tap(374*wide,385*scale);
await mobile.touchscreen.tap(870*wide,468*scale);
assert.equal(await mobile.evaluate(() => window.pandaSnapshot.winner), 'blue');
const tacticsPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
tacticsPage.on('pageerror', e => errors.push(String(e)));
await tacticsPage.addInitScript(seed => {
  Object.assign(seed.units[0], { x: 1, y: 2, moved: false, acted: false });
  Object.assign(seed.units[3], { x: 3, y: 2 });
  seed.tiles[2][1] = 'forest';
  localStorage.setItem('panda-world.battle.v1', JSON.stringify(seed));
}, before);
await tacticsPage.goto('http://127.0.0.1:5173');
await tacticsPage.mouse.click(300, 484);
const colors = () => tacticsPage.evaluate(() => {
  const context = document.querySelector('canvas').getContext('2d');
  return [[229,320], [455,317]].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data]);
});
const beforeRange = await colors();
await tacticsPage.mouse.click(1047, 459); // 伏击
const selectedRange = await colors();
assert.notDeepEqual(selectedRange[0], beforeRange[0]);
assert.deepEqual(selectedRange[1], beforeRange[1]);
await tacticsPage.mouse.click(297, 308);
await tacticsPage.screenshot({path:'work/battle-ambush.png'});
await tacticsPage.mouse.click(870, 468);
const ambush = await tacticsPage.evaluate(() => window.pandaSnapshot);
assert.equal(ambush.units[0].points, 1);
assert.ok(ambush.units[3].troops < 240);
assert.match(ambush.log.at(-1), /林中伏击增强/);

const meleePage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
meleePage.on('pageerror', e => errors.push(String(e)));
await meleePage.addInitScript(seed => {
  Object.assign(seed.units[0], { classId: 'infantry', x: 3, y: 3, acted: false });
  Object.assign(seed.units[2], { x: 5, y: 3, acted: false });
  Object.assign(seed.units[3], { x: 4, y: 4 });
  localStorage.setItem('panda-world.battle.v1', JSON.stringify(seed));
}, before);
await meleePage.goto('http://127.0.0.1:5173');
await meleePage.mouse.click(300, 484);
const diagonalCell = () => meleePage.evaluate(() =>
  [...document.querySelector('canvas').getContext('2d').getImageData(344, 431, 1, 1).data]);
const unmarked = await diagonalCell();
await meleePage.mouse.click(1110, 318); // 步兵普攻
assert.deepEqual(await diagonalCell(), unmarked);
await meleePage.mouse.click(451, 385); // 赵云
await meleePage.mouse.click(1110, 318);
assert.notDeepEqual(await diagonalCell(), unmarked);
await meleePage.mouse.click(374, 462); // 斜一格的曹仁
await meleePage.mouse.click(870, 468);
const diagonalAttack = await meleePage.evaluate(() => window.pandaSnapshot);
assert.equal(diagonalAttack.units[2].acted, true);
assert.ok(diagonalAttack.units[3].troops < before.units[3].troops);
// The campaign uses its own save and changes the live map only after settlement.
const campaignContext = await browser.newContext({ viewport: { width: 1280, height: 840 } });
const campaignPage = await campaignContext.newPage();
campaignPage.on('pageerror', e => errors.push(String(e)));
await campaignPage.goto('http://127.0.0.1:5173');
const campaignTap = (x, y) => campaignPage.mouse.click(x, y);
const reloadCampaignMap = async () => { await campaignPage.reload(); await campaignTap(300, 303); };
await campaignTap(300, 303);
const campaign = () => campaignPage.evaluate(() => window.pandaCampaignSnapshot);
async function endCampaignMonth({ inspectDefense = false } = {}) {
  const before = await campaign();
  if (inspectDefense) {
    await campaignTap(582, 56);
    await campaignPage.screenshot({ path: 'work/month-preview.png' });
    await campaignTap(1135, 75);
  }
  await campaignTap(771, 74);
  if ((await campaign()).active?.battle.attacker === 'red') {
    if ((await campaign()).active.defense === 'pending') {
      const pending = await campaign();
      await campaignPage.screenshot({ path: 'work/pending-defense-deployment.png' });
      await campaignTap(1135, 72);
      await reloadCampaignMap();
      await campaignTap(1054, 783);
      assert.deepEqual(await campaign(), pending);
      await campaignTap(1019, 640);
      assert.equal((await campaign()).active.defense, 'deployed');
    }
    await campaignPage.waitForFunction(() => window.pandaCampaignSnapshot.active?.battle.side === 'blue');
    const pending = await campaign();
    const target = pending.active.to;
    assert.equal(pending.month, before.month);
    assert.equal(pending.cities[target].gold, before.cities[target].gold);
    if (inspectDefense) await campaignPage.screenshot({ path: 'work/city-defense.png' });
    await campaignTap(1036, 804);
    await reloadCampaignMap();
    assert.deepEqual(await campaign(), pending);
    await campaignPage.evaluate(() => {
      const saved = window.pandaCampaignSnapshot;
      saved.active.battle.round = 20;
      localStorage.setItem('panda-world.campaign.v1', JSON.stringify(saved));
    });
    await reloadCampaignMap();
    await campaignTap(1054, 783);
    await campaignTap(1050, 580);
    await campaignTap(870, 468);
    assert.equal((await campaign()).report.attacker, 'red');
    assert.equal((await campaign()).report.outcome, 'victory');
    if (inspectDefense) await campaignPage.screenshot({ path: 'work/defense-report.png' });
    await campaignTap(1033, 660);
  }
  assert.equal((await campaign()).month, before.month + 1);
  assert.equal((await campaign()).lastMonth.month, before.month);
  await campaignTap(1085, 162); // Close the report for the month that already ended.
}

const preDeparture = await campaign();
await campaignTap(334, 781);
await campaignTap(450, 498);
await pickMapCity(campaignPage, 'bowang');
await campaignTap(310, 257);
await reloadCampaignMap();
assert.deepEqual(await campaign(), preDeparture);
await campaignTap(334, 781);
await campaignTap(450, 498);
await pickMapCity(campaignPage, 'bowang');
await campaignTap(310, 257);
await campaignPage.screenshot({path:'work/expedition.png'});
await campaignTap(1019, 641);
assert.equal((await campaign()).cities.xinye.food, 930);
assert.deepEqual((await campaign()).active.battle.units.map(unit => unit.id), ['b1','r1']);
await campaignTap(220, 308);
const midBattle = await campaign();
await reloadCampaignMap();
await campaignTap(1054, 783);
assert.deepEqual(await campaign(), midBattle);

// Finish via the real end-phase UI with a wounded attacker on the objective.
await campaignTap(1036, 804);
await campaignPage.evaluate(() => {
  const saved = window.pandaCampaignSnapshot;
  Object.assign(saved.active.battle.units[0], { x: 10, y: 3, troops: 160 });
  localStorage.setItem('panda-world.campaign.v1', JSON.stringify(saved));
});
await reloadCampaignMap();
await campaignTap(1054, 783);
await campaignTap(1050, 580);
await campaignTap(870, 468);
assert.equal((await campaign()).report.outcome, 'victory');
assert.equal((await campaign()).cities.bowang.side, 'blue');
assert.deepEqual((await campaign()).troops.b1, { city: 'bowang', troops: 160, lastActionMonth: 1 });
assert.equal((await campaign()).cities.bowang.soldiers, 400);
assert.deepEqual((await campaign()).report.occupation, { arriving: 160, local: 240, stationed: 400 });
await campaignPage.screenshot({path:'work/campaign-report.png'});
const captured = await campaign();
await reloadCampaignMap();
assert.deepEqual(await campaign(), captured);
await campaignTap(930, 75); // Reopen the saved report.
await campaignTap(1033, 660);
await campaignTap(1054, 783);
assert.equal((await campaign()).active, null);
await endCampaignMonth({ inspectDefense: true });
assert.equal((await campaign()).month, 2);
assert.equal((await campaign()).cities.bowang.food, 760);
await campaignTap(495, 781);
await campaignTap(450, 498);
await pickMapCity(campaignPage, 'wancheng');
await campaignTap(310, 257);
await campaignTap(1019, 641);
assert.equal((await campaign()).active.to, 'wancheng');
assert.equal((await campaign()).active.battle.units[0].troops, 320);
await campaignTap(1190, 55);
await campaignTap(870, 468);
assert.equal((await campaign()).report.outcome, 'retreat');
assert.equal((await campaign()).cities.wancheng.side, 'red');
assert.equal(await campaignPage.evaluate(() => localStorage.getItem('panda-world.battle.v1')), null);
await campaignTap(1033, 660);
await endCampaignMonth();
await campaignTap(495, 781); // 博望坡
await campaignTap(250, 498);
await campaignPage.screenshot({ path: 'work/city-economy.png' });
const beforeRecruit = await campaign();
await campaignTap(924, 645);
const recruitment = await campaign();
assert.ok(recruitment.cities.bowang.soldiers > beforeRecruit.cities.bowang.soldiers);
assert.equal(recruitment.cities.bowang.gold, beforeRecruit.cities.bowang.gold);
assert.equal(recruitment.cities.bowang.food, beforeRecruit.cities.bowang.food);
assert.equal((await campaign()).troops.b1.lastActionMonth, 3);
const afterRecruit = await campaign();
await reloadCampaignMap();
assert.deepEqual(await campaign(), afterRecruit);
await campaignTap(334, 781); // 新野
await campaignTap(250, 498); // 城池内政
await campaignTap(300, 412); // 赵云
await campaignTap(950, 196); // 移动
await pickMapCity(campaignPage, 'bowang');
await campaignTap(778, 444); // 携带 50 粮
await campaignTap(1058, 444); // 携带 50 钱
const beforeTransfer = await campaign();
await campaignTap(924, 645);
const afterTransfer = await campaign();
assert.equal(afterTransfer.troops.b3.city, 'bowang');
assert.equal(afterTransfer.cities.xinye.food, beforeTransfer.cities.xinye.food - 50);
assert.equal(afterTransfer.cities.bowang.food, beforeTransfer.cities.bowang.food + 50);
assert.equal(afterTransfer.cities.xinye.gold, beforeTransfer.cities.xinye.gold - 50);
assert.equal(afterTransfer.cities.bowang.gold, beforeTransfer.cities.bowang.gold + 50);
const campaignKey = 'panda-world.campaign.v1';
const savedBackup = await campaignPage.evaluate(key => JSON.parse(localStorage.getItem(key + '.backup')), campaignKey);
await campaignPage.evaluate(key => localStorage.setItem(key, '{broken'), campaignKey);
await reloadCampaignMap();
assert.deepEqual(await campaign(), savedBackup);
// A second tab writes first, and the older view must not overwrite it.
const newerPage = await campaignPage.context().newPage();
await newerPage.goto('http://127.0.0.1:5173');
await newerPage.mouse.click(300, 303);
await newerPage.mouse.click(334, 781); // 新野
await newerPage.mouse.click(250, 498); // 城池内政
await newerPage.mouse.click(853, 196); // 黄忠开发
await newerPage.mouse.click(924, 645);
const newer = await newerPage.evaluate(() => window.pandaCampaignSnapshot);
assert.notDeepEqual(newer, savedBackup);
assert.equal(newer.cities.xinye.agriculture.progress, 41);
await campaignTap(771, 74);
assert.deepEqual(await campaign(), savedBackup);
assert.deepEqual(await campaignPage.evaluate(key => JSON.parse(localStorage.getItem(key)), campaignKey), newer);
await campaignTap(635, 782); // Read the save left by the other tab.
assert.deepEqual(await campaign(), newer);

// Fail the primary write after the backup succeeds, then retry exactly once.
await campaignPage.evaluate(key => {
  const original = Storage.prototype.setItem;
  window.failCampaignWrite = true;
  Storage.prototype.setItem = function (name, value) {
    if (name === key && window.failCampaignWrite) throw new DOMException('test quota', 'QuotaExceededError');
    return original.call(this, name, value);
  };
}, campaignKey);
await campaignTap(771, 74);
assert.deepEqual(await campaign(), newer);
assert.deepEqual(await campaignPage.evaluate(key => JSON.parse(localStorage.getItem(key)), campaignKey), newer);
await campaignPage.evaluate(() => { window.failCampaignWrite = false; });
await campaignTap(771, 74);
const retried = await campaign();
assert.ok(retried.month === newer.month + 1 || retried.active?.battle.attacker === 'red');
if (retried.active) {
  assert.equal(retried.month, newer.month);
  assert.equal(retried.cities[retried.active.to].gold, newer.cities[retried.active.to].gold);
}
const worldPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
worldPage.on('pageerror', e => errors.push(String(e)));
await worldPage.goto('http://127.0.0.1:5173/');
const worldTap = (x, y) => worldPage.mouse.click(x, y);
const world = () => worldPage.evaluate(() => window.pandaCampaignSnapshot);
await worldTap(300, 303);
await worldTap(110, 781); // 武将志
await worldTap(105, 180); // 全部
await worldTap(400, 285); // 查看另一名武将
await worldPage.screenshot({path:'work/novel-roster.png'});
await worldTap(1130, 75); // 返回地图
await worldTap(1124, 65); // 返回首页
await worldTap(300, 392); // Scenario picker
await worldTap(492, 183); // 董卓进京与讨董会盟
await worldPage.screenshot({path:'work/scenario-picker.png'});
await worldTap(405, 306); // 曹操
await worldTap(1088, 698);
assert.deepEqual((await world()).world, { scenario: 'dong', player: '曹操' });
assert.equal(new Set(Object.values((await world()).cities).map(city => city.faction).filter(Boolean)).size, 20);
await worldPage.screenshot({path:'work/world-overview.png'});
await worldTap(334, 781);
await worldTap(250, 498); // City economy
const beforeSearch = await world();
await worldTap(712, 249); // 招募人才
await worldTap(924, 645);
const firstFind = await world();
assert.equal(firstFind.finds.qiao.searches, 1);
assert.equal(firstFind.finds.qiao.candidate, undefined);
assert.ok(Object.values(firstFind.orderResults).some(result => result.action === '招募人才'));
assert.equal(firstFind.cities.qiao.gold, beforeSearch.cities.qiao.gold - 100);
const joined = Object.keys(firstFind.troops).filter(id => !beforeSearch.troops[id]);
for (const recruit of joined) assert.equal(firstFind.troops[recruit].city, 'qiao');
const readyRow = await worldPage.evaluate(() => {
  const state = window.pandaCampaignSnapshot;
  const ruler = state.rulers.曹操;
  return Object.entries(state.troops).filter(([, troop]) => troop.city === 'qiao')
    .sort(([a], [b]) => Number(b === ruler) - Number(a === ruler) || a.localeCompare(b))
    .findIndex(([, troop]) => troop.lastActionMonth < state.month);
});
assert.ok(readyRow >= 0);
await worldTap(310, 347 + readyRow * 50); // Choose a remaining ready officer in the same screen.
await worldTap(848, 249); // 搜寻宝物
await worldTap(924, 645);
const equippedState = await world();
assert.equal(equippedState.finds.qiao.searches, 2);
assert.equal(equippedState.finds.qiao.candidate, undefined);
assert.ok(Object.values(equippedState.orderResults).some(result => result.action === '搜寻宝物'));
assert.equal(Object.keys(equippedState.troops).length, Object.keys(firstFind.troops).length);
await worldTap(920, 72);
await worldPage.screenshot({path:'work/search-armory.png'});
await worldPage.reload();
assert.deepEqual(await world(), equippedState);
const liuPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
await liuPage.goto('http://127.0.0.1:5173');
for (const [x, y] of [[300,392],[492,183],[1087,550],[1088,698]]) await liuPage.mouse.click(x,y);
const liu = await liuPage.evaluate(() => window.pandaCampaignSnapshot);
assert.deepEqual(liu.world, { scenario: 'dong', player: '刘备' });
assert.equal(liu.cities.pingyuan.faction, '刘备');
assert.equal(liu.cities.pingyuan.soldiers, 5000);
assert.equal(liu.cities.pingyuan.gold, 100000);
assert.equal(liu.cities.pingyuan.food, 100000);
const dailyPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
dailyPage.on('pageerror', e => errors.push(String(e)));
await dailyPage.goto('http://127.0.0.1:5173');
const daily = () => dailyPage.evaluate(() => window.pandaCampaignSnapshot);
const beforeDay = await daily();
await dailyPage.mouse.click(300, 303);
await dailyPage.mouse.click(580, 56);
await dailyPage.mouse.click(752, 759);
const afterDay = await daily();
assert.equal(afterDay.day, 2);
assert.equal(afterDay.month, beforeDay.month);
assert.equal(afterDay.cities.xinye.gold, beforeDay.cities.xinye.gold + 7);
assert.equal(afterDay.cities.xinye.food, beforeDay.cities.xinye.food + 12);
for (const [x,y] of [[1135,75],[334,781],[250,498],[1150,195],[1045,302],[924,645]]) await dailyPage.mouse.click(x,y);
const morale = await daily();
assert.equal(morale.orderResults.b1.action, '整军');
assert.ok(morale.cities.xinye.morale > afterDay.cities.xinye.morale);
assert.equal(morale.cities.xinye.gold, afterDay.cities.xinye.gold);
await dailyPage.screenshot({path:'work/city-spirit-result.png'});
const logistics = await browser.newPage({ viewport: { width: 1280, height: 840 } });
logistics.on('pageerror', e => errors.push(String(e)));
function recordCanvasText() {
  const fill = CanvasRenderingContext2D.prototype.fillText;
  const transform = CanvasRenderingContext2D.prototype.setTransform;
  CanvasRenderingContext2D.prototype.setTransform = function (...args) {
    window.pandaLabels = [];
    return transform.apply(this, args);
  };
  CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
    window.pandaLabels.push(label);
    return fill.call(this, label, ...args);
  };
}
await logistics.addInitScript(recordCanvasText);
await logistics.addInitScript(seed => {
  seed.cities.bowang.side = 'blue';
  seed.cities.bowang.soldiers = 820;
  seed.troops.r1.city = 'wancheng';
  localStorage.setItem('panda-world.campaign.v1', JSON.stringify(seed));
}, preDeparture);
await logistics.goto('http://127.0.0.1:5173/');
const logisticsTap = (x, y) => logistics.mouse.click(x, y);
const logisticsCampaign = () => logistics.evaluate(() => window.pandaCampaignSnapshot);
const logisticsLabels = () => logistics.evaluate(() => window.pandaLabels);
for (const [x, y] of [[300,303],[334,781],[250,498],[950,196]]) await logisticsTap(x,y);
await pickMapCity(logistics, 'bowang');
for (const [x,y] of [[778,444],[1058,444],[924,645]]) await logisticsTap(x,y);
assert.equal((await logisticsCampaign()).troops.b1.city, 'bowang');
assert.ok((await logisticsLabels()).some(label => /关羽.*移动结果/.test(label)));
await logistics.screenshot({ path:'work/transport-in-place.png' });
for (const [x, y] of [[1058,444],[924,645]]) await logisticsTap(x,y); // 黄忠已自动选中
const secondTransfer = await logisticsCampaign();
assert.equal(secondTransfer.troops.b2.city, 'bowang');
assert.equal(secondTransfer.cities.xinye.gold, preDeparture.cities.xinye.gold - 100);
assert.equal(secondTransfer.cities.xinye.food, preDeparture.cities.xinye.food - 50);
for (const [x, y] of [[690,196],[924,645]]) await logisticsTap(x,y); // 赵云是最后一名待命武将
const nextMonth = await logisticsCampaign();
assert.equal(nextMonth.month, 2);
assert.equal(nextMonth.lastMonth.month, 1);
assert.ok(nextMonth.lastMonth.events.some(event => /关羽.*进驻博望坡/.test(event.text)));
assert.ok(nextMonth.lastMonth.events.some(event => /黄忠.*进驻博望坡/.test(event.text)));
assert.ok((await logisticsLabels()).includes('第 2 月开始'));
await logistics.screenshot({ path:'work/month-end-report.png' });
await logisticsTap(1085,162);
assert.equal((await logisticsCampaign()).month, 2);
await logisticsTap(1035,57);
assert.ok((await logisticsLabels()).includes('城池易主'));
await logisticsTap(1085,162);
await logisticsTap(110,781);
await logisticsTap(620,754); // 第一页后半段有教学已招募武将，详情保持可访问。
assert.ok((await logisticsLabels()).some(label => /关羽.*已招募|已招募.*我军/.test(label)));

const largeBattle = await browser.newPage({ viewport: { width: 1280, height: 840 } });
largeBattle.on('pageerror', e => errors.push(String(e)));
await largeBattle.addInitScript(recordCanvasText);
await largeBattle.addInitScript(seed => {
  const key = 'panda-world.campaign.v1';
  if (localStorage.getItem(key)) return;
  for (const [city, names] of [
    ['qiao', ['曹纯', '曹真', '许褚']],
    ['chenliu', ['张绣', '贾诩', '胡车儿', '臧霸', '孙观', '陈宫', '于禁', '徐晃', '蔡阳']],
  ]) {
    seed.cities[city].soldiers = 2800;
    for (const name of names) seed.troops['general:' + name] = { city, troops: 240, lastActionMonth: 0 };
  }
  localStorage.setItem(key, JSON.stringify(seed));
}, beforeSearch);
await largeBattle.goto('http://127.0.0.1:5173/');
const largeTap = (x, y) => largeBattle.mouse.click(x, y);
const largeState = () => largeBattle.evaluate(() => window.pandaCampaignSnapshot);
const largeLabels = () => largeBattle.evaluate(() => window.pandaLabels);
const residentNames = Object.entries((await largeState()).troops)
  .filter(([, officer]) => officer.city === 'qiao').map(([id]) => id.slice(8));
for (const [x, y] of [[300,303],[334,781]]) await largeTap(x, y);
assert.equal((await largeLabels()).filter(label => residentNames.includes(label)).length, 6);
await largeBattle.screenshot({ path: 'work/garrison-six-officers.png' });
await largeTap(1104, 196);
assert.equal((await largeLabels()).filter(label => residentNames.includes(label)).length, 4);
await largeTap(250, 498);
assert.equal((await largeLabels()).filter(label => / · 魅 \d+ · 忠 /.test(label)).length, 6);
await largeBattle.screenshot({ path: 'work/economy-six-officers.png' });
await largeTap(194, 650);
assert.equal((await largeLabels()).filter(label => / · 魅 \d+ · 忠 /.test(label)).length, 4);
for (const [x, y] of [[1135,72],[450,498]]) await largeTap(x, y);
await pickMapCity(largeBattle, 'chenliu');
for (let i = 0; i < 8; i++) await largeTap(230, 249 + i * 49);
assert.ok((await largeLabels()).some(label => /出战\s+8 \/ 8 队/.test(label)));
assert.ok((await largeLabels()).some(label => /守军 8 队/.test(label)));
await largeBattle.screenshot({ path:'work/eight-officer-deployment.png' });
await largeTap(725, 189);
await largeTap(230, 249); // 第九将无法加入余粮充足的满编部队。
await largeTap(1019, 641);
const formed = await largeState();
assert.equal(formed.active.battle.units.length, 16);
await largeBattle.reload();
assert.deepEqual(await largeState(), formed);
for (const [x, y] of [[300,303],[1054,783],[1190,56],[872,469]]) await largeTap(x, y);
assert.equal((await largeState()).report.losses.length, 16);
assert.ok((await largeLabels()).includes(formed.active.battle.units[7].name));
await largeTap(756, 692);
assert.ok((await largeLabels()).includes(formed.active.battle.units[15].name));
await largeBattle.screenshot({ path:'work/eight-officer-battle-report.png' });

const rewardsPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
rewardsPage.on('pageerror', e => errors.push(String(e)));
await rewardsPage.addInitScript(recordCanvasText);
await rewardsPage.goto('http://127.0.0.1:5173/');
await rewardsPage.evaluate(async () => {
  const { newWorld } = await import('/src/campaign-play.ts');
  const seed = newWorld('guandu', '曹操');
  for (const troop of Object.values(seed.troops)) if (troop.city === 'xuchang') troop.loyalty = 70;
  seed.inventory = ['qinggang'];
  localStorage.setItem('panda-world.campaign.v1', JSON.stringify(seed));
});
await rewardsPage.reload();
const rewardsTap = (x, y) => rewardsPage.mouse.click(x, y);
const rewardsState = () => rewardsPage.evaluate(() => window.pandaCampaignSnapshot);
const rewardsLabels = () => rewardsPage.evaluate(() => window.pandaLabels);
const originalTreasury = await rewardsState();
for (const [x, y] of [[300,303],[334,781],[250,498],[300,395],[996,249],[924,645]]) await rewardsTap(x, y);
const cashReward = await rewardsState();
assert.equal(cashReward.cities.xuchang.gold, originalTreasury.cities.xuchang.gold - 100);
const paidOfficer = cashReward.cities.xuchang.lastReward.general;
assert.notEqual(paidOfficer, 'general:曹操');
assert.equal(cashReward.troops[paidOfficer].loyalty, 78);
assert.equal(cashReward.troops[paidOfficer].lastActionMonth, 0);
assert.ok((await rewardsLabels()).includes(`${paidOfficer.slice(8)} · 赏赐结果`));
await rewardsTap(924, 645); // The monthly limit prevents another charge.
assert.deepEqual(await rewardsState(), cashReward);
for (const [x, y] of [[300,345],[950,196]]) await rewardsTap(x, y);
await pickMapCity(rewardsPage, 'guandu');
for (const [x,y] of [[778,444],[1058,444]]) await rewardsTap(x,y);
assert.ok((await rewardsLabels()).some(label => /许都 → 陈留 → 官渡/.test(label)));
assert.ok((await rewardsLabels()).some(label => /将携带.*直达官渡/.test(label)));
await rewardsPage.screenshot({ path: 'work/multiple-city-convoy.png' });
await rewardsTap(924, 645);
const arrived = await rewardsState();
assert.equal(arrived.troops['general:曹操'].city, 'guandu');
assert.equal(arrived.cities.guandu.food, cashReward.cities.guandu.food + 50);
assert.equal(arrived.cities.guandu.gold, cashReward.cities.guandu.gold + 50);
assert.deepEqual(arrived.cities.chenliu, cashReward.cities.chenliu);
for (const [x, y] of [[1135,72],[698,565],[871,565],[249,497],[300,345],[996,249],[918,349],[924,645]]) await rewardsTap(x, y);
const treasureReward = await rewardsState();
assert.ok((await rewardsLabels()).some(label => /忠诚 100/.test(label)));
assert.equal(treasureReward.troops['general:曹操'].weapon, 'qinggang');
assert.equal(treasureReward.cities.guandu.gold, arrived.cities.guandu.gold);
assert.ok((await rewardsLabels()).some(label => /获得青釭剑/.test(label)));
await rewardsPage.screenshot({ path: 'work/officer-reward.png' });
await rewardsPage.reload();
assert.deepEqual(await rewardsState(), treasureReward);

const successionPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
successionPage.on('pageerror', e => errors.push(String(e)));
await successionPage.addInitScript(recordCanvasText);
await successionPage.goto('http://127.0.0.1:5173/');
await successionPage.evaluate(async () => {
  const { newWorld, launchExpedition, campaignCommand, defensePlan, deployDefense } = await import('/src/campaign-play.ts');
  const { settleMonth } = await import('/src/campaign-economy.ts');
  const start = newWorld('dong', '董卓');
  const pending = launchExpedition(start, 'henei', 'luoyang', ['general:王匡'], 'red');
  const sent = deployDefense(pending, defensePlan(pending, 'luoyang').suggested);
  sent.active.battle.seed = 1;
  Object.assign(sent.active.battle.units[0], { x: 10, y: 3 });
  const inherited = settleMonth(campaignCommand(sent, { type:'end' })).next;
  localStorage.setItem('panda-world.campaign.v1', JSON.stringify(inherited));
});
await successionPage.reload();
const successionLabels = () => successionPage.evaluate(() => window.pandaLabels);
assert.ok((await successionLabels()).some(label => /讨董会盟 · 华雄军/.test(label)));
await successionPage.mouse.click(300,303);
assert.ok((await successionLabels()).some(label => /讨董会盟 · 华雄军/.test(label)));
await successionPage.mouse.click(334,781);
assert.ok((await successionLabels()).some(label => /城池 · 华雄军|关隘 · 华雄军/.test(label)));
await successionPage.screenshot({ path:'work/army-succession.png' });
await successionPage.mouse.click(1080,143);
await successionPage.mouse.click(1038,54);
assert.ok((await successionLabels()).includes('董卓军 → 华雄军 · 主公继任'));

const treasuresPage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
treasuresPage.on('pageerror', e => errors.push(String(e)));
await treasuresPage.addInitScript(recordCanvasText);
await treasuresPage.goto('http://127.0.0.1:5173/');
await treasuresPage.evaluate(async () => {
  const { newCampaign } = await import('/src/campaign-play.ts');
  const campaign = newCampaign();
  campaign.inventory = ['redHare','dilu','lightning','dragon','qinggang','twinSwords','repeatingCrossbow','scaleArmor','flowingHorse'];
  campaign.troops.b1.armor = 'scaleArmor';
  localStorage.setItem('panda-world.campaign.v1', JSON.stringify(campaign));
});
await treasuresPage.reload();
const treasureTap = (x, y) => treasuresPage.mouse.click(x, y);
const treasureLabels = () => treasuresPage.evaluate(() => window.pandaLabels);
for (const [x, y] of [[300,303],[200,781],[586,175],[263,232]]) await treasureTap(x, y);
assert.ok((await treasureLabels()).includes('已发现 9 / 50 件'));
assert.ok((await treasureLabels()).includes('盔甲 · 已装备'));
assert.ok((await treasureLabels()).includes('装备武将 关羽'));
await treasureTap(680, 176);
assert.ok((await treasureLabels()).includes('流马'));
assert.ok((await treasureLabels()).includes('运输器械 · 已入库'));
await treasuresPage.screenshot({ path: 'work/treasure-book-transport.png' });
await treasureTap(391, 231);
assert.ok((await treasureLabels()).includes('3 件宝物'));
assert.ok(!(await treasureLabels()).includes('流马'));
for (const [x, y] of [[1130,73],[334,781],[250,498],[918,73],[1177,667],[1099,379]]) await treasureTap(x, y);
const outfitted = await treasuresPage.evaluate(() => window.pandaCampaignSnapshot);
assert.equal(outfitted.troops.b1.supply, 'flowingHorse');
assert.ok((await treasureLabels()).includes('运输器械 · 流马'));
await treasureTap(919, 72);
assert.ok((await treasureLabels()).includes('返回军械库'));
await treasureTap(1130, 73);
assert.ok((await treasureLabels()).includes('连弩 · 弓弩'));
await treasuresPage.screenshot({ path: 'work/expanded-armory.png' });
for (const [x, y] of [[1130,73],[995,249],[1177,291]]) await treasureTap(x, y);
assert.ok((await treasureLabels()).includes('2/2'));
assert.ok((await treasureLabels()).includes('连弩'));
const savePage = await browser.newPage({ viewport: { width: 1280, height: 840 } });
savePage.on('pageerror', e => errors.push(String(e)));
await savePage.addInitScript(recordCanvasText);
await savePage.addInitScript(seed => {
  const key = 'panda-world.campaign.v1';
  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
}, outfitted);
await savePage.goto('http://127.0.0.1:5173/');
const saveTap = (x, y) => savePage.mouse.click(x, y);
const saveState = () => savePage.evaluate(() => window.pandaCampaignSnapshot);
const saveLabels = () => savePage.evaluate(() => window.pandaLabels);
for (const [x, y] of [[300,303],[334,781],[655,248]]) await saveTap(x, y);
assert.ok((await saveLabels()).includes('运输器械 · 流马'));
assert.ok((await saveLabels()).some(label => /武力.*统率.*智力/.test(label)));
assert.ok((await saveLabels()).some(label => /带兵上限.*城池驻军/.test(label)));
await saveTap(976, 178);
assert.ok((await saveLabels()).includes('驻守武将'));
for (const [x, y] of [[1082,145],[780,781],[880,249]]) await saveTap(x, y);
assert.ok((await saveLabels()).includes('已存入档案 1。'));
assert.equal((await saveLabels()).filter(label => /^档案 [123]$/.test(label)).length, 3);
const saved = await saveState();
for (const [x, y] of [[1122,73],[585,55],[728,760]]) await saveTap(x, y);
assert.notDeepEqual(await saveState(), saved);
for (const [x, y] of [[1140,72],[780,781],[1090,250],[870,468]]) await saveTap(x, y);
assert.deepEqual(await saveState(), saved);
await savePage.reload();
for (const [x, y] of [[850,393],[870,468]]) await saveTap(x, y);
assert.ok((await saveLabels()).includes('已结束游玩'));
await saveTap(635, 484);
assert.ok((await saveLabels()).includes('存档与载入'));
assert.deepEqual(errors,[]);console.log('PASS: fixed overview, scenario selection, recruit and armory, three tutorial locations, adjacent city navigation, expedition launch and resume, capture and advance, retreat, enemy siege and resume, month settlement, recruitment, development, troop and grain transfer, battle return, move/cancel, reload, restart/cancel, AI phase, backup recovery, stale-tab conflict, failed write and retry, attack/counter, mobile touch; no browser errors.');
await browser.close();
