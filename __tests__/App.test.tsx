import { formatDuration } from '../src/models';

test('formatDuration', () => {
  expect(formatDuration(0)).toBe('0:00');
  expect(formatDuration(9.2)).toBe('0:10');
  expect(formatDuration(75)).toBe('1:15');
});
