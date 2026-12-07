// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { RewriteOrder } from './published-types';

const folder = path.join(process.cwd(), 'data');
const file = path.join(folder, 'published-rewrites.jsonl');

export function readRewriteOrders(): Map<string, RewriteOrder> {
    let contents: string;
    try {
        contents = readFileSync(file, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
        throw error;
    }
    const orders = new Map<string, RewriteOrder>();
    for (const line of contents.split('\n')) {
        if (!line.trim()) continue;
        const saved: RewriteOrder[] = JSON.parse(line);
        for (const order of saved) orders.set(order.id, order);
    }
    return orders;
}

export function saveRewriteOrders(orders: RewriteOrder[]) {
    mkdirSync(folder, { recursive: true });
    appendFileSync(file, JSON.stringify(orders) + '\n', { mode: 0o660 });
}
