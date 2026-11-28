export const mapFrame = { x: 16, y: 104, w: 1248, h: 642 };
export const worldWidth = 1310;
export const worldHeight = 1230;

// Give the densely settled eastern half more screen space.
const hinge = 650;
const split = 516;
const westScale = split / hinge;
const eastScale = (mapFrame.w - split) / (worldWidth - hinge);

export class CampaignCamera {
  readonly scaleY = mapFrame.h / worldHeight;
  readonly terrainSections = [
    { worldX: 0, screenX: mapFrame.x, width: split, scale: westScale },
    { worldX: hinge, screenX: mapFrame.x + split, width: mapFrame.w - split, scale: eastScale },
  ];

  contains(x: number, y: number) {
    const f = mapFrame;
    return x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;
  }

  screen(x: number, y: number) {
    const section = this.terrainSections[x < hinge ? 0 : 1];
    return { x: section.screenX + (x - section.worldX) * section.scale, y: mapFrame.y + y * this.scaleY };
  }
}
