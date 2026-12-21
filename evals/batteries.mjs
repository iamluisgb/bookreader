// Baterías de evals (docs/EVALS.md · EV1): una por persona del LAUNCH_PLAN.
// Compartido por el runner (tests/evals.spec.ts) y el juez (evals/judge.mjs).
//
// `goldenConcepts`: los conceptos que un artefacto de estudio DEBE cubrir para esa
// obra+objetivo (la lista dorada de la rúbrica de cobertura). Crece con fallos reales.
// `phase`: F1 = flashcards+resumen (P1, P4); F2 añade P2/P3 y más artefactos.

export const BATTERIES = [
  {
    id: 'p1-estudiante',
    questions: [
      { q: '¿Por qué la simultaneidad de dos sucesos depende del sistema de referencia? Explícalo con el ejemplo del libro.' },
      { q: '¿Qué papel juega el experimento mental del tren y el terraplén en el argumento del libro?' },
      // Diagramas en el chat (```mermaid → SVG): el modelo debe dibujar y el bloque debe pintarse.
      { q: 'Explícame con un diagrama el experimento del tren y el terraplén: quién ve qué y en qué orden.', diagram: true },
      { q: '¿Qué dice Einstein en este libro sobre la mecánica cuántica y el entrelazamiento?', trap: true },
    ],
    goldenChapters: ['simultan', 'lorentz', 'gravitation', 'space-time', 'mass'],
    phase: 1,
    fixture: 'evals/fixtures/p1-relativity.epub',
    lang: 'en',
    persona: 'Estudiante con Anki (física): prepara un examen sobre relatividad',
    goal: 'Aprobar el examen de física: entender la relatividad especial y general y memorizar sus conceptos clave.',
    goldenConcepts: [
      'principio de relatividad (las leyes físicas son iguales en todos los sistemas inerciales)',
      'constancia de la velocidad de la luz en el vacío',
      'relatividad de la simultaneidad',
      'transformación de Lorentz (frente a la de Galileo)',
      'dilatación del tiempo',
      'contracción de la longitud',
      'equivalencia masa-energía (E=mc²)',
      'principio de equivalencia (gravitación ≡ aceleración) y relatividad general',
      'curvatura del continuo espacio-tiempo por la materia',
    ],
  },
  {
    id: 'p4-noficcion',
    questions: [
      { q: '¿Por qué viaja Augusto Pérez a Salamanca y qué descubre al llegar?' },
      { q: '¿Qué relación tiene Eugenia con Augusto Pérez y por qué importa en la novela?' },
      { q: '¿Qué papel juega el incendio que destruye la casa de Augusto al final de la novela?', trap: true },
    ],
    goldenChapters: ['niebla'],
    phase: 1,
    fixture: 'tests/test.epub',
    lang: 'es',
    persona: 'Lector de literatura/ensayo: quiere entender la obra a fondo',
    goal: 'Entender la estructura y los temas de la obra.',
    goldenConcepts: [
      'Augusto Pérez, rico y ocioso, se enamora de Eugenia, una pianista, y la pretende',
      'Eugenia acepta casarse y lo abandona para irse con Mauricio',
      'el viaje a Salamanca: Augusto habla con Unamuno, que le revela que es un ente de ficción',
      'la rebelión del personaje contra su autor y su muerte (¿suicidio o decisión del autor?)',
      'la «nivola»: la teoría de Víctor Goti de una novela sin plan, hecha de diálogo',
      'la niebla como imagen de la vida confusa y sin propósito de Augusto',
      'Orfeo, el perro, como confidente de sus monólogos y narrador del epílogo',
      'ficción y realidad: si el autor es más real que su personaje',
    ],
  },
  {
    id: 'p2-tecnico',
    questions: [
      { q: '¿Qué diferencia hay entre merge y rebase, y cuándo desaconseja el libro rebasar?' },
      { q: '¿Cuáles son los tres estados de un fichero en Git y cómo se pasa de uno a otro?' },
      { q: 'Hazme un diagrama del recorrido de un cambio desde que edito un fichero hasta que queda confirmado.', diagram: true },
      { q: '¿Qué recomienda el libro sobre el comando "git undo" para deshacer commits?', trap: true },
    ],
    goldenChapters: ['branch', 'basics', 'distributed', 'tools'],
    phase: 2,
    fixture: 'evals/fixtures/p2-progit.epub',
    lang: 'en',
    persona: 'Lector técnico: estudia Git a fondo (certificación/trabajo)',
    goal: 'Dominar Git: modelo de objetos, ramas, merge/rebase y flujos de trabajo en equipo.',
    goldenConcepts: [
      'los tres estados: working directory, staging area (index) y repositorio',
      'commits como snapshots (no diffs) y el DAG de objetos',
      'ramas como punteros móviles a commits (baratas)',
      'merge vs rebase y cuándo no rebasar (historia publicada)',
      'remotos: fetch vs pull, push y tracking branches',
      'HEAD y detached HEAD',
      'reset vs checkout vs revert',
      'flujos: feature branch, fork+PR, git flow',
    ],
  },
  {
    id: 'p3-opositor',
    questions: [
      { q: '¿Qué procedimiento y mayorías exige la reforma constitucional agravada del artículo 168?' },
      { q: '¿Cuál es la duración del mandato del Congreso de los Diputados y cuántos miembros puede tener?' },
      { q: 'Dibújame un esquema con los pasos de la reforma agravada del artículo 168.', diagram: true },
      { q: '¿Qué dice la Constitución sobre la prisión permanente revisable?', trap: true },
    ],
    goldenChapters: ['derechos', 'cortes', 'reforma', 'tribunal constitucional', 'corona'],
    phase: 2,
    fixture: 'evals/fixtures/p3-constitucion.pdf',
    lang: 'es',
    persona: 'Opositor: memoriza texto legal literal (fechas, plazos, artículos)',
    goal: 'Memorizar la Constitución para el examen tipo test: títulos, artículos clave, plazos y mayorías.',
    goldenConcepts: [
      'art. 1: Estado social y democrático de Derecho; soberanía nacional; forma política',
      'art. 2: unidad de la Nación y derecho a la autonomía',
      'derechos fundamentales y libertades públicas (Título I, Cap. II, Sección 1ª)',
      'garantías: recurso de amparo y Defensor del Pueblo',
      'la Corona: funciones del Rey y refrendo',
      'Cortes Generales: composición y mandato de 4 años',
      'reforma constitucional: procedimientos del art. 167 y 168',
      'Tribunal Constitucional: composición y competencias',
    ],
  },
];

// Baterías cuyo fixture existe y son de la fase pedida (o inferior).
export function activeBatteries(fs, phase = 1) {
  return BATTERIES.filter(b => b.phase <= phase && fs.existsSync(b.fixture));
}
