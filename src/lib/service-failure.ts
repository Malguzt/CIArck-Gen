export type ServiceFailureKind = 'network' | 'timeout' | 'rate_limit' | 'unavailable' | 'configuration' | 'invalid_response';

export class ServiceFailure extends Error {
    constructor(readonly service: 'OpenRouter' | 'WordPress', readonly kind: ServiceFailureKind,
        readonly status?: number, readonly retryAt?: number, options?: ErrorOptions) {
        super(`${service}: ${kind}${status ? ` (HTTP ${status})` : ''}`, options);
    }

    get retryable() {
        return ['network', 'timeout', 'rate_limit', 'unavailable'].includes(this.kind);
    }
}

export function httpFailure(service: ServiceFailure['service'], response: Response) {
    const { status } = response;
    const kind = status === 429 ? 'rate_limit' : status === 408 || status === 504 ? 'timeout' :
        status >= 500 ? 'unavailable' : [401, 402, 403].includes(status) ? 'configuration' : 'invalid_response';
    const value = response.headers.get('retry-after')?.trim();
    const retryAt = !value ? undefined : /^\d+(?:\.\d+)?$/.test(value)
        ? Date.now() + Number(value) * 1000 : Date.parse(value);
    return new ServiceFailure(service, kind, status, Number.isFinite(retryAt) ? retryAt : undefined);
}

export async function serviceFetch(service: ServiceFailure['service'], url: string, init: RequestInit) {
    try {
        return await fetch(url, init);
    } catch (error) {
        const timedOut = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
        throw new ServiceFailure(service, timedOut ? 'timeout' : 'network', undefined, undefined, { cause: error });
    }
}
