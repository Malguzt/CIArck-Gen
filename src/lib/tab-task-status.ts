type TaskOutcome = 'finished' | 'failed' | 'cancelled';
type TabStatus = 'working' | Exclude<TaskOutcome, 'cancelled'>;

let activeTasks = 0;
let completed = false;
let failed = false;

function showTabStatus(status?: TabStatus) {
    for (const size of [16, 32]) {
        const id = `ciarck-task-icon-${size}`;
        const previous = document.getElementById(id);
        if (!status) {
            previous?.remove();
            continue;
        }

        const link = previous instanceof HTMLLinkElement ? previous : document.createElement('link');
        link.id = id;
        link.rel = 'icon';
        link.type = 'image/png';
        link.sizes.value = `${size}x${size}`;
        link.href = `/task-icons/${status}-${size}.png`;
        document.head.appendChild(link);
    }
}

export function startTabTask(): (outcome?: TaskOutcome) => void {
    if (activeTasks === 0) {
        completed = false;
        failed = false;
        showTabStatus('working');
    }
    activeTasks++;
    let settled = false;

    return (outcome = 'finished') => {
        if (settled) return;
        settled = true;
        activeTasks--;
        completed ||= outcome === 'finished';
        failed ||= outcome === 'failed';
        if (activeTasks === 0) {
            showTabStatus(failed ? 'failed' : completed ? 'finished' : undefined);
        }
    };
}
