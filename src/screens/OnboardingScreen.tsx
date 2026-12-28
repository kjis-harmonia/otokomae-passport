import {CUSTOMER_ACCESS_ENABLED} from '../features/customerAccess/passkeys'
import {PasskeyLoginButton} from '../features/customerAccess/CustomerAccess'
import {loadMemberStatus} from '../utils/storage'
import {useStoreRequest} from '../features/customerAccess/storeAccess'
import {QRCodeSVG} from 'qrcode.react'
import {SHOP_PHONE_TEL} from '../data/wallet'
import { useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { MemberStatus } from '../data/brand'
import type { TicketRow } from '../data/ticket'
import { setStoredValue, ONBOARDING_DONE_KEY, ONBOARDING_NAME_KEY } from '../utils/storage'
import { getUserId, getMemberIssuedAt } from '../utils/userId'
import { completeCustomerOnboarding } from '../utils/ticketStore'
import { RpcError } from '../utils/staffSession'
import { normalizePhone, saveContact } from '../utils/customerContact'

type Step = 0 | 1 | 2

export interface OnboardingDonePayload {
  hasVisitedBefore: boolean
  welcomeCouponIssued: boolean
  ticket: TicketRow | null
}

interface Props {
  memberStatus: MemberStatus
  onDone: (nextStatus: MemberStatus, payload?: OnboardingDonePayload) => void
}

const slideVariants = {
  enter: { opacity: 0, x: 36 },
  center: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -36 },
}

const SERIF = '"Shippori Mincho","Noto Serif JP","Hiragino Mincho ProN","Yu Mincho",serif'

function onboardingErrorMessage(err: unknown): string {
  const code = err instanceof RpcError ? err.code : ''
  const message = err instanceof Error ? err.message : ''
  let detail = ''
  if (err instanceof RpcError && err.detail) {
    try {
      detail = typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail)
    } catch {
      detail = String(err.detail)
    }
  }
  const text = `${code} ${message} ${detail}`.toLowerCase()

  if (
    text.includes('complete_customer_onboarding') ||
    text.includes('pgrst202') ||
    text.includes('42883') ||
    text.includes('could not find the function') ||
    (text.includes('function') && text.includes('does not exist'))
  ) {
    return 'ただいま登録できません。お手数ですが、お店にお声がけください。'
  }

  return '登録に失敗しました。通信状態を確認して、もう一度お試しください。'
}

function ChoiceButton({
  children,
  onClick,
}: {
  children: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: '100%',
        minWidth: 0,
        minHeight: 'clamp(50px, 8.2svh, 58px)',
        padding: '10px 8px',
        borderRadius: 16,
        border: '1px solid rgba(212,175,55,0.42)',
        background: 'linear-gradient(160deg, rgba(10,5,3,0.97), rgba(18,9,7,0.96))',
        color: '#F2E6C8',
        boxShadow: 'inset 0 1px 0 rgba(242,230,200,0.06), 0 10px 26px rgba(0,0,0,0.28)',
        fontFamily: SERIF,
        fontSize: 'clamp(15px, 4.4vw, 17px)',
        fontWeight: 800,
        lineHeight: 1.2,
        letterSpacing: '0.12em',
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      {children}
    </button>
  )
}

/** 金の枠の入力欄（選択中は枠が回る） */
function GoldField({
  focused, onFocus, onBlur, value, onChange, onEnter, placeholder, ariaLabel, type = 'text', inputMode, autoComplete, maxLength, disabled,
}: {
  focused: boolean
  onFocus: () => void
  onBlur: () => void
  value: string
  onChange: (v: string) => void
  onEnter?: () => void
  placeholder: string
  ariaLabel: string
  type?: 'text' | 'tel'
  inputMode?: 'text' | 'tel'
  autoComplete?: string
  maxLength: number
  disabled: boolean
}) {
  return (
    <label style={{ display: 'block', marginBottom: 'clamp(12px, 2.4svh, 16px)' }}>
    {/* 入力欄の名前（薄い例文だけに頼らず、何を入れる欄かを常に見せる） */}
    <span style={{
      display: 'block', marginBottom: 6, paddingLeft: 4,
      fontFamily: SERIF, fontSize: 'clamp(13px, 3.7vw, 14px)', letterSpacing: '0.06em',
      color: 'rgba(242,230,200,0.86)',
    }}>
      {ariaLabel}
    </span>
    <div style={{
      position: 'relative', borderRadius: 16,
      padding: focused ? '2px' : '1.5px',
      background: focused ? 'transparent' : 'rgba(212,175,55,0.48)',
    }}>
      {focused && (
        <div aria-hidden style={{ position: 'absolute', inset: 0, borderRadius: 16, overflow: 'hidden', zIndex: 0 }}>
          <div style={{
            position: 'absolute', top: '50%', left: '50%',
            width: '280%', height: '280%',
            background: 'conic-gradient(from 0deg at 50% 50%, #5c0f1a 0deg, #C9A24A 75deg, #F0E4C0 150deg, #C9A24A 225deg, #5c0f1a 310deg, #5c0f1a 360deg)',
            animation: 'gjConicSpin 3s linear infinite',
          }} />
        </div>
      )}
      <input
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        aria-label={ariaLabel}
        className="gj-name-input"
        value={value}
        onChange={e => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={e => { if (e.key === 'Enter') onEnter?.() }}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        style={{
          position: 'relative', zIndex: 1,
          display: 'block', width: '100%', boxSizing: 'border-box',
          padding: 'clamp(15px, 3.8svh, 18px) clamp(16px, 5vw, 22px)',
          background: 'rgba(10,5,3,0.97)',
          border: 'none',
          borderRadius: 13,
          color: '#F2E6C8',
          fontSize: 'clamp(17px, 5vw, 20px)',
          fontFamily: SERIF,
          letterSpacing: '0.08em',
          textShadow: value ? '0 0 14px rgba(212,175,55,0.20)' : 'none',
          caretColor: '#C9A24A',
          outline: 'none',
        }}
      />
    </div>
    </label>
  )
}

/** アプリを入れ直した・機種変更した方：お店で見せるQR。スタッフが会員を選ぶと、自動でログインになる（12/28：「店頭へ」と言いながら、見せるQRが無かった） */
function HandoverQr(){
  const [open,setOpen]=useState(false)
  const request=useStoreRequest(open,true)
  if(!open)return <button type="button" className="access-secondary" onClick={()=>setOpen(true)}>Face IDが未設定の方：お店で引き継ぐ</button>
  return <div className="access-handover" role="group" aria-label="お店で引き継ぐQR">
    {request.request?<><QRCodeSVG value={JSON.stringify({type:'ginjiro-handover',a:request.request.id})} size={200} level="M" marginSize={2} aria-label="引き継ぎ用QR"/>
      <p><strong>この画面をスタッフにお見せください</strong></p>
      <p className="access-hint">前の会員情報を、この端末におつなぎします。チケットもご予約も、そのまま使えます。</p></>
      :request.error?<><p role="alert" className="access-error">{request.error}</p><button type="button" className="access-secondary" onClick={request.refresh}>もう一度用意する</button></>
      :<p role="status">QRを用意しています…</p>}
    <p className="access-hint">ご来店までのご予約は、<a href={SHOP_PHONE_TEL}>お電話</a>でどうぞ。</p>
  </div>
}

export function OnboardingScreen({ memberStatus, onDone }: Props) {
  const [step, setStep] = useState<Step>(0)
  const [hasVisitedBefore, setHasVisitedBefore] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [focusedField, setFocusedField] = useState<'name' | 'phone' | null>(null)
  const [authBusy,setAuthBusy]=useState(false)
  const [submitting, setSubmitting] = useState(false)
  const submitInFlight = useRef(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const trimmedName = name.trim()

  function handleStart() {
    // 音楽は自動で流さない（聞きたい人はホーム右上の♪から。10/24 慶一郎さん決定）
    setStep(1)
  }

  function handleChooseVisited(visited: boolean) {
    setHasVisitedBefore(visited)
    setSubmitError(null)
    setStep(2)
  }

  async function handleFinish() {
    if (submitInFlight.current||submitting||authBusy) return
    if (hasVisitedBefore === null) {
      setSubmitError('来店経験を選択してください。')
      setStep(1)
      return
    }
    if (!trimmedName) {
      setSubmitError('お名前を入力してください。')
      return
    }
    if (!normalizePhone(phone)) {
      setSubmitError('電話番号を確認してください（例：090-1234-5678）。')
      return
    }

    submitInFlight.current = true
    setSubmitting(true)
    setSubmitError(null)

    try {
      const userId = getUserId()
      getMemberIssuedAt()
      const result = await completeCustomerOnboarding(userId, trimmedName, hasVisitedBefore)
      // 連絡先（本名・電話番号）。会員登録は済んでいるので、ここで失敗しても入場は止めない（次の起動で送り直す）
      await saveContact(trimmedName, phone).catch(err => console.warn('[Onboarding] contact not saved:', err))
      const nextStatus: MemberStatus = { ...memberStatus, memberName: trimmedName }
      setStoredValue(ONBOARDING_DONE_KEY, true)
      setStoredValue(ONBOARDING_NAME_KEY, trimmedName)
      onDone(nextStatus, {
        hasVisitedBefore,
        welcomeCouponIssued: result.welcomeCouponIssued,
        ticket: result.ticket,
      })
    } catch (err) {
      console.error('[Onboarding] failed:', err)
      setSubmitError(onboardingErrorMessage(err))
      submitInFlight.current = false
      setSubmitting(false)
    }
  }

  if(CUSTOMER_ACCESS_ENABLED)return <main className="customer-access access-welcome">
    {/* 初めて開く方がほとんどなので「はじめての登録」を先に、ログインは下の「すでに会員の方」へ（11/10 夜の点検：ログインと長い説明が先で迷った） */}
    <header><img className="access-logo" src="/images/logo-ginjiro.png" alt="二代目 銀二郎" /><h1>銀二郎へようこそ</h1><p>お名前と電話番号で、すぐに始められます。</p></header>
    <form onSubmit={event=>{event.preventDefault();void handleFinish()}}>
      <h2>はじめての登録</h2>
      <label htmlFor="access-name">お名前</label><input id="access-name" autoComplete="name" value={name} maxLength={20} required disabled={submitting||authBusy} onChange={event=>setName(event.target.value)}/>
      <label htmlFor="access-phone">電話番号</label><input id="access-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={16} required disabled={submitting||authBusy} onChange={event=>setPhone(event.target.value)}/>
      <fieldset disabled={submitting||authBusy}><legend>銀二郎へのご来店は初めてですか？</legend><div className="access-radio"><label><input type="radio" name="first-visit" required checked={hasVisitedBefore===false} onChange={()=>setHasVisitedBefore(false)}/>初めて</label><label><input type="radio" name="first-visit" required checked={hasVisitedBefore===true} onChange={()=>setHasVisitedBefore(true)}/>来店したことがある</label></div></fieldset>
      {hasVisitedBefore===true&&<p className="access-hint">このアプリに登録したことがある方は、登録し直さずに、下の「すでに会員の方」へ。チケットが分かれてしまいます。</p>}
      {submitError&&<p role="alert" className="access-error">{submitError}</p>}
      <button className="access-primary" disabled={submitting||authBusy} type="submit">{submitting?'登録しています…':'登録して始める'}</button>
    </form>
    <section className="access-returning" aria-label="すでに会員の方">
      <h2>すでに会員の方</h2>
      <p className="access-hint">Face IDなどを設定済みなら、入力なしで入れます。</p>
      <PasskeyLoginButton quiet disabled={submitting||authBusy} onBusyChange={setAuthBusy} onSignedIn={()=>onDone(loadMemberStatus())}/>
      {/* 同じ電話番号でも会員は二重にできてしまうので、Face ID の無い会員さんは登録し直さずお店で引き継ぐ */}
      <HandoverQr/>
    </section>
  </main>

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className="app-shell flex flex-col w-full mx-auto relative"
      style={{
        minHeight: '100dvh',
        height: 'auto',
        maxWidth: '100vw',
        overflowX: 'hidden',
        overflowY: 'auto',
        boxSizing: 'border-box',
        background:
          step === 0
            ? '#000'
            : 'radial-gradient(circle at 50% 0%, rgba(139,26,42,0.14), transparent 38%), linear-gradient(160deg, #080706 0%, #0a0909 48%, #0e0708 100%)',
      }}
    >
      {step > 0 && (
        <div
          className="flex justify-center gap-2 shrink-0"
          style={{
            paddingTop: 'max(22px, calc(env(safe-area-inset-top, 0px) + clamp(22px, 5.8svh, 44px)))',
            paddingBottom: 'clamp(16px, 3.4svh, 28px)',
          }}
        >
          {([1, 2] as const).map((i) => (
            <div
              key={i}
              style={{
                width: i === step ? 22 : 6,
                height: 6,
                borderRadius: 3,
                background:
                  i === step
                    ? 'linear-gradient(90deg, #C9A227, #E8C547)'
                    : 'rgba(255,255,255,0.1)',
                transition: 'all 0.35s ease',
              }}
            />
          ))}
        </div>
      )}

      <div
        className="flex-1 relative"
        style={{
          minHeight: 0,
          overflowX: 'hidden',
          overflowY: step === 0 ? 'hidden' : 'visible',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div
              key={0}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage: "url('/images/ginjiro-splash.png')",
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.30) 45%, rgba(0,0,0,0.82) 100%)',
                  pointerEvents: 'none',
                  zIndex: 1,
                }}
              />

              <style>{`
                @keyframes gjSplashShimmer {
                  0% { background-position: -200% center; }
                  100% { background-position: 200% center; }
                }
              `}</style>
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bottom: 'calc(env(safe-area-inset-bottom, 0px) + 124px)',
                  width: 'min(78vw, 320px)',
                  textAlign: 'center',
                  zIndex: 2,
                  pointerEvents: 'none',
                }}
              >
                <p
                  style={{
                    fontSize: 12,
                    lineHeight: 1.6,
                    letterSpacing: '0.04em',
                    display: 'inline-block',
                    background:
                      'linear-gradient(90deg, rgba(212,175,55,0.85) 0%, rgba(255,250,210,0.97) 44%, rgba(255,255,255,0.95) 50%, rgba(255,250,210,0.97) 56%, rgba(212,175,55,0.85) 100%)',
                    backgroundSize: '200% auto',
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: 'transparent',
                    animation: 'gjSplashShimmer 3s linear infinite',
                  }}
                >
                  男前の準備をしてからお進みください。
                </p>
              </div>

              <button
                type="button"
                onClick={handleStart}
                style={{
                  position: 'absolute',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bottom: 'calc(env(safe-area-inset-bottom, 0px) + 56px)',
                  width: 'min(78vw, 320px)',
                  height: 52,
                  background: 'rgba(0, 0, 0, 0.55)',
                  border: '1px solid #8A6E3C',
                  color: '#C9A24A',
                  fontFamily: SERIF,
                  letterSpacing: '0.15em',
                  fontSize: 15,
                  borderRadius: 10,
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  cursor: 'pointer',
                  zIndex: 2,
                }}
              >
                始める
              </button>

              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bottom: 'calc(env(safe-area-inset-bottom, 0px) + 32px)',
                  display: 'flex',
                  gap: 8,
                  zIndex: 2,
                }}
              >
                {([0, 1, 2] as const).map((i) => (
                  <div
                    key={i}
                    style={{
                      width: i === 0 ? 22 : 6,
                      height: 6,
                      borderRadius: 3,
                      background: i === 0 ? '#C9A24A' : 'rgba(212,175,55,0.25)',
                    }}
                  />
                ))}
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key={1}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32 }}
              style={{
                position: 'relative',
                width: '100%',
                flex: '1 1 auto',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: 'clamp(8px, 2.4svh, 22px) 0 max(24px, calc(env(safe-area-inset-bottom, 0px) + 24px))',
                boxSizing: 'border-box',
              }}
            >
              <style>{`
                @keyframes gjStepAura {
                  0%, 100% { opacity: 0.62; transform: scale(1.00); }
                  50% { opacity: 0.90; transform: scale(1.07); }
                }
              `}</style>

              <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
                <div style={{
                  position: 'absolute', top: '12%', left: '5%', right: '5%', height: '44%',
                  background: 'radial-gradient(ellipse at 50% 38%, rgba(74,14,23,0.68) 0%, rgba(40,5,12,0.36) 44%, transparent 70%)',
                  animation: 'gjStepAura 7s ease-in-out infinite',
                }} />
                <div style={{
                  position: 'absolute', bottom: '4%', left: '22%', right: '22%', height: '28%',
                  background: 'radial-gradient(ellipse at 50% 62%, rgba(60,10,18,0.36) 0%, transparent 68%)',
                  animation: 'gjStepAura 7s ease-in-out infinite',
                  animationDelay: '-3.5s',
                }} />
              </div>

              <div
                style={{
                  position: 'relative',
                  zIndex: 10,
                  width: '100%',
                  maxWidth: 430,
                  margin: '0 auto',
                  padding: '0 clamp(16px, 5vw, 28px)',
                  boxSizing: 'border-box',
                }}
              >
                <p style={{
                  fontSize: 'clamp(11px, 3.1vw, 12px)', letterSpacing: '0.28em', textTransform: 'uppercase',
                  color: 'rgba(212,175,55,0.78)', textAlign: 'center',
                  fontFamily: 'monospace', marginBottom: 'clamp(24px, 5.6svh, 38px)',
                }}>
                  Step 2 / 3
                </p>

                <h2 style={{
                  fontFamily: SERIF,
                  fontSize: 'clamp(23px, 6.9vw, 30px)',
                  fontWeight: 700,
                  color: '#F2E6C8',
                  letterSpacing: '0.06em',
                  lineHeight: 1.5,
                  textAlign: 'center',
                  textShadow: '0 2px 28px rgba(0,0,0,0.88)',
                  margin: '0 auto clamp(26px, 5.2svh, 34px)',
                  maxWidth: 392,
                  overflowWrap: 'normal',
                  wordBreak: 'keep-all',
                }}>
                  <span style={{ display: 'block', whiteSpace: 'nowrap' }}>二代目銀二郎を</span>
                  <span style={{ display: 'block', whiteSpace: 'nowrap' }}>ご利用いただいたことは</span>
                  <span style={{ display: 'block', whiteSpace: 'nowrap' }}>ありますか？</span>
                </h2>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                    gap: 'clamp(10px, 3.2vw, 14px)',
                    width: '100%',
                  }}
                >
                  <ChoiceButton onClick={() => handleChooseVisited(true)}>はい</ChoiceButton>
                  <ChoiceButton onClick={() => handleChooseVisited(false)}>いいえ</ChoiceButton>
                </div>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key={2}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32 }}
              style={{
                position: 'relative',
                width: '100%',
                flex: '1 1 auto',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: 'clamp(8px, 2.4svh, 22px) 0 max(24px, calc(env(safe-area-inset-bottom, 0px) + 24px))',
                boxSizing: 'border-box',
              }}
            >
              <style>{`
                @keyframes gjStep2Aura {
                  0%, 100% { opacity: 0.62; transform: scale(1.00); }
                  50% { opacity: 0.90; transform: scale(1.07); }
                }
                @keyframes gjConicSpin {
                  from { transform: translate(-50%, -50%) rotate(0deg); }
                  to { transform: translate(-50%, -50%) rotate(360deg); }
                }
                @keyframes gjBtnShimmer {
                  0% { background-position: -200% center; }
                  100% { background-position: 200% center; }
                }
                .gj-name-input::placeholder {
                  color: rgba(242,230,200,0.38);
                  letter-spacing: 0.06em;
                }
              `}</style>

              <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
                <div style={{
                  position: 'absolute', top: '12%', left: '5%', right: '5%', height: '44%',
                  background: 'radial-gradient(ellipse at 50% 38%, rgba(74,14,23,0.68) 0%, rgba(40,5,12,0.36) 44%, transparent 70%)',
                  animation: 'gjStep2Aura 7s ease-in-out infinite',
                }} />
                <div style={{
                  position: 'absolute', bottom: '4%', left: '22%', right: '22%', height: '28%',
                  background: 'radial-gradient(ellipse at 50% 62%, rgba(60,10,18,0.36) 0%, transparent 68%)',
                  animation: 'gjStep2Aura 7s ease-in-out infinite',
                  animationDelay: '-3.5s',
                }} />
              </div>

              <div
                style={{
                  position: 'relative',
                  zIndex: 10,
                  width: '100%',
                  maxWidth: 430,
                  margin: '0 auto',
                  padding: '0 clamp(16px, 5vw, 28px)',
                  boxSizing: 'border-box',
                }}
              >
                <p style={{
                  fontSize: 'clamp(11px, 3.1vw, 12px)', letterSpacing: '0.28em', textTransform: 'uppercase',
                  color: 'rgba(212,175,55,0.78)', textAlign: 'center',
                  fontFamily: 'monospace', marginBottom: 'clamp(24px, 5.6svh, 38px)',
                }}>
                  Step 3 / 3
                </p>

                <h2 style={{
                  fontFamily: SERIF,
                  fontSize: 'clamp(23px, 6.9vw, 30px)',
                  fontWeight: 700,
                  color: '#F2E6C8',
                  letterSpacing: '0.06em',
                  lineHeight: 1.45,
                  textAlign: 'center',
                  textShadow: '0 2px 28px rgba(0,0,0,0.88)',
                  margin: '0 auto clamp(10px, 2.2svh, 14px)',
                  maxWidth: 392,
                  overflowWrap: 'normal',
                  wordBreak: 'keep-all',
                }}>
                  お名前とお電話番号
                </h2>

                <p style={{
                  fontSize: 'clamp(13px, 3.7vw, 15px)', letterSpacing: '0.04em', lineHeight: 1.8,
                  color: 'rgba(242,230,200,0.80)', textAlign: 'center',
                  fontFamily: SERIF, marginBottom: 'clamp(22px, 4.8svh, 32px)',
                }}>
                  本名でご登録ください。<br />
                  男前証の発行とご予約に使います。
                </p>

                <GoldField
                  focused={focusedField === 'name'}
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(null)}
                  value={name}
                  onChange={setName}
                  placeholder="例：田中　太郎"
                  ariaLabel="お名前（本名）"
                  autoComplete="name"
                  maxLength={20}
                  disabled={submitting||authBusy}
                />
                <GoldField
                  focused={focusedField === 'phone'}
                  onFocus={() => setFocusedField('phone')}
                  onBlur={() => setFocusedField(null)}
                  value={phone}
                  onChange={setPhone}
                  onEnter={() => { void handleFinish() }}
                  placeholder="例：090-1234-5678"
                  ariaLabel="電話番号"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={16}
                  disabled={submitting||authBusy}
                />

                {submitError && (
                  <p style={{
                    margin: '0 0 clamp(10px, 2.4svh, 14px)',
                    color: '#E06060',
                    fontSize: 'clamp(11px, 3.1vw, 12px)',
                    lineHeight: 1.6,
                    textAlign: 'center',
                  }}>
                    {submitError}
                  </p>
                )}

                <div style={{ position: 'relative', borderRadius: 15, overflow: 'hidden' }}>
                  <div aria-hidden style={{
                    position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none',
                    background: 'linear-gradient(90deg, transparent 0%, rgba(255,248,210,0.10) 44%, rgba(255,255,255,0.08) 50%, rgba(255,248,210,0.10) 56%, transparent 100%)',
                    backgroundSize: '200% auto',
                    animation: 'gjBtnShimmer 3s linear infinite',
                  }} />
                  <button
                    type="button"
                    onClick={() => { void handleFinish() }}
                    disabled={submitting||authBusy}
                    style={{
                      position: 'relative', zIndex: 1,
                      display: 'block', width: '100%',
                      minHeight: 'clamp(50px, 8.2svh, 58px)',
                      padding: 'clamp(14px, 3.6svh, 18px) 20px',
                      background: submitting
                        ? 'rgba(255,255,255,0.06)'
                        : 'linear-gradient(158deg, #3a0a12 0%, #6a1020 28%, #8B1A2A 55%, #6a1020 80%, #3a0a12 100%)',
                      border: '1px solid rgba(212,175,55,0.62)',
                      boxShadow: submitting
                        ? 'none'
                        : '0 10px 36px rgba(58,10,18,0.72), 0 2px 8px rgba(0,0,0,0.85), inset 0 1px 0 rgba(212,175,55,0.22), inset 0 -1px 0 rgba(0,0,0,0.4)',
                      borderRadius: 14,
                      color: submitting ? 'rgba(242,230,200,0.52)' : '#F2E6C8',
                      fontFamily: SERIF,
                      fontSize: 'clamp(14px, 4.2vw, 16px)',
                      fontWeight: 700,
                      letterSpacing: '0.18em',
                      cursor: submitting ? 'default' : 'pointer',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    {submitting ? '登録中...' : '入場'}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
