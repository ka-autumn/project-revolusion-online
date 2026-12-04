import type { MakerCatalog } from '@revolution/engine'
import { Fragment } from 'preact'
import type { RefObject } from 'preact'
import { useLayoutEffect, useState } from 'preact/hooks'

import { PoolCard } from './card-face.js'
import { Star } from './card-icons.js'
import { Flavor, OperationalNote } from './card-notes.js'
import { CardTextParagraphs } from './card-text.js'
import type { CardDetail } from './deck-builder.js'
import type { DeckEditorView } from './deck-editor.js'
import type { DetailRow } from './view-model.js'

/*
 * デッキ構築のカードの詳細の部品（ADR-0028・ADR-0078）。左の列のパネルと、スマートフォンのシートで使う。
 */

function DetailRows({ rows, extraClass = '' }: { readonly rows: readonly DetailRow[]; readonly extraClass?: string }) {
  return (
    <dl class={`detail__rows ${extraClass}`.trim()}>
      {rows.map((row) => (
        <Fragment key={row.label}>
          <dt class="">{row.label}</dt>
          <dd class="">{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** カードの詳細の中身。左に面、右に文字で全部を書く（ADR-0028）。 */
export function PoolDetailContent({ detail, makerCatalog }: { readonly detail: CardDetail | undefined; readonly makerCatalog: MakerCatalog }) {
  if (detail === undefined) return <p class="detail__none">カードにカーソルを合わせると、ここに出ます。押すと出したままにします</p>

  // 注記の本文はテキストの下で、下へ送らないと見えない。あること自体は、送らなくても見える
  // 名前のすぐ下にマークで知らせる（ADR-0028）。
  const noted = detail.operationalNote.length > 0
  const flavor = detail.face.artwork?.flavor

  return (
    <>
      <PoolCard face={detail.face} big showText={false} makerCatalog={makerCatalog} />
      <div class="detail__info">
        <div class="detail__name">
          <Star count={detail.face.stars} reverse={false} />
          <Star count={detail.face.reverseStars} reverse />
          {detail.name}
        </div>
        {noted && <p class="detail__operational-mark">注記あり</p>}
        <DetailRows rows={detail.rows} />
        {flavor ? <Flavor flavor={flavor} colors={detail.face.colors} type={detail.face.type} /> : null}
        {detail.text.length > 0 && (
          <div class="detail__text">
            <CardTextParagraphs lines={detail.text} />
          </div>
        )}
        {noted && <OperationalNote lines={detail.operationalNote} />}
        {detail.metadataRows.length > 0 && <DetailRows rows={detail.metadataRows} extraClass="detail__metadata" />}
      </div>
    </>
  )
}

/** カードの詳細に、カーソルを合わせている・フォーカスしたカードを仮に表示する操作。 */
export interface DetailPreview {
  /** `source` は、カーソルかフォーカスのある要素。 */
  readonly show: (key: string, source: Element) => void
  /** 押して表示したままにしたカードに戻す。 */
  readonly showPinned: () => void
}

/**
 * 左の列のカードの詳細（ADR-0028）。見出しを押すと畳める。
 *
 * 仮に表示するカードはこの部品が持つ。一覧を描き直さずに、詳細だけを差し替えるためである。画面全体を
 * 描き直した後は、カーソルかフォーカスが元の要素に残っている時だけ、仮のカードを表示し続ける。
 */
export function PoolDetailPanel({ view, onToggleDetail, preview, makerCatalog }: {
  readonly view: DeckEditorView
  readonly onToggleDetail: () => void
  readonly preview: RefObject<DetailPreview | null>
  readonly makerCatalog: MakerCatalog
}) {
  const [hovered, setHovered] = useState<{ readonly key: string; readonly source: Element }>()
  // 開閉は、呼ぶ側が覚える値（`view.detailOpen`）を描き直しのたびに取り込む。押しただけでは画面全体を
  // 描き直さないので、この部品が持つ。
  const [open, setOpen] = useState(view.detailOpen)
  useLayoutEffect(() => {
    setOpen(view.detailOpen)
    setHovered((now) => (now !== undefined && (now.source.matches(':hover') || now.source.contains(document.activeElement)) ? now : undefined))
  }, [view])
  useLayoutEffect(() => {
    preview.current = { show: (key, source) => setHovered({ key, source }), showPinned: () => setHovered(undefined) }

    return () => {
      preview.current = null
    }
  }, [])

  const key = hovered?.key ?? view.pinned

  return (
    <section class={`panel panel--detail${open ? '' : ' panel--detail-閉'}`} aria-label="カードの詳細">
      <div class="panel__head">
        {/* 見出しの中に開閉のボタンを置く（button の中には見出しを入れられない）。 */}
        <h2 class="panel__title">
          <button
            type="button"
            class="detail__toggle"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
              onToggleDetail()
            }}
          >
            <span class="">カードの詳細</span>
            <span class="detail__chevron">{open ? '▾' : '▴'}</span>
          </button>
        </h2>
      </div>
      <div class="detail">
        {/* カードが替わったら中身を作成し直す。前のカードの面や、中のスクロールした位置を引き継がない。 */}
        <Fragment key={key ?? ''}>
          <PoolDetailContent detail={key === undefined ? undefined : view.detail(key)} makerCatalog={makerCatalog} />
        </Fragment>
      </div>
    </section>
  )
}
