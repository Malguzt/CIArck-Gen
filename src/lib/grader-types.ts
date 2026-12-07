export const rubricCriteria = {
    topics: { relevance: 'Relevancia para la audiencia', novelty: 'Novedad frente a títulos publicados', promise: 'Claridad y promesa verificable' },
    article: { brief: 'Cumplimiento del brief', clarity: 'Claridad y estructura', usefulness: 'Utilidad y voz editorial', evidence: 'Afirmaciones que requieren verificación' },
    publishedGroup: { promise: 'Claridad de la promesa', value: 'Valor editorial', evidence: 'Solidez de la evidencia', coherence: 'Coherencia entre idiomas' },
    translation: { fidelity: 'Fidelidad al original', completeness: 'Integridad de cifras, nombres y contenido', fluency: 'Fluidez en el idioma de destino' },
    image: { brief: 'Fidelidad visual al encargo', composition: 'Composición y legibilidad como portada', text: 'Exactitud del texto visible e idioma', artifacts: 'Artefactos y coherencia visual' },
};

export type GraderKind = keyof typeof rubricCriteria;
export const isGraderKind = (kind: unknown): kind is GraderKind =>
    typeof kind === 'string' && Object.hasOwn(rubricCriteria, kind);

export interface GradeCriterion {
    key: string;
    score: number;
    evidence: string;
    adjustment: string;
}

export interface ArtifactGrade {
    id: string;
    kind: GraderKind;
    reference?: string;
    score: number;
    criteria: GradeCriterion[];
    checks: string[];
    transcription?: string;
    critical: string[];
    model?: string;
    rubricVersion: number;
    workflowId?: string;
    postId?: number;
    revisionId?: string;
    versionHash?: string;
    decision?: 'accepted' | 'needs_work';
    at: string;
}

export interface GradeInput {
    kind: GraderKind;
    artifact: string;
    brief?: string;
    source?: string;
    comparison?: boolean;
    singlePublishedVersion?: boolean;
    reference?: string;
    imageUrl?: string;
    dimensions?: { width: number; height: number };
    workflowId?: string;
    postId?: number;
    revisionId?: string;
    versionHash?: string;
}

export interface Rubric {
    version: number;
    weights: Record<string, number>;
    actor?: string;
    reason?: string;
}
