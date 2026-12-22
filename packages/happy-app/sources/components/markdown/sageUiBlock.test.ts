import { describe, expect, it } from 'vitest';

import { parseSageUiBlock } from './sageUiBlock';

describe('parseSageUiBlock', () => {
    it('normalises the legacy bars form into one series', () => {
        const block = parseSageUiBlock('{"kind":"chart","title":"Weekly","bars":[{"label":"Mon","value":3}]}');
        expect(block).toEqual({ kind: 'chart', type: 'bar', title: 'Weekly', unit: undefined, x: ['Mon'], series: [{ name: 'Weekly', data: [3] }] });
    });

    it('parses a multi-series chart with x labels, a unit and a type', () => {
        const block = parseSageUiBlock('{"kind":"chart","type":"line","title":"Revenue","unit":"$","x":["W1","W2"],"series":[{"name":"Collected","data":[10,12]},{"name":"Refunded","data":[1,0]}],"stacked":false}');
        expect(block).toMatchObject({ kind: 'chart', type: 'line', unit: '$', x: ['W1', 'W2'], stacked: false });
        expect((block as any).series).toHaveLength(2);
    });

    it('defaults an unknown chart type to bar and accepts numeric x labels', () => {
        expect(parseSageUiBlock('{"kind":"chart","type":"radar","x":[2024,2025],"series":[{"name":"a","data":[1,2]}]}')).toMatchObject({ type: 'bar', x: ['2024', '2025'] });
    });

    it('rejects a series that does not cover every x label, a non-number, or a seventh series', () => {
        expect(parseSageUiBlock('{"kind":"chart","x":["a","b"],"series":[{"name":"s","data":[1]}]}')).toBeNull();
        expect(parseSageUiBlock('{"kind":"chart","x":["a"],"series":[{"name":"s","data":["1"]}]}')).toBeNull();
        const seven = JSON.stringify({ kind: 'chart', x: ['a'], series: Array.from({ length: 7 }, (_, i) => ({ name: `s${i}`, data: [i] })) });
        expect(parseSageUiBlock(seven)).toBeNull();
    });

    it('rejects numbers past 1e15 so chart arithmetic cannot overflow', () => {
        expect(parseSageUiBlock('{"kind":"chart","x":["a"],"series":[{"name":"s","data":[1e300]}]}')).toBeNull();
        expect(parseSageUiBlock('{"kind":"metric","items":[{"label":"x","value":"1","trend":[1,1e16]}]}')).toMatchObject({ items: [{ trend: undefined }] });
    });

    it('a pie takes exactly one series', () => {
        expect(parseSageUiBlock('{"kind":"chart","type":"pie","x":["a","b"],"series":[{"name":"share","data":[3,1]}]}')).toMatchObject({ type: 'pie' });
        expect(parseSageUiBlock('{"kind":"chart","type":"pie","x":["a"],"series":[{"name":"s","data":[1]},{"name":"t","data":[2]}]}')).toBeNull();
    });

    it('parses metric tiles with delta, tone and a bounded trend', () => {
        const block = parseSageUiBlock('{"kind":"metric","items":[{"label":"Collected","value":"$12.4k","delta":"+8%","tone":"up","trend":[1,2,3]},{"label":"Installs","value":"342","tone":"sideways"}]}');
        expect(block).toEqual({ kind: 'metric', items: [
            { label: 'Collected', value: '$12.4k', delta: '+8%', tone: 'up', trend: [1, 2, 3] },
            { label: 'Installs', value: '342', delta: undefined, tone: undefined, trend: undefined },
        ] });
        expect(parseSageUiBlock('{"kind":"metric","items":[{"label":"x","value":"1","trend":[1,"2"]}]}')).toMatchObject({ items: [{ trend: undefined }] });
    });

    it('parses a card and defaults its accent', () => {
        expect(parseSageUiBlock('{"kind":"card","title":"Heads up"}')).toEqual({
            kind: 'card', title: 'Heads up', body: undefined, accent: 'default',
        });
    });

    it('keeps a known accent and drops an unknown one', () => {
        expect(parseSageUiBlock('{"kind":"card","title":"x","accent":"danger"}')).toMatchObject({ accent: 'danger' });
        expect(parseSageUiBlock('{"kind":"card","title":"x","accent":"neon"}')).toMatchObject({ accent: 'default' });
    });

    it('parses a checklist, treating a missing done as false', () => {
        expect(parseSageUiBlock('{"kind":"checklist","items":[{"label":"a"},{"label":"b","done":true}]}')).toEqual({
            kind: 'checklist',
            title: undefined,
            items: [{ label: 'a', done: false }, { label: 'b', done: true }],
        });
    });

    it('parses stats and links', () => {
        expect(parseSageUiBlock('{"kind":"stat","items":[{"label":"Open","value":"12"}]}')).toMatchObject({ kind: 'stat' });
        expect(parseSageUiBlock('{"kind":"link","url":"https://x.com","title":"X"}')).toMatchObject({ kind: 'link' });
    });

    it('rejects malformed JSON', () => {
        expect(parseSageUiBlock('{not json')).toBeNull();
    });

    it('rejects an unknown kind', () => {
        expect(parseSageUiBlock('{"kind":"hologram","x":1}')).toBeNull();
    });

    it('rejects a chart with a non-numeric value', () => {
        expect(parseSageUiBlock('{"kind":"chart","bars":[{"label":"Mon","value":"three"}]}')).toBeNull();
    });

    it('rejects a chart with a NaN or Infinity value', () => {
        expect(parseSageUiBlock('{"kind":"chart","bars":[{"label":"Mon","value":1e999}]}')).toBeNull();
    });

    it('rejects an empty bars array', () => {
        expect(parseSageUiBlock('{"kind":"chart","bars":[]}')).toBeNull();
    });

    it('rejects a card with no title', () => {
        expect(parseSageUiBlock('{"kind":"card","body":"orphan"}')).toBeNull();
    });

    it('rejects a whitespace-only title', () => {
        expect(parseSageUiBlock('{"kind":"card","title":"   "}')).toBeNull();
    });

    it('keeps a copy block verbatim, trimming only its ends', () => {
        expect(parseSageUiBlock(JSON.stringify({ kind: 'copy', label: 'Session ID', text: '\ncmw57 ylsk\n  two\n' })))
            .toEqual({ kind: 'copy', label: 'Session ID', text: 'cmw57 ylsk\n  two' });
    });

    it('rejects an empty or oversized copy block', () => {
        expect(parseSageUiBlock('{"kind":"copy","text":"  "}')).toBeNull();
        expect(parseSageUiBlock(JSON.stringify({ kind: 'copy', text: 'x'.repeat(8001) }))).toBeNull();
    });

    it('rejects a javascript: link', () => {
        expect(parseSageUiBlock('{"kind":"link","url":"javascript:alert(1)","title":"tap"}')).toBeNull();
    });

    it('rejects a file: image but allows a data: image', () => {
        expect(parseSageUiBlock('{"kind":"image","url":"file:///etc/passwd"}')).toBeNull();
        expect(parseSageUiBlock('{"kind":"image","url":"data:image/png;base64,iVBOR"}')).toMatchObject({ kind: 'image' });
    });

    it('rejects a top-level array', () => {
        expect(parseSageUiBlock('[{"kind":"card","title":"x"}]')).toBeNull();
    });

    it('rejects one bad row inside an otherwise valid list', () => {
        expect(parseSageUiBlock('{"kind":"checklist","items":[{"label":"ok"},{"nope":1}]}')).toBeNull();
    });

    it('caps a very long list rather than rendering thousands of rows', () => {
        const items = Array.from({ length: 500 }, (_, i) => ({ label: `item ${i}` }));
        const block = parseSageUiBlock(JSON.stringify({ kind: 'checklist', items }));
        expect(block && block.kind === 'checklist' && block.items.length).toBe(50);
    });

    it('caps a pathological label', () => {
        const block = parseSageUiBlock(JSON.stringify({ kind: 'card', title: 'a'.repeat(5000) }));
        expect(block && block.kind === 'card' && block.title.length).toBe(500);
    });
});
