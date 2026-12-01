'use client';

import { useEffect, useState } from 'react';
import type { WordPressAuthor } from '@/lib/types';

export default function WordPressAuthorField({ value, onChange }: {
    value?: number;
    onChange: (id?: number) => void;
}) {
    const [authors, setAuthors] = useState<WordPressAuthor[]>();
    const [error, setError] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/authors', { signal: controller.signal }).then(async response => {
            if (!response.ok) throw new Error();
            setAuthors((await response.json()).authors);
        }).catch(() => {
            if (!controller.signal.aborted) setError(true);
        });
        return () => controller.abort();
    }, []);

    const fieldStyle = 'block w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-white';

    return (
        <label className="block space-y-2 text-sm text-neutral-300">
            <span>Usuario de WordPress</span>
            {error ? (
                <input type="number" min={1} value={value ?? ''} className={fieldStyle}
                    onChange={event => onChange(event.target.value ? Number(event.target.value) : undefined)} />
            ) : (
                <select value={value ?? ''} disabled={!authors} className={fieldStyle}
                    onChange={event => onChange(event.target.value ? Number(event.target.value) : undefined)}>
                    <option value="">{authors ? 'Sin vincular' : 'Cargando autores…'}</option>
                    {value && !authors?.some(author => author.id === value) && <option value={value}>Usuario #{value}</option>}
                    {authors?.map(author => <option key={author.id} value={author.id}>{author.name.replace(/&amp;/g, '&')} (#{author.id})</option>)}
                </select>
            )}
            <span className="block text-xs text-neutral-400">
                {error ? 'La lista no está disponible. Puedes ingresar el ID si lo conoces.' :
                    'Vincula el usuario que debe figurar como autor de los artículos de este perfil.'}
            </span>
        </label>
    );
}
