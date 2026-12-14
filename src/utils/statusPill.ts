import type { MinecraftStatus } from '../config/siteConfig';

export interface StatusPillStyle {
  /** pill class, e.g. "pill-yellow" */
  pill: string;
  /** status dot class, e.g. "status-dot-live" */
  dot: string;
}

/** map a minecraft status to the pill and dot classes used across the page */
export function getStatusPillStyle(status: MinecraftStatus): StatusPillStyle {
  switch (status) {
    case 'online':
      return { pill: 'pill-yellow', dot: 'status-dot-live' };
    case 'maintenance':
      return { pill: 'pill-brown', dot: 'status-dot-warm' };
    case 'in-progress':
    default:
      return { pill: 'pill-yellow', dot: 'status-dot-warm' };
  }
}
