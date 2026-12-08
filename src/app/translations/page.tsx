import { metricPostId } from '@/lib/model-metrics';
import { wordpressService } from '@/lib/wordpress';
import TranslationsList from './translation-list';

export const revalidate = 0; // Disable static caching for this page

export default async function TranslationsPage({ searchParams }: { searchParams: Promise<{ postId?: string; languagePostId?: string }> }) {
    const params = await searchParams;
    const initialScheduleId = metricPostId(params.postId);
    const requestedId = metricPostId(params.languagePostId) ?? initialScheduleId;
    // Fetch all posts — the CIArck Multilang plugin exposes lang & translations fields.
    // We fetch a larger batch to build the translations matrix.
    const allPosts = await wordpressService.getPosts();
    if (requestedId && !allPosts.some(post => post.id === requestedId)) {
        const requested = await wordpressService.getPost(requestedId).catch(() => null);
        if (requested) allPosts.unshift(requested);
    }

    return (
        <div className="space-y-6">
            <header className="flex justify-between items-center bg-neutral-900 p-6 rounded-2xl border border-neutral-800">
                <div>
                    <h2 className="text-3xl font-bold text-white mb-2">Translations</h2>
                    <p className="text-neutral-400">
                        Manage post translations across multiple languages. Generate missing ones with AI.
                    </p>
                </div>
            </header>

            <TranslationsList initialPosts={allPosts} initialScheduleId={initialScheduleId} />
        </div>
    );
}
