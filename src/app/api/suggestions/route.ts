import { NextResponse } from 'next/server';
import { profilesService } from '@/lib/profiles';
import { newsService } from '@/lib/news';
import { openRouterService } from '@/lib/openrouter';

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const topic = searchParams.get('topic') || undefined;
        const context = searchParams.get('context') || undefined;

        const profiles = await profilesService.getProfiles();
        const trends = topic ? [] : await newsService.getTrends();

        if (profiles.length === 0) {
            return NextResponse.json({ suggestions: {} });
        }

        const rawSuggestions: { profileId: string; profileName: string; title: string }[] = [];

        // Run generation in parallel
        await Promise.all(
            profiles.map(async (profile) => {
                const result = await openRouterService.generateTitleSuggestion(profile, trends, topic, context);
                if (result.title) {
                    rawSuggestions.push({
                        profileId: profile.id,
                        profileName: profile.name,
                        title: result.title
                    });

                    // Memory Management: Save any requested new memories
                    if (result.newMemories && Array.isArray(result.newMemories) && result.newMemories.length > 0) {
                        profile.memories = [...(profile.memories || []), ...result.newMemories];
                        await profilesService.saveProfile(profile);
                    }
                }
            })
        );

        // Scoring Logic
        const editorProfile = profiles.find(p => p.role.toLowerCase().includes('editor'));
        let suggestions = rawSuggestions.map(s => ({ ...s, score: 0, explanation: '' }));

        if (editorProfile && rawSuggestions.length > 0) {
            const scored = await openRouterService.scoreTitleSuggestions(editorProfile, rawSuggestions);
            // Sort by score descending
            suggestions = scored.sort((a, b) => b.score - a.score);
        }

        return NextResponse.json({ suggestions });
    } catch (error) {
        console.error('Error generating suggestions:', error);
        return NextResponse.json({ error: 'Failed to generate suggestions', suggestions: [] }, { status: 500 });
    }
}
