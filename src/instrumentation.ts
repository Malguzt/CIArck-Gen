export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { startPublishedEvaluationWorker } = await import('./lib/published-evaluation-queue');
        startPublishedEvaluationWorker();
    }
}
