'use client';

// TODO: 003 — ../../../docs/technicalDebt/DT-003-grupos-multilingues.md
// TODO: 010 — ../../../docs/technicalDebt/DT-010-html-en-interfaces.md

import Link from 'next/link';
import { startTabTask } from '@/lib/tab-task-status';
import { useEffect, useState } from 'react';
import { BlogPost, Profile } from '@/lib/types';
import PublicationDialog from './publication-dialog';
import GradePanel from '@/components/grade-panel';
import type { GradeInput } from '@/lib/grader-types';
import { Icons } from '@/components/Icons';

interface TranslationsListProps {
    initialPosts: BlogPost[];
    initialScheduleId?: number;
}

const SUPPORTED_LANGUAGES = [
    { code: 'es', label: 'Spanish' },
    { code: 'en', label: 'English' },
    { code: 'zh', label: 'Chinese' },
    { code: 'fr', label: 'French' }
];

function detectLanguageLocal(title: string, content: string): string {
    const text = (title + ' ' + content).toLowerCase();
    
    // Chinese characters
    if (/[\u4e00-\u9fa5]/.test(text)) return 'zh';

    const words = text.match(/\b[a-záéíóúñ]+\b/g) || [];
    let enScore = 0, esScore = 0, frScore = 0;

    const enWords = new Set(['the', 'is', 'in', 'and', 'to', 'of', 'a', 'that', 'for', 'with', 'on', 'this']);
    const esWords = new Set(['el', 'la', 'los', 'las', 'en', 'y', 'de', 'un', 'una', 'que', 'por', 'con', 'para']);
    const frWords = new Set(['le', 'la', 'les', 'en', 'et', 'de', 'un', 'une', 'qui', 'que', 'pour', 'avec', 'dans']);

    for (const w of words) {
        if (enWords.has(w)) enScore++;
        if (esWords.has(w)) esScore++;
        if (frWords.has(w)) frScore++;
    }

    if (enScore > esScore && enScore > frScore) return 'en';
    if (frScore > esScore && frScore > enScore) return 'fr';
    
    return 'es'; // Default fallback
}

interface PreviewData {
    originalPost: BlogPost;
    targetLang: string;
    translatedTitle: string;
    translatedContent: string;
    featuredMedia?: number;
    gradeInput: GradeInput;
}

export default function TranslationsList({ initialPosts, initialScheduleId }: TranslationsListProps) {
    const [posts, setPosts] = useState<BlogPost[]>(initialPosts);
    const [profiles, setProfiles] = useState<Profile[]>([]);
    const [selectedProfileId, setSelectedProfileId] = useState<string>('');
    const [translatingId, setTranslatingId] = useState<string | null>(null); // "postId-langCode"
    const [error, setError] = useState<string | null>(null);
    const [previews, setPreviews] = useState<PreviewData[]>([]);
    const previewData = previews[0];
    const [isSaving, setIsSaving] = useState(false);
    const [publicationPost, setPublicationPost] = useState<BlogPost>();

    useEffect(() => {
        if (initialScheduleId) setPublicationPost(initialPosts.find(post => post.id === initialScheduleId));
    }, [initialPosts, initialScheduleId]);

    const updatePublicationPosts = (updated: BlogPost[]) => {
        setPosts(previous => previous.map(post => {
            const match = updated.find(version => version.id === post.id);
            return match ? { ...post, status: match.status, date: match.date, dateGmt: match.dateGmt } : post;
        }));
    };

    useEffect(() => {
        const loadProfiles = async () => {
            try {
                const res = await fetch('/api/profiles');
                const data = await res.json();
                if (Array.isArray(data)) {
                    setProfiles(data);
                }
            } catch (err) {
                console.error('Failed to fetch profiles', err);
            }
        };
        void loadProfiles();
    }, []);

    const getGroupedPosts = () => {
        const grouped: { [key: number]: { post: BlogPost, langs: Record<string, number> } } = {};
        const undefinedPostsList: BlogPost[] = [];
        const processedIds = new Set<number>();

        // Sort by ID ascending so the oldest (original) post becomes the group representative
        const sortedPostsForGrouping = [...posts].sort((a, b) => (a.id || 0) - (b.id || 0));

        sortedPostsForGrouping.forEach(p => {
            // Skip if already grouped as a sibling of a previously seen post
            if (processedIds.has(p.id!)) return;

            // Posts without a language go to the undefined list
            if (!p.lang) {
                undefinedPostsList.push(p);
                return;
            }

            const langsMap = p.translations && Object.keys(p.translations).length > 0
                ? { ...p.translations }
                : { [p.lang]: p.id! };

            // Mark all posts in this translation group as processed
            Object.values(langsMap).forEach(id => processedIds.add(id));

            grouped[p.id!] = { post: p, langs: langsMap };
        });

        // Sort the final lists chronologically (most recent first)
        const finalGrouped = Object.values(grouped).sort((a, b) => (b.post.id || 0) - (a.post.id || 0));
        const finalUndefined = undefinedPostsList.sort((a, b) => (b.id || 0) - (a.id || 0));

        return { groupedPosts: finalGrouped, undefinedPostsList: finalUndefined };
    };

    const { groupedPosts, undefinedPostsList } = getGroupedPosts();

    const handleSaveLanguage = async (postId: number, lang: string) => {
        setError(null);
        try {
            const response = await fetch('/api/posts', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ postId, lang }),
            });
            if (!response.ok) throw new Error('Failed to save post language');
            setPosts(prev => prev.map(post => post.id === postId ? { ...post, lang } : post));
        } catch {
            setError('Failed to save the language in WordPress.');
        }
    };

    const handleGenerateTranslations = async (originalPost: BlogPost, targetLanguages: string[]) => {
        setTranslatingId(`${originalPost.id}-${targetLanguages.length === 1 ? targetLanguages[0] : 'all'}`);
        setError(null);
        const finishTask = startTabTask();
        try {
            const results = await Promise.allSettled(targetLanguages.map(async (targetLang): Promise<PreviewData> => {
                const response = await fetch('/api/translate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'generate',
                        originalPostId: originalPost.id,
                        title: originalPost.title,
                        content: originalPost.content,
                        targetLanguage: targetLang,
                    }),
                });
                const data = await response.json();
                if (!response.ok || typeof data.translated?.title !== 'string' || typeof data.translated?.content !== 'string') {
                    throw new Error(data.error || 'Failed to generate translation');
                }
                return {
                    originalPost, targetLang,
                    translatedTitle: data.translated.title,
                    translatedContent: data.translated.content,
                    featuredMedia: originalPost.featured_media,
                    gradeInput: {
                        kind: 'translation', artifact: `${data.translated.title}\n${data.translated.content}`,
                        source: `${originalPost.title}\n${originalPost.content}`, brief: `Idioma final: ${targetLang}`,
                        postId: originalPost.id, reference: `${originalPost.id} · ${targetLang}`,
                    },
                };
            }));

            const successful: PreviewData[] = [];
            const failures: string[] = [];
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') successful.push(result.value);
                else failures.push(`${targetLanguages[index].toUpperCase()}: ${result.reason instanceof Error ? result.reason.message : 'Failed to generate translation'}`);
            });
            setSelectedProfileId(profiles.find(profile => profile.wordpressAuthorId && profile.wordpressAuthorId === originalPost.authorId)?.id ?? '');
            setPreviews(successful);
            if (failures.length) {
                finishTask('failed');
                setError(failures.join(' · '));
            }
        } catch (error) {
            finishTask('failed');
            setError(error instanceof Error ? error.message : 'No se pudo completar la traducción.');
        } finally {
            finishTask();
            setTranslatingId(null);
        }
    };

    const advancePreview = () => setPreviews(previous => previous.slice(1));
    const updatePreview = (changes: Partial<Pick<PreviewData, 'translatedTitle' | 'translatedContent'>>) => {
        setPreviews(([current, ...pending]) => current ? [{ ...current, ...changes }, ...pending] : []);
    };

    const handleSaveTranslation = async () => {
        if (!previewData) return;
        
        setIsSaving(true);
        setError(null);

        try {
            const response = await fetch('/api/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'save',
                    originalPostId: previewData.originalPost.id,
                    title: previewData.translatedTitle,
                    content: previewData.translatedContent,
                    targetLanguage: previewData.targetLang,
                    profileId: selectedProfileId || undefined,
                    featuredMedia: previewData.featuredMedia,
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to save translated post');
            }

            setPosts(previous => {
                const newPost = data.post as BlogPost;
                const translations = newPost.translations ?? {};
                const ids = new Set([...Object.values(translations), previewData.originalPost.id]);
                const updated = previous.filter(post => post.id !== newPost.id).map(post =>
                    ids.has(post.id) ? { ...post, translations: { ...post.translations, ...translations, [previewData.targetLang]: newPost.id! } } : post
                );
                return [...updated, newPost];
            });
            advancePreview();
            const status = data.post.status;
            const message = status === 'future' ? 'scheduled with the original' :
                status === 'publish' ? 'published with the original date' : 'saved as a draft';
            alert(`Translation to ${previewData.targetLang} ${message}.`);

        } catch (err: unknown) {
            console.error(err);
            if (err instanceof Error) {
                setError(err.message);
            } else {
                setError('An unknown error occurred');
            }
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="bg-neutral-900 rounded-2xl border border-neutral-800 overflow-hidden relative">
            {publicationPost && (
                <PublicationDialog key={publicationPost.id} post={publicationPost}
                    editors={profiles.filter(profile => /editor/i.test(profile.role))}
                    onUpdate={updatePublicationPosts} onClose={() => setPublicationPost(undefined)} />
            )}
            {error && (
                <div className="p-4 bg-red-500/10 border-b border-red-500/20 text-red-500 text-sm">
                    {error}
                </div>
            )}
            
            <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-neutral-950/50 border-b border-neutral-800">
                            <th className="p-4 font-medium text-neutral-400">Original Post</th>
                            {SUPPORTED_LANGUAGES.map(lang => (
                                <th key={lang.code} className="p-4 font-medium text-neutral-400 text-center">
                                    {lang.label} ({lang.code})
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800">
                        {/* Grouped (Language Linked) Posts */}
                        {groupedPosts.map(({ post, langs }) => (
                            <tr key={post.id} className="hover:bg-neutral-800/50 transition-colors">
                                <td className="p-4 flex items-center gap-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="font-medium text-white truncate max-w-sm" dangerouslySetInnerHTML={{ __html: post.title }} />
                                        <div className="text-xs text-neutral-500 mt-1">
                                            Status: <span className="capitalize">{post.status}</span> • ID: {post.id} • Lang: <span className="uppercase text-blue-400 font-bold">{post.lang}</span>
                                        </div>
                                        {Object.entries(langs).filter(([code]) => !SUPPORTED_LANGUAGES.some(language => language.code === code))
                                            .map(([code, id]) => (
                                                <Link key={id} href={`/new?postId=${id}`} className="mr-3 text-xs text-sky-300 underline">
                                                    Corregir · {code}
                                                </Link>
                                            ))}
                                        <button type="button" onClick={() => setPublicationPost(post)}
                                            className="mt-2 text-xs font-medium text-blue-300 hover:underline">
                                            {post.status === 'future' ? `Scheduled · ${post.date?.slice(0, 10) ?? ''}` : 'Publication date'}
                                        </button>
                                        {SUPPORTED_LANGUAGES.some(language => language.code !== post.lang && !langs[language.code]) && (
                                            <button type="button"
                                                disabled={!!translatingId || !!previewData}
                                                onClick={() => void handleGenerateTranslations(post, SUPPORTED_LANGUAGES
                                                    .filter(language => language.code !== post.lang && !langs[language.code]).map(language => language.code))}
                                                className="ml-3 mt-2 text-xs font-semibold text-blue-300 hover:underline disabled:opacity-50">
                                                {translatingId === `${post.id}-all` ? 'Translating…' : 'Generate missing translations'}
                                            </button>
                                        )}
                                    </div>
                                </td>
                                
                                {SUPPORTED_LANGUAGES.map(lang => {
                                    const isTranslated = lang.code === post.lang || !!langs[lang.code];
                                    const isTranslating = translatingId === `${post.id}-${lang.code}`;

                                    return (
                                        <td key={lang.code} className="p-4 text-center">
                                            {isTranslated ? (
                                                <Link href={`/new?postId=${langs[lang.code] ?? post.id}`}
                                                    aria-label={`Corregir ${lang.label}`}
                                                    className="inline-flex items-center gap-1 rounded-lg bg-neutral-800 px-2 py-1.5 text-xs text-sky-300 hover:underline">
                                                    <Icons.Check className="w-4 h-4" /> Corregir
                                                </Link>
                                            ) : (
                                                <button
                                                    onClick={() => void handleGenerateTranslations(post, [lang.code])}
                                                    disabled={!!translatingId || !!previewData}
                                                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                                                        isTranslating 
                                                            ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed' 
                                                            : 'bg-blue-600/10 text-blue-400 hover:bg-blue-600 hover:text-white'
                                                    }`}
                                                >
                                                    {isTranslating ? (
                                                        <>
                                                            <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                                            Translating...
                                                        </>
                                                    ) : (
                                                        <>Translate</>
                                                    )}
                                                </button>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}

                        {/* Undefined Language Posts */}
                        {undefinedPostsList.map((post) => (
                            <tr id={`post-language-${post.id}`} key={post.id} className="bg-neutral-900/30 hover:bg-neutral-800/50 transition-colors border-t border-neutral-800 border-dashed">
                                <td className="p-4 flex items-center gap-3 opacity-70 hover:opacity-100 transition-opacity">
                                    <div className="flex-1 min-w-0">
                                        <div className="font-medium text-white truncate max-w-sm" dangerouslySetInnerHTML={{ __html: post.title }} />
                                        <div className="text-xs text-neutral-500 mt-1">
                                            Status: <span className="capitalize">{post.status}</span> • ID: {post.id} • <span className="text-yellow-500">Unlinked</span>
                                        </div>
                                        <button type="button" onClick={() => setPublicationPost(post)}
                                            className="mt-2 text-xs font-medium text-blue-300 hover:underline">
                                            {post.status === 'future' ? `Scheduled · ${post.date?.slice(0, 10) ?? ''}` : 'Publication date'}
                                        </button>
                                    </div>
                                </td>
                                <td colSpan={SUPPORTED_LANGUAGES.length} className="p-4 text-center">
                                    <div className="inline-flex items-center gap-3 bg-neutral-950 px-4 py-2 rounded-xl border border-neutral-800">
                                        <span className="text-xs font-semibold text-neutral-400 uppercase tracking-widest">Undefined Language</span>
                                        <form
                                            className="flex items-center gap-2"
                                            onSubmit={(event) => {
                                                event.preventDefault();
                                                const lang = new FormData(event.currentTarget).get('lang');
                                                if (post.id && typeof lang === 'string') {
                                                    void handleSaveLanguage(post.id, lang);
                                                }
                                            }}
                                        >
                                            <select
                                                name="lang"
                                                aria-label="Post language"
                                                defaultValue={detectLanguageLocal(post.title, post.content)}
                                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-white"
                                            >
                                                {SUPPORTED_LANGUAGES.map(({ code, label }) => (
                                                    <option key={code} value={code}>{label}</option>
                                                ))}
                                            </select>
                                            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-500">
                                                Save language
                                            </button>
                                        </form>
                                    </div>
                                </td>
                            </tr>
                        ))}

                        {groupedPosts.length === 0 && undefinedPostsList.length === 0 && (
                            <tr>
                                <td colSpan={SUPPORTED_LANGUAGES.length + 1} className="p-8 text-center text-neutral-500">
                                    No posts found. Create a post first.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            
            <div className="p-4 border-t border-neutral-800 bg-neutral-950/30 text-xs text-neutral-500">
                Note: The <strong>CIArck Multilang</strong> plugin must be active on your WordPress site to manage languages and link translations.
            </div>

            {/* Preview Modal */}
            {previewData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                        
                        {/* Header */}
                        <div className="flex items-center justify-between p-4 border-b border-neutral-800 bg-neutral-900/50">
                            <div className="flex-1">
                                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                                    <Icons.Languages className="w-5 h-5 text-blue-400" />
                                    Translation Preview {previews.length > 1 && `· ${previews.length} pending review`}
                                </h3>
                                <p className="text-sm text-neutral-400 mt-0.5">
                                    Review and edit the AI-generated translation for <span className="uppercase text-white font-bold">{previewData.targetLang}</span>.
                                </p>
                            </div>
                            
                            {/* Profile Selector */}
                            <div className="flex items-center gap-3 mr-6">
                                <label className="text-xs font-bold text-neutral-500 uppercase tracking-widest whitespace-nowrap">Writer Profile:</label>
                                <select 
                                    value={selectedProfileId}
                                    onChange={(e) => setSelectedProfileId(e.target.value)}
                                    className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none min-w-[200px]"
                                >
                                    <option value="">Same author as the original</option>
                                    {profiles.filter(p => p.wordpressAuthorId).map(p => (
                                        <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                                    ))}
                                </select>
                            </div>

                            <button 
                                onClick={advancePreview}
                                disabled={isSaving}
                                aria-label={previews.length > 1 ? 'Skip current translation' : 'Close preview'}
                                className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
                            >
                                <Icons.X className="w-5 h-5" />
                            </button>
                        </div>

                        {error && <p role="alert" className="px-4 py-2 text-sm text-red-300">{error}</p>}
                        <div className="max-h-36 shrink-0 overflow-y-auto px-4 py-2">
                            {previews.map(candidate => (
                                <div key={candidate.targetLang} hidden={candidate.targetLang !== previewData.targetLang}>
                                    <GradePanel input={candidate.gradeInput} />
                                </div>
                            ))}
                        </div>
                        {/* Split View */}
                        <div className="flex-1 overflow-hidden flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-neutral-800 bg-neutral-950">
                            
                            {/* Left: Original Post */}
                            <div className="flex-1 flex flex-col overflow-hidden">
                                <div className="p-3 bg-neutral-900/50 border-b border-neutral-800 text-xs font-bold text-neutral-400 uppercase tracking-widest flex justify-between">
                                    <span>Original ({previewData.originalPost.lang})</span>
                                    <span>Read-only</span>
                                </div>
                                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                                    <div>
                                        <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2">Title</h4>
                                        <div className="text-xl font-bold text-white bg-neutral-900/50 p-4 rounded-xl border border-neutral-800/50" dangerouslySetInnerHTML={{ __html: previewData.originalPost.title }} />
                                    </div>
                                    <div>
                                        <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2">HTML Content</h4>
                                        <div className="text-neutral-300 prose prose-invert prose-neutral max-w-none bg-neutral-900/50 p-4 rounded-xl border border-neutral-800/50 break-words" dangerouslySetInnerHTML={{ __html: previewData.originalPost.content }} />
                                    </div>
                                </div>
                            </div>

                            {/* Right: Translated Post (Editable) */}
                            <div className="flex-1 flex flex-col overflow-hidden bg-blue-950/10">
                                <div className="p-3 bg-blue-900/20 border-b border-neutral-800 text-xs font-bold text-blue-400 uppercase tracking-widest flex justify-between">
                                    <span>Translation ({previewData.targetLang})</span>
                                    <span>Editable</span>
                                </div>
                                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                                    <div>
                                        <h4 className="text-xs font-semibold text-blue-400/70 uppercase tracking-wider mb-2">Translated Title</h4>
                                        <input 
                                            type="text"
                                            value={previewData.translatedTitle}
                                            disabled={isSaving}
                                            onChange={(e) => updatePreview({ translatedTitle: e.target.value })}
                                            className="w-full text-xl font-bold text-white bg-neutral-900/80 p-4 rounded-xl border border-blue-500/30 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                                        />
                                    </div>
                                    <div className="flex-1 flex flex-col min-h-[300px]">
                                        <h4 className="text-xs font-semibold text-blue-400/70 uppercase tracking-wider mb-2">Translated HTML Content</h4>
                                        <textarea 
                                            value={previewData.translatedContent}
                                            disabled={isSaving}
                                            onChange={(e) => updatePreview({ translatedContent: e.target.value })}
                                            className="flex-1 w-full text-neutral-300 font-mono text-sm bg-neutral-900/80 p-4 rounded-xl border border-blue-500/30 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all resize-none"
                                        />
                                    </div>
                                </div>
                            </div>

                        </div>

                        {/* Footer Actions */}
                        <div className="p-4 border-t border-neutral-800 bg-neutral-900/50 flex items-center justify-end gap-3">
                            <button 
                                onClick={advancePreview}
                                disabled={isSaving}
                                className="px-5 py-2.5 text-sm font-medium text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded-xl transition-colors disabled:opacity-50"
                            >
                                {previews.length > 1 ? 'Skip this translation' : 'Discard'}
                            </button>
                            <button 
                                onClick={handleSaveTranslation}
                                disabled={isSaving}
                                className="px-6 py-2.5 text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl transition-colors shadow-lg shadow-blue-500/20 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isSaving ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        Saving to WordPress...
                                    </>
                                ) : (
                                    <>
                                        <Icons.Check className="w-4 h-4" />
                                        Approve & Save
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
