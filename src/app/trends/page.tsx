import GradePanel from '@/components/grade-panel';
import { wordpressService } from '@/lib/wordpress';
import { trendHeadlineId } from '@/lib/model-metrics';
import { newsService } from '@/lib/news';
import { Icons } from '@/components/Icons';
import Link from 'next/link';

export default async function TrendsPage() {
    const [trends, posts] = await Promise.all([newsService.getTrends(), wordpressService.getPosts()]);
    const topics = trends.slice(0, 20).map(trend => ({
        topic: trend.title, angle: trend.editorAnalysis?.relatedTopic, titles: trend.editorAnalysis?.proposedTitles,
    }));

    return (
        <div className="space-y-8">
            <header>
                <h2 className="text-3xl font-bold">Trending Topics</h2>
                <p className="text-neutral-400 mt-2">Global news focus: travel, remote work, insurance, technology, migration law, destinations, tourism events, and digital nomads.</p>
            </header>

            {topics.length > 0 && <GradePanel input={{
                kind: 'topics', artifact: JSON.stringify(topics),
                source: posts.filter(post => post.status === 'publish').slice(0, 30).map(post => post.title).join('\n'),
                brief: 'Selecciona oportunidades para un blog de viajes y trabajo remoto. Compara propuestas entre sí.',
                reference: 'Tópicos de Trends',
            }} />}
            <div className="flex flex-col gap-4">
                {trends.map((trend, i) => (
                    <div key={i} className="p-6 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col space-y-4 group min-w-0">
                        <div className="flex justify-between items-start gap-4">
                            <div className="flex-1 min-w-0">
                                <a href={trend.link} target="_blank" rel="noopener noreferrer" className="block text-xl font-bold text-white group-hover:text-blue-400 transition-colors break-words">
                                    {trend.title}
                                </a>
                                <p className="text-xs text-neutral-500 mt-1 break-words">{trend.source} • {new Date(trend.pubDate).toLocaleDateString()}</p>
                                {trend.category && (
                                    <span className="inline-flex mt-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-blue-600/15 border border-blue-500/30 text-blue-300 rounded-full">
                                        {trend.category}
                                    </span>
                                )}
                            </div>
                            <Link
                                href={`/new?topic=${encodeURIComponent(trend.title)}${trend.context ? `&context=${encodeURIComponent(trend.context)}` : ''}`}
                                className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-500 transition-colors text-sm font-bold shadow-lg shadow-blue-500/10 shrink-0"
                            >
                                Create Post
                            </Link>
                        </div>

                        {trend.context && (
                            <div className="p-4 rounded-lg bg-blue-500/5 border border-blue-500/10 animate-in fade-in slide-in-from-left-2 duration-500 overflow-hidden">
                                <p className="text-sm text-blue-100/80 leading-relaxed break-words">
                                    <span className="text-blue-400 font-semibold mr-2">Why it's trending:</span>
                                    {trend.context}
                                </p>
                            </div>
                        )}

                        {trend.editorAnalysis && (
                            <div className="p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/10 animate-in fade-in slide-in-from-left-2 duration-500 overflow-hidden">
                                <h4 className="text-sm font-bold text-emerald-400 mb-3 flex items-center space-x-2">
                                    <Icons.Pencil className="w-4 h-4" />
                                    <span>Editor's Analysis</span>
                                </h4>
                                <div className="space-y-4">
                                    <p className="text-sm text-emerald-100/80 leading-relaxed break-words">
                                        <span className="text-emerald-400 font-semibold mr-2">Core Topic:</span>
                                        {trend.editorAnalysis.relatedTopic}
                                    </p>
                                    <div>
                                        <span className="text-xs text-emerald-400/80 font-bold uppercase tracking-wider mb-2 block">Titulares recomendados por la editora</span>
                                        {trend.editorAnalysis.proposedTitles.length === 0 && (
                                            <p className="mt-2 text-sm text-neutral-400">La editora no recomendó ningún titular para esta tendencia.</p>
                                        )}
                                        <ul className="space-y-2">
                                            {trend.editorAnalysis.proposedTitles.map(({ title, score, reason }, idx) => {
                                                const newUrl = `/new?topic=${encodeURIComponent(title)}&headline=${trendHeadlineId(trend.link, title)}&context=${encodeURIComponent(`Related Topic: ${trend.editorAnalysis!.relatedTopic}. Background: ${trend.context || ''}`)}`;
                                                return (
                                                    <li key={idx} className="flex items-start gap-3 group/title">
                                                        <span className="text-emerald-500/50 mt-0.5 text-xs font-mono">{(idx + 1).toString().padStart(2, '0')}</span>
                                                        <div className="min-w-0 flex-1">
                                                            <a href={newUrl} className="block break-words text-sm text-neutral-300 hover:text-white">
                                                                {title} <span className="text-emerald-300">· {score}/10</span>
                                                            </a>
                                                            <p className="text-xs text-neutral-400">{reason}</p>
                                                        </div>
                                                        <Link href={newUrl} className="opacity-0 group-hover/title:opacity-100 px-2 py-1 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-500 hover:text-white rounded text-xs transition-all shrink-0">
                                                            Draft
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </div>
                                </div>
                            </div>
                        )}

                        {trend.description && !trend.context && (
                            <p className="text-neutral-400 text-sm italic">{trend.description}</p>
                        )}
                    </div>
                ))}
                {trends.length === 0 && (
                    <p className="text-neutral-500">No trends available. Check your internet connection or try again later.</p>
                )}
            </div>
        </div>
    );
}
