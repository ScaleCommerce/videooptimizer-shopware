import { FAKE_API } from '../playwright.config';

export const LIBRARY = '11111111-1111-4111-8111-111111111111';
export const V_ALPHA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const V_BRAVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const V_BUSY = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const V_UNKNOWN = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

export async function control(body: Record<string, unknown>): Promise<void> {
    const response = await fetch(`${FAKE_API}/__control`, { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`fake API control failed: ${response.status}`);
}

export async function fakeState(): Promise<any> {
    return (await fetch(`${FAKE_API}/__state`)).json();
}
