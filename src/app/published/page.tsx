import PublishedPanel from './published-panel';

export default function PublishedPage() {
    return (
        <div className="space-y-6 text-neutral-200">
            <header className="space-y-2">
                <h2 className="text-3xl font-bold text-white">Artículos publicados</h2>
                <p className="text-neutral-300">Evalúa los artículos y sus versiones por idioma. Prepara encargos con feedback de la editora.</p>
            </header>
            <PublishedPanel />
        </div>
    );
}
