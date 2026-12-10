import { afterEach, describe, expect, it, vi } from 'vitest';
import { privilegeEntry } from '../../../src/Resources/app/shopcockpit/src/privileges.ts';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('privilegeEntry', () => {
    it('stores exactly the roles the administration registers', async () => {
        const addPrivilegeMappingEntry = vi.fn();
        vi.stubGlobal('Shopware', { Service: () => ({ addPrivilegeMappingEntry }) });

        await import('../../../src/Resources/app/administration/src/acl/index.js');
        const administration = addPrivilegeMappingEntry.mock.calls[0][0];

        expect(privilegeEntry.category).toBe(administration.category);
        expect(privilegeEntry.key).toBe(administration.key);
        expect(privilegeEntry.roles).toEqual(administration.roles);
    });
});
