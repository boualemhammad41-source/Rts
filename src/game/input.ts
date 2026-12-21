export interface TapRecord {
  t: number;
  type: string;
  id: number;
}

export function isDoubleTap(previous: TapRecord | null, now: number, type: string, id: number, maxDelay = 380) {
  return previous !== null && now - previous.t >= 0 && now - previous.t < maxDelay && previous.type === type && previous.id === id;
}
