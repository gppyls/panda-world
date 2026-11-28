import { campaignSaveKey, newCampaign, parseCampaign, type Campaign } from './campaign-play';

type Storage = { get(key: string): string | null; set(key: string, value: string): void };
export const campaignSlots = [1, 2, 3] as const;
export type CampaignSlot = typeof campaignSlots[number];

export class CampaignSaveError extends Error {
  constructor(public readonly kind: 'conflict' | 'unavailable') {
    super(kind === 'conflict' ? '存档已在另一页面更新，请回地图读取。' : '无法写入本机存档，本次操作未生效。');
  }
}

export class CampaignStorage {
  private observedPrimary: string | null | undefined;
  private validPrimary = false;
  private readonly backupKey = campaignSaveKey + '.backup';

  constructor(private readonly storage: Storage) {}

  readSlot(slot: CampaignSlot) {
    const raw = this.storage.get(`${campaignSaveKey}.slot.${slot}`);
    if (raw === null) return null;
    const value = JSON.parse(raw);
    if (!Number.isSafeInteger(value.savedAt) || value.savedAt < 0 || value.savedAt > 8.64e15) {
      throw new Error('档案无法读取。');
    }
    return { campaign: parseCampaign(JSON.stringify(value.campaign)), savedAt: value.savedAt as number };
  }

  saveSlot(slot: CampaignSlot, campaign: Campaign) {
    this.storage.set(`${campaignSaveKey}.slot.${slot}`, JSON.stringify({ campaign, savedAt: Date.now() }));
  }

  load() {
    this.observedPrimary = undefined;
    this.validPrimary = false;
    try {
      this.observedPrimary = this.storage.get(campaignSaveKey);
      if (this.observedPrimary !== null) {
        const campaign = parseCampaign(this.observedPrimary);
        this.validPrimary = true;
        return { campaign, notice: '' };
      }
    } catch {
      // Read the previous valid snapshot even when the primary cannot be read.
    }

    try {
      const backup = this.storage.get(this.backupKey);
      if (backup !== null) {
        return { campaign: parseCampaign(backup), notice: '已从上一份有效存档恢复。' };
      }
      if (this.observedPrimary === null) return { campaign: newCampaign(), notice: '' };
    } catch {
      // Keep the stored values intact until the next successful operation.
    }
    return { campaign: newCampaign(), notice: '未能读取战役存档，当前显示初始战役。' };
  }

  write(next: Campaign) {
    try {
      const current = this.storage.get(campaignSaveKey);
      if (this.observedPrimary === undefined || current !== this.observedPrimary) {
        throw new CampaignSaveError('conflict');
      }
      const serialized = JSON.stringify(next);
      if (this.validPrimary && current !== null) this.storage.set(this.backupKey, current);
      this.storage.set(campaignSaveKey, serialized);
      this.observedPrimary = serialized;
      this.validPrimary = true;
    } catch (error) {
      if (error instanceof CampaignSaveError) throw error;
      throw new CampaignSaveError('unavailable');
    }
  }
}
