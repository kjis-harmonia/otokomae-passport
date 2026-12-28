// ログインの行き止まりの回帰（12/28 伊達様：ログインの無い会員が、Face ID を何度押しても入れず止まっていた）
//   ログイン機能を入れた組み立てで動かす（app-entry-regression は切った状態なので、この種の不具合が見えない）。
//   接続先は Staging の住所の形だけ使い、通信は全部この試験の中で返す（外には1つも出さない）・合成データ
// 使い方：GACHA_CHROMIUM_CHANNEL=msedge node scripts/login-regression.mjs [試験の名前]
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { customerEnvironment } from '../supabase/functions/_shared/customer-environment.ts'

const require = createRequire(import.meta.url)
const { chromium, devices } = require(process.env.GACHA_PLAYWRIGHT_MODULE || 'playwright')
const repo = fileURLToPath(new URL('../', import.meta.url))
const SUPABASE = 'https://kfufxzmucjljjouzpumi.supabase.co'
const origin = customerEnvironment(SUPABASE).origin
const user = 'qa-login-user', token = 'synthetic-login-session-for-local-regression'
const storeRequestId = '00000000-0000-4000-8000-0000000000c1'
const fixedTime = new Date('2026-11-12T03:00:00Z')
const ok = json => ({ status: 200, json })
const outage = { status: 503, json: { code: 'PGRST003', message: 'synthetic interruption' } }
const state = {}
function respond(calls, name, body) {
  calls.push(name)
  if (name === 'customer_store_access_start') { state.starts++; return ok({ id: storeRequestId, proof: 'f'.repeat(64), user_id: body.p_user_id, expires_in: 300 }) }
  if (name === 'customer_store_access_claim') return ok(state.linked ? { user_id: user, name: '試験会員', session: token } : { pending: true })
  if (name === 'customer_store_access_status') return ok({ verified: true })
  if (name === 'customer_get_profile') return ok({ id: user, user_id: user, name: '試験会員' })
  if (name === 'staff_session_valid') return ok(true)
  if (name === 'staff_customer_context') return ok({ customer: { name: '試験会員', user_id: user }, tickets: [], last_visit_date: '2026-11-01', today_used_type: null })
  if (name === 'staff_check_in') return ok({ visit_date: '2026-11-12' })
  if (name === 'staff_today_party') return ok([])
  if (name === 'staff_search_customers') return state.searchDown ? outage : ok([{ id: 'c1', user_id: user, name: '試験会員', recovery_code: 'QA-1', created_at: '2026-10-23T00:00:00Z' }])
  if (name === 'staff_link_store_request') { state.linkBody = body; return ok(state.linkExpired ? { error: 'store_request_invalid' } : { ok: true }) }
  if (name.startsWith('staff_')) return ok({ ok: true })
  if (/list|tickets/.test(name)) return ok([])
  return ok(null)
}
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
async function open(browser, path, storage) {
  Object.assign(state, { starts: 0, linked: false, searchDown: false, linkBody: null, linkExpired: false })
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' })
  const calls = []
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === SUPABASE) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      let body = {}
      try { body = request.postDataJSON() ?? {} } catch { /* 本文なし */ }
      if (url.pathname.endsWith('/customer-passkeys')) {
        calls.push('passkey:' + body.action)
        return route.fulfill({ ...ok(body.action === 'login_options' ? { id: 'x', options: { challenge: 'AAAA', rpId: new URL(origin).hostname, userVerification: 'required', timeout: 1000 } } : { user_id: user, name: '試験会員', registered: false }), headers: cors })
      }
      return route.fulfill({ ...respond(calls, url.pathname.split('/').at(-1), body), headers: cors })
    }
    if (url.origin !== origin || request.method() !== 'GET') return route.abort()
    const file = resolve(build, url.pathname === '/' ? 'index.html' : '.' + url.pathname)
    if (!file.startsWith(build + sep)) return route.abort()
    try { return await route.fulfill({ status: 200, body: await readFile(file), headers: { 'content-type': types[extname(file)] ?? 'application/octet-stream' } }) } catch { return route.fulfill({ status: 404, body: '' }) }
  })
  await context.addInitScript(storage => {
    if (sessionStorage.getItem('qa_init')) return
    sessionStorage.setItem('qa_init', '1'); sessionStorage.setItem('ginjiro_ginchat_later', '1')
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
    // Face ID の登録が無い端末：端末は「中止」としか返さない
    navigator.credentials.get = async () => { throw new DOMException('synthetic', 'NotAllowedError') }
    for (const [k, v] of Object.entries({ ginjiro_campaign_hidden: '"black-monday-2026"', ginjiro_guide_seen_customer: '1', ginjiro_guide_seen: '1', ginjiro_launch_kaikin_seen: '1794366000000', ginjiro_launch_notice_seen: '1794366000000', ...storage })) localStorage.setItem(k, v)
  }, storage)
  const page = await context.newPage()
  await page.clock.setFixedTime(fixedTime)
  page.setDefaultTimeout(9000)
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
  return { page, calls, close: () => context.close() }
}
const shot = async (page, name) => { if (process.env.LOGIN_SHOTS) { await page.waitForTimeout(3500); await page.screenshot({ path: process.env.LOGIN_SHOTS + '/' + name + '.png' }) } }
const openStaff = browser => open(browser, '/?staff=1', { ginjiro_staff_session: JSON.stringify({ token: 'synthetic-staff-token-for-local', expiresAt: '2036-01-01T00:00:00Z' }), ginjiro_staff_name: '"シルビア"' })
/** 会員証は出るのに、ログインが無い端末（伊達様の状態） */
const openSignedOut = browser => open(browser, '/', { ginjiro_user_id: JSON.stringify(user), 'ginjiro:onboarding_done': 'true', 'ginjiro:onboarding_name': '"試験会員"' })

const cases = {
  async handoverQr(browser) {
    const f = await open(browser, '/?onboarding=1', {})
    try {
      await f.page.getByRole('radio').nth(1).check()
      await f.page.getByText(/登録し直さずに、下の「すでに会員の方」へ/).waitFor()
      await f.page.getByRole('button', { name: 'Face IDなどでログイン' }).click()
      await f.page.getByText(/まだ設定していない方は、このボタンでは入れません/).waitFor()
      await f.page.getByRole('button', { name: /お店で引き継ぐ/ }).click()
      await f.page.getByText('この画面をスタッフにお見せください').waitFor()
      await f.page.getByText('この画面をスタッフにお見せください').scrollIntoViewIfNeeded()
      await shot(f.page, 'handover')
      // 期限（5分）が切れたら、自動で新しいQRになる
      const before = state.starts
      await f.page.clock.setFixedTime(new Date(fixedTime.getTime() + 301_000))
      await f.page.waitForTimeout(3500)
      assert(state.starts > before)
      state.linked = true
      await f.page.getByRole('button', { name: '次回予約', exact: true }).waitFor()
      assert.equal(await f.page.evaluate(() => JSON.parse(localStorage.getItem('ginjiro_user_id'))), user)
      assert.equal(f.calls.filter(n => n.startsWith('customer_register')).length, 0)
    } finally { await f.close() }
  },
  // ログインの無い端末で予約：何が起きているか・次に何をするかを出す。Face ID は設定済みの方だけと分かる
  async signedOutBooking(browser) {
    const f = await openSignedOut(browser)
    try {
      await f.page.getByRole('button', { name: '次回予約', exact: true }).waitFor()
      await f.page.evaluate(() => window.dispatchEvent(new CustomEvent('ginjiro:gin-book', { detail: { menuCode: null, label: '' } })))
      await f.page.getByRole('heading', { name: /この端末は、\s*まだログインできていません/ }).waitFor()
      await shot(f.page, 'signed-out')
      await f.page.getByRole('button', { name: /Face IDでログイン/ }).click()
      await f.page.getByText(/まだ設定していない方は、このボタンでは入れません/).waitFor()
      await f.page.getByRole('button', { name: '会員QRを表示する' }).click()
      await f.page.getByRole('heading', { name: '会員QR' }).waitFor()
      await f.page.waitForFunction(() => document.body.innerText.includes('読み取りが済むと、自動で切り替わります'))
      state.linked = true
      await f.page.waitForFunction(() => !!localStorage.getItem('ginjiro_customer_session'))
    } finally { await f.close() }
  },
  // 店舗端末：本人確認を選ぶまでお会計を出さない。確認用の番号が無いQRは読み直しを案内する
  async staffApproveGate(browser) {
    const f = await openStaff(browser)
    const read = async qr => {
      const input = f.page.getByRole('textbox').first()
      if (!await input.isVisible().catch(() => false)) await f.page.getByRole('button', { name: /手動入力（/ }).click()
      await input.fill(JSON.stringify(qr)); await f.page.getByRole('button', { name: /判定|確定|読み取/ }).last().click()
    }
    const bill = f.page.getByRole('region', { name: 'お会計' })
    try {
      await f.page.getByRole('button', { name: /^店舗端末/ }).click()
      await read({ type: 'ginjiro-member', userId: user, name: '試験会員', a: storeRequestId })
      await f.page.getByText('試験会員様ご本人ですか？').waitFor()
      assert.equal(await bill.count(), 0)
      await shot(f.page, 'staff-gate')
      await f.page.getByRole('button', { name: '本人です（ログインをつなぐ）' }).click()
      await f.page.getByText(/確認しました。お客様の画面が切り替わったら/).waitFor()
      await bill.waitFor()
      assert.equal(f.calls.filter(n => n === 'staff_approve_store_access').length, 1)
      await f.page.getByRole('button', { name: /次のお客様/ }).first().click()
      await read({ type: 'ginjiro-member', userId: user, name: '試験会員', n: 1 })
      await f.page.getByText('お客様のログインがまだです').waitFor()
      await bill.waitFor()
      await f.page.getByRole('button', { name: 'もう一度読み取る' }).click()
      await read({ type: 'ginjiro-member', userId: user, name: '試験会員', a: storeRequestId.replace('c1', 'c2') })
      await f.page.getByRole('button', { name: '今回はしない' }).click()
      await bill.waitFor()
      await f.page.getByRole('button', { name: /次のお客様/ }).first().click()
      await read({ type: 'ginjiro-handover', a: storeRequestId })
      await f.page.getByText(/引き継ぎ用のQRです/).waitFor()
    } finally { await f.close() }
  },
  // 会員復旧：会員番号を付け替えずにつなぐ。通信の失敗を「見つかりません」と言わない
  async staffHandover(browser) {
    const f = await openStaff(browser)
    try {
      await f.page.getByRole('button', { name: /^会員復旧/ }).click()
      await f.page.getByPlaceholder('名前を入力').fill('試験')
      state.searchDown = true
      await f.page.getByRole('button', { name: '検索', exact: true }).click()
      await f.page.getByText(/会員を探せませんでした/).waitFor()
      assert.equal(await f.page.getByText('該当する会員が見つかりません').count(), 0)
      state.searchDown = false
      await f.page.getByRole('button', { name: '検索', exact: true }).click()
      await f.page.getByRole('button', { name: /試験会員/ }).click()
      await f.page.getByRole('button', { name: '新端末のQRをスキャン' }).click()
      await f.page.getByPlaceholder('u-xxxxxx-xxxxxx').fill(JSON.stringify({ type: 'ginjiro-handover', a: storeRequestId }))
      await f.page.getByRole('button', { name: '確定', exact: true }).click()
      await f.page.getByText('この端末につなぎます').waitFor()
      await shot(f.page, 'staff-link')
      state.linkExpired = true
      await f.page.getByRole('button', { name: '本人です（つなぐ）' }).click()
      await f.page.getByText(/QRの期限が切れました/).waitFor()
      state.linkExpired = false
      await f.page.getByRole('button', { name: '本人です（つなぐ）' }).click()
      await f.page.getByText(/お客様の端末につなぎました/).waitFor()
      assert.equal(state.linkBody.p_request_id, storeRequestId)
      assert.equal(state.linkBody.p_user_id, user)
      assert.equal(f.calls.filter(n => n === 'staff_recover_member').length, 0)
    } finally { await f.close() }
  },
}

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.mp4': 'video/mp4', '.wav': 'audio/wave', '.m4a': 'audio/mp4',
}
const temp = await mkdtemp(join(tmpdir(), 'ginjiro-login-'))
const build = join(temp, 'build')
let browser
try {
  await promisify(execFile)(process.execPath, [join(repo, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'staging', '--outDir', build], {
    cwd: repo, windowsHide: true, env: { ...process.env, VITE_APP_ENV: 'staging', VITE_GIN_FLOW: 'true', VITE_SUPABASE_URL: SUPABASE, VITE_SUPABASE_ANON_KEY: 'synthetic-login-local', VITE_CUSTOMER_ACCESS_ENABLED: 'true' },
  })
  browser = await chromium.launch({ headless: true, channel: process.env.GACHA_CHROMIUM_CHANNEL || undefined })
  const only = process.argv.slice(2), names = Object.keys(cases).filter(n => !only.length || only.includes(n))
  const results = []
  for (const name of names) {
    try { await cases[name](browser); console.log('PASS ' + name); results.push(true) } catch (e) { console.error('FAIL ' + name, e.message); results.push(false) }
  }
  console.log(results.filter(Boolean).length + '/' + names.length + ' login cases passed')
  if (results.includes(false)) process.exitCode = 1
} finally {
  await browser?.close()
  if (!resolve(temp).startsWith(resolve(tmpdir()) + sep + 'ginjiro-login-')) throw new Error('Unexpected temporary build location')
  await rm(temp, { recursive: true, force: true })
}
