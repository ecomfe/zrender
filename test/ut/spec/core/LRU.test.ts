import LRU from '../../../../src/core/LRU';

describe('lru', function () {
    it('keeps entries independent after eviction, clear and refill', function () {
        const lru = new LRU<string>(2);
        lru.put('a', 'old a');
        lru.put('b', 'old b');
        expect(lru.put('c', 'old c')).toBe('old a');
        lru.clear();

        lru.put('a', 'new a');
        lru.put('b', 'new b');
        expect(lru.get('a')).toBe('new a');
        expect(lru.put('c', 'new c')).toBe('new b');
        expect(lru.get('b')).toBeUndefined();
        expect(lru.get('a')).toBe('new a');
        expect(lru.get('c')).toBe('new c');
        expect(lru.len()).toBe(2);
    });

    it('Basic', function () {
        var lru = new LRU<string>(5);

        for (var i = 0; i < 5; i++) {
            lru.put(i, 'val' + i);
        }
        expect(lru.len()).toBe(5);

        expect(lru.get(3)).toBe('val3');
        expect(lru.get(4)).toBe('val4');
        expect(lru.get(0)).toBe('val0');
        expect(lru.get(1)).toBe('val1');

        lru.put(6, 'val6');
        expect(lru.get(2)).toBeUndefined();
        lru.put(7, 'val7');
        expect(lru.get(3)).toBeUndefined();

        lru.clear();
        expect(lru.len()).toBe(0);
        expect(lru.get(1)).toBeUndefined();
    });
});