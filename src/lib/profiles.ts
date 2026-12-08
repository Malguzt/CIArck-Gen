// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { randomUUID } from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { Profile } from './types';

const DATA_DIR = path.join(process.cwd(), 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');

export class ProfilesService {

    private ensureDataDir() {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        if (!fs.existsSync(PROFILES_FILE)) {
            fs.writeFileSync(PROFILES_FILE, JSON.stringify([], null, 2));
        }
    }

    private readProfiles(): Profile[] {
        this.ensureDataDir();
        try {
            const data = fs.readFileSync(PROFILES_FILE, 'utf-8');
            return JSON.parse(data) as Profile[];
        } catch (error) {
            console.error('Failed to read profiles:', error);
            return [];
        }
    }

    async getProfiles(): Promise<Profile[]> {
        return this.readProfiles();
    }

    async getProfile(id: string): Promise<Profile | undefined> {
        const profiles = this.readProfiles();
        return profiles.find(p => p.id === id);
    }

    private writeProfiles(profiles: Profile[]) {
        const temporary = `${PROFILES_FILE}.${randomUUID()}.tmp`;
        fs.writeFileSync(temporary, JSON.stringify(profiles, null, 2), { flag: 'wx', mode: 0o660 });
        fs.renameSync(temporary, PROFILES_FILE);
    }

    async applyMemoryBatch(id: string, batchId: string, memories: string[]) {
        const profiles = this.readProfiles();
        const profile = profiles.find(candidate => candidate.id === id);
        if (!profile) return { applied: false };
        const batches = profile.memoryBatchIds ?? [];
        if (batches.includes(batchId)) return { applied: true };
        const existing = profile.memories ?? [];
        const next = [...new Set([...existing, ...memories])];
        profile.memories = next;
        profile.memoryBatchIds = [...batches, batchId];
        this.writeProfiles(profiles);
        return { applied: true, updated: next.length > existing.length ? next : undefined };
    }

    async saveProfile(profile: Profile): Promise<Profile> {
        const profiles = this.readProfiles();
        const index = profiles.findIndex(p => p.id === profile.id);

        if (index >= 0) {
            profile = { ...profile, memoryBatchIds: profiles[index].memoryBatchIds };
            profiles[index] = profile;
        } else {
            profiles.push(profile);
        }

        this.writeProfiles(profiles);
        return profile;
    }

    async linkWordPressAuthor(id: string, authorId: number): Promise<Profile | undefined> {
        const profiles = this.readProfiles();
        const profile = profiles.find(candidate => candidate.id === id);
        if (!profile || (profile.wordpressAuthorId && profile.wordpressAuthorId !== authorId)) return;
        profile.wordpressAuthorId = authorId;
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2));
        return profile;
    }

    async addMemories(id: string, memories: string[]): Promise<string[] | undefined> {
        const profiles = this.readProfiles();
        const profile = profiles.find(candidate => candidate.id === id);
        if (!profile) return;
        const existing = profile.memories ?? [];
        const combined = [...new Set([...existing, ...memories])];
        if (combined.length <= existing.length) return;
        profile.memories = combined;
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2));
        return combined;
    }

    async replaceMemories(id: string, snapshot: string[], condensed: string[]): Promise<boolean> {
        const profiles = this.readProfiles();
        const profile = profiles.find(candidate => candidate.id === id);
        if (!profile || profile.memories?.length !== snapshot.length || snapshot.some((entry, index) => profile.memories[index] !== entry)) return false;
        profile.memories = condensed;
        this.writeProfiles(profiles);
        return true;
    }

    async deleteProfile(id: string): Promise<void> {
        const profiles = this.readProfiles();
        const filtered = profiles.filter(p => p.id !== id);
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(filtered, null, 2));
    }
}

export const profilesService = new ProfilesService();
