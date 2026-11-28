export const generalSkills = {
  vanguard: { name: '先锋', description: '移动后发起普攻，伤害增加 15%。' },
  guard: { name: '坚守', description: '所受普通攻击和反击伤害降低 15%。' },
  marksman: { name: '远射', description: '弓兵普通攻击最大射程增加 1 格。' },
  swift: { name: '疾行', description: '移动力增加 1 点。' },
  strategist: { name: '韬略', description: '火计消耗 1 点计策值，射程 3 格。' },
  firelord: { name: '火攻', description: '火攻射程 3 格，威力更高。' },
  rally: { name: '统御', description: '鼓舞射程增加至 3 格。' },
  steward: { name: '治政', description: '开发农业或商业额外增加 15 点进度。' },
  counter: { name: '锐反', description: '反击伤害为普通攻击的 75%。' },
  ambush: { name: '伏击', description: '林地普攻伤害增加 25%，施放伏击只需 1 点计策。' },
  breaker: { name: '破阵', description: '普通攻击额外无视一半地形减伤。' },
  mind: { name: '识破', description: '所受火计伤害降低 30%。' },
  steadfast: { name: '不屈', description: '兵力降至一半时，普通攻击伤害增加 30%。' },
  water: { name: '水战', description: '河道与桥上普攻伤害增加 25%；水攻更强，射程 3 格，只需 1 点计策。' },
  healer: { name: '军医', description: '鼓舞同时恢复 35 兵，最高至本场开战兵力。' },
} as const;
export type GeneralSkill = keyof typeof generalSkills;
