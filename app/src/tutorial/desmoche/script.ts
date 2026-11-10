import { applyArrange, C1, C2, C1_NAME, C2_NAME, hasMeld, Sim } from './sim';

/** Un paso del tutorial. `info`: el jugador lee y toca Siguiente. `do`: tiene que tocar de verdad el botón señalado. */
export interface TutStep {
  id: string;
  kind: 'info' | 'do';
  title: string;
  body: string[];
  anchors: string[];                       // piezas de la pantalla real que se resaltan
  hint?: string;                           // do: qué hacer exactamente
  wrong?: string;                          // do: qué decir si hace otra cosa
  enter?: (s: Sim) => void;                // al entrar: prepara la mesa / juega la CPU
  match?: (m: any, s: Sim) => boolean;     // do: ¿es la acción esperada?
  apply?: (m: any, s: Sim) => void;        // do: aplica el resultado
  auto?: (s: Sim) => any;                  // do: lo que hace el botón "Hazlo por mí"
}

const SEVENS = ['7S', '7H', '7C'];
const RUN = ['4D', '5D', '6D'];
const FINAL = ['JH', 'QH', 'KH'];

export const STEPS: TutStep[] = [
  // ------------------------------------------------------------------ recorrido de la pantalla
  {
    id: 'bienvenida', kind: 'info', anchors: [],
    title: 'Una partida de verdad, armada para ti',
    body: [
      `Esta mesa es real: juegas contra ${C1_NAME} y ${C2_NAME}, dos CPU. Solo que las cartas están preparadas para que veas cada botón en acción.`,
      'Vamos pieza por pieza. En algunos pasos te toca tocar a ti; en otros solo leer. Puedes salir cuando quieras.',
    ],
  },
  {
    id: 'rivales', kind: 'info', anchors: [`seat:${C1}`, `seat:${C2}`],
    title: 'Tus rivales',
    body: [
      'Cada rival muestra su nombre, las cartas que le quedan en la mano (boca abajo) y los juegos que ya bajó.',
      `${C1_NAME} ya bajó un trío de dieces. Gana quien primero tenga 10 cartas bajadas.`,
    ],
  },
  {
    id: 'mazo', kind: 'info', anchors: ['stock'],
    title: 'El mazo',
    body: ['Aquí están las cartas que quedan por robar. El número te dice cuántas son.', 'En tu turno lo tocas para sacar una carta.'],
    hint: 'Ojo: si alguien acaba de botar una carta, el mazo se bloquea un momento. Lo verás más adelante.',
  },
  {
    id: 'descarte', kind: 'info', anchors: ['discard'],
    title: 'El descarte',
    body: ['Es la última carta que botaron. Si te sirve, puedes agarrarla en lugar de robar del mazo.', 'Si la agarras, tienes que bajar un juego con ella.'],
  },
  {
    id: 'mano', kind: 'info', anchors: ['hand'],
    title: 'Tu mano',
    body: ['Tus cartas, en abanico como si las sostuvieras. Toca una para elegirla: sube un poco.', 'Con cartas elegidas puedes bajar un juego, pegarlas a uno que ya tienes, o botarlas.'],
    hint: 'Prueba tocar una carta ahora; vuelve a tocarla para soltarla.',
  },
  {
    id: 'ordenar', kind: 'info', anchors: ['sort'],
    title: 'Ordenar tu mano',
    body: ['Este botón abre una barra con cinco opciones: por palo, por valor, mover a los lados y juntar las elegidas.', 'Ordenar no gasta turno, es solo para ti.'],
    hint: 'Pruébalo: toca el botón y juega con las opciones.',
  },
  {
    id: 'chat', kind: 'info', anchors: ['chat'],
    title: 'El chat de la mesa',
    body: ['Mensajes rápidos de un toque (Suavee, Breve chatel, Movetee) o uno escrito de hasta 80 letras.', 'Todos en la mesa lo ven como una burbuja sobre tu nombre.'],
  },
  {
    id: 'esquina', kind: 'info', anchors: ['pass', 'abandon'],
    title: 'Pasar y Abandonar',
    body: [
      'Pasar: te retiras de esta mano. Tu mano queda congelada; ni ganas ni pierdes por pasar. Solo se puede antes de robar.',
      'Abandonar: sales de la mesa y no vuelves a esta mano. Tus juegos se quedan donde están. Los dos piden confirmación.',
    ],
  },
  {
    id: 'pista', kind: 'info', anchors: ['hint', 'me'],
    title: 'La pista y tu nombre',
    body: ['La línea de pista te dice siempre qué toca hacer. Tu nombre se ilumina cuando es tu turno.', 'Es tu turno ahora: toca robar.'],
  },

  // ------------------------------------------------------------------ jugar el turno
  {
    id: 'robar', kind: 'do', anchors: ['stock'],
    title: 'Roba del mazo',
    body: ['Toca el mazo para sacar una carta. Después decides si te sirve.'],
    hint: 'Toca el mazo.',
    wrong: 'Ahora toca el mazo para robar.',
    match: m => m.t === 'draw' && m.source === 'stock',
    apply: (_m, s) => { s.pending = s.stockTop; s.hand = [...s.hand, s.stockTop]; s.stock -= 1; s.phase = 'decide'; },
    auto: () => ({ t: 'draw', source: 'stock' }),
  },
  {
    id: 'sirve', kind: 'do', anchors: ['keep', 'pending'],
    title: '¿Te sirve la carta?',
    body: [
      'Sacaste el 6♦. Con tus 4♦ y 5♦ hace una escalera: 4-5-6 del mismo palo.',
      'Me sirve: te la quedas y la tienes que bajar en un juego. No me sirve: la regresas al descarte y pierdes el robo.',
    ],
    hint: 'Toca «Me sirve».',
    wrong: 'Esta carta sí te sirve (4♦ 5♦ 6♦). Toca «Me sirve».',
    match: m => m.t === 'keep',
    apply: (_m, s) => { s.phase = 'meld'; },
    auto: () => ({ t: 'keep' }),
  },
  {
    id: 'bajar-escalera', kind: 'do', anchors: ['hand', 'bajar'],
    title: 'Baja tu primer juego',
    body: [
      'Elige 4♦, 5♦ y 6♦ en tu mano (el 6♦ viene marcado como LEVANTADA). El botón «Bajar juego» se enciende cuando forman un juego válido.',
      'Una escalera son 3 o más cartas del mismo palo, seguidas. Las ordena el juego por ti.',
    ],
    hint: 'Elige 4♦ 5♦ 6♦ y toca «Bajar juego».',
    wrong: 'Ahora baja la escalera con 4♦ 5♦ 6♦ (la carta que levantaste).',
    match: (m) => m.t === 'arrange' && hasMeld(m.melds, RUN),
    apply: (m, s) => applyArrange(s, m.melds),
    auto: s => ({ t: 'arrange', melds: [...s.melds, RUN] }),
  },
  {
    id: 'mis-juegos', kind: 'info', anchors: ['mymelds'],
    title: 'Tus juegos',
    body: ['Aquí quedan los juegos que bajas. El contador es cuántas cartas llevas abajo: la meta es 10.', 'Las cartas de tu mano que no bajas siguen contigo.'],
  },
  {
    id: 'bajar-trio', kind: 'do', anchors: ['hand', 'bajar'],
    title: 'Baja un juego de tu mano, cuando quieras',
    body: [
      'En tu turno puedes bajar juegos que ya tengas en la mano, sin gastar nada. Mira: 7♠ 7♥ 7♣ es un trío.',
      'En los tríos y cuartetos los colores van intercalados: negro, rojo, negro. El juego te los acomoda solo.',
    ],
    hint: 'Elige 7♠ 7♥ 7♣ y toca «Bajar juego».',
    wrong: 'Ahora baja el trío de sietes: 7♠ 7♥ 7♣.',
    match: m => m.t === 'arrange' && hasMeld(m.melds, SEVENS),
    apply: (m, s) => applyArrange(s, m.melds),
    auto: s => ({ t: 'arrange', melds: [...s.melds, SEVENS] }),
  },
  {
    id: 'pegar', kind: 'do', anchors: ['hand', 'pegar', 'placing'],
    title: 'Pega una carta a un juego tuyo',
    body: [
      'Te quedó el 7♦: cabe en tu trío de sietes. Elige el 7♦ y verás «PEGAR A» con un botón por cada juego tuyo: toca «juego 2» (el de los sietes).',
      'En los tríos te pregunta si la quieres al inicio o al final, porque los colores tienen que seguir intercalados.',
    ],
    hint: 'Elige 7♦, toca «juego 2» y luego «inicio» o «final».',
    wrong: 'Ahora pega el 7♦ al trío de sietes («juego 2»).',
    match: m => m.t === 'arrange' && hasMeld(m.melds, ['7S', '7H', '7C', '7D']),
    apply: (m, s) => applyArrange(s, m.melds),
    auto: s => ({ t: 'arrange', melds: [s.melds[0], ['7D', '7S', '7H', '7C']] }),
  },
  {
    id: 'botar', kind: 'do', anchors: ['hand', 'botar'],
    title: 'Para terminar el turno, bota una carta',
    body: ['Siempre se termina el turno botando una carta al descarte. Elige la que menos te sirva: el 9♠.'],
    hint: 'Elige el 9♠ y toca «Botar».',
    wrong: 'Elige una carta (por ejemplo el 9♠) y toca «Botar».',
    match: m => m.t === 'discard',
    apply: (m, s) => {
      s.hand = s.hand.filter(c => c !== m.card);
      s.discard = [...s.discard, m.card];
      s.turn = C1; s.phase = 'draw'; s.windowOpen = true; s.lastDiscarder = 'me'; s.blocked = ['me']; s.declined = [];
    },
    auto: () => ({ t: 'discard', card: '9S' }),
  },

  // ------------------------------------------------------------------ la ventana del descarte
  {
    id: 'ventana-1', kind: 'info', anchors: ['discard', 'declined'],
    title: 'La ventana del descarte',
    body: [
      'Cada carta que cae abre una ventana: nadie puede robar del mazo todavía. Cada jugador revisa si le sirve.',
      `Los íconos con ✕ son los que ya dijeron «No me sirve». ${C1_NAME} ya dijo que no; falta ${C2_NAME}.`,
    ],
    enter: s => { s.declined = [C1]; },
  },
  {
    id: 'ventana-2', kind: 'info', anchors: ['declined', 'stock'],
    title: 'Todos dijeron que no: el mazo se libera',
    body: ['Cuando todos los que podían agarrar la carta dicen que no, la ventana se cierra y se libera el mazo.', 'No hay reloj: la mesa espera las respuestas.'],
    enter: s => { s.declined = [C1, C2]; },
  },
  {
    id: 'cpu-1', kind: 'info', anchors: ['discard', 'claim'],
    title: `${C1_NAME} juega y bota`,
    body: [
      `${C1_NAME} robó del mazo y botó el 5♣. La ventana se abre otra vez, ahora para ti.`,
      `Fíjate en los botones «Me sirve» y «No me sirve» en el centro de la mesa. ${C2_NAME} ya dijo que no.`,
    ],
    enter: s => {
      s.windowOpen = false; s.declined = []; s.stock -= 1;
      s.discard = [...s.discard, '5C'];
      s.turn = C2; s.phase = 'draw'; s.windowOpen = true; s.lastDiscarder = C1; s.blocked = [C1]; s.declined = [C2];
    },
  },
  {
    id: 'no-me-sirve', kind: 'do', anchors: ['claim'],
    title: '«No me sirve»',
    body: ['El 5♣ no te sirve para nada. Toca «No me sirve»: avisas a la mesa y, cuando todos lo hayan dicho, el mazo se libera.'],
    hint: 'Toca «No me sirve».',
    wrong: 'Esa carta no te sirve: toca «No me sirve».',
    match: m => m.t === 'decline',
    apply: (_m, s) => { s.declined = [...s.declined, 'me']; },
    auto: () => ({ t: 'decline' }),
  },
  {
    id: 'cpu-2', kind: 'info', anchors: ['discard', 'claim'],
    title: `${C2_NAME} bota el J♥… ¡y a ti te sirve!`,
    body: [
      'Con Q♥ y K♥ en tu mano, el J♥ completa una escalera: J-Q-K de corazones.',
      '«Me sirve» agarra la carta aunque no sea tu turno: el turno salta a ti.',
    ],
    enter: s => {
      s.windowOpen = false; s.declined = []; s.stock -= 1;
      s.discard = [...s.discard, 'JH'];
      s.turn = 'me'; s.phase = 'draw'; s.windowOpen = true; s.lastDiscarder = C2; s.blocked = [C2]; s.declined = [C1];
    },
  },
  {
    id: 'me-sirve', kind: 'do', anchors: ['claim', 'discard'],
    title: '«Me sirve»: agarra el descarte',
    body: ['Toca «Me sirve». El primero que lo toca se lleva la carta. Quien la botó no puede agarrarla de vuelta.'],
    hint: 'Toca «Me sirve».',
    wrong: 'Esta carta sí te sirve (J♥ Q♥ K♥). Toca «Me sirve».',
    match: m => m.t === 'draw' && m.source === 'discard',
    apply: (_m, s) => {
      const top = s.discard[s.discard.length - 1];
      s.discard = s.discard.slice(0, -1); s.hand = [...s.hand, top]; s.pending = top;
      s.windowOpen = false; s.declined = []; s.blocked = []; s.turn = 'me'; s.phase = 'meld';
    },
    auto: () => ({ t: 'draw', source: 'discard' }),
  },
  {
    id: 'ganar', kind: 'do', anchors: ['hand', 'bajar'],
    title: 'Baja y completa tus 10',
    body: ['Elige J♥, Q♥ y K♥ y toca «Bajar juego». Con eso llegas a 10 cartas bajadas: ¡la mano es tuya!'],
    hint: 'Elige J♥ Q♥ K♥ y toca «Bajar juego».',
    wrong: 'Baja la escalera J♥ Q♥ K♥ con la carta que agarraste.',
    match: m => m.t === 'arrange' && hasMeld(m.melds, FINAL),
    apply: (m, s) => applyArrange(s, m.melds),
    auto: s => ({ t: 'arrange', melds: [...s.melds, FINAL] }),
  },
  {
    id: 'victoria', kind: 'info', anchors: ['mymelds'],
    title: '¡10 cartas abajo!',
    body: [
      'En una partida real aquí saldría el cartel de ganador y se sumarían los puntos de la mano a tu ranking.',
      'Si nadie gana porque se acaba el mazo, la mesa vota si la próxima mano «va doble» (vale ×2, ×4…).',
    ],
  },
  {
    id: 'extra', kind: 'info', anchors: [],
    title: 'Lo que no usamos hoy',
    body: [
      'Desmochar: puedes reacomodar los juegos que ya bajaste (más cartas de tu mano) si todos quedan válidos. El botón cambia a «Desmochar / armar» cuando eliges cartas de tu mesa.',
      'Pegar a juegos de otros: toca un juego de un rival con cartas elegidas.',
      'Mano de un solo color: si tras el cambio tus cartas son todas rojas o todas negras, eliges «Ganar» o «Jugarla».',
    ],
  },
];

export { C1, C2 };
