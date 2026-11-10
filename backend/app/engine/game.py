"""Estado y reglas de una mano de Desmoche (servidor autoritativo).

Turno: robar (mazo o descarte) -> jugar (bajar / extender / desmochar) -> botar.
Cada carta que cae al descarte abre una ventana (sin reloj) en la que nadie roba del mazo y cualquiera
puede agarrar esa carta fuera de turno (el primero que la toque se la lleva; el turno salta a él).
La ventana se cierra cuando todos dicen "No me sirve" (entonces se libera el mazo).
Se gana al tener `win_cards` cartas (por defecto 10) bajadas en tus propios juegos.
Con 9 cartas iniciales + 1 robada hay 10 en juego, así que se gana bajando todo.

Desmoche: reacomodar tus juegos ya bajados (más cartas de tu mano) en un nuevo
arreglo; es legal solo si TODOS los juegos resultantes son válidos y ninguna
carta bajada vuelve a la mano (salvo `allow_take_back`).
"""
from __future__ import annotations

import random
from collections import Counter
from dataclasses import dataclass, field

from .cards import Card, is_set, is_valid_meld, new_deck, tidy


class RuleError(Exception):
    """Jugada ilegal; el mensaje se muestra al jugador."""


@dataclass
class Rules:
    hand_size: int = 9
    win_cards: int = 10
    min_meld: int = 3
    max_run: int = 10
    ace: str = "both"  # low | high | both
    extend_others: bool = True  # pegar cartas a juegos ajenos
    allow_take_back: bool = False  # devolver cartas bajadas a la mano
    reshuffle_discard: bool = False  # False: al agotarse el mazo la mano termina sin ganador (y se pregunta si va doble)
    dar_cambio: bool = True  # antes de jugar, cada uno da una carta al de su izquierda
    first_draws_twice: bool = True  # quien abre la mano roba dos cartas en su primer turno
    shuffle_ceremony: bool = True  # votación de quién baraja + barajada antes de repartir (la aplica la sala)
    must_meld_draw: bool = True  # la carta que levantas (mazo o descarte) debe entrar en un juego que bajas, o se regresa
    window_secs: float = 5.0  # >0: tras cada carta al descarte hay ventana para agarrarla (sin reloj: dura hasta que todos digan que no); 0 = sin ventana
    color_win: bool = True  # mano de un solo color tras el cambio: se puede "Ganar" directo o "Jugarla"

    def to_dict(self) -> dict:
        return self.__dict__.copy()


@dataclass
class Player:
    id: str
    hand: list[Card] = field(default_factory=list)
    melds: list[list[Card]] = field(default_factory=list)
    passed: bool = False  # se retiró de la mano: no roba ni juega, no gana ni pierde por pasar
    left: bool = False  # abandonó la mesa en plena partida (sus juegos se quedan, pasa a ser como si hubiera pasado)

    def table_count(self) -> int:
        return sum(len(m) for m in self.melds)


@dataclass
class Game:
    players: list[Player]
    rules: Rules = field(default_factory=Rules)
    stock: list[Card] = field(default_factory=list)
    discard: list[Card] = field(default_factory=list)
    turn: int = 0
    phase: str = "draw"  # swap | color | draw | decide | meld | play | over
    winner: str | None = None
    rng: random.Random = field(default_factory=random.Random)
    # Dar Cambio: carta que cada jugador dio (giver -> carta) y las ya recibidas
    given: dict[str, Card] = field(default_factory=dict)
    received: dict[str, Card] = field(default_factory=dict)
    first: int = 0  # índice de quien abre la mano (a contra reloj del que baraja)
    cycles_left: int = 1  # ciclos de robo que le quedan a quien tiene el turno (2 al abrir la mano)
    drawn: int = 0  # cartas ya robadas en este ciclo
    window_open: bool = False  # hay una carta recién caída al descarte que todos pueden agarrar (y nadie roba del mazo)
    window_epoch: int = 0  # cambia cada vez que la ventana se abre o se cierra (el hub lo usa para sus temporizadores)
    last_discarder: str | None = None  # quien soltó la carta que está arriba del descarte
    claim_blocked: set[str] = field(default_factory=set)  # quienes ya soltaron/rechazaron esa carta: no pueden agarrarla
    window_declined: set[str] = field(default_factory=set)  # quienes dijeron "No me sirve" durante la ventana actual
    pending_from_discard: bool = False  # la carta levantada vino del descarte (si se regresa, es LA MISMA carta)
    owed: str | None = None  # quien abrió la mano y aún debe su segundo saque (si a nadie le sirvió el primero)
    color_pending: set[str] = field(default_factory=set)  # jugadores con mano de un solo color que deben elegir Ganar/Jugarla
    pending: Card | None = None  # carta levantada que todavía debe bajarse en un juego (o regresarse)
    stake: int = 1  # valor de esta mano (1, o 2/4/… si "va doble" tras manos sin ganador por mazo agotado)
    end_reason: str | None = None  # win | color | stock_out | all_passed
    reshuffles: int = 0  # veces que se rebarajó el descarte
    progress_at: int = 0  # valor de `reshuffles` la última vez que alguien bajó un juego

    # ---------- creación ----------
    @staticmethod
    def new(player_ids: list[str], rules: Rules | None = None, seed: int | None = None, first: int = 0, stake: int = 1) -> "Game":
        if not 2 <= len(player_ids) <= 4:
            raise RuleError("Desmoche se juega de 2 a 4 jugadores")
        rules = rules or Rules()
        rng = random.Random(seed)
        deck = new_deck(rng)
        players = [Player(pid) for pid in player_ids]
        for p in players:
            p.hand = [deck.pop() for _ in range(rules.hand_size)]
        discard: list[Card] = []  # la mesa arranca sin descarte: el primero lo saca quien abre la mano
        g = Game(players=players, rules=rules, stock=deck, discard=discard, rng=rng, first=first % len(players),
                 phase="swap" if rules.dar_cambio else "draw", stake=stake)
        if not rules.dar_cambio:
            g._start_play()
        return g

    @staticmethod
    def _one_color(hand: list[Card]) -> bool:
        """¿Toda la mano es del mismo color (rojas ♥♦ o negras ♠♣)?"""
        return bool(hand) and (all(c.suit in "HD" for c in hand) or all(c.suit in "SC" for c in hand))

    def _start_play(self) -> None:
        """Tras repartir (y dar cambio): primero se ofrece Ganar/Jugarla a quien tenga la mano de un solo color."""
        if self.rules.color_win:
            eligible = {p.id for p in self.players if self._one_color(p.hand)}
            if eligible:
                self.phase, self.color_pending = "color", eligible
                return
        self._open_hand()

    def color_win(self, pid: str) -> None:
        """Ganar: mano de un solo color = gane directo. El primero que lo pide se lleva la mano."""
        if self.phase != "color" or pid not in self.color_pending:
            raise RuleError("no tienes una mano de un solo color que declarar")
        self.phase, self.winner, self.end_reason = "over", pid, "color"
        self.color_pending, self.window_open = set(), False

    def color_play(self, pid: str) -> None:
        """Jugarla: renuncias al gane directo y se juega la mano normal."""
        if self.phase != "color" or pid not in self.color_pending:
            raise RuleError("no tienes una mano de un solo color que declarar")
        self.color_pending.discard(pid)
        if not self.color_pending:
            self._open_hand()

    def _open_hand(self) -> None:
        """Arranca el juego: abre el jugador a contra reloj del que barajó, con dos ciclos de robo."""
        self.phase, self.turn, self.drawn = "draw", self.first, 0
        self.cycles_left = 2 if self.rules.first_draws_twice else 1
        if self.players[self.turn].passed:  # quien debía abrir abandonó durante el cambio
            self._advance()

    @property
    def draws_left(self) -> int:
        return self.cycles_left

    # ---------- helpers ----------
    @property
    def current(self) -> Player:
        return self.players[self.turn]

    def _player(self, pid: str) -> Player:
        for p in self.players:
            if p.id == pid:
                return p
        raise RuleError("jugador desconocido")

    def _check_turn(self, pid: str, *phases: str) -> Player:
        if self.phase == "over":
            raise RuleError("la mano terminó")
        if self.phase == "swap":
            raise RuleError("primero hay que dar cambio")
        if self.phase == "color":
            raise RuleError("primero se decide la mano de un solo color")
        if self._player(pid).passed:
            raise RuleError("ya pasaste: esperas a ver cómo termina la mano")
        if self.current.id != pid:
            raise RuleError("no es tu turno")
        if self.phase not in phases:
            if self.phase in ("decide", "meld"):
                raise RuleError("primero resuelve la carta que levantaste: bájala en un juego o regrésala")
            raise RuleError("primero roba" if "draw" not in phases else "ya robaste")
        return self.current

    def _valid(self, group: list[Card]) -> bool:
        r = self.rules
        return is_valid_meld(group, r.min_meld, r.max_run, r.ace)

    def _check_meld(self, group: list[Card]) -> None:
        if self._valid(group):
            return
        txt = " ".join(c.id for c in group)
        if is_set(group, self.rules.min_meld, ordered=False):
            raise RuleError(f"los colores deben ir intercalados (rojo-negro-rojo…): {txt}")
        raise RuleError(f"juego inválido: {txt}")

    def _refill_stock(self) -> None:
        if self.stock or not self.rules.reshuffle_discard or len(self.discard) <= 1:
            return
        top = self.discard.pop()
        self.reshuffles += 1
        self.stock = self.discard
        self.rng.shuffle(self.stock)
        self.discard = [top]

    # ---------- acciones ----------
    def draw_stock(self, pid: str) -> Card:
        p = self._check_turn(pid, "draw")
        if self.window_open:
            raise RuleError("espera: todavía pueden tomar la carta del descarte")
        self._refill_stock()
        if not self.stock:
            raise RuleError("el mazo está vacío")
        card = self.stock.pop()
        p.hand.append(card)
        self._after_draw(card, "stock")
        return card

    def draw_discard(self, pid: str) -> Card:
        """Tomar la carta del descarte. Con la ventana abierta cualquiera puede agarrarla fuera de turno
        (el primero gana y el turno salta a él); fuera de la ventana solo quien tiene el turno."""
        if self.window_open and self.phase == "draw":
            p = self._player(pid)
            if p.passed:
                raise RuleError("ya pasaste: esperas a ver cómo termina la mano")
            if pid in self.claim_blocked:
                raise RuleError("tú soltaste esa carta (o la rechazaste): no la puedes agarrar de vuelta")
            if not self.discard:
                raise RuleError("no hay descarte")
            self.close_window()
            self.turn = next(i for i, x in enumerate(self.players) if x.id == pid)  # el turno salta a quien la agarra
            self.cycles_left, self.drawn = 1, 0
        else:
            p = self._check_turn(pid, "draw")
            if not self.discard:
                raise RuleError("no hay descarte")
            if pid in self.claim_blocked:
                raise RuleError("esa carta la soltaste o la rechazaste: roba del mazo")
        card = self.discard.pop()
        p.hand.append(card)
        self._after_draw(card, "discard")
        return card

    def close_window(self) -> None:
        if self.window_open:
            self.window_open = False
            self.window_epoch += 1
        self.window_declined = set()

    def decline_window(self, pid: str) -> None:
        """"No me sirve" durante la ventana: avisa que no vas a agarrar la carta. Cuando todos los que podían
        agarrarla lo dicen, el hub cierra la ventana antes de tiempo y se desbloquea el mazo."""
        p = self._player(pid)
        if not self.window_open or p.passed or pid in self.claim_blocked:
            return  # la ventana ya cerró o no te toca decidir: no hay nada que rechazar
        self.window_declined.add(pid)

    def window_claimers(self) -> list[str]:
        """Quienes todavía pueden agarrar la carta que acaba de caer al descarte."""
        return [x.id for x in self.players if not x.passed and x.id not in self.claim_blocked]

    def _put_on_discard(self, card: Card, by: str, same_card: bool = False) -> None:
        """Una carta cae al descarte: se abre la ventana en la que todos revisan sus juegos y pueden agarrarla.
        Si es la misma carta que alguien agarró y regresó, los que ya la rechazaron siguen sin poder agarrarla."""
        self.discard.append(card)
        self.last_discarder = by
        self.claim_blocked = ({by} | self.claim_blocked) if same_card else {by}
        self.window_declined = set()
        if self.rules.window_secs > 0 and self.window_claimers():  # sin nadie que pueda agarrarla no hay nada que esperar
            self.window_open = True
            self.window_epoch += 1

    def _end_cycle(self) -> None:
        """Terminó un ciclo de robo (la carta cayó al descarte): sigue el mismo jugador si le quedan ciclos, si no, el siguiente."""
        self.cycles_left -= 1
        if self.cycles_left > 0:
            self.owed = self.current.id  # le toca el segundo saque... salvo que a otro le sirva la carta que cayó
            self.phase, self.drawn, self.pending = "draw", 0, None
            if not self.stock and not self.rules.reshuffle_discard:
                self.phase, self.winner, self.end_reason = "over", None, "stock_out"
                self.window_open = False
            return
        self._advance()

    @property
    def stalled(self) -> int:
        """Rebarajadas seguidas sin que nadie baje un juego (la mesa está estancada)."""
        return self.reshuffles - self.progress_at

    def _after_draw(self, card: Card, source: str) -> None:
        self.drawn += 1
        self.pending_from_discard = source == "discard"
        if self.owed == self.current.id:  # quien abrió empieza su segundo saque: ya no se le debe
            self.owed = None
        if not self.rules.must_meld_draw:
            self.phase = "play"
            return
        # la carta levantada hay que usarla: del mazo se decide si sirve; del descarte ya se está comprometido
        self.pending = card
        self.phase = "decide" if source == "stock" else "meld"

    def keep_card(self, pid: str) -> None:
        """Me sirve: ahora hay que bajar un juego que incluya esa carta (o regresarla)."""
        self._check_turn(pid, "decide")
        self.phase = "meld"

    def return_card(self, pid: str) -> None:
        """No me sirve / regresar: la carta levantada va al descarte y termina el turno."""
        p = self._check_turn(pid, "decide", "meld")
        assert self.pending is not None
        card, self.pending = self.pending, None
        from_discard = self.pending_from_discard
        p.hand.remove(card)
        self._put_on_discard(card, pid, same_card=from_discard)
        self.pending_from_discard = False
        owed_idx = next((i for i, x in enumerate(self.players) if x.id == self.owed), None)
        if owed_idx is not None and self.owed != pid and not self.players[owed_idx].passed:
            # el primer saque no le sirvió a nadie (el que lo agarró también la regresó): al que abrió le toca su segundo saque
            self.turn, self.phase, self.cycles_left, self.drawn = owed_idx, "draw", 1, 0
            if not self.stock and not self.rules.reshuffle_discard:
                self.phase, self.winner, self.end_reason = "over", None, "stock_out"
                self.window_open = False
            return
        if from_discard:
            # regresar la carta que agarraste del descarte NO gasta tu turno: si otro puede quererla se reabre la ventana
            # y, si a nadie le sirve (o no hay nadie más), se desbloquea el mazo para que robes de él
            self.phase, self.cycles_left, self.drawn = "draw", 1, 0
            if not self.stock and not self.rules.reshuffle_discard:
                self.phase, self.winner, self.end_reason = "over", None, "stock_out"
                self.close_window()
            return
        self._end_cycle()

    def arrange(self, pid: str, melds: list[list[Card]]) -> None:
        """Nuevo arreglo completo de tus juegos en mesa (cubre bajar, extender y desmochar)."""
        p = self._check_turn(pid, "draw", "decide", "play", "meld")
        for m in melds:
            self._check_meld(m)
        new_cards = Counter(c for m in melds for c in m)
        old_cards = Counter(c for m in p.melds for c in m)
        hand = Counter(p.hand)
        if any(new_cards[c] > 1 for c in new_cards):
            raise RuleError("carta repetida")
        removed = old_cards - new_cards
        if removed and not self.rules.allow_take_back:
            raise RuleError("no puedes quitar cartas de la mesa; solo reacomodarlas")
        added = new_cards - old_cards
        if any(added[c] > hand[c] for c in added):
            raise RuleError("usas cartas que no tienes en la mano")
        took = self.pending is not None and self.pending in added
        for c in added:
            p.hand.remove(c)
        for c in removed:
            p.hand.append(c)
        p.melds = [tidy(m, self.rules.ace) for m in melds]
        self._card_placed(took)
        self._check_win(p)

    def extend_other(self, pid: str, owner_id: str, meld_index: int, extra: list[Card], at: str = "end") -> None:
        """Pega cartas de tu mano a un juego ajeno ya bajado."""
        p = self._check_turn(pid, "draw", "decide", "play", "meld")
        if not self.rules.extend_others:
            raise RuleError("en esta sala no se pega a juegos ajenos")
        owner = self._player(owner_id)
        if owner is p:
            raise RuleError("usa arrange para tus propios juegos")
        if not 0 <= meld_index < len(owner.melds):
            raise RuleError("juego inexistente")
        hand = Counter(p.hand)
        if any(Counter(extra)[c] > hand[c] for c in extra):
            raise RuleError("usas cartas que no tienes en la mano")
        base = owner.melds[meld_index]
        new = extra + base if at == "start" else base + extra
        if not self._valid(new):
            if is_set(new, self.rules.min_meld, ordered=False):
                raise RuleError("los colores deben ir intercalados: prueba al otro extremo")
            raise RuleError("con esas cartas el juego deja de ser válido")
        took = self.pending is not None and self.pending in extra
        for c in extra:
            p.hand.remove(c)
        owner.melds[meld_index] = tidy(new, self.rules.ace)
        self._card_placed(took)

    def _card_placed(self, took_pending: bool = False) -> None:
        """Bajar o pegar cartas de la mano no cuesta nada: la carta levantada sigue pendiente
        hasta que se baje (queda botar para terminar el turno) o se regrese."""
        self.progress_at = self.reshuffles
        if took_pending:
            self.owed = None  # la carta le sirvió a alguien: el segundo saque de quien abrió se pierde
            self.pending = None
            self.phase = "play"

    def discard_card(self, pid: str, card: Card) -> None:
        p = self._check_turn(pid, "play")
        if card not in p.hand:
            raise RuleError("esa carta no está en tu mano")
        p.hand.remove(card)
        self._put_on_discard(card, pid)
        self._end_cycle()

    # ---------- Dar Cambio ----------
    def left_of(self, pid: str) -> Player:
        """El jugador a la izquierda = el siguiente en el orden de turnos."""
        idx = next(i for i, p in enumerate(self.players) if p.id == pid)
        return self.players[(idx + 1) % len(self.players)]

    def give_change(self, pid: str, card: Card) -> None:
        """Das una carta a tu izquierda. La que te dan NO la levantas hasta que des la tuya."""
        if self.phase != "swap":
            raise RuleError("ya no es momento de dar cambio")
        p = self._player(pid)
        if pid in self.given:
            raise RuleError("ya diste tu cambio")
        if card not in p.hand:
            raise RuleError("esa carta no está en tu mano")
        p.hand.remove(card)
        self.given[pid] = card
        self._settle_swaps()

    def _settle_swaps(self) -> None:
        n = len(self.players)
        for i, p in enumerate(self.players):
            giver = self.players[(i - 1) % n]
            # recibes la del que está a tu derecha solo si tú ya diste la tuya
            if p.id in self.given and giver.id in self.given and p.id not in self.received:
                card = self.given[giver.id]
                self.received[p.id] = card
                p.hand.append(card)
        if len(self.received) == n:
            self._start_play()

    def pass_turn(self, pid: str) -> None:
        """Pasar: solo al inicio de tu turno (antes de robar). Tu mano queda congelada.
        Si todos pasan la mano termina sin ganador y sin consecuencias para nadie."""
        p = self._check_turn(pid, "draw")
        if self.drawn:
            raise RuleError("ya robaste: ahora juega o bota")
        p.passed = True
        self._advance()

    def abandon(self, pid: str) -> None:
        """Abandonar la mesa en plena partida. Cuenta como pasar (mano congelada, sin ganar ni perder por irse);
        si otro gana, queda como perdedor igual que los demás. Si era su turno, el juego sigue con el siguiente."""
        p = self._player(pid)
        if self.phase == "over":
            return
        if p.left:
            raise RuleError("ya abandonaste la mesa")
        was_current = self.phase not in ("swap", "color") and self.current.id == pid
        if self.phase == "swap" and pid not in self.given and p.hand:
            card = self.rng.choice(p.hand)  # se da una carta al azar para que el cambio de los demás no se trabe
            p.hand.remove(card)
            self.given[pid] = card
        p.passed = p.left = True
        if self.owed == pid:
            self.owed = None
        if self.phase == "swap":
            self._settle_swaps()
        elif self.phase == "color":
            self.color_pending.discard(pid)
            if not self.color_pending:
                self._open_hand()
        elif was_current:
            self._advance()
        if self.phase != "over" and all(x.passed for x in self.players):
            self.phase, self.winner, self.end_reason = "over", None, "all_passed"
        if self.phase == "over":
            self.window_open = False

    def _advance(self) -> None:
        """Pasa el turno al siguiente jugador que no haya pasado; si no queda ninguno, fin sin ganador."""
        n = len(self.players)
        for step in range(1, n + 1):
            idx = (self.turn + step) % n
            if not self.players[idx].passed:
                self.turn, self.phase = idx, "draw"
                self.cycles_left, self.drawn, self.pending, self.owed = 1, 0, None, None
                if not self.stock and not self.rules.reshuffle_discard:
                    # se acabó el mazo y nadie ganó: la mano termina (la sala preguntará si va doble)
                    self.phase, self.winner, self.end_reason = "over", None, "stock_out"
                    self.window_open = False
                return
        self.phase, self.winner, self.end_reason = "over", None, "all_passed"
        self.window_open = False

    def _check_win(self, p: Player) -> None:
        if p.table_count() >= self.rules.win_cards:
            self.phase = "over"
            self.winner = p.id
            self.end_reason = "win"
            self.window_open = False

    # ---------- vista ----------
    def view_for(self, pid: str) -> dict:
        """Estado filtrado: tu mano completa, de los demás solo cuántas cartas."""
        return {
            "rules": self.rules.to_dict(),
            "turn": self.current.id,
            "phase": self.phase,
            "winner": self.winner,
            "stock": len(self.stock),
            "stake": self.stake,
            "end_reason": self.end_reason,
            "draws_left": self.draws_left,
            "cycles_left": self.cycles_left,
            "drawn": self.drawn,
            "window_open": self.window_open,
            "last_discarder": self.last_discarder,
            "claim_blocked": sorted(self.claim_blocked),
            "window_declined": sorted(self.window_declined),
            "color_eligible": pid in self.color_pending,
            # la carta que levantaste y aún debes resolver: solo tú la ves marcada
            "pending": self.pending.id if (self.pending and self.current.id == pid) else None,
            "discard_top": self.discard[-1].id if self.discard else None,
            "discard_n": len(self.discard),
            "received": self.received[pid].id if pid in self.received else None,
            "swap_to": self.left_of(pid).id,
            "players": [
                {
                    "id": p.id,
                    "hand": [c.id for c in p.hand] if p.id == pid else None,
                    "hand_count": len(p.hand),
                    "passed": p.passed,
                    "left": p.left,
                    "gave": p.id in self.given,
                    # carta en camino hacia ti que aún no puedes levantar
                    "incoming": (p.id not in self.given) and (self.players[(i - 1) % len(self.players)].id in self.given),
                    "melds": [[c.id for c in m] for m in p.melds],
                }
                for i, p in enumerate(self.players)
            ],
        }
