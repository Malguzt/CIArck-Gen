import fs from 'fs';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { contentHash, recordMetric, trendHeadlineId } from './model-metrics';
import { profilesService } from './profiles';
import { openRouterService } from './openrouter';

const DATA_DIR = path.join(process.cwd(), 'data');
const TRENDS_FILE = path.join(DATA_DIR, 'trends.json');

export interface TrendHeadline {
    title: string;
    score: number;
    reason: string;
}

export interface TrendItem {
    title: string;
    link: string;
    pubDate: string;
    description?: string;
    source?: string;
    context?: string;
    category?: string;
    editorAnalysis?: {
        relatedTopic: string;
        proposedTitles: TrendHeadline[];
        filteredCount?: number;
    };
}

const TRENDS_CACHE_VERSION = 3;
const NEWS_API_KEY = process.env.NEWS_API_KEY;
const GOOGLE_NEWS_BASE_URL = 'https://news.google.com/rss/search';

const GLOBAL_TRAVEL_REMOTE_CATEGORIES = [
    { label: 'Travel', query: 'travel industry OR tourism trends OR travel demand' },
    { label: 'Remote Work', query: 'remote work OR work from anywhere OR distributed teams' },
    { label: 'Insurance', query: 'travel insurance OR health insurance for expats OR international coverage' },
    { label: 'Technology', query: 'travel technology OR ai for travel OR digital tools for nomads' },
    { label: 'Migration Law', query: 'immigration law updates OR visa policy changes OR border rules' },
    { label: 'Destinations', query: 'top destinations OR emerging destinations OR tourism recovery' },
    { label: 'Tourism Events', query: 'tourism event OR travel expo OR international tourism fair' },
    { label: 'Digital Nomads', query: 'digital nomad visa OR nomad communities OR remote worker relocation' },
];

export class NewsService {

    private ensureDataDir() {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
        }
    }

    async getTrends(): Promise<TrendItem[]> {
        this.ensureDataDir();
        const CACHE_HOURS = 24;

        if (fs.existsSync(TRENDS_FILE)) {
            try {
                const data = JSON.parse(fs.readFileSync(TRENDS_FILE, 'utf-8'));
                if (data.version === TRENDS_CACHE_VERSION && data.updatedAt && data.trends) {
                    const ageInHours = (new Date().getTime() - new Date(data.updatedAt).getTime()) / (1000 * 60 * 60);
                    if (ageInHours < CACHE_HOURS) {
                        return data.trends;
                    }
                }
            } catch (error) {
                console.warn('Failed to read trends cache, refreshing...', error);
            }
        }

        const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });

        try {
            const feedResults = await Promise.all(
                GLOBAL_TRAVEL_REMOTE_CATEGORIES.map(async ({ label, query }) => {
                    const rssUrl = `${GOOGLE_NEWS_BASE_URL}?q=${encodeURIComponent(query)}&hl=en&gl=US&ceid=US:en`;
                    const response = await fetch(rssUrl, {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                        }
                    });

                    if (!response.ok) {
                        throw new Error(`Failed to fetch category ${label}: ${response.status} ${response.statusText}`);
                    }

                    const xmlData = await response.text();
                    const jObj = parser.parse(xmlData);
                    const items = jObj.rss?.channel?.item;
                    if (!items) return [] as TrendItem[];

                    const parsedItems = (Array.isArray(items) ? items : [items])
                        .slice(0, 12)
                        .map((item: any) => ({
                            title: item.title || '',
                            link: item.link || '#',
                            pubDate: item.pubDate || new Date().toUTCString(),
                            description: item.description || '',
                            source: typeof item.source === 'string' ? item.source : item.source?.['#text'] || 'Google News',
                            category: label,
                        }))
                        .filter((item: TrendItem) => Boolean(item.title && item.link));

                    return parsedItems;
                })
            );

            const allItems = feedResults.flat();
            const uniqueMap = new Map<string, TrendItem>();

            for (const item of allItems) {
                const key = `${item.title.toLowerCase()}|${item.link}`;
                if (!uniqueMap.has(key)) {
                    uniqueMap.set(key, item);
                }
            }

            let finalTrends = Array.from(uniqueMap.values())
                .sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime())
                .slice(0, 80);

            if (finalTrends.length > 0) {
                try {
                    const topTrends = finalTrends.slice(0, 15);
                    const titles = topTrends.map(t => t.title);
                    const contextMap = await openRouterService.getTrendsContext(titles);
                    
                    finalTrends.forEach(t => {
                        if (contextMap[t.title]) {
                            t.context = contextMap[t.title];
                        }
                    });

                    const enrichedTopTrends = topTrends.filter(t => t.context).map(t => ({
                        title: t.title,
                        context: t.context!
                    }));

                    const profiles = await profilesService.getProfiles();
                    const editor = profiles.find(profile => /editor/i.test(profile.role));
                    const editorAnalysisMap = await openRouterService.generateEditorAnalysisForTrends(enrichedTopTrends, editor);

                    finalTrends.forEach(t => {
                        if (editorAnalysisMap[t.title]) {
                            t.editorAnalysis = editorAnalysisMap[t.title];
                        }
                    });
                    const reviewed = finalTrends.filter(trend => trend.editorAnalysis);
                    if (reviewed.length) {
                        recordMetric({
                            kind: 'headlineBatch',
                            batchId: contentHash(JSON.stringify([new Date().toISOString(), editorAnalysisMap])),
                            analyzed: reviewed.length,
                            filtered: reviewed.reduce((total, trend) => total + (trend.editorAnalysis?.filteredCount ?? 0), 0),
                            headlines: reviewed.flatMap(trend => (trend.editorAnalysis?.proposedTitles ?? []).map((headline, index) => ({
                                id: trendHeadlineId(trend.link, headline.title), rank: index + 1, score: headline.score, category: trend.category,
                            }))),
                        });
                    }
                } catch (err) {
                    console.error("Failed to enrich trends with context and analysis", err);
                }
            }

            // Replace the cache atomically, even when another user owns the old file.
            const tempFile = `${TRENDS_FILE}.${randomUUID()}.tmp`;
            try {
                fs.writeFileSync(tempFile, JSON.stringify({
                    version: TRENDS_CACHE_VERSION,
                    updatedAt: new Date().toISOString(),
                    trends: finalTrends
                }, null, 2), { flag: 'wx' });
                fs.renameSync(tempFile, TRENDS_FILE);
            } catch (err) {
                console.error("Failed to save trends.json:", err);
                try {
                    fs.rmSync(tempFile, { force: true });
                } catch (cleanupError) {
                    console.warn('Failed to remove temporary trends cache:', cleanupError);
                }
            }

            return finalTrends;

        } catch (error) {
            console.warn('Failed to fetch categorized global news, using fallback data:', error);
            // Fallback data so the UI doesn't look empty
            return [
                {
                    title: "Artificial Intelligence",
                    link: "https://trends.google.com/trends/explore?q=Artificial+Intelligence",
                    pubDate: new Date().toUTCString(),
                    source: "Fallback Data",
                    category: "Technology"
                },
                {
                    title: "Digital Nomad Visas",
                    link: "https://news.google.com/search?q=digital+nomad+visa",
                    pubDate: new Date().toUTCString(),
                    source: "Fallback Data",
                    category: "Digital Nomads"
                },
                {
                    title: "Global Tourism Recovery",
                    link: "https://news.google.com/search?q=global+tourism+recovery",
                    pubDate: new Date().toUTCString(),
                    source: "Fallback Data",
                    category: "Travel"
                }
            ];
        }
    }

    // Placeholder for NewsAPI if we want to add it later
    async getNews(_query: string): Promise<TrendItem[]> {
        if (!NEWS_API_KEY) {
            console.warn("NEWS_API_KEY not set");
            return [];
        }
        // Implementation for NewsAPI would go here
        return [];
    }
}

export const newsService = new NewsService();
