import { getDeskRuns } from '@/lib/editorial-desk-store';
import { profilesService } from '@/lib/profiles';
import EditorialDesk from './desk';

export const dynamic = 'force-dynamic';

export default async function EditorialDeskPage() {
    const profiles = await profilesService.getProfiles();
    const editors = profiles.filter(profile => /editor/i.test(profile.role)).map(({ id, name }) => ({ id, name }));
    const writers = profiles.filter(profile => !/editor/i.test(profile.role))
        .map(({ id, name, wordpressAuthorId }) => ({ id, name, wordpressAuthorId }));

    return <EditorialDesk editors={editors} writers={writers} initialRuns={getDeskRuns().slice(0, 10)} />;
}
