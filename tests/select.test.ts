import { describe, expect, it } from 'vitest';
import { filterOptions, moveIndex } from '../src/ui/Select';

const opts = [{ value: '', label: 'Walk-in customer' }, { value: 'r', label: 'रमेश वर्मा' }, { value: 's', label: 'Sharma ji' }];

describe('the app dropdown', () => {
  it('arrow keys move and wrap; Home and End jump', () => {
    expect(moveIndex(0, 'ArrowDown', 3)).toBe(1);
    expect(moveIndex(2, 'ArrowDown', 3)).toBe(0);
    expect(moveIndex(0, 'ArrowUp', 3)).toBe(2);
    expect(moveIndex(1, 'Home', 3)).toBe(0);
    expect(moveIndex(1, 'End', 3)).toBe(2);
    expect(moveIndex(1, 'a', 3)).toBe(1);
  });
  it('search finds by any part of the name, in either script, ignoring case', () => {
    expect(filterOptions(opts, 'sharma').map((o) => o.value)).toEqual(['s']);
    expect(filterOptions(opts, 'रमेश').map((o) => o.value)).toEqual(['r']);
    expect(filterOptions(opts, '').length).toBe(3);
  });
});

describe('typing a new name in the dropdown offers to add it', () => {
  it('a name not on the list is offered; an existing one, or nothing typed, is not', async () => {
    const { newName } = await import('../src/ui/Select');
    expect(newName(opts, 'Mohan ji')).toBe('Mohan ji');
    expect(newName(opts, ' sharma JI ')).toBeNull();
    expect(newName(opts, '  ')).toBeNull();
  });
});
