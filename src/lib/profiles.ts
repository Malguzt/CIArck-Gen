// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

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

    async saveProfile(profile: Profile): Promise<Profile> {
        const profiles = this.readProfiles();
        const index = profiles.findIndex(p => p.id === profile.id);

        if (index >= 0) {
            profiles[index] = profile;
        } else {
            profiles.push(profile);
        }

        fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2));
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
        if (!profile || JSON.stringify(profile.memories) !== JSON.stringify(snapshot)) return false;
        profile.memories = condensed;
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2));
        return true;
    }

    async deleteProfile(id: string): Promise<void> {
        const profiles = this.readProfiles();
        const filtered = profiles.filter(p => p.id !== id);
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(filtered, null, 2));
    }
}

export const profilesService = new ProfilesService();
