/**
 * Lets the administration's error helpers (`helper/api-error.js`) judge ShopCockpit's errors.
 *
 * Those helpers read an axios error: `response.status` and the JSON body as `response.data`.
 * `ctx.shopware.action` rejects with an `Error` that carries `statusCode` and the parsed JSON as
 * `body` instead. Converting the one into the other keeps a single set of rules for both
 * surfaces. An error without a status (the browser's network failure) gets no `response`, which
 * is how the helpers recognise it.
 */

import { apiErrorKind } from '../../administration/src/helper/api-error.js';

export type ApiErrorKind =
    | 'tokenMissing'
    | 'invalidBaseUrl'
    | 'tokenRejected'
    | 'privilege'
    | 'unavailable';

/** The kinds whose cure is in the plugin configuration (the token or the API address). */
export const CONFIGURATION_KINDS: readonly ApiErrorKind[] = [
    'tokenMissing',
    'invalidBaseUrl',
    'tokenRejected',
];

export interface AdminStyleError {
    message: string;
    response?: { status: number; data: unknown };
}

export function toAdminError(error: unknown): AdminStyleError {
    const message = error instanceof Error ? error.message : '';
    if (!error || typeof error !== 'object') {
        return { message };
    }

    const { statusCode, body } = error as {
        statusCode?: unknown;
        body?: unknown;
    };
    if (typeof statusCode !== 'number') {
        return { message };
    }

    return { message, response: { status: statusCode, data: body } };
}

type ApiErrorBody = { errors?: Array<{ detail?: unknown }> } | null | undefined;

/** The API's own reason (`errors[0].detail`), or null when it gave none. */
export function apiErrorDetail(error: unknown): string | null {
    const body = toAdminError(error).response?.data as ApiErrorBody;
    const detail = body?.errors?.[0]?.detail;
    return typeof detail === 'string' && detail !== '' ? detail : null;
}

/** Why a proxy call failed, for the configuration notice; see `apiErrorKind`. */
export function classifyApiError(error: unknown): {
    kind: ApiErrorKind;
    detail: string | null;
} {
    return apiErrorKind(toAdminError(error)) as {
        kind: ApiErrorKind;
        detail: string | null;
    };
}
