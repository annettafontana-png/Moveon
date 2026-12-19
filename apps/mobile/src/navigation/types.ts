import type { CategoryKey } from '../theme';
import type { Place } from '../places';

export type RootStackParamList = {
  Tabs: undefined;
  Results: { from: Place; to: Place; passengers: number; category?: CategoryKey };
};
