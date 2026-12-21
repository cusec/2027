// Describe the shape of the recap data our frontend files share.
// TypeScript checks these types while we work on the code.
// They do not check database values or replace the backend's login checks.

// These types describe the fields our components expect to receive.
// TypeScript uses them to catch mistakes while we code. They do not check
// incoming API data at runtime or verify a user's login.
export type Character = { name: string; description: string; imagePath: string };
export type Points = {
  collected: number | null;
  redeemed: number | null;
  remaining: number;
  basis?: string;
};
export type Reward = { id: string; name: string; cost: number };
export type Recap = {
  displayName: string;
  character: Character;
  points: Points;
  rewards: Reward[];
  isDemo: boolean;
  edition?: string;
  previewNotice?: string;
  exploration?: { activities: number; categories: number; mostExplored: string[] };
  comparison?: { percentFewerClaims: number | null; peerCount: number };
  collectibles?: {
    collected: number;
    missing: number;
    total: number;
    items: { id: string; name: string; collected: boolean }[];
  };
  // A live recap must carry the backend's approval state into batch preparation.
  // Demo previews can still render, but unresolved live totals must not be sent.
  quality?: { ready_to_email: boolean; historical_points_verified: boolean };
};
