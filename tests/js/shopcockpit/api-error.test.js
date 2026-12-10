import { describe, expect, it } from 'vitest';
import { classifyApiError, toAdminError } from '../../../src/Resources/app/shopcockpit/src/apiError.ts';

// What ShopCockpit's ctx.shopware.action rejects with: an Error with statusCode and the JSON body.
function shopcockpitError(statusCode, body, message = 'HTTP error') {
    return Object.assign(new Error(message), { statusCode, body });
}

describe('toAdminError', () => {
    it('turns statusCode and body into the axios shape the administration helpers read', () => {
        const body = { errors: [{ code: 'X', detail: 'Nope' }] };

        expect(toAdminError(shopcockpitError(502, body, 'Nope'))).toEqual({
            message: 'Nope',
            response: { status: 502, data: body },
        });
    });

    it('leaves out the response for an error without a status, as for a network failure', () => {
        expect(toAdminError(new TypeError('Failed to fetch'))).toEqual({ message: 'Failed to fetch' });
    });

    it('accepts anything that was thrown', () => {
        expect(toAdminError(undefined)).toEqual({ message: '' });
        expect(toAdminError('boom')).toEqual({ message: '' });
    });
});

describe('classifyApiError', () => {
    it.each([
        ['SCALECOMMERCE_VO__API_TOKEN_MISSING', 400, 'tokenMissing'],
        ['SCALECOMMERCE_VO__INVALID_BASE_URL', 400, 'invalidBaseUrl'],
        ['SCALECOMMERCE_VO__API_TOKEN_REJECTED', 502, 'tokenRejected'],
    ])('reads the proxy code %s as %s', (code, status, kind) => {
        const error = shopcockpitError(status, { errors: [{ status: String(status), code, detail: 'x' }] });

        expect(classifyApiError(error)).toEqual({ kind, detail: null });
    });

    it('reads a 403 from Shopware as the missing permission', () => {
        const error = shopcockpitError(403, { errors: [{ code: 'FRAMEWORK__MISSING_PRIVILEGE_ERROR' }] });

        expect(classifyApiError(error).kind).toBe('privilege');
    });

    it('reads ShopCockpit refusing a user restricted to sales channels as the missing permission', () => {
        const error = shopcockpitError(403, { message: 'Restricted', code: 'SALES_CHANNEL_SCOPE_RESTRICTED' });

        expect(classifyApiError(error).kind).toBe('privilege');
    });

    it('passes the server detail on for anything else', () => {
        const error = shopcockpitError(502, { errors: [{ code: 'SCALECOMMERCE_VO__API_TOKEN_FORBIDDEN', detail: 'Plan limit' }] });

        expect(classifyApiError(error)).toEqual({ kind: 'unavailable', detail: 'Plan limit' });
    });

    it('falls back to the message when ShopCockpit itself answered without a Shopware error list', () => {
        const error = shopcockpitError(504, { message: 'Upstream request timed out' }, 'Upstream request timed out');

        expect(classifyApiError(error)).toEqual({ kind: 'unavailable', detail: 'Upstream request timed out' });
    });

    it('drops the browser message of a network failure', () => {
        expect(classifyApiError(new TypeError('Failed to fetch'))).toEqual({ kind: 'unavailable', detail: null });
    });
});
