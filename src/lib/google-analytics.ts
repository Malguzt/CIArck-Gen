// TODO: 012 — ../../docs/technicalDebt/DT-012-analitica-y-cobertura.md
// TODO: 014 — ../../docs/technicalDebt/DT-014-configuracion-y-empaquetado.md

import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { BlogPost } from './types';

export interface ArticleTraffic {
    views: number;
    engagementSeconds: number;
    keyEvents: number;
}

export interface TrafficComparison {
    current?: ArticleTraffic;
    previous?: ArticleTraffic;
}

interface AnalyticsRow {
    dimensionValues: { value: string }[];
    metricValues: { value: string }[];
}

const tokenEndpoint = 'https://oauth2.googleapis.com/token';

async function analyticsToken() {
    const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const credentials = JSON.parse(process.env.GA4_SERVICE_ACCOUNT_JSON || (keyFile ? await readFile(keyFile, 'utf8') : '{}'));
    if (!credentials.client_email || !credentials.private_key) throw new Error('GA4 service account is missing.');
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const header = encode({ alg: 'RS256', typ: 'JWT' });
    const claims = encode({
        iss: credentials.client_email,
        scope: 'https://www.googleapis.com/auth/analytics.readonly',
        aud: tokenEndpoint, iat: now, exp: now + 3600,
    });
    const unsigned = `${header}.${claims}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(credentials.private_key, 'base64url');
    const response = await fetch(tokenEndpoint, {
        method: 'POST',
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: `${unsigned}.${signature}`,
        }),
        signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`Google OAuth returned HTTP ${response.status}`);
    const { access_token } = await response.json();
    if (typeof access_token !== 'string') throw new Error('Google OAuth did not return a token.');
    return access_token;
}

function routeKey(url: URL) {
    const path = url.pathname.replace(/%[0-9a-f]{2}/gi, match => match.toUpperCase()).replace(/\/+$/, '') || '/';
    const identity = new URLSearchParams();
    for (const key of ['lang', 'p', 'page_id']) {
        const value = url.searchParams.get(key);
        if (value) identity.set(key, value);
    }
    return url.hostname.toLowerCase() + path + (identity.size ? `?${identity}` : '');
}

function sumTraffic(first: ArticleTraffic, second: ArticleTraffic): ArticleTraffic {
    return {
        views: first.views + second.views,
        engagementSeconds: first.engagementSeconds + second.engagementSeconds,
        keyEvents: first.keyEvents + second.keyEvents,
    };
}

function addTraffic(existing: ArticleTraffic | undefined, traffic: ArticleTraffic): ArticleTraffic {
    return existing ? sumTraffic(existing, traffic) : traffic;
}

async function getPeriod(property: string, token: string, hosts: string[], startDate: string, endDate: string) {
    const metricsByRoute = new Map<string, ArticleTraffic>();
    const limit = 10000;
    let offset = 0;
    let rowCount: number;
    do {
        const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                dateRanges: [{ startDate, endDate }],
                dimensions: [{ name: 'hostName' }, { name: 'pagePathPlusQueryString' }],
                metrics: [{ name: 'screenPageViews' }, { name: 'userEngagementDuration' }, { name: 'keyEvents' }],
                dimensionFilter: { filter: { fieldName: 'hostName', inListFilter: { values: hosts } } },
                orderBys: [{ dimension: { dimensionName: 'hostName' } }, { dimension: { dimensionName: 'pagePathPlusQueryString' } }],
                limit, offset,
            }),
            signal: AbortSignal.timeout(15000),
            cache: 'no-store',
        });
        if (!response.ok) throw new Error(`GA4 report returned HTTP ${response.status}`);
        const data: { rows?: AnalyticsRow[]; rowCount?: number } = await response.json();
        const rows = data.rows ?? [];
        for (const row of rows) {
            const [host, page] = row.dimensionValues.map(item => item.value);
            if (!hosts.includes(host.toLowerCase()) || !page.startsWith('/') || page.startsWith('//')) continue;
            const [views, engagementSeconds, keyEvents] = row.metricValues.map(item => Number(item.value));
            if (![views, engagementSeconds, keyEvents].every(Number.isFinite)) continue;
            const key = routeKey(new URL(`https://${host}${page}`));
            metricsByRoute.set(key, addTraffic(metricsByRoute.get(key), { views, engagementSeconds, keyEvents }));
        }
        rowCount = data.rowCount ?? rows.length;
        offset += rows.length;
        if (!rows.length) break;
    } while (offset < rowCount);
    return metricsByRoute;
}

export async function getArticleAnalytics(posts: BlogPost[], siteUrl = process.env.WORDPRESS_URL) {
    const articles = new Map<number, TrafficComparison>();
    const site: TrafficComparison = {};
    const homepage: TrafficComparison = {};
    const property = process.env.GA4_PROPERTY_ID?.trim();
    if (!property || !(process.env.GA4_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
        return { status: 'unconfigured' as const, articles, site, homepage, eligibleArticles: 0 };
    }
    if (!/^\d+$/.test(property)) throw new Error('GA4_PROPERTY_ID must be numeric.');

    const routes = new Map<string, number | null>();
    const hosts = new Set<string>();
    const eligible = new Set<number>();
    let siteHome: URL | undefined;
    if (siteUrl) {
        const url = new URL(siteUrl);
        if (['http:', 'https:'].includes(url.protocol)) {
            url.search = '';
            siteHome = url;
            hosts.add(url.hostname.toLowerCase());
        }
    }
    const linkRoute = (key: string, id: number) => {
        routes.set(key, routes.has(key) && routes.get(key) !== id ? null : id);
    };
    for (const post of posts) {
        if (!post.id || !post.link || post.status !== 'publish') continue;
        let url: URL;
        try { url = new URL(post.link); } catch { continue; }
        if (!url || !['http:', 'https:'].includes(url.protocol)) continue;
        eligible.add(post.id);
        hosts.add(url.hostname.toLowerCase());
        linkRoute(routeKey(url), post.id);
        if (post.lang && !url.searchParams.has('lang')) {
            url.searchParams.set('lang', post.lang);
            linkRoute(routeKey(url), post.id);
        }
    }
    if (hosts.size) {
        const token = await analyticsToken();
        const [current, previous] = await Promise.all([
            getPeriod(property, token, [...hosts], '28daysAgo', 'yesterday'),
            getPeriod(property, token, [...hosts], '56daysAgo', '29daysAgo'),
        ]);
        for (const [period, rows] of [['current', current], ['previous', previous]] as const) {
            for (const [route, value] of rows) {
                if (siteHome && route.startsWith(`${siteHome.hostname.toLowerCase()}/`)) {
                    site[period] = addTraffic(site[period], value);
                    const homepageRoute = routeKey(siteHome);
                    if (route === homepageRoute || (route.startsWith(`${homepageRoute}?lang=`) && !route.includes('&'))) {
                        homepage[period] = addTraffic(homepage[period], value);
                    }
                }
                const id = routes.get(route);
                if (!id) continue;
                const article = articles.get(id) ?? {};
                article[period] = addTraffic(article[period], value);
                articles.set(id, article);
            }
        }
    }
    return { status: 'ready' as const, articles, site, homepage, eligibleArticles: eligible.size };
}
