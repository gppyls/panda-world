import type { GameApp } from './app';
import { cityInfo } from './campaign';
import { lordColor, scenarioIds, scenarios } from './scenarios';

export function drawScenarioPicker(app: GameApp) {
  const era = scenarios[app.scenarioChoice];
  app.text('选择时期与势力', 48, 85, 36, '#f0e3c4', '700');
  app.button('返回首页', 1030, 46, 202, () => app.showHome(), true, false, 54);
  app.box(48, 132, 1184, 624, '#1b2d33');
  scenarioIds.forEach((id, i) => app.button(`${scenarios[id].year} · ${scenarios[id].title}`,
    72 + i * 285, 157, 268, () => {
      app.scenarioChoice = id;
      app.lordChoice = scenarios[id].lords[0][0];
      app.message = '';
      app.draw();
    }, true, id === app.scenarioChoice, 54));
  app.text(`${era.title} · ${era.lords.length} 个可选势力`, 72, 259, 25, '#e8dec1', '600');
  era.lords.forEach(([lord, capital, , officers], i) => {
    const x = 72 + i % 5 * 228, y = 283 + Math.floor(i / 5) * 80;
    app.button(`${lord} · ${cityInfo(capital).name}`, x, y, 212, () => {
      app.lordChoice = lord;
      app.draw();
    }, true, lord === app.lordChoice, 54);
    app.box(x + 8, y + 9, 5, 36, lordColor(i), 2);
    app.text(`${1 + (officers?.length ?? 0)} 名初始武将`, x + 106, y + 73, 16, '#b3c8bd', 'normal', 'center');
  });
  const lord = era.lords.find(([name]) => name === app.lordChoice);
  const officers = lord ? [lord[0], ...lord[3] ?? []] : [];
  app.text(lord ? `首发 ${officers.length} 人 · ${officers.slice(0, 10).join('、')}` : '请选择势力', 74, 628, 21, '#edd3a1');
  if (officers.length > 10) app.text(officers.slice(10).join('、'), 74, 652, 18, '#c4cfbc');
  if (app.message) app.text(app.message, 74, 716, 19, '#ffba9b');
  app.button('新野教学', 770, 668, 180, () => app.startScenario(), true, false, 62);
  app.button('开始剧本', 966, 668, 242, () => app.startScenario(app.scenarioChoice, app.lordChoice), Boolean(lord), true, 62);
}
