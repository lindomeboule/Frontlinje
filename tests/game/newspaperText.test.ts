import { against, nationList } from '../../src/game/ui/Newspaper';

const NAMES: Record<number, string> = { 0: 'Kingdom of Westwick', 1: 'Poland', 2: 'Empire of Eastmark' };
const nameOf = (id: number): string => NAMES[id];

describe('paper nation text', () => {
  it('lists one, two and three nations', () => {
    expect(nationList([1], nameOf)).toBe('Poland');
    expect(nationList([1, 0], nameOf)).toBe('Poland and the Kingdom of Westwick');
    expect(nationList([1, 0, 2], nameOf)).toBe('Poland, the Kingdom of Westwick and the Empire of Eastmark');
  });
  it('puts "the" on titled names in a war line', () => {
    expect(against('Kingdom of Westwick', 'Empire of Eastmark')).toBe('The Kingdom of Westwick against the Empire of Eastmark');
    expect(against('Poland', 'Kingdom of Westwick')).toBe('Poland against the Kingdom of Westwick');
  });
});
