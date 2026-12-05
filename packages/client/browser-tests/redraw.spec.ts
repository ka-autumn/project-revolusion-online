import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  createRoom,
  join,
  openDeckEditor,
  releasePlayers,
  seatWaitingPlayer,
  uniqueName,
  waitForMessage,
} from './players.js'
import { SCENARIO_SERVER } from './servers.js'

/*
 * ほかの人の操作で画面が描き直されても、手元の操作が壊れないこと（#242、ADR-0078）。
 */

test.afterEach(releasePlayers)

/** 部屋の一覧の「すべて」の件数。描き直しが済んだかを、画面の上で確認する。 */
const roomCount = (page: Page) => page.getByRole('button', { name: /^すべて/ }).locator('.lobby__tab-count')

test('一覧を途中までスクロールしている時に、ほかの人が部屋を作っても、位置が戻らない', async ({ browser }) => {
  // 一覧は 1 ページ 6 部屋なので、画面を低くして、はみ出させる。
  const a = await join(browser, SCENARIO_SERVER, { viewport: { width: 1280, height: 600 } })
  await Promise.all(Array.from({ length: 6 }, (_, at) => seatWaitingPlayer(SCENARIO_SERVER, `並ぶ部屋${at}`)))
  const b = await join(browser, SCENARIO_SERVER)
  const list = a.locator('.lobby__rooms')
  await expect(list.locator('tbody tr')).toHaveCount(6)
  await expect(roomCount(a)).toHaveText('6')
  expect(await list.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(40)
  await list.evaluate((node) => {
    node.scrollTop = 40
  })

  await createRoom(b, uniqueName('あとの部屋'))

  await expect(roomCount(a)).toHaveText('7')
  expect(await list.evaluate((node) => node.scrollTop)).toBe(40)
})

test('ボタンを押している最中に、ほかの人の操作で描き直されても、離すと押した操作が効く', async ({ browser }) => {
  const a = await join(browser, SCENARIO_SERVER)
  const b = await join(browser, SCENARIO_SERVER)
  // デッキ構築は要素が描き直しをまたいで残るので、押している最中に描き直しても押下は失われない。それを確認する。
  // 描き直しを押下の後まで待つ処理（`pointerHeld`）が無くても通るので、その処理を守るテストではない。
  await openDeckEditor(a)
  const row = a.locator('.decklist .cardrow').first()
  const count = row.locator('.counter__count')
  await expect(count).toHaveText('×4')
  // 組み始めると確認を送るので、その返事の描き直しが済んでから押す。
  await waitForMessage(a, '"kind":"デッキを確かめた"')
  await row.locator('.counter button').first().hover()
  await a.mouse.down()

  const roomName = uniqueName('押下中の部屋')
  await createRoom(b, roomName)
  await waitForMessage(a, roomName)
  await a.mouse.up()

  await expect(count).toHaveText('×3')
})

// 今のコードでは失敗する。ロビーでは、押している最中でも届いたメッセージですぐ描き直すので、
// 押したボタンが作成し直されて click が届かない。毎回走らせて失敗することを確認する。ロビーを
// 差分を当てる形へ移して通るようになると実行が失敗になるので、その時に `test` に直す（#242）。
test.fail('ロビーでボタンを押している最中に、ほかの人の操作で描き直されても、離すと押した操作が効く', async ({
  browser,
}) => {
  const a = await join(browser, SCENARIO_SERVER)
  const b = await join(browser, SCENARIO_SERVER)
  const tab = a.getByRole('button', { name: /^待機中/ })
  await tab.hover()
  await a.mouse.down()

  const roomName = uniqueName('押下中の部屋')
  await createRoom(b, roomName)
  await waitForMessage(a, roomName)
  await a.mouse.up()

  await expect(tab).toHaveAttribute('aria-pressed', 'true')
})

test('カードの一覧を下へスクロールし続けている間に続きが描き足されても、スクロールが止まらない', async ({ browser }) => {
  const a = await join(browser, SCENARIO_SERVER)
  await openDeckEditor(a)
  const list = a.locator('.deckbuild .pool')
  const items = list.locator('.pool__item')
  await expect(items).toHaveCount(24)
  // 組み始めると確認を送るので、その返事の描き直しが済んでから始める。
  await waitForMessage(a, '"kind":"デッキを確かめた"')
  const box = (await list.boundingBox())!

  // 途中で間の空かない 1 つのスクロール操作にする。`mouse.wheel` は 1 回ずつが別の操作になり、描き足しの後も
  // 次の回から動くので、スクロールが止まる不具合を再現できない。
  const input = await a.context().newCDPSession(a)
  await input.send('Input.synthesizeScrollGesture', {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    yDistance: -20000,
    speed: 4000,
    gestureSourceType: 'mouse',
  })

  await expect(items).toHaveCount(150)
  await expect.poll(() => list.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(2)
})

test('デッキ構築のカード表示で枚数を変更して描き直しても、カーソルを合わせたカードの詳細が表示され続ける', async ({ browser }) => {
  const a = await join(browser, SCENARIO_SERVER)
  await openDeckEditor(a)
  await waitForMessage(a, '"kind":"デッキを確かめた"')
  const item = a.locator('.pool__item').nth(1)
  const name = await item.locator('.card__title').innerText()
  const detail = a.locator('.panel--detail .detail')
  const count = item.locator('.counter__count')
  const before = await count.innerText()
  await item.locator('.card').hover()
  await expect(detail).toContainText(name)

  // 抜く方を押す。デッキが 4 枚ずつなら、増やす方は押せないことがある。
  await item.locator('.counter button').first().click()

  await expect(count).not.toHaveText(before)
  await expect(detail).toContainText(name)
})

test('1 行表示で名前を 2 回押してピン留めを外した後に枚数を変更しても、詳細が表示され続ける', async ({ browser }) => {
  const a = await join(browser, SCENARIO_SERVER)
  await openDeckEditor(a)
  await waitForMessage(a, '"kind":"デッキを確かめた"')
  const row = a.locator('.decklist .cardrow').first()
  const name = row.locator('.cardrow__name')
  const text = await name.innerText()
  const detail = a.locator('.panel--detail .detail')
  await name.click()
  await expect(name).toHaveAttribute('aria-pressed', 'true')
  await name.click()
  await expect(name).toHaveAttribute('aria-pressed', 'false')

  await row.locator('.counter button').first().click()

  await expect(row.locator('.counter__count')).toHaveText('×3')
  await expect(detail).toContainText(text)
})

test('日本語入力の変換中に、ほかの人の操作で描き直されても、変換が切れない', async ({ browser }) => {
  const a = await join(browser, SCENARIO_SERVER)
  const b = await join(browser, SCENARIO_SERVER)
  const input = a.locator('.lobby__name')
  await input.click()
  await input.evaluate((node: HTMLInputElement) => {
    const events: string[] = []
    Object.assign(window, { composingInput: node, compositionEvents: events })
    for (const type of ['compositionstart', 'compositionend']) node.addEventListener(type, () => events.push(type))
  })
  const ime = await a.context().newCDPSession(a)
  const compose = (text: string) =>
    ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  const state = () =>
    a.evaluate(() => {
      const held = window as unknown as { composingInput: HTMLInputElement; compositionEvents: string[] }
      return {
        sameInput: held.composingInput === document.querySelector('.lobby__name'),
        focused: document.activeElement === held.composingInput,
        value: held.composingInput.value,
        events: [...held.compositionEvents],
      }
    })
  await compose('たいせん')
  const before = Number(await roomCount(a).textContent())

  const roomName = uniqueName('変換中の部屋')
  await createRoom(b, roomName)
  await waitForMessage(a, roomName)
  await compose('たいせんべや')

  expect(await state()).toEqual({ sameInput: true, focused: true, value: 'たいせんべや', events: ['compositionstart'] })

  await ime.send('Input.insertText', { text: '対戦部屋' })

  // 確定すると、待っていた描き直しがかかり、打った文字は作成し直した入力欄に残る。
  await expect(roomCount(a)).toHaveText(String(before + 1))
  await expect(input).toHaveValue('対戦部屋')
})
