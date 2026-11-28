import { inAttackRange, preview, type Pos, type State, type Unit } from './engine';

export type BattleCue = 'move' | 'strike' | 'support';
export type DamageMarker = Pos & { amount: number; counter: boolean };

export function attackForecast(state: State, unit: Unit, target: Unit) {
  const span = preview(state, unit, target);
  const min = Math.min(span.min, target.troops);
  const max = Math.min(span.max, target.troops);
  const counter = !target.counterUsed && inAttackRange(target, unit);
  return {
    damage: min === max ? String(min) : `${min}–${max}`,
    reaction: min === target.troops ? '预计击溃目标' :
      counter ? '目标若存活，将反击' : '目标无法反击',
  };
}

export function damageMarkers(before: State, after: State, attacker: string): DamageMarker[] {
  return before.units.flatMap(unit => {
    const remaining = after.units.find(next => next.id === unit.id)?.troops ?? unit.troops;
    const amount = unit.troops - remaining;
    return amount > 0 ? [{ x: unit.x, y: unit.y, amount, counter: unit.id === attacker }] : [];
  });
}
