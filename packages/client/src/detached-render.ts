import { render } from 'preact'
import type { ComponentChild } from 'preact'

/*
 * 命令的に組み立てている画面から、Preact の部品を呼ぶための橋渡し（ADR-0078）。部品を使い捨ての
 * 入れ物に描き、描けた要素を取り出して返す。入れ物の要素は DOM に残らない。
 *
 * 取り出した要素を Preact が後で描き直すことは無い、という前提の作りである。各画面がまだ毎回
 * 作成し直しているので成り立つ。画面の組み立てを部品へ移したら、その画面は橋渡しを通さず、
 * 部品を直接並べる。
 *
 * 入れ物に `render(null, …)` は呼ばない。呼ぶと要素が消え、部品の後片付けが走るためである。
 *
 * layout effect は `render` が返るまでに走るので、返す要素には、部品の中の副作用（絵とロゴの
 * 当て始め）まで済んでいる。
 */

/** 部品を描いて、できた要素を順に取り出す。 */
export function renderDetachedElements<T extends Element = HTMLElement>(children: ComponentChild): T[] {
  const container = document.createElement('div')
  render(children, container)
  const elements = Array.from(container.children) as T[]
  for (const element of elements) element.remove()

  return elements
}

/** 要素を 1 つだけ描く部品を描いて、その要素を取り出す。 */
export function renderDetachedElement<T extends Element = HTMLElement>(children: ComponentChild): T {
  return renderDetachedElements<T>(children)[0]!
}
