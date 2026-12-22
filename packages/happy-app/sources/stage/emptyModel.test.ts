import { describe, expect, it } from 'vitest';
import { emptyStageCopy } from './emptyModel';

describe('emptyStageCopy', () => {
    it('no machine online wins', () => {
        expect(emptyStageCopy({ machineOnline: false, working: 3, needs: 1 })).toEqual({ kind: 'noMachine' });
    });
    it('counts working and needs-you', () => {
        expect(emptyStageCopy({ machineOnline: true, working: 2, needs: 1 })).toEqual({ kind: 'busy', working: 2, needs: 1 });
    });
    it('is quiet otherwise', () => {
        expect(emptyStageCopy({ machineOnline: true, working: 0, needs: 0 })).toEqual({ kind: 'quiet' });
    });
});
