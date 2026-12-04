import type { Color, MakerCatalog, PlanKeyword, WireCardFace } from '@revolution/engine'
import { useLayoutEffect, useRef } from 'preact/hooks'

import blackLevelIcon from './assets/level-icons/黒.svg'
import blueLevelIcon from './assets/level-icons/青.svg'
import greenLevelIcon from './assets/level-icons/緑.svg'
import redLevelIcon from './assets/level-icons/赤.svg'
import whiteLevelIcon from './assets/level-icons/白.svg'
import { applyCardArtwork, artworkOrigin } from './card-art.js'
import { CardIcons, Star } from './card-icons.js'
import { makerLogoUrl, makerNameOf, printedSymbolsOf } from './card-metadata.js'
import { CardTextParagraphs } from './card-text.js'
import { GrantedParagraphs, Keywords } from './granted-keyword.js'
import { appliedMoveIconOf, faceFieldsOf, lostMoveIconOf, primaryColorOf } from './view-model.js'
import type { CardView, FaceFields, ModifiedData } from './view-model.js'

/*
 * カードの面の部品（ADR-0027・ADR-0028・ADR-0078）。盤面とデッキ構築で共有する。
 *
 * 描いた後の面は、Preact に描き直させない前提である。絵の当て方（`applyCardArtwork`）は面の中の
 * 要素を並べ替え、読み込んだロゴは中の文字を消すので、同じ面へ差分を当てると食い違う。
 */

/** レベルアイコンの SVG。色ごとに形が違う（開発者が用意した原本をそのまま使う）。 */
export const LEVEL_ICON_URL: Readonly<Record<Color, string>> = {
  赤: redLevelIcon,
  黒: blackLevelIcon,
  青: blueLevelIcon,
  白: whiteLevelIcon,
  緑: greenLevelIcon,
}

/** 面を組み立てるときのオプション。 */
export interface FaceOptions {
  /** 詳細（拡大）として表示するか。テキストの枠が付き、並びが変化する。 */
  readonly big?: boolean
  /** 別に全文がある詳細では false にして、面の本文欄を省く。 */
  readonly showText?: boolean
}

/**
 * 面を組み立てるのに要る項目（ADR-0028）。盤面のカード（`CardView`）と、デッキ構築の
 * プール・デッキのカード（`PoolCardFace`）の両方をここから作成できる。
 */
type FaceCard = FaceFields & {
  readonly modified: ModifiedData | undefined
  readonly damage: number
  /** `keywords` のうち、与えられたもの。盤面のカードだけが持つ（デッキ構築のカードは持たない）。 */
  readonly grantedKeywords?: readonly PlanKeyword[]
}

/** 面の部品が共通で受け取るもの。 */
type FaceProps = FaceOptions & { readonly makerCatalog: MakerCatalog }

/**
 * ＢＰ・ＳＰ 1 つ。継続効果で元の値から変化していれば、上がった・下がったを色と▲▼で示す。
 * 色だけに頼らないので、読み上げには元の値も伝える（#91）。上がった・下がったは
 * `view-model.ts`（`ModifiedData.bpDirection`）がすでに決定しており、ここでは受け取った値を
 * 描くだけである（#207）。
 */
function Stat({ kind, label, base, modified, direction }: {
  readonly kind: 'bp' | 'sp'
  readonly label: string
  readonly base: number
  readonly modified: number | undefined
  readonly direction: '上' | '下' | undefined
}) {
  const value = modified ?? base
  const valueText = String(value)

  return (
    <span
      class={`card__${kind}${direction === undefined ? '' : ` card__${kind}--${direction}`}`}
      aria-label={`${label} ${value}${direction === undefined ? '' : `（元は ${base}）`}`}
    >
      {kind === 'sp' && valueText.length > 4 ? <span class="" style={{ fontSize: `${400 / valueText.length}%` }}>{valueText}</span> : valueText}
    </span>
  )
}

// 複数のカードが同じロゴを同時に表示する。読み込み済みの画像を保持して、
// 描き直した面でも load を待たずに同じ URL を背景に指定する（#409）。
const loadedBlockLogos = new Map<string, HTMLImageElement>()
const BLOCK_LOGO_LIMIT = 128

function showBlockLogo(logo: HTMLElement, image: HTMLImageElement): void {
  logo.textContent = ''
  logo.classList.add('block-logo--image')
  logo.style.width = `${2.2 * image.naturalWidth / image.naturalHeight}em`
  logo.style.backgroundImage = 'url(' + JSON.stringify(image.src) + ')'
}

function applyBlockLogo(logo: HTMLElement, url: string): void {
  const loaded = loadedBlockLogos.get(url)
  if (loaded !== undefined) {
    showBlockLogo(logo, loaded)
    return
  }

  const image = document.createElement('img')
  image.addEventListener('load', () => {
    if (image.naturalWidth === 0 || image.naturalHeight === 0) return
    loadedBlockLogos.set(url, image)
    if (loadedBlockLogos.size > BLOCK_LOGO_LIMIT) loadedBlockLogos.delete(loadedBlockLogos.keys().next().value!)
    showBlockLogo(logo, image)
  }, { once: true })
  image.src = url
}

/** ブロックのロゴ 1 つ。画像を読み込めるまでは、メーカーシンボルの文字を表示する。 */
function BlockLogo({ symbol, colors, makerCatalog }: { readonly symbol: string; readonly colors: readonly Color[]; readonly makerCatalog: MakerCatalog }) {
  const ref = useRef<HTMLSpanElement>(null)
  // `useEffect` は描画の後へ遅れるので使わない。要素を組み立てた時点で当て始める。
  useLayoutEffect(() => {
    const path = Object.hasOwn(makerCatalog, symbol) ? makerCatalog[symbol]?.logo : undefined
    if (path === undefined) return
    const url = makerLogoUrl(path, primaryColorOf(colors), artworkOrigin())
    if (url !== undefined) applyBlockLogo(ref.current!, url)
  }, [])
  const name = makerNameOf(symbol, makerCatalog)

  return (
    <span ref={ref} class="block-logo" role="img" aria-label={`ブロック：${name}`} title={name}>
      <span class="" style={{ '--block-logo-label-length': String(symbol.length) }}>{symbol}</span>
    </span>
  )
}

/** 面の下段の、属性（継続効果で加わった分は `+` を付ける、#91）とＢＰ・ＳＰ。 */
function TraitsAndStats({ card, makerCatalog }: { readonly card: FaceCard; readonly makerCatalog: MakerCatalog }) {
  const added = (card.modified?.addedAttributes ?? []).map((attribute) => `+${attribute}`)
  const traits = [...card.attributes, ...added]
  const symbols = printedSymbolsOf(card)
  const unit = card.type === 'ユニット'

  return (
    <>
      {traits.length > 0 && <span class="card__traits">{traits.join(' | ')}</span>}
      {(unit || symbols.length > 0) && (
        <div class="card__stats">
          {unit && card.bp !== undefined && <Stat kind="bp" label="BP" base={card.bp} modified={card.modified?.bp} direction={card.modified?.bpDirection} />}
          <span class="block-logos">
            {symbols.map((symbol) => <BlockLogo symbol={symbol} colors={card.colors} makerCatalog={makerCatalog} />)}
          </span>
          {unit && card.sp !== undefined && <Stat kind="sp" label="SP" base={card.sp} modified={card.modified?.sp} direction={card.modified?.spDirection} />}
        </div>
      )}
    </>
  )
}

/**
 * 表向きの面。盤面（`CardFace`）とデッキ構築（`PoolCardFace`）で共有する（ADR-0028）。
 *
 * 下の並びは、絵を当てる前のものである。絵を当てる時（`applyCardArtwork`）に、名前の行などが
 * 下段へ移る。
 */
function VisibleFace({ card, big, showText, makerCatalog }: FaceProps & { readonly card: FaceCard }) {
  const ref = useRef<HTMLDivElement>(null)
  // 子の layout effect（ロゴ）の後に走る。`useEffect` は描画の後へ遅れるので使わない。
  useLayoutEffect(() => {
    applyCardArtwork(ref.current!, card, big === true)
  }, [])

  // 継続効果が移動方向を変更していれば、変更後の向きで描く（ADR-0071）。
  const icons = <CardIcons card={{ ...card, moveIcon: appliedMoveIconOf(card), lostMoveIcon: lostMoveIconOf(card) }} />
  const keywords = <Keywords keywords={card.keywords} granted={card.grantedKeywords} />
  const title = (
    <div class="card__title">
      <Star count={card.stars} reverse={false} />
      <Star count={card.reverseStars} reverse />
      <span class="card__name">{card.name}</span>
      {big && keywords}
    </div>
  )

  return (
    <div ref={ref} class={showText === false ? 'card__face card-art-textless' : 'card__face'}>
      <div class="card__top">
        <span class="card__level">
          <img src={LEVEL_ICON_URL[primaryColorOf(card.colors)]} alt="" />
          <span class="">{String(card.level)}</span>
        </span>
        <span class="card__kind">{card.type}</span>
      </div>
      {!big && title}
      <div class="card__bottom">
        {big && title}
        {big && showText !== false ? (
          <div class="card__text">
            <div class="card__lines">
              <CardTextParagraphs lines={card.text} />
              <GrantedParagraphs granted={card.grantedKeywords ?? []} />
            </div>
            {icons}
          </div>
        ) : (
          icons
        )}
        <TraitsAndStats card={card} makerCatalog={makerCatalog} />
      </div>
      {card.damage > 0 && <span class="card__damage">{`ダメージ ${card.damage}`}</span>}
    </div>
  )
}

/**
 * 盤面のカードの見える面。詳細の札はこの外側に置く（`render.ts` の `cardElement`）。
 *
 * フリーズを横倒しにする（総合ルール 第2部 第24章）のはこの要素で、外枠の `card` は回らない。
 * 裏向きなら中身は空にする（裏面の絵柄は CSS が受け持つ）。
 */
export function CardFace({ card, ...props }: FaceProps & { readonly card: CardView }) {
  if (card.kind === '裏') return <div class="card__face" />

  return <VisibleFace card={card} {...props} />
}

/**
 * デッキ構築のプール・デッキの一覧で使う、盤面に関わらないカードの面（ADR-0028）。継続効果・
 * ダメージは盤面でしか起きないので、変更なし・ダメージ 0 として描く。
 */
export function PoolCardFace({ face, ...props }: FaceProps & { readonly face: WireCardFace }) {
  return <VisibleFace card={{ ...faceFieldsOf(face), modified: undefined, damage: 0 }} {...props} />
}
