import type { CardId, CardInstance, DuelState } from './duel.js'
import { cardsIn } from './duel.js'
import { PLAYERS } from './player.js'
import type { Player } from './player.js'
import { PLAYER_ZONES } from './zone.js'

/**
 * 見る人ごとに振る、カードの追跡の識別子（ADR-0079）。
 *
 * 見る人がそのカードを目で追える間だけ同じ値になる。エンジンの識別子（`CardId`）と違って、
 * 見えていないカードにも付けて送れる。値はその見る人の中での通し番号で、番号そのものに
 * 意味は無い。
 */
export type TrackingId = number

/** エンジンの識別子から、見る人の追跡の識別子を取得する関数。盤面にあるカードのすべてに値を返す。 */
export type TrackingIdOf = (card: CardId) => TrackingId

/**
 * 1 人の見る人について、次の盤面の追跡の識別子を決定するのに要るもの。
 *
 * サーバが部屋の中に見る人ごとに持つ。置き場には書かない。
 */
export interface CardTracking {
  /** この人に最後に送った盤面。次の盤面との違いは、ここから参照する。 */
  readonly board: DuelState
  /** `board` にあるカードの、追跡の識別子。 */
  readonly ids: ReadonlyMap<CardId, TrackingId>
  /** これまでに振った数。振り直した番号は再び使わない。 */
  readonly issued: number
}

/**
 * この人に `board` を送る時の追跡の識別子を決定する（ADR-0079）。
 *
 * `previous` はこの人に最後に送った盤面の分で、まだ何も送っていなければ `undefined`（すべて新しく振る）。
 * 前の盤面にあったカードは、次のどちらかに当たらない限り、同じ番号のままにする。
 *
 * - 相手の手札に、前の盤面には無かったのに今はある。手札の中で他のカードと見分けが付かなくなる。
 * - 前の盤面より後に山札がシャッフルされ、前の盤面かいまの盤面で、そのプレイヤーの山札
 *   （プランゾーンを含む。同 第2部 第21章 3-1）にあった。シャッフルより先に山札を離れたカードも、
 *   どれが抜き出されたかを見分けられない。
 *
 * 新しく振る番号は、`board` の並びの順の通し番号である。エンジンの識別子や、見えていない情報の順に
 * 振ると、番号の順から届いていない情報が分かる（#95）。
 */
export function trackCards(previous: CardTracking | undefined, board: DuelState, viewer: Player): CardTracking {
  const lost = previous === undefined ? new Set<CardId>() : cardsLostSight(previous.board, board, viewer)
  let issued = previous?.issued ?? 0
  const ids = new Map<CardId, TrackingId>()
  for (const { id } of cardsOnBoard(board)) {
    const kept = lost.has(id) ? undefined : previous?.ids.get(id)
    ids.set(id, kept ?? (issued += 1))
  }
  return { board, ids, issued }
}

/** `tracking` の盤面にあるカードの追跡の識別子を取得する関数。 */
export function trackingIdOf(tracking: CardTracking): TrackingIdOf {
  return (card) => {
    const id = tracking.ids.get(card)
    if (id === undefined) throw new Error('追跡の識別子を振っていないカードがある')
    return id
  }
}

/** 盤面にあるすべてのカード。並びは、ゾーン（プレイヤーの順・ゾーンの順）、スクエア、解決ゾーン。 */
function cardsOnBoard(board: DuelState): readonly CardInstance[] {
  return [
    ...PLAYERS.flatMap((player) => PLAYER_ZONES.flatMap((zone) => cardsIn(board, player, zone))),
    ...board.squares.flat(),
    ...board.resolveZone,
  ]
}

/** 前の盤面からの変化で、`viewer` が見分けられなくなったカード。 */
function cardsLostSight(previous: DuelState, board: DuelState, viewer: Player): ReadonlySet<CardId> {
  const opponentsHand = (state: DuelState): readonly CardId[] =>
    PLAYERS.filter((player) => player !== viewer).flatMap((player) =>
      cardsIn(state, player, '手札').map((card) => card.id),
    )
  const alreadyInHand = new Set(opponentsHand(previous))
  const entered = opponentsHand(board).filter((card) => !alreadyInHand.has(card))

  const shuffled = shuffledSince(previous, board).flatMap((player) =>
    [previous, board].flatMap((state) =>
      [...cardsIn(state, player, 'プランゾーン'), ...cardsIn(state, player, '山札')].map((card) => card.id),
    ),
  )
  return new Set([...entered, ...shuffled])
}

/**
 * `previous` より後に積まれたログで、山札をシャッフルしたプレイヤー。
 *
 * ログは後ろに積むだけなので、後に積まれた行は `previous` の長さより後ろにある。`ひとつ戻る`・
 * `取り消す` で前の盤面へ戻る時は、いまのログが前のログの続きにならず短くなるので、ここは空になる。
 * 戻る範囲に山札のシャッフルがあれば、戻せない（`protocol.ts` の `blockerSince`）。
 */
function shuffledSince(previous: DuelState, board: DuelState): readonly Player[] {
  return board.log
    .slice(previous.log.length)
    .flatMap(({ event }) =>
      event.kind === '命令を実行した' && event.instruction.kind === '山札をシャッフルする' ? [event.controller] : [],
    )
}
