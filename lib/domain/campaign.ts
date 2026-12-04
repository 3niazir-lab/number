import type { Campaign } from './types';

export interface CampaignProgressMetrics {
  confirmed: number;
  notVerified: number;
  total: number;
  target: number | null;
  mode: 'target' | 'ratio';
  progressPercent: number;
  confirmedSharePercent: number;
  pendingSharePercent: number;
  remainingToTarget: number | null;
}

/**
 * Computes consistent progress metrics for a campaign card.
 * When target_count > 0 is set, progressPercent tracks confirmed_count vs target_count.
 * Otherwise, progressPercent tracks confirmed_count vs total_count.
 */
export function calculateCampaignProgress(
  campaign: Pick<
    Campaign,
    'confirmed_count' | 'not_verified_count' | 'total_count' | 'target_count'
  >
): CampaignProgressMetrics {
  const confirmed = Math.max(0, Number(campaign.confirmed_count ?? 0));
  const notVerified = Math.max(0, Number(campaign.not_verified_count ?? 0));
  const total = Math.max(confirmed + notVerified, Number(campaign.total_count ?? 0));
  const rawTarget =
    campaign.target_count !== null &&
    campaign.target_count !== undefined &&
    Number(campaign.target_count) > 0
      ? Math.floor(Number(campaign.target_count))
      : null;

  const confirmedSharePercent =
    total > 0 ? Math.min(100, Math.round((confirmed / total) * 100)) : 0;
  const pendingSharePercent =
    total > 0 ? Math.max(0, 100 - confirmedSharePercent) : 0;

  if (rawTarget !== null) {
    const progressPercent = Math.min(
      100,
      Math.round((confirmed / rawTarget) * 100)
    );
    return {
      confirmed,
      notVerified,
      total,
      target: rawTarget,
      mode: 'target',
      progressPercent,
      confirmedSharePercent,
      pendingSharePercent,
      remainingToTarget: Math.max(0, rawTarget - confirmed),
    };
  }

  return {
    confirmed,
    notVerified,
    total,
    target: null,
    mode: 'ratio',
    progressPercent: confirmedSharePercent,
    confirmedSharePercent,
    pendingSharePercent,
    remainingToTarget: null,
  };
}
