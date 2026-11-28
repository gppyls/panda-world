import type { GameApp } from './app';
import { generalName, type OfficerOrderResult } from './campaign-play';

export function drawOrderResult(app: GameApp, officer: string, result: OfficerOrderResult, x: number, y: number, width: number) {
  app.box(x, y, width, 96, '#2b4547', 7);
  app.box(x + 13, y + 16, 3, 65, '#d9b575', 1);
  app.text(`${generalName(officer)} · ${result.action}结果`, x + 27, y + 29, 21, '#f0d29a', '700');
  app.text(`第 ${result.month} 月`, x + width - 13, y + 28, 15, '#bcd1c2', 'normal', 'right');
  result.lines.forEach((line, i) => app.text(line, x + 27, y + 53 + 18 * i, 17, '#e1ebde'));
}
