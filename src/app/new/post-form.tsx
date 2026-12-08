'use client';

// TODO: 001 — ../../../docs/technicalDebt/DT-001-orquestacion-del-editor.md
// TODO: 010 — ../../../docs/technicalDebt/DT-010-html-en-interfaces.md

import { startTabTask } from '@/lib/tab-task-status';
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { attachChatDraft, shareChatSelection } from '@/lib/editorial-chat-client';
import { v4 as uuid } from 'uuid';
import { useSearchParams, useRouter } from 'next/navigation';
import WordPressAuthorField from '@/components/wordpress-author-field';
import GradePanel from '@/components/grade-panel';
import type { GradeInput } from '@/lib/grader-types';
import { Icons } from '@/components/Icons';
import { BlogPost, ModelComparison, ModelComparisonResult, Profile, ScoredSuggestion, ValidationReport } from '@/lib/types';

type DiffLine = {
    type: 'context' | 'added' | 'removed';
    text: string;
};

const tokenizeForDiff = (content: string): string[] => {
    return content
        .replace(/\r\n/g, '\n')
        .replace(/></g, '>\n<')
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0);
};

const computeContentDiff = (before: string, after: string): DiffLine[] => {
    const a = tokenizeForDiff(before);
    const b = tokenizeForDiff(after);

    const n = a.length;
    const m = b.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));

    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            if (a[i] === b[j]) {
                dp[i][j] = dp[i + 1][j + 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
    }

    const diff: DiffLine[] = [];
    let i = 0;
    let j = 0;

    while (i < n && j < m) {
        if (a[i] === b[j]) {
            diff.push({ type: 'context', text: a[i] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            diff.push({ type: 'removed', text: a[i] });
            i++;
        } else {
            diff.push({ type: 'added', text: b[j] });
            j++;
        }
    }

    while (i < n) {
        diff.push({ type: 'removed', text: a[i] });
        i++;
    }

    while (j < m) {
        diff.push({ type: 'added', text: b[j] });
        j++;
    }

    return diff;
};

export default function NewPostForm() {
    const searchParams = useSearchParams();
    const sourceHeadline = searchParams.get('headline');
    const sourceTopic = searchParams.get('topic');
    const requestedPost = searchParams.get('postId');
    const requestedPostId = requestedPost && /^[1-9]\d*$/.test(requestedPost) ? Number(requestedPost) : undefined;
    useEffect(() => {
        if (sourceHeadline && sourceTopic) {
            void fetch('/api/editorial-events', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ headlineId: sourceHeadline }), keepalive: true,
            }).catch(() => undefined);
        }
    }, [sourceHeadline, sourceTopic]);
    const router = useRouter();

    const [topic, setTopic] = useState(searchParams.get('topic') || '');
    const [context] = useState(searchParams.get('context') || '');
    const [mode, setMode] = useState<'new' | 'existing'>(requestedPostId ? 'existing' : 'new');
    const [existingPosts, setExistingPosts] = useState<BlogPost[]>([]);
    const [activeVersion, setActiveVersion] = useState<BlogPost>();
    const [postChoice, setPostChoice] = useState<number | null>(requestedPostId ?? null);
    const [versionAttempt, setVersionAttempt] = useState(0);
    const [failedVersion, setFailedVersion] = useState<number>();
    const selectedExistingPostId = activeVersion?.id;
    const loadingVersion = Boolean(requestedPostId && requestedPostId !== selectedExistingPostId && requestedPostId !== failedVersion);
    const [workflowId, setWorkflowId] = useState<string>();
    const [model, setModel] = useState('');
    const [profileId, setProfileId] = useState('');
    const [creditedProfileId, setCreditedProfileId] = useState<string>();
    const [pendingWordPressAuthor, setPendingWordPressAuthor] = useState<{ profileId: string; id: number }>();
    const [isLinkingAuthor, setIsLinkingAuthor] = useState(false);
    const [profiles, setProfiles] = useState<Profile[]>([]);
    const [fetchedModels, setFetchedModels] = useState<{ id: string; name: string; free?: boolean }[]>([]);
    const [preferredIds, setPreferredIds] = useState<string[]>([]);
    const [recommendations, setRecommendations] = useState<{
        id: string; samples: number; quality: number; averageCost: number | null;
    }[]>([]);
    const recommendedIds = preferredIds;
    const [isLoadingModels, setIsLoadingModels] = useState(false);
    const [modelSearch, setModelSearch] = useState('');
    const [comparisonModel, setComparisonModel] = useState('');
    const [comparisonResults, setComparisonResults] = useState<ModelComparisonResult[]>([]);
    const [isComparing, setIsComparing] = useState(false);
    const primaryModel = model || preferredIds[0];

    const [suggestions, setSuggestions] = useState<ScoredSuggestion[]>([]);
    const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);

    const [draftGradeInput, setDraftGradeInput] = useState<GradeInput>();
    const [ideasGradeInput, setIdeasGradeInput] = useState<GradeInput>();
    const [generatedContent, setGeneratedContent] = useState<{ title: string; content: string } | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [isValidating, setIsValidating] = useState(false);
    const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
    
    // Editor State
    const [isEditing, setIsEditing] = useState(false);
    const [editorGrades, setEditorGrades] = useState<Record<string, number>>({});
    const [editorSuggestions, setEditorSuggestions] = useState<Record<string, string>>({});
    
    // Revision State
    const [isRevising, setIsRevising] = useState(false);
    const [revisionDiff, setRevisionDiff] = useState<DiffLine[] | null>(null);
    const [showRevisionDiff, setShowRevisionDiff] = useState(true);
    
    const [error, setError] = useState('');
    const [savedVersionId, setSavedVersionId] = useState<number>();

    const clearReviewState = useCallback(() => {
        setValidationReport(null);
        setEditorSuggestions({});
        setEditorGrades({});
        setRevisionDiff(null);
        setShowRevisionDiff(false);
    }, []);

    useEffect(() => {
        if (!requestedPostId) return;
        const controller = new AbortController();
        async function loadVersion() {
            try {
                const response = await fetch(`/api/posts?postId=${requestedPostId}`, { signal: controller.signal });
                const post = await response.json();
                if (!response.ok || post.id !== requestedPostId) throw new Error(post.error ?? 'No se pudo cargar la versión.');
                if (controller.signal.aborted) return;
                setMode('existing');
                setActiveVersion(post);
                setSavedVersionId(undefined);
                setPostChoice(post.id);
                setGeneratedContent({ title: post.title, content: post.content });
                setComparisonResults([]);
                setWorkflowId(undefined);
                setDraftGradeInput(undefined);
                setCreditedProfileId(undefined);
                setError('');
                clearReviewState();
            } catch (error) {
                if (controller.signal.aborted) return;
                setFailedVersion(requestedPostId);
                setError(error instanceof Error ? error.message : 'No se pudo cargar la versión.');
            }
        }
        void loadVersion();
        return () => controller.abort();
    }, [requestedPostId, clearReviewState, versionAttempt]);

    const initialPrompt = useRef({ topic, context });
    const writingToolsReady = useRef(false);
    const recentPosts = useRef<BlogPost[]>([]);
    useEffect(() => {
        const controller = new AbortController();
        async function loadEditorData() {
            const read = async (url: string) => {
                const response = await fetch(url, { signal: controller.signal });
                return response.ok ? response.json() : undefined;
            };
            const [loadedProfiles, posts] = await Promise.allSettled([read('/api/profiles'), read('/api/posts')]);
            if (controller.signal.aborted) return;
            if (loadedProfiles.status === 'fulfilled' && Array.isArray(loadedProfiles.value)) {
                setProfiles(loadedProfiles.value);
                setProfileId(current => current || loadedProfiles.value[0]?.id || '');
            }
            if (posts.status === 'fulfilled' && Array.isArray(posts.value)) {
                recentPosts.current = posts.value;
                setExistingPosts(posts.value);
            }
        }
        void loadEditorData();
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (mode !== 'new' || writingToolsReady.current) return;
        const controller = new AbortController();
        const { topic: idea, context: brief } = initialPrompt.current;
        async function loadWritingTools() {
            const read = async (url: string) => {
                const response = await fetch(url, { signal: controller.signal });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            };
            const [ideas, catalog] = await Promise.allSettled([
                read(`/api/suggestions?topic=${encodeURIComponent(idea)}&context=${encodeURIComponent(brief)}`),
                read('/api/models'),
            ]);
            if (controller.signal.aborted) return;
            if (ideas.status === 'fulfilled' && Array.isArray(ideas.value?.suggestions)) {
                const items: ScoredSuggestion[] = ideas.value.suggestions;
                setSuggestions(items);
                if (items.length) setIdeasGradeInput({
                    kind: 'topics', artifact: items.map((item, index) => `${index + 1}. ${item.title}`).join('\n'),
                    brief: idea || 'Blog de viajes y trabajo remoto',
                    source: recentPosts.current.filter(post => post.status === 'publish').slice(0, 30).map(post => post.title).join('\n'),
                    reference: 'Sugerencias de títulos',
                });
            }
            if (catalog.status === 'fulfilled' && Array.isArray(catalog.value?.models)) {
                setFetchedModels(catalog.value.models);
                setPreferredIds(catalog.value.preferredIds ?? []);
                setRecommendations(catalog.value.recommendations ?? []);
            }
            writingToolsReady.current = true;
            setIsLoadingSuggestions(false);
            setIsLoadingModels(false);
        }
        setIsLoadingSuggestions(true);
        setIsLoadingModels(true);
        void loadWritingTools();
        return () => {
            controller.abort();
        };
    }, [mode]);

    const handleGenerate = async () => {
        const id = workflowId ?? uuid();
        setWorkflowId(id);
        setIsLoading(true);
        setError('');
        const finishTask = startTabTask();
        try {
            const res = await fetch('/api/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ topic, model: model || undefined, profileId, context, workflowId: id,
                    headlineId: topic === sourceTopic ? sourceHeadline : undefined }),
            });

            if (!res.ok) throw new Error('Generation failed');

            const data = await res.json();
            setGeneratedContent(data);
            setDraftGradeInput({ kind: 'article', artifact: data.content, brief: [topic, context].filter(Boolean).join('\n'),
                workflowId: id, reference: data.title });
            setCreditedProfileId(profileId || undefined);
            setActiveVersion(undefined);
            clearReviewState();
        } catch {
            finishTask('failed');
            setError('Failed to generate content. Please try again.');
        } finally {
            finishTask();
            setIsLoading(false);
        }
    };

    const handleCompareModels = async () => {
        if (!topic.trim() || !primaryModel || !comparisonModel || primaryModel === comparisonModel) return;
        setError('');
        setComparisonResults([]);
        setIsComparing(true);
        const finishTask = startTabTask();
        try {
            const response = await fetch('/api/models/compare', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ topic, context, profileId, models: [primaryModel, comparisonModel],
                    headlineId: topic === sourceTopic ? sourceHeadline : undefined }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            const results: ModelComparisonResult[] = data.results;
            setComparisonResults(results);
            if (results.some(result => 'error' in result)) finishTask('failed');
        } catch (err) {
            finishTask('failed');
            setError(err instanceof Error ? err.message : 'Model comparison failed.');
        } finally {
            finishTask();
            setIsComparing(false);
        }
    };

    const adoptComparedDraft = (draft: ModelComparison) => {
        clearReviewState();
        setWorkflowId(draft.workflowId);
        setCreditedProfileId(draft.writerProfileId);
        setActiveVersion(undefined);
        setGeneratedContent({ title: draft.title, content: draft.content });
        setDraftGradeInput({ kind: 'article', artifact: draft.content, brief: draft.title,
            workflowId: draft.workflowId, reference: draft.title });
        setValidationReport(draft.report);
        setEditorSuggestions({ [draft.editorName]: draft.suggestions });
        if (draft.grade !== undefined) setEditorGrades({ [draft.editorName]: draft.grade });
        setComparisonResults([]);
    };

    const comparedDrafts = comparisonResults.filter((result): result is ModelComparison => 'content' in result)
        .sort((a, b) => a.workflowId.localeCompare(b.workflowId));
    const comparisonGradeInput: GradeInput | undefined = comparedDrafts.length === 2 ? {
        kind: 'article', comparison: true, brief: 'Compara dos borradores anónimos del mismo encargo.',
        artifact: comparedDrafts
            .map((draft, index) => `${index === 0 ? 'A' : 'B'} · ${draft.title}\n${draft.content}`).join('\n\n'),
        reference: 'Comparación de borradores',
    } : undefined;

    const versionChanged = activeVersion && generatedContent &&
        (activeVersion.title !== generatedContent.title || activeVersion.content !== generatedContent.content);
    const switchingDisabled = loadingVersion || isLoading || isComparing || isPublishing || isValidating || isEditing || isRevising;
    const linkedVersions = new Map(Object.entries(activeVersion?.translations ?? {}).map(([language, id]) => [id, language]));
    if (activeVersion?.id) linkedVersions.set(activeVersion.id, activeVersion.lang || 'Sin idioma asignado');

    useEffect(() => {
        if (!versionChanged) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [versionChanged]);

    function confirmVersionChange() {
        return !versionChanged || window.confirm('Hay cambios sin guardar en esta versión. ¿Quieres descartarlos y continuar?');
    }

    function openVersion(postId: number) {
        if (switchingDisabled || postId === selectedExistingPostId || !confirmVersionChange()) return;
        setFailedVersion(undefined);
        setError('');
        setPostChoice(postId);
        if (postId === requestedPostId) {
            // Retry a request for the current URL by changing its version-load key.
            setVersionAttempt(attempt => attempt + 1);
        } else {
            router.replace(`/new?postId=${postId}`);
        }
    }

    const handleValidateSources = async () => {
        if (!generatedContent?.content) return;

        setIsValidating(true);
        setValidationReport(null);
        setError('');

        const finishTask = startTabTask();
        try {
            const res = await fetch('/api/validate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: generatedContent.content, workflowId, postId: selectedExistingPostId }),
            });

            if (!res.ok) throw new Error('Validation failed');

            const data = await res.json();
            setValidationReport(data.report);
        } catch {
            finishTask('failed');
            setError('Failed to validate sources. Try again.');
        } finally {
            finishTask();
            setIsValidating(false);
        }
    };

    const handleRequestEditing = async () => {
        if (!generatedContent?.content) return;

        const editors = profiles.filter(p => p.role.toLowerCase().includes('editor'));
        if (editors.length === 0) {
            setError('No Editor profiles found. Please create a profile with the word "Editor" in its role.');
            return;
        }

        setIsEditing(true);
        setError('');
        
        const finishTask = startTabTask();
        try {
            const results: Record<string, string> = {};
            const grades: Record<string, number> = {};
            
            // Call edit API for each editor profile
            const attempts = await Promise.allSettled(editors.map(async (editor) => {
                const res = await fetch('/api/edit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        workflowId,
                        postId: selectedExistingPostId,
                        content: generatedContent.content,
                        validationReport: validationReport,
                        profileId: editor.id 
                    }),
                });
                
                if (res.ok) {
                    const data = await res.json();
                    results[editor.name] = data.suggestions;
                    if (typeof data.grade === 'number') grades[editor.name] = data.grade;
                } else {
                    throw new Error("Failed to get suggestions from this editor.");
                }
            }));
            
            attempts.forEach((attempt, index) => {
                if (attempt.status === 'rejected') {
                    results[editors[index].name] = 'Failed to get suggestions from this editor.';
                    finishTask('failed');
                }
            });
            setEditorSuggestions(results);
            setEditorGrades(grades);
        } catch {
            finishTask('failed');
            setError('Failed to request editing. Try again.');
        } finally {
            finishTask();
            setIsEditing(false);
        }
    };

    const revisionProfileId = (activeVersion?.authorId
        ? profiles.find(profile => profile.wordpressAuthorId === activeVersion.authorId)?.id
        : creditedProfileId) ?? profileId;
    const revisionNeedsLanguage = Boolean(activeVersion && !activeVersion.lang);

    const handleRequestRevision = async (gradeId?: string) => {
        if (!generatedContent?.content || !revisionProfileId || revisionNeedsLanguage || switchingDisabled) return;

        setIsRevising(true);
        setError('');
        const previousContent = generatedContent.content;
        
        const finishTask = startTabTask();
        try {
            const res = await fetch('/api/revise', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    workflowId,
                    gradeId,
                    postId: selectedExistingPostId,
                    content: generatedContent.content,
                    validationReport: validationReport,
                    editorSuggestions: editorSuggestions,
                    profileId: revisionProfileId
                }),
            });
            
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Revision failed');
            // Update the main content box with the newly revised HTML
            setGeneratedContent(prev => prev ? { ...prev, content: data.revisedContent } : null);
            setDraftGradeInput({ kind: 'article', artifact: data.revisedContent, revisionId: data.revisionId,
                brief: draftGradeInput?.brief || generatedContent.title, source: previousContent, workflowId: data.workflowId ?? workflowId,
                postId: selectedExistingPostId ?? undefined, reference: generatedContent.title });
            const diff = computeContentDiff(previousContent, data.revisedContent || '');
            setValidationReport(null);
            setRevisionDiff(diff);
            setShowRevisionDiff(true);
            // Optionally, we could clear editor suggestions here, but keeping them might be useful for reference.
        } catch (err) {
            finishTask('failed');
            setError(err instanceof Error ? err.message : 'Failed to request revision from the original writer. Try again.');
        } finally {
            finishTask();
            setIsRevising(false);
        }
    };

    const creditedWriter = mode === 'new' ? profiles.find(profile => profile.id === creditedProfileId) : undefined;
    const needsAuthorLink = Boolean(creditedWriter && !creditedWriter.wordpressAuthorId);

    const handleLinkAuthor = async () => {
        if (!creditedWriter || pendingWordPressAuthor?.profileId !== creditedWriter.id) return;
        setIsLinkingAuthor(true);
        setError('');
        try {
            const response = await fetch('/api/profiles', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: creditedWriter.id, wordpressAuthorId: pendingWordPressAuthor.id }),
            });
            const profile = await response.json();
            if (!response.ok) throw new Error(profile.error || 'No se pudo vincular al autor.');
            setProfiles(previous => previous.map(item => item.id === profile.id ? profile : item));
            setPendingWordPressAuthor(undefined);
        } catch (error) {
            setError(error instanceof Error ? error.message : 'No se pudo vincular al autor.');
        } finally {
            setIsLinkingAuthor(false);
        }
    };

    const handlePublish = async (status: 'publish' | 'draft', openSchedule = false) => {
        if (!generatedContent || needsAuthorLink || isLinkingAuthor || switchingDisabled || (mode === 'existing' && !activeVersion?.id)) return;
        setError('');
        setIsPublishing(true);
        try {
            const editingVersion = mode === 'existing';
            const res = await fetch(editingVersion ? '/api/posts' : '/api/publish', {
                method: editingVersion ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    workflowId,
                    title: generatedContent.title,
                    content: generatedContent.content,
                    ...(editingVersion ? {} : { status }),
                    postId: mode === 'existing' ? selectedExistingPostId : undefined,
                    profileId: mode === 'new' ? creditedProfileId : undefined,
                }),
            });

            const post = await res.json();
            if (!res.ok) throw new Error(post.error || 'Publishing failed');
            if (editingVersion) {
                setActiveVersion(post);
                setSavedVersionId(post.id);
                setGeneratedContent({ title: post.title, content: post.content });
                return;
            }
            if (openSchedule && post.id) {
                router.push(`/translations?postId=${post.id}`);
                return;
            }

            const actionLabel = post.status === 'future' ? 'updated with its scheduled date' :
                post.status === 'publish' ? 'published' : 'saved as draft';
            alert(`Post ${actionLabel} successfully!`);
            router.push('/');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to publish post.');
        } finally {
            setIsPublishing(false);
        }
    };

    useEffect(() => {
        return shareChatSelection({ path: '/new', postId: selectedExistingPostId ?? undefined });
    }, [selectedExistingPostId]);

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-3xl font-bold">New Post</h2>
                {generatedContent?.content && (
                    <button type="button" className="rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm text-white"
                        onClick={() => attachChatDraft(generatedContent)}>Adjuntar borrador al chat</button>
                )}
            </div>

            <div className="grid gap-6 p-6 rounded-2xl bg-neutral-900 border border-neutral-800">
                <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-400">Workflow</label>
                    <div className="flex gap-2">
                        <button
                            disabled={switchingDisabled}
                            onClick={() => {
                                if (mode === 'new' || !confirmVersionChange()) return;
                                if (requestedPostId) router.replace('/new');
                                setMode('new');
                                setComparisonResults([]);
                                setWorkflowId(undefined);
                                setCreditedProfileId(undefined);
                                setActiveVersion(undefined);
                                setGeneratedContent(null);
                                setDraftGradeInput(undefined);
                                clearReviewState();
                                setError('');
                            }}
                            className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-colors ${
                                mode === 'new'
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'bg-neutral-800 border-neutral-700 text-neutral-300 hover:bg-neutral-700'
                            }`}
                        >
                            New Entry
                        </button>
                        <button
                            disabled={switchingDisabled}
                            onClick={() => {
                                if (mode === 'existing') return;
                                setMode('existing');
                                setComparisonResults([]);
                                setWorkflowId(undefined);
                                setCreditedProfileId(undefined);
                                setGeneratedContent(null);
                                setDraftGradeInput(undefined);
                                clearReviewState();
                                setError('');
                            }}
                            className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-colors ${
                                mode === 'existing'
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'bg-neutral-800 border-neutral-700 text-neutral-300 hover:bg-neutral-700'
                            }`}
                        >
                            Existing Entry
                        </button>
                    </div>
                </div>

                {mode === 'existing' && (
                    <div className="space-y-3 p-4 rounded-xl border border-neutral-800 bg-neutral-950">
                        <label className="text-sm font-medium text-neutral-400">Select Existing Post</label>
                        <div className="flex gap-2">
                            <select
                                className="flex-1 bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                                aria-label="Entrada existente"
                                disabled={switchingDisabled}
                                value={postChoice || ''}
                                onChange={event => setPostChoice(Number(event.target.value) || null)}
                            >
                                <option value="">Choose a post...</option>
                                {postChoice && postChoice !== activeVersion?.id && !existingPosts.some(post => post.id === postChoice) &&
                                    <option value={postChoice}>#{postChoice}</option>}
                                {activeVersion?.id && !existingPosts.some(post => post.id === activeVersion.id) &&
                                    <option value={activeVersion.id}>#{activeVersion.id} - {activeVersion.title}</option>}
                                {existingPosts.map(post => (
                                    <option key={post.id} value={post.id}>
                                        #{post.id} - {post.title.replace(/<[^>]*>/g, '').slice(0, 90)}
                                    </option>
                                ))}
                            </select>
                            <button
                                onClick={() => { if (postChoice) openVersion(postChoice); }}
                                disabled={switchingDisabled || !postChoice || postChoice === selectedExistingPostId}
                                className="px-4 py-3 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Load
                            </button>
                        </div>
                        {loadingVersion && <p role="status" className="text-sm text-blue-200">Cargando versión…</p>}
                        {!!linkedVersions.size && (
                            <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-200">
                                Versiones por idioma
                                <select value={selectedExistingPostId} disabled={switchingDisabled}
                                    className="rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-2 text-white"
                                    onChange={event => openVersion(Number(event.target.value))}>
                                    {[...linkedVersions].map(([id, language]) => <option key={id} value={id}>{language} · #{id}</option>)}
                                </select>
                            </label>
                        )}
                        {savedVersionId && savedVersionId === selectedExistingPostId && !versionChanged &&
                            <p role="status" className="text-sm text-emerald-300">Versión guardada.</p>}
                        {revisionNeedsLanguage && <Link href={`/translations?languagePostId=${selectedExistingPostId}#post-language-${selectedExistingPostId}`}
                            className="text-sm text-blue-300 underline">Asignar idioma en Traducciones</Link>}
                    </div>
                )}

                {mode === 'new' && (
                <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-400">Topic / Title</label>
                    <input
                        type="text"
                        className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                        placeholder="e.g. The Future of AI in Blogging"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                    />
                </div>
                )}

                {mode === 'new' && context && (
                    <div className="p-3 bg-blue-500/5 border border-blue-500/10 rounded-lg text-sm text-neutral-400 italic">
                        <strong>Trend Context:</strong> {context}
                    </div>
                )}

                {mode === 'new' && isLoadingSuggestions && (
                    <div className="text-sm text-neutral-500 animate-pulse flex items-center gap-2">
                        <Icons.Spinner className="w-4 h-4 animate-spin" /> Generating trending title suggestions...
                    </div>
                )}

                {mode === 'new' && suggestions.length > 0 && (
                    <div className="space-y-3">
                        <label className="text-sm font-medium text-neutral-400">Suggested by Profiles (Sorted by Editor Score)</label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {suggestions.map((s) => (
                                <button
                                    key={s.profileId}
                                    onClick={() => {
                                        setTopic(s.title);
                                        setProfileId(s.profileId);
                                    }}
                                    className="text-left p-4 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 hover:border-blue-500 rounded-xl transition-all group relative overflow-hidden"
                                >
                                    <div className="flex justify-between items-start mb-2">
                                        <span className="text-xs text-blue-400 font-bold uppercase tracking-wider">{s.profileName}</span>
                                        <div className="flex items-center gap-1 bg-blue-500/20 px-2 py-0.5 rounded text-blue-300 text-xs font-bold">
                                            <Icons.Star className="w-3 h-3" />
                                            {s.score}/10
                                        </div>
                                    </div>
                                    <p className="text-white font-medium group-hover:text-blue-300 transition-colors mb-2 line-clamp-2">
                                        {s.title}
                                    </p>
                                    {s.explanation && (
                                        <p className="text-xs text-neutral-400 italic bg-neutral-900/50 p-2 rounded border border-neutral-800/50">
                                            &ldquo;{s.explanation}&rdquo;
                                        </p>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-neutral-400">Writer Profile</label>
                        <select
                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                            value={profileId}
                            onChange={(e) => setProfileId(e.target.value)}
                        >
                            <option value="">Standard Assistant</option>
                            {profiles.map(p => (
                                <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-neutral-400">AI Model</label>
                        <div className="relative">
                            <select
                                className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none appearance-none"
                                value={model}
                                onChange={(e) => setModel(e.target.value)}
                            >
                                <option value="">{isLoadingModels ? 'Loading models…' : 'Automatic · editorial quality first'}</option>
                                
                                {recommendedIds.length > 0 && (
                                    <optgroup label="Preferred and recommended models">
                                        {recommendedIds.map(id => {
                                            const m = fetchedModels.find(item => item.id === id);
                                            const stats = recommendations.find(item => item.id === id);
                                            return m ? (
                                                <option key={id} value={id}>
                                                    {stats ? `${m.name} · ${stats.quality.toFixed(1)}/10 · ${stats.averageCost === null ? 'Unknown cost' : `$${stats.averageCost.toFixed(4)}/post`} · n=${stats.samples}` : m.name}{m.free ? ' · Free' : ''}
                                                </option>
                                            ) : null;
                                        })}
                                    </optgroup>
                                )}

                                <optgroup label="All Models (Search below)">
                                    {fetchedModels
                                        .filter(m => !recommendedIds.includes(m.id))
                                        .filter(m => m.id === model || m.name.toLowerCase().includes(modelSearch.toLowerCase()) || m.id.toLowerCase().includes(modelSearch.toLowerCase()))
                                        .sort((a, b) => Number(b.id === model) - Number(a.id === model))
                                        .slice(0, modelSearch ? 100 : 20) // Show limited unless searching
                                        .map(m => (
                                            <option key={m.id} value={m.id}>{m.name}{m.free ? ' · Free' : ''}</option>
                                        ))
                                    }
                                </optgroup>
                            </select>
                            
                            <input 
                                type="text"
                                placeholder="Search models..."
                                className="mt-2 w-full bg-neutral-900 border border-neutral-800 rounded-md px-3 py-1.5 text-xs text-neutral-400 focus:border-blue-500 outline-none"
                                value={modelSearch}
                                onChange={(e) => setModelSearch(e.target.value)}
                            />
                        </div>
                    </div>
                </div>

                {mode === 'new' && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                aria-label="Comparison model"
                                value={comparisonModel}
                                onChange={event => setComparisonModel(event.target.value)}
                                className="max-w-full rounded-lg border border-neutral-700 bg-neutral-800 p-2 text-sm text-white"
                            >
                                <option value="">Select a second model</option>
                                {fetchedModels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                            <button
                                type="button"
                                onClick={handleCompareModels}
                                disabled={isComparing || isLoading || !topic.trim() || !primaryModel || !comparisonModel || primaryModel === comparisonModel}
                                className="rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white disabled:opacity-50"
                            >
                                {isComparing ? 'Comparing…' : 'Compare drafts'}
                            </button>
                        </div>
                        <p className="text-xs text-neutral-400">Runs two drafts, two fact checks and two AI editor reviews using the same brief. Each run uses OpenRouter credits.</p>
                        {comparisonGradeInput && <GradePanel input={comparisonGradeInput} />}
                        {comparisonResults.length > 0 && (
                            <div className="grid gap-3 md:grid-cols-2" aria-live="polite">
                                {comparisonResults.map(result => (
                                    <div key={result.requestedModel} className="min-w-0 space-y-2 rounded-xl border border-neutral-700 p-4 text-sm">
                                        <strong className="break-all">{result.requestedModel}</strong>
                                        {'model' in result && result.model && result.model !== result.requestedModel && (
                                            <p className="break-all text-neutral-400">Answered by {result.model}</p>
                                        )}
                                        <p className="text-neutral-400">
                                            {result.unknown ? 'Known cost ' : ''}${result.cost.toFixed(5)}
                                            {result.unknown > 0 && ` · ${result.unknown} unpriced`}
                                        </p>
                                        {'error' in result ? <p className="text-red-400">{result.error}</p> : (
                                            <>
                                                <p>{comparedDrafts.length === 2 ?
                                                    `${result.workflowId === comparedDrafts[0].workflowId ? 'A' : 'B'} · `
                                                    : ''}{result.title}</p>
                                                <p className="text-neutral-400">
                                                    Editor {result.grade === undefined ? 'grade unavailable' : `${result.grade}/10`}
                                                    {' · '}{result.report.false.length} false · {result.report.doubtful.length} doubtful claims
                                                </p>
                                                <details className="text-neutral-300">
                                                    <summary className="cursor-pointer">Read draft</summary>
                                                    <div className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{result.content}</div>
                                                </details>
                                                <button
                                                    type="button"
                                                    onClick={() => adoptComparedDraft(result)}
                                                    disabled={isLoading || isPublishing || isValidating || isEditing || isRevising}
                                                    className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50"
                                                >
                                                    Use this draft
                                                </button>
                                            </>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {mode === 'new' && (
                    <button
                        onClick={handleGenerate}
                        disabled={!topic || isLoading || isComparing}
                        className="w-full py-4 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl font-bold text-white hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                        {isLoading ? (
                            <span>Generating Magic...</span>
                        ) : (
                            <>
                                <Icons.Pencil /> <span>Generate Content</span>
                            </>
                        )}
                    </button>
                )}

                {error && !generatedContent && (
                    <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-lg text-sm">
                        {error}
                    </div>
                )}
            </div>

            {mode === 'new' && ideasGradeInput && <GradePanel input={ideasGradeInput} />}
            {generatedContent && mode === 'new' && creditedProfileId && (
                <p className="text-sm text-neutral-300">
                    Autor del borrador: {profiles.find(profile => profile.id === creditedProfileId)?.name}
                </p>
            )}
            {generatedContent && !loadingVersion && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    {draftGradeInput && <GradePanel input={draftGradeInput}
                        onRevise={draftGradeInput.artifact === generatedContent.content && !isRevising && !isPublishing &&
                            !isEditing && !isValidating && !revisionNeedsLanguage && revisionProfileId
                            ? gradeId => void handleRequestRevision(gradeId) : undefined} />}

                    <div className="p-6 rounded-2xl bg-neutral-900 border border-neutral-800">
                        <input
                            className="w-full bg-transparent text-2xl font-bold outline-none mb-4"
                            value={generatedContent.title}
                            onChange={(e) => setGeneratedContent({ ...generatedContent, title: e.target.value })}
                        />
                        <textarea
                            className="w-full h-96 bg-neutral-950 p-4 rounded-lg border border-neutral-800 text-neutral-300 focus:border-neutral-700 outline-none resize-none font-mono text-sm leading-relaxed"
                            value={generatedContent.content}
                            onChange={(e) => {
                                setGeneratedContent({ ...generatedContent, content: e.target.value });
                                clearReviewState();
                            }}
                        />
                    </div>

                    {isValidating && (
                        <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 font-medium flex items-center gap-3 animate-pulse">
                            <Icons.Spinner className="w-5 h-5 animate-spin" />
                            Validando fuentes... Realizando búsquedas en internet y comprobando veracidad.
                        </div>
                    )}

                    {validationReport && (
                        <div className="space-y-4 p-6 rounded-2xl bg-neutral-900 border border-neutral-800">
                            <h3 className="text-xl font-bold border-b border-neutral-800 pb-3 flex items-center gap-2">
                                <Icons.Settings className="w-5 h-5 text-blue-400" />
                                Reporte de Veracidad de Fuentes
                            </h3>

                            {validationReport.confirmed?.length > 0 && (
                                <div className="space-y-2">
                                    <h4 className="text-green-400 font-semibold flex items-center gap-2">
                                        Confirmado
                                    </h4>
                                    <ul className="list-disc list-inside space-y-1 text-sm text-neutral-300">
                                        {validationReport.confirmed.map((item, i) => (
                                            <li key={i}>
                                                <strong>{item.claim}</strong>
                                                {item.additionalInfo && <p className="ml-5 text-xs text-neutral-500 italic">{item.additionalInfo}</p>}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {validationReport.false?.length > 0 && (
                                <div className="space-y-3">
                                    <h4 className="text-red-400 font-semibold flex items-center gap-2">
                                        Falso / Contradictorio
                                    </h4>
                                    <div className="space-y-3">
                                        {validationReport.false.map((item, i) => (
                                            <div key={i} className="bg-red-500/5 border border-red-500/10 p-3 rounded-xl space-y-2">
                                                <div className="text-sm font-medium text-neutral-300">Afirmación original: <span className="line-through opacity-60">“{item.claim}”</span></div>
                                                {item.correction && (
                                                    <div className="text-sm font-bold text-green-400 bg-green-400/10 p-2 rounded border border-green-400/20">
                                                        Corrección: {item.correction}
                                                    </div>
                                                )}
                                                {item.additionalInfo && <div className="text-xs text-neutral-400 italic">Info Adicional: {item.additionalInfo}</div>}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {validationReport.doubtful?.length > 0 && (
                                <div className="space-y-3">
                                    <h4 className="text-yellow-400 font-semibold flex items-center gap-2">
                                        Dudosa Veracidad / Sin fuentes claras
                                    </h4>
                                    <div className="space-y-3">
                                        {validationReport.doubtful.map((item, i) => (
                                            <div key={i} className="bg-yellow-500/5 border border-yellow-500/10 p-3 rounded-xl space-y-2">
                                                <div className="text-sm font-medium text-neutral-300">Afirmación: “{item.claim}”</div>
                                                {item.correction && (
                                                    <div className="text-sm font-semibold text-yellow-300/80 bg-yellow-500/10 p-2 rounded border border-yellow-500/20">
                                                        Información Verificada: {item.correction}
                                                    </div>
                                                )}
                                                {item.additionalInfo && <div className="text-xs text-neutral-400 italic">Contexto: {item.additionalInfo}</div>}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {validationReport.false?.length === 0 && validationReport.doubtful?.length === 0 && (
                                <p className="text-sm text-green-500 font-medium bg-green-500/10 p-3 rounded-lg border border-green-500/20">
                                    ¡Excelente! Todos los datos extraídos parecen ser verídicos.
                                </p>
                            )}
                        </div>
                    )}

                    {isEditing && (
                        <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 font-medium flex items-center gap-3 animate-pulse">
                            <Icons.Spinner className="w-5 h-5 animate-spin" />
                            Consultando con Editores...
                        </div>
                    )}

                    {Object.keys(editorSuggestions).length > 0 && (
                        <div className="space-y-4 p-6 rounded-2xl bg-neutral-900 border border-neutral-800">
                            <h3 className="text-xl font-bold border-b border-neutral-800 pb-3 flex items-center gap-2">
                                <Icons.Pencil className="w-5 h-5 text-purple-400" />
                                Sugerencias de Edición
                            </h3>
                            
                            <div className="space-y-6">
                                {Object.entries(editorSuggestions).map(([editorName, suggestionHtml]) => (
                                    <div key={editorName} className="space-y-2">
                                        <h4 className="text-purple-400 font-semibold flex items-center gap-2">
                                            {editorName}
                                            {editorGrades[editorName] !== undefined && (
                                                <span className="ml-2 text-neutral-300">Draft grade {editorGrades[editorName]}/10</span>
                                            )}
                                        </h4>
                                        <div 
                                            className="prose prose-invert prose-sm max-w-none text-neutral-300 bg-neutral-950 p-4 rounded-lg border border-neutral-800"
                                            dangerouslySetInnerHTML={{ __html: suggestionHtml }} 
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {isRevising && (
                        <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 font-medium flex items-center gap-3 animate-pulse">
                            <Icons.Spinner className="w-5 h-5 animate-spin" />
                            El Autor está revisando y aplicando las correcciones...
                        </div>
                    )}

                    {revisionDiff && (
                        <div className="space-y-4 p-6 rounded-2xl bg-neutral-900 border border-neutral-800">
                            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                                <h3 className="text-xl font-bold flex items-center gap-2">
                                    <Icons.Pencil className="w-5 h-5 text-blue-400" />
                                    Diff de Correcciones Aplicadas
                                </h3>
                                <button
                                    onClick={() => setShowRevisionDiff(prev => !prev)}
                                    className="px-3 py-1.5 text-xs rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-300 hover:bg-neutral-700"
                                >
                                    {showRevisionDiff ? 'Ocultar Diff' : 'Mostrar Diff'}
                                </button>
                            </div>

                            {showRevisionDiff && (
                                <div className="max-h-[460px] overflow-auto rounded-lg border border-neutral-800 bg-neutral-950 font-mono text-xs">
                                    {revisionDiff.map((line, idx) => (
                                        <div
                                            key={idx}
                                            className={`px-3 py-1.5 whitespace-pre-wrap break-words ${
                                                line.type === 'added'
                                                    ? 'bg-green-500/10 text-green-300'
                                                    : line.type === 'removed'
                                                        ? 'bg-red-500/10 text-red-300'
                                                        : 'text-neutral-400'
                                            }`}
                                        >
                                            {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '} {line.text}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="flex justify-between items-center">
                        {needsAuthorLink && creditedWriter && (
                            <div className="my-4 space-y-3 rounded-xl border border-amber-500/40 bg-neutral-900 p-4">
                                <p className="text-sm text-amber-100">
                                    Vincula a {creditedWriter.name} con un autor de WordPress para guardar este borrador.
                                </p>
                                <WordPressAuthorField
                                    key={creditedWriter.id}
                                    value={pendingWordPressAuthor?.profileId === creditedWriter.id ? pendingWordPressAuthor.id : undefined}
                                    onChange={id => setPendingWordPressAuthor(id ? { profileId: creditedWriter.id, id } : undefined)}
                                />
                                <button type="button" onClick={() => void handleLinkAuthor()}
                                    disabled={isLinkingAuthor || pendingWordPressAuthor?.profileId !== creditedWriter.id}
                                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">
                                    {isLinkingAuthor ? 'Vinculando…' : 'Vincular autor'}
                                </button>
                            </div>
                        )}
                        {error && (
                            <p role="alert" className="my-3 text-sm text-red-300">{error}</p>
                        )}
                        <div className="space-x-4 flex">
                            <button
                                onClick={handleValidateSources}
                                disabled={isValidating || isPublishing || isEditing || isRevising}
                                className="px-6 py-3 rounded-xl bg-orange-600/20 border border-orange-500/30 text-orange-400 font-medium hover:bg-orange-600/30 transition-colors flex items-center gap-2"
                            >
                                <Icons.Globe /> Validar Fuentes
                            </button>
                            <button
                                onClick={handleRequestEditing}
                                disabled={isValidating || isPublishing || isEditing || isRevising || validationReport === null}
                                className="px-6 py-3 rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-400 font-medium hover:bg-purple-600/30 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                title={!validationReport ? "Valida las fuentes primero" : "Solicitar revisión de editores"}
                            >
                                <Icons.Pencil /> Solicitar Edición
                            </button>
                            {Object.keys(editorSuggestions).length > 0 && (
                                <button
                                    onClick={() => void handleRequestRevision()}
                                    disabled={switchingDisabled || revisionNeedsLanguage}
                                    className="px-6 py-3 rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-400 font-medium hover:bg-blue-600/30 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Icons.Pencil /> Aplicar Sugerencias (Autor)
                                </button>
                            )}
                        </div>

                        <div className="space-x-4 flex">
                            {mode === 'new' && <button
                                onClick={() => handlePublish('draft')}
                                disabled={needsAuthorLink || isLinkingAuthor || switchingDisabled}
                                className="px-6 py-3 rounded-xl bg-neutral-800 text-white font-medium hover:bg-neutral-700 transition-colors"
                            >
                                Save as Draft
                            </button>}
                            {mode === 'new' && (
                                <button
                                    onClick={() => handlePublish('draft', true)}
                                    disabled={needsAuthorLink || isLinkingAuthor || isPublishing || isValidating || isEditing || isRevising}
                                    className="rounded-xl border border-blue-500/50 px-4 py-3 text-sm font-semibold text-blue-300 hover:bg-blue-500/10 disabled:opacity-50"
                                >
                                    Save draft &amp; set date
                                </button>
                            )}
                            <button
                                onClick={() => handlePublish('publish')}
                                disabled={needsAuthorLink || isLinkingAuthor || isPublishing || isValidating || isEditing || isRevising || (mode === 'existing' && !selectedExistingPostId)}
                                className="px-6 py-3 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-500 transition-colors"
                            >
                                {mode === 'existing' ? (isPublishing ? 'Guardando…' : 'Guardar esta versión') : (isPublishing ? 'Publishing...' : 'Publish Post')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
