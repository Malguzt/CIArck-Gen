// TODO: 004 — ../../../../docs/technicalDebt/DT-004-publicacion-multiversion.md
// TODO: 015 — ../../../../docs/technicalDebt/DT-015-contratos-de-rutas.md

import { NextResponse } from 'next/server';
import { metricPostId, recordMetric, withModelMetrics } from '@/lib/model-metrics';
import { profilesService } from '@/lib/profiles';
import { openRouterService } from '@/lib/openrouter';
import { getPublicationGroup, samePublicationDate, withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { action } = body;

        // Default to the old behavior if no action is provided (for backwards compatibility just in case)
        if (!action || action === 'generate_and_save') {
           // ... not supporting this legacy flow to keep it simple, require action
           return NextResponse.json({ error: 'Missing action parameter ("generate" or "save")' }, { status: 400 });
        }

        if (action === 'generate') {
            const { originalPostId, title, content, targetLanguage, model } = body;

            if (!originalPostId || !title || !content || !targetLanguage) {
                return NextResponse.json(
                    { error: 'Missing required fields for generation (originalPostId, title, content, targetLanguage)' },
                    { status: 400 }
                );
            }

            console.log(`Generating translation for post ${originalPostId} to ${targetLanguage}...`);

            // 1. Ask AI to translate
            const translated = await withModelMetrics({ postId: metricPostId(originalPostId) },
                () => openRouterService.translateContent(title, content, targetLanguage,
                    typeof model === 'string' ? model : undefined));

            return NextResponse.json({
                success: true,
                translated: {
                    title: translated.title,
                    content: translated.content
                }
            });
        }

        if (action === 'save') {
            const { title, content, targetLanguage, authorId, profileId } = body;
            const sourceId = metricPostId(body.originalPostId);

            if (!sourceId || !title || !content || !['es', 'en', 'fr', 'zh'].includes(targetLanguage)) {
                return NextResponse.json({ error: 'Source post, title, content and target language are required.' }, { status: 400 });
            }

            let creditedAuthor = metricPostId(authorId);
            if (profileId) {
                const writer = typeof profileId === 'string' ? await profilesService.getProfile(profileId) : undefined;
                creditedAuthor = metricPostId(writer?.wordpressAuthorId);
                if (!creditedAuthor) return NextResponse.json({ error: 'El perfil no tiene un usuario de WordPress vinculado.' }, { status: 409 });
            }

            return await withPublicationLock(async () => {
                const group = await getPublicationGroup(sourceId);
                const source = group.find(post => post.id === sourceId);
                const original = group[0];
                if (!source?.lang || original.status === 'private') {
                    return NextResponse.json({ error: 'The source must have a language and belong to a public release group.' }, { status: 409 });
                }
                if (source.lang === targetLanguage) {
                    return NextResponse.json({ error: 'The target language must differ from the source.' }, { status: 400 });
                }
                if ((original.status === 'publish' || original.status === 'future') && !original.dateGmt) {
                    throw new Error('WordPress did not provide the original publication date.');
                }

                if (original.status === 'future' && Date.parse(original.dateGmt!) - Date.now() < 120000) {
                    return NextResponse.json({ error: 'The original is about to be published. Retry once it is live.' }, { status: 409 });
                }

                const translations = Object.fromEntries(group.flatMap(post => post.lang && post.id ? [[post.lang, post.id]] : []));
                const existing = group.find(post => post.lang === targetLanguage);
                const translationAuthor = creditedAuthor ?? source.authorId;
                const created = existing ?? await wordpressService.createTranslation({
                    title,
                    content,
                    status: 'draft',
                    lang: targetLanguage,
                    translations,
                    authorId: translationAuthor,
                    featured_media: body.featuredMedia,
                });
                if (!created?.id) throw new Error('Failed to create the translation in WordPress.');
                if (!existing && translationAuthor && created.authorId !== translationAuthor) {
                    throw new Error(`WordPress guardó la traducción #${created.id}, pero no confirmó su autor.`);
                }
                const expected = { ...translations, [targetLanguage]: created.id };
                if (!Object.entries(expected).every(([language, id]) => created.translations?.[language] === id)) {
                    throw new Error(`WordPress saved translation #${created.id} but did not confirm its links. It needs to be linked before it can be released.`);
                }

                recordMetric({ kind: 'translation', postId: created.id, sourceId: original.id! });
                let post = created;
                if ((original.status === 'publish' || original.status === 'future') && original.dateGmt &&
                    !samePublicationDate(post, original.dateGmt, original.status)) {
                    // WordPress can publish a near-due event while this translation is being saved.
                    const latest = await wordpressService.getPost(original.id!);
                    const date = latest.dateGmt;
                    if (date && (latest.status === 'publish' || latest.status === 'future')) {
                        const status = latest.status === 'future' && Date.parse(date) - Date.now() < 60000 ?
                            undefined : latest.status;
                        if (!status) throw new Error('The original is about to be published. The translation was saved. Retry once the original is live.');
                        post = await wordpressService.setPublicationDate(created.id, date, status);
                        if (!samePublicationDate(post, date, status)) {
                            throw new Error(`Translation #${created.id} was saved, but WordPress did not confirm the shared release date.`);
                        }
                    }
                }

                return NextResponse.json({ success: true, post });
            });
        }

        return NextResponse.json({ error: 'Invalid action parameter' }, { status: 400 });

    } catch (error: unknown) {
        console.error('Translation process error:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Internal server error during translation process' },
            { status: 500 }
        );
    }
}
