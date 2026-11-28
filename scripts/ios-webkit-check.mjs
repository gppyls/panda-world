import assert from 'node:assert/strict';
import { webkit } from '@playwright/test';

// WebKit compatibility check against the production web bundle.
// Native signing and WKWebView lifecycle still require Xcode and a device.
const url = process.env.PANDA_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const browser = await webkit.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  await page.addInitScript(() => {
    const stroke = CanvasRenderingContext2D.prototype.strokeRect;
    CanvasRenderingContext2D.prototype.strokeRect = function (x, y, w, h) {
      if (this.strokeStyle === '#ffd37d' && w === 20 && h === 20) window.attackTarget = { x: x + 10, y: y + 10 };
      return stroke.call(this, x, y, w, h);
    };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(url);
  assert.ok(response?.ok());
  const canvas = await page.locator('#game').boundingBox();
  assert.ok(canvas && canvas.width > 0 && canvas.height > 0);
  const scale = Math.min(canvas.width / 1280, canvas.height / 840);
  const tap = (x, y) => page.touchscreen.tap(
    canvas.x + x * canvas.width / 1280,
    canvas.y + (canvas.height - 840 * scale) / 2 + y * scale,
  );
  await tap(300, 303); // 新野教学
  await tap(334, 781); // 城池弹窗
  await tap(450, 498); // 地图选择进攻目标
  const target = await page.evaluate(() => window.attackTarget);
  assert.ok(target);
  await tap(target.x, target.y);
  await tap(310, 257); // 关羽
  await tap(525, 257); // 精确减少 1 兵
  await tap(1019, 641); // 确认出征
  await tap(220, 308); // 点落脚格直接移动
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('panda-world.campaign.v1')));
  assert.equal(saved.active.battle.units.find(unit => unit.id === 'b1').x, 2);
  assert.equal(saved.active.battle.units.find(unit => unit.id === 'b1').startingTroops, 239);
  assert.equal(saved.cities.xinye.soldiers, 481);
  assert.equal(saved.cities.xinye.food, 930);
  await page.reload();
  await tap(300, 303); // 继续战役
  await tap(1054, 783); // 继续战斗
  assert.deepEqual(await page.evaluate(() => window.pandaCampaignSnapshot), saved);
  for (const [actionX, actionY] of [[1112, 317], [1048, 459]]) {
    await page.evaluate(seed => {
      Object.assign(seed.active.battle.units.find(unit => unit.id === 'r1'), { x: 3, y: 2 });
      localStorage.setItem('panda-world.campaign.v1', JSON.stringify(seed));
    }, saved);
    await page.reload();
    await tap(300, 303);
    await tap(1054, 783);
    await tap(220, 308); // 选中已移动的关羽
    await tap(actionX, actionY); // 攻击或伏击
    await tap(297, 308); // 选择曹仁后立即结算
    const units = await page.evaluate(() => window.pandaCampaignSnapshot.active.battle.units);
    assert.equal(units.find(unit => unit.id === 'b1').acted, true);
    assert.ok(units.find(unit => unit.id === 'r1').troops < 240);
  }
  assert.deepEqual(errors, []);
  console.log('PASS: production WebKit landscape touch, launch, move, and persisted campaign after reload.');
} finally {
  await browser.close();
}
