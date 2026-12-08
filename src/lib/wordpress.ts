import { httpFailure, serviceFetch, ServiceFailure } from './service-failure';
// TODO: 005 — ../../docs/technicalDebt/DT-005-adaptador-wordpress.md

import { BlogPost, Comment, MediaItem, WordPressAuthor } from './types';
import { observePublishedSchedules } from './model-metrics';
import { TrendItem } from './news';

const WP_URL = process.env.WORDPRESS_URL;
const WP_USER = process.env.WORDPRESS_USERNAME;
const WP_APP_PASSWORD = process.env.WORDPRESS_APP_PASSWORD;

export class WordPressService {
    private baseUrl: string;
    private authHeader: string;

    constructor() {
        this.baseUrl = WP_URL ? (WP_URL.endsWith('/') ? WP_URL : `${WP_URL}/`) : '';

        if (WP_USER && WP_APP_PASSWORD) {
            const token = Buffer.from(`${WP_USER}:${WP_APP_PASSWORD}`).toString('base64');
            this.authHeader = `Basic ${token}`;
        } else {
            this.authHeader = '';
            console.warn('WordPress credentials not fully set.');
        }
    }

    private getApiUrl(endpoint: string): string {
        return `${this.baseUrl}wp-json/wp/v2/${endpoint}`;
    }

    private mapPost(post: {
        id: number; status: BlogPost['status']; title?: { rendered: string; raw?: string };
        content?: { rendered: string; raw?: string }; author?: number; date?: string; date_gmt?: string; link?: string;
        lang?: string; translations?: Record<string, number>; featured_media?: number;
        _embedded?: { 'wp:featuredmedia'?: { source_url?: string }[] };
    }, editable = false): BlogPost {
        return {
            id: post.id,
            title: (editable ? post.title?.raw ?? post.title?.rendered : post.title?.rendered) ?? '',
            content: (editable ? post.content?.raw ?? post.content?.rendered : post.content?.rendered) ?? '',
            status: post.status,
            authorId: post.author,
            date: post.date,
            link: post.link,
            dateGmt: post.date_gmt ? `${post.date_gmt.replace(/Z$/, '')}Z` : undefined,
            lang: post.lang || undefined,
            translations: post.translations,
            featured_media: post.featured_media,
            featured_media_url: post._embedded?.['wp:featuredmedia']?.[0]?.source_url || '',
        };
    }

    private async requestPost(endpoint: string, changes?: object, editable = false): Promise<BlogPost> {
        if (!this.baseUrl || !this.authHeader) throw new Error('WordPress API credentials or URL missing.');
        const response = await fetch(this.getApiUrl(endpoint), {
            cache: 'no-store',
            signal: AbortSignal.timeout(15000),
            headers: { Authorization: this.authHeader, 'Content-Type': 'application/json' },
            ...(changes && { method: 'POST', body: JSON.stringify(changes) }),
        });
        if (!response.ok) throw new Error(`WordPress returned HTTP ${response.status} for ${endpoint.split('?')[0]}.`);
        return this.mapPost(await response.json(), editable);
    }

    getPost(id: number): Promise<BlogPost> {
        return this.requestPost(`posts/${id}?context=edit`);
    }

    getEditablePost(id: number): Promise<BlogPost> {
        return this.requestPost(`posts/${id}?context=edit`, undefined, true);
    }

    updatePostContent(id: number, content: { title: string; content: string }): Promise<BlogPost> {
        return this.requestPost(`posts/${id}?context=edit`, { title: content.title, content: content.content }, true);
    }

    setPublicationDate(id: number, dateGmt: string, status: 'publish' | 'future'): Promise<BlogPost> {
        return this.requestPost(`posts/${id}`, { status, date_gmt: dateGmt });
    }

    private async getCollection<T>(endpoint: string, maxPages = Infinity): Promise<{ items: T[]; total: number }> {
        if (!this.baseUrl || !this.authHeader) throw new ServiceFailure('WordPress', 'configuration');
        const items: T[] = [];
        let pages = 1;
        let total = 0;
        for (let page = 1; page <= Math.min(pages, maxPages); page++) {
            const response = await serviceFetch('WordPress', this.getApiUrl(`${endpoint}&per_page=100&page=${page}`), {
                headers: { Authorization: this.authHeader },
                signal: AbortSignal.timeout(15000),
                cache: 'no-store',
            });
            if (!response.ok) throw httpFailure('WordPress', response);
            const batch = await response.json().catch(() => undefined);
            if (!Array.isArray(batch)) throw new ServiceFailure('WordPress', 'invalid_response', response.status);
            items.push(...batch);
            pages = Number(response.headers.get('x-wp-totalpages')) || 1;
            total = Number(response.headers.get('x-wp-total')) || items.length;
        }
        return { items, total };
    }

    async getAuthors(): Promise<WordPressAuthor[]> {
        const { items } = await this.getCollection<WordPressAuthor>('users?who=authors&context=edit&_fields=id,name');
        return items;
    }

    setPostAuthor(postId: number, authorId: number): Promise<BlogPost> {
        return this.requestPost(`posts/${postId}`, { author: authorId });
    }

    async getPublishedVersions(): Promise<BlogPost[]> {
        const { items } = await this.getCollection<Parameters<WordPressService['mapPost']>[0]>(
            'posts?status=publish&_fields=id,title,content,status,date,author,lang,translations,link',
        );
        return items.map(post => this.mapPost(post));
    }

    async getEditorialPosts(): Promise<BlogPost[]> {
        const { items } = await this.getCollection<Parameters<WordPressService['mapPost']>[0]>(
            'posts?status=publish,draft,future,pending&_fields=id,title,status,date,date_gmt,author,lang,translations,link,featured_media',
        );
        const posts = items.map(post => this.mapPost(post));
        observePublishedSchedules(posts);
        return posts;
    }

    getEditorialComments() {
        return this.getCollection<{ id: number; post: number; date_gmt: string; content: { rendered: string } }>(
            'comments?status=approve&_fields=id,post,date_gmt,content', 2,
        );
    }

    async getPosts(lang: string = '', strict = false): Promise<BlogPost[]> {
        if (!this.baseUrl) return [];

        try {
            const endpoint = lang 
                ? `posts?status=publish,draft,future&per_page=100&lang=${encodeURIComponent(lang)}&_embed`
                : 'posts?status=publish,draft,future&per_page=100&_embed';

            const response = await fetch(this.getApiUrl(endpoint), {
                cache: 'no-store',
                headers: this.authHeader ? { 'Authorization': this.authHeader } : {},
            });

            if (!response.ok) {
                throw new Error(`WordPress API API Error: ${response.statusText}`);
            }

            const data = await response.json();

            const posts: BlogPost[] = data.map((post: Parameters<WordPressService['mapPost']>[0]) => this.mapPost(post));
            observePublishedSchedules(posts);
            return posts;
        } catch (error) {
            if (strict) throw error;
            console.error('Failed to fetch posts:', error);
            return [];
        }
    }

    async setPostLanguage(postId: number, lang: string): Promise<void> {
        if (!this.baseUrl || !this.authHeader) {
            throw new Error('WordPress API credentials or URL missing.');
        }

        const response = await fetch(this.getApiUrl(`posts/${postId}`), {
            method: 'POST',
            headers: {
                Authorization: this.authHeader,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ lang }),
        });
        if (!response.ok || (await response.json()).lang !== lang) {
            throw new Error('WordPress did not save the post language.');
        }
    }

    async createPost(post: { title: string; content: string; status: 'publish' | 'draft'; authorId?: number }): Promise<BlogPost | null> {
        if (!this.baseUrl || !this.authHeader) {
            throw new Error('WordPress API credentials or URL missing.');
        }

        try {
            const requestBody: any = {
                title: post.title,
                content: post.content,
                status: post.status,
            };
            if (post.authorId) {
                requestBody.author = post.authorId;
            }

            const response = await fetch(this.getApiUrl('posts'), {
                method: 'POST',
                headers: {
                    'Authorization': this.authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Failed to create post: ${response.statusText} - ${errorText}`);
            }

            const data = await response.json();
            return this.mapPost(data);
        } catch (error) {
            console.error('Failed to create post:', error);
            throw error;
        }
    }

    async updatePost(postId: number, post: { title: string; content: string; status: 'publish' | 'draft' | 'future'; authorId?: number; dateGmt?: string }): Promise<BlogPost | null> {
        if (!this.baseUrl || !this.authHeader) {
            throw new Error('WordPress API credentials or URL missing.');
        }

        try {
            const requestBody: any = {
                title: post.title,
                content: post.content,
                status: post.status,
                ...(post.dateGmt && { date_gmt: post.dateGmt }),
            };
            if (post.authorId) {
                requestBody.author = post.authorId;
            }

            const response = await fetch(this.getApiUrl(`posts/${postId}`), {
                method: 'POST',
                headers: {
                    'Authorization': this.authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Failed to update post: ${response.statusText} - ${errorText}`);
            }

            const data = await response.json();
            return this.mapPost(data);
        } catch (error) {
            console.error(`Failed to update post ${postId}:`, error);
            throw error;
        }
    }

    async createTranslation(post: { title: string; content: string; status: 'publish' | 'draft'; lang: string; translations: Record<string, number>; authorId?: number; featured_media?: number }): Promise<BlogPost | null> {
        if (!this.baseUrl || !this.authHeader) {
            throw new Error('WordPress API credentials or URL missing.');
        }

        try {
            // Step 1: Create the post with its language
            const requestBody: any = {
                title: post.title,
                content: post.content,
                status: post.status,
                lang: post.lang,
            };
            if (post.authorId) {
                requestBody.author = post.authorId;
            }
            if (post.featured_media) {
                requestBody.featured_media = post.featured_media;
            }

            const response = await fetch(this.getApiUrl('posts'), {
                method: 'POST',
                headers: {
                    'Authorization': this.authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Failed to create translation: ${response.statusText} - ${errorText}`);
            }

            const data = await response.json();

            // Step 2: Update the newly created post with the translation links
            if (post.translations && Object.keys(post.translations).length > 0) {
                const updateResponse = await fetch(this.getApiUrl(`posts/${data.id}`), {
                    method: 'POST',
                    headers: {
                        'Authorization': this.authHeader,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        translations: post.translations,
                    }),
                });

                if (!updateResponse.ok) {
                    console.warn(`Translation was created (ID: ${data.id}), but linking failed:`, await updateResponse.text());
                } else {
                    const updateData = await updateResponse.json();
                    data.translations = updateData.translations;
                }
            }

            return this.mapPost(data);
        } catch (error) {
            console.error('Failed to create translation:', error);
            throw error;
        }
    }

    async getComments(status: string = 'hold', offset: number = 0): Promise<Comment[]> {
        // Fallback for demo/testing if no WP connection or using placeholder
        if (!this.baseUrl || this.baseUrl.includes('your-wordpress-site')) {
            return [
                {
                    id: 1,
                    author_name: "Demo User",
                    content: "This is a demo comment for testing purposes.",
                    date: new Date().toISOString(),
                    status: status as any,
                    post: 1
                },
                {
                    id: 2,
                    author_name: "Spam Bot",
                    content: "Buy cheap meds now! <a href='#'>Click here</a>",
                    date: new Date().toISOString(),
                    status: 'spam',
                    post: 1
                }
            ].filter(c => c.status === status).slice(offset, offset + 20);
        }

        try {
            const response = await fetch(this.getApiUrl(`comments?status=${status}&per_page=20&offset=${offset}`), {
                headers: this.authHeader ? { 'Authorization': this.authHeader } : {},
            });

            if (!response.ok) {
                // If 401/403, might be because app password lacks permissions or is invalid
                console.warn(`Failed to fetch comments: ${response.statusText}`);
                return [];
            }

            const data = await response.json();
            return data.map((c: any) => ({
                id: c.id,
                author_name: c.author_name,
                content: c.content?.rendered || '',
                date: c.date,
                status: c.status,
                post: c.post,
                analysis: c.analysis
            }));
        } catch (error) {
            console.error('Failed to fetch comments:', error);
            return [];
        }
    }

    async getPostMedia(postId: number): Promise<MediaItem[]> {
        if (!this.baseUrl) return [];
        try {
            const { items: data } = await this.getCollection<{
                id: number; source_url: string; title?: { rendered: string }; alt_text?: string;
                mime_type: string; media_details?: MediaItem['media_details'];
            }>(`media?parent=${postId}`);
            return data.map(item => ({
                id: item.id,
                source_url: item.source_url,
                title: item.title?.rendered || '',
                alt_text: item.alt_text || '',
                mime_type: item.mime_type,
                media_details: item.media_details,
            }));
        } catch (error) {
            console.error(`Failed to fetch media for post ${postId}:`, error);
            return [];
        }
    }

    async uploadMedia(source: string, fileName: string, postId?: number): Promise<MediaItem | null> {
        if (!this.baseUrl || !this.authHeader) return null;
        try {
            let buffer: Buffer;
            if (source.startsWith('http')) {
                const res = await fetch(source);
                buffer = Buffer.from(await res.arrayBuffer());
            } else {
                const base64Content = source.includes(',') ? source.split(',')[1] : source;
                buffer = Buffer.from(base64Content, 'base64');
            }

            const blob = new Blob([new Uint8Array(buffer)]);
            const formData = new FormData();
            formData.append('file', blob, fileName);
            if (postId) {
                formData.append('post', postId.toString());
            }

            const response = await fetch(this.getApiUrl('media'), {
                method: 'POST',
                headers: {
                    'Authorization': this.authHeader,
                },
                body: formData,
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Failed to upload media: ${response.statusText} - ${errorText}`);
            }

            const data = await response.json();
            return {
                id: data.id,
                source_url: data.source_url,
                title: data.title?.rendered || '',
                alt_text: data.alt_text || '',
                mime_type: data.mime_type,
                media_details: data.media_details,
            };
        } catch (error) {
            console.error('Failed to upload media:', error);
            return null;
        }
    }

    async setFeaturedImage(postId: number, mediaId: number): Promise<boolean> {
        if (!this.baseUrl || !this.authHeader) return false;
        try {
            const response = await fetch(this.getApiUrl(`posts/${postId}`), {
                method: 'POST',
                headers: {
                    'Authorization': this.authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ featured_media: mediaId }),
            });
            return response.ok;
        } catch (error) {
            console.error(`Failed to set featured image for post ${postId}:`, error);
            return false;
        }
    }

    async updateComment(id: number, status: 'approve' | 'hold' | 'spam' | 'trash'): Promise<boolean> {
        if (!this.baseUrl || !this.authHeader) return false;

        try {
            const response = await fetch(this.getApiUrl(`comments/${id}`), {
                method: 'POST', // WP API uses POST for updates usually, or PUT
                headers: {
                    'Authorization': this.authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ status }),
            });

            return response.ok;
        } catch (error) {
            console.error(`Failed to update comment ${id}:`, error);
            return false;
        }
    }
}

export const wordpressService = new WordPressService();
