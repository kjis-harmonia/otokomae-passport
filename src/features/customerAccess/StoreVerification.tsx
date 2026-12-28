import {useState} from 'react'
import {approveStoreAccess, type StoreAccessMode} from './storeAccess'
import {CUSTOMER_ACCESS_ENABLED} from './passkeys'
import './customerAccess.css'

export function StoreRequestNotice({mode,error,onRefresh}:{mode:StoreAccessMode;error:string;onRefresh:()=>void}){
  if(!CUSTOMER_ACCESS_ENABLED||mode==='verified')return null
  return <section className="customer-access access-settings" aria-label="来店時の本人確認">
    {/* 11/10 夜の点検：家で開いた初めての方にも「確認を待っています。この画面のままで」と出て、何か止まっているように見えた → どこで見ても正しい言い方に */}
    <h2><span style={{display:'inline-block'}}>AI予約は、</span><span style={{display:'inline-block'}}>初回のご来店のあとから</span></h2>
    <p>ご来店のときに、この会員QRをスタッフにお見せください。<span style={{display:'inline-block'}}>確認が済むと、AI予約ができます。</span></p>
    {error?<><p role="alert" className="access-error">{error}</p><button type="button" className="access-secondary" onClick={onRefresh}>確認用QRを更新</button></>:<p role="status" className="access-hint">読み取りが済むと、自動で切り替わります。</p>}
  </section>
}

/** 本人確認。押し忘れると、お客様はログインできないまま帰ってしまう（12/28 伊達様）ので、「本人です」か「今回はしない」を選ぶまでお会計を出さない */
export function StaffStoreApproval({requestId,userId,memberName,staffName,onResolved}:{requestId:string;userId:string;memberName:string;staffName:string;onResolved:()=>void}){
  const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState('')
  if(!CUSTOMER_ACCESS_ENABLED)return null
  return <section className="store-staff-approval" data-guide="store-approval" aria-label="お客様の本人確認">
    <h2>{done?'本人確認':`${memberName}様ご本人ですか？`}</h2>
    {done?<p role="status" data-guide="store-approved">確認しました。お客様の画面が切り替わったら、Face IDなどを設定してもらってください。</p>:<>
      <p>お客様のアプリにログインをつなぎ、AI予約を使えるようにします。</p>
      <button type="button" data-guide="store-approve" disabled={busy||!staffName.trim()} onClick={()=>{
        if(busy)return
        setBusy(true);setError('')
        void approveStoreAccess(requestId,userId,staffName).then(()=>{setDone(true);onResolved()}).catch(()=>setError('確認できませんでした。お客さまのQRを更新して読み取り直してください。')).finally(()=>setBusy(false))
      }}>{busy?'確認しています…':'本人です（ログインをつなぐ）'}</button>
      <button type="button" className="store-approve-skip" data-guide="store-approve-skip" disabled={busy} onClick={onResolved}>今回はしない</button>
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>
}
