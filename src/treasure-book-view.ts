import type { GameApp } from './app';
import { equipmentHolder } from './campaign-search';
import { generalName } from './campaign-play';
import { equipment, equipmentCategories, equipmentIds } from './equipment';

export type TreasureStatus = 'all' | 'found' | 'missing';

export function drawTreasureBook(app: GameApp) {
  const owned = new Set(app.campaign.inventory ?? []);
  const { treasureCategory, treasureStatus, treasureId } = app;
  const items = equipmentIds.filter(id => (!treasureCategory || equipment[id].category === treasureCategory) &&
    (treasureStatus === 'all' || owned.has(id) === (treasureStatus === 'found')));
  const current = treasureId && items.includes(treasureId) ? treasureId : items[0];

  app.text('宝物志', 48, 85, 36, '#f0e3c4', '700');
  app.text(`已发现 ${owned.size} / ${equipmentIds.length} 件`, 245, 84, 23, '#d9b575');
  app.button(app.treasureFromArmory ? '返回军械库' : '返回地图', 1030, 46, 202, () => app.closeTreasureBook(), true, false, 54);
  app.box(48, 132, 710, 650, '#1b2d33');
  app.box(778, 132, 454, 650, '#1b2d33');

  ([null, ...equipmentCategories] as const).forEach((category, i) => {
    app.button(category ?? '全部', 72 + i * 94, 154, 88, () => {
      app.treasureCategory = category;
      app.treasureId = null;
      app.draw();
    }, true, treasureCategory === category, 43);
  });
  for (const [i, [status, label]] of ([['all', '全部状态'], ['found', '已获得'], ['missing', '未发现']] as const).entries()) {
    app.button(label, 72 + i * 130, 211, 121, () => {
      app.treasureStatus = status;
      app.treasureId = null;
      app.draw();
    }, true, treasureStatus === status, 43);
  }
  app.text(`${items.length} 件宝物`, 72, 288, 20, '#b5c7b8');
  app.paged(`treasures:${treasureCategory ?? 'all'}:${treasureStatus}`, items, 18, 574, 712, (id, i) => {
    const x = 72 + (i % 3) * 221;
    const y = 304 + Math.floor(i / 3) * 61;
    app.button(equipment[id].name + (owned.has(id) ? ' · 已获' : ''), x, y, 211,
      () => { app.treasureId = id; app.draw(); }, true, current === id, 52);
  });

  if (!current) {
    app.text('当前筛选下没有宝物。', 812, 215, 23, '#b5c7b8');
    return;
  }
  const data = equipment[current];
  const holder = owned.has(current) ? equipmentHolder(app.campaign, current) : undefined;
  const status = holder ? '已装备' : owned.has(current) ? '已入库' : '未发现';
  app.text(data.name, 810, 218, 37, '#f0e3c4', '700');
  app.text(`${data.category} · ${status}`, 812, 272, 23, '#d9b575');
  app.box(802, 318, 406, 176, '#24383c', 8);
  app.text('装备效果', 824, 358, 24, '#e8dec1', '600');
  data.effect.split('，').forEach((effect, i) => app.text(effect, 824, 400 + i * 32, 21, '#dce5de'));
  if (holder) app.text(`装备武将 ${generalName(holder[0])}`, 812, 552, 22, '#dce5de');
  else if (owned.has(current)) app.text('可在城池内政的军械库装备。', 812, 552, 20, '#b5c7b8');
  else app.text('可通过城池内政的「搜寻宝物」获得。', 812, 552, 19, '#b5c7b8');
  if (app.campaign.rewardedTreasures?.includes(current)) app.text('已作为赏赐发放', 812, 597, 19, '#d9b575');
}
