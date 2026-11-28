import type { GameApp } from './app';
import { cityInfo } from './campaign';
import { cityGarrison, generalName } from './campaign-play';
import { equipmentHolder } from './campaign-search';
import { equipment, equipmentSlotNames, equipmentSlots } from './equipment';

export function drawSearch(app: GameApp) {
  const id = app.selectedCity;
  const units = cityGarrison(app.campaign, id);
  const officer = units.find(unit => unit.id === app.searchOfficer);
  app.text(`${cityInfo(id).name} · 军械库`, 48, 87, 36, '#f0e3c4', '700');
  app.button('宝物志', 820, 44, 198, () => app.openTreasureBook(true), true, false, 54);
  app.button('返回内政', 1040, 44, 192, () => app.openEconomy(id), true, false, 54);
  app.box(48, 144, 550, 602, '#1b2d33');
  app.box(620, 144, 612, 602, '#1b2d33');
  app.text('选择武将', 76, 195, 23, '#e8dec1', '600');
  app.paged(`armory-officers:${id}`, units, 6, 76, 553, (unit, i) => {
    const count = equipmentSlots.filter(slot => unit[slot]).length;
    app.button(`${unit.name}${count ? ` · 已装备 ${count} 件` : ''}`, 76, 218 + i * 54, 494,
      () => { app.searchOfficer = unit.id; app.message = ''; app.draw(); }, true, officer?.id === unit.id, 46);
  });
  if (officer) {
    app.box(76, 601, 494, 116, '#24383c', 7);
    for (const [i, slot] of equipmentSlots.entries()) {
      const item = officer[slot];
      app.text(`${equipmentSlotNames[slot]} · ${item ? equipment[item].name : '空'}`,
        91 + (i % 2) * 244, 641 + Math.floor(i / 2) * 40, 17, '#dce5de');
    }
  }
  const inventory = app.campaign.inventory ?? [];
  app.text('已获得的宝物', 650, 195, 23, '#e8dec1', '600');
  if (!inventory.length) app.text('可在城池内政执行搜寻宝物。', 650, 243, 22, '#a8bdb3');
  app.paged(`armory-items:${id}`, inventory, 6, 1058, 654, (item, i) => {
    const data = equipment[item];
    const selected = officer?.[data.slot] === item;
    const equipped = equipmentHolder(app.campaign, item);
    const y = 214 + i * 71;
    app.box(648, y, 552, 64, '#24383c', 7);
    app.text(`${data.name} · ${data.category}`, 663, y + 27, 20, '#e8dec1');
    app.text(data.effect, 663, y + 53, 15, '#b5c7b8');
    app.button(selected ? '卸下' : equipped ? `改配（${generalName(equipped[0])}）` : '装备', 1014, y + 7, 173,
      () => app.equipFromArmory(item), Boolean(officer), selected, 34);
  });
  if (app.message) app.text(app.message, 650, 720, 21, '#f0d29a');
}
