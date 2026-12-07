// TODO: 008 — ../../docs/technicalDebt/DT-008-proyeccion-de-metricas.md

import { getEditorialMetrics, type ModelTask } from '@/lib/model-metrics';

const labels: Record<ModelTask, string> = {
    grading: 'Quality evaluation', imageGrading: 'Image evaluation',
    headlineDesk: 'Editorial headlines',
    writing: 'Drafting', editorialDesk: 'Editorial desk', editorialDialogue: 'Editorial dialogue', editorialReflection: 'Editorial reflection', memoryCondensation: 'Memory condensation', scheduling: 'Publication date suggestion', verification: 'Fact-checking', editing: 'Editorial review', revision: 'Rewriting',
    translation: 'Translation', image: 'Image generation', imagePrompt: 'Image prompt',
    imageDescription: 'Image description', imagePromptTranslation: 'Image prompt translation',
    moderation: 'Moderation', titles: 'Title suggestions', titleScoring: 'Title scoring',
    trendResearch: 'Trend research', trendAnalysis: 'Trend analysis',
};

const usd = (amount: number) => `$${amount.toFixed(5)}`;

export default function EditorialMetrics() {
    const { posts, models } = getEditorialMetrics();

    return (
        <section className="space-y-4 rounded-2xl border border-neutral-800 bg-neutral-900 p-6">
            <h3 className="text-xl font-semibold text-white">Editorial AI costs</h3>
            {posts.length === 0 && <p className="text-sm text-neutral-400">Post costs appear after saving a tracked draft or using AI on a WordPress post.</p>}
            {posts.slice(0, 10).map(post => (
                <details key={post.id} className="rounded-lg border border-neutral-800 bg-neutral-950 p-3">
                    <summary className="cursor-pointer text-sm text-white">
                        {post.title} · {post.unknown ? 'Known cost ' : ''}{usd(post.cost)}
                        {post.unknown > 0 && ` · ${post.unknown} unpriced`}
                        {post.published === false && ' · Draft'}
                    </summary>
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs text-neutral-300">
                            <thead className="text-neutral-400">
                                <tr>
                                    <th className="p-2">Stage</th><th className="p-2">Models returned</th>
                                    <th className="p-2">Attempts</th><th className="p-2">Avg. time</th><th className="p-2">Known cost</th>
                                </tr>
                            </thead>
                            <tbody>
                                {post.stages.map(stage => (
                                    <tr key={stage.task} className="border-t border-neutral-800">
                                        <td className="p-2">{labels[stage.task]}</td>
                                        <td className="p-2">{stage.models.join(', ') || '—'}</td>
                                        <td className="p-2">{stage.calls}{stage.errors > 0 && ` (${stage.errors} failed)`}</td>
                                        <td className="p-2">{(stage.averageMs / 1000).toFixed(1)} s</td>
                                        <td className="p-2">{usd(stage.cost)}{stage.unknown > 0 && ` + ${stage.unknown} unpriced`}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </details>
            ))}
            <h4 className="pt-2 font-semibold text-white">Drafting model results</h4>
            <p className="text-sm text-neutral-400">
                Recommendations use 75% draft quality and 25% relative cost through publication for the selected draft, including rewrites. When fact checks are available, draft quality gives 70% weight to editor grades and 30% to fact checks. Models need three graded published posts.
            </p>
            {models.map(model => (
                <p key={model.id} className="text-sm text-neutral-300">
                    {model.id} · {model.quality.toFixed(1)}/10 · {usd(model.averageCost)}/post · {model.samples} published
                </p>
            ))}
        </section>
    );
}
