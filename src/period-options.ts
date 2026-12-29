import type { Option } from './controls';
import { monthLabel, offsetMonth } from './utils';
export function periodOptions(selected: string, minPeriod: string) {
  const options: Option[] = [];
  const earlier = offsetMonth(selected, -18);
  for (let p = earlier < minPeriod ? minPeriod : earlier, i = 0; i < 49; i++, p = offsetMonth(p, 1))
    options.push({ value: p, label: monthLabel(p) });
  return options;
}
