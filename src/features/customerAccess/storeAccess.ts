import {useEffect,useState} from 'react'
import {callRpc,callStaffRpc,RpcError} from '../../utils/staffSession'
import {clearCustomerSession,getCustomerSession} from '../../utils/customerSession'
import {getUserId} from '../../utils/userId'
import {adoptMember,CUSTOMER_ACCESS_ENABLED} from './passkeys'
import {useCustomerAccessSession} from './useCustomerAccessSession'
import {currentStoreRequest,sameStoreRequestOwner,validStoreRequest,type StoreRequest,type StoreRequestSnapshot} from './storeRequestState'

export type StoreAccessMode='checking'|'verified'|'unverified'|'unauthenticated'|'error'
export function useStoreAccess(){
  const session=useCustomerAccessSession()
  const [result,setResult]=useState<{session:string;verified:boolean;failed:boolean}|null>(null)
  const [tick,setTick]=useState(0)
  useEffect(()=>{
    if(!CUSTOMER_ACCESS_ENABLED||!session)return
    let alive=true
    const refresh=()=>{void callRpc<{verified:boolean}>('customer_store_access_status',{p_session:session}).then(r=>{if(alive)setResult({session,verified:r.verified===true,failed:false})}).catch(error=>{if(import.meta.env.DEV)console.warn('store_status_failed',error instanceof RpcError?error.code:'unexpected');if(!alive)return;if(error instanceof Error&&error.message.includes('customer_auth_required')&&getCustomerSession()===session){clearCustomerSession();window.dispatchEvent(new Event('ginjiro:customer-session-changed'))}else setResult({session,verified:false,failed:true})})}
    refresh();window.addEventListener('focus',refresh)
    return()=>{alive=false;window.removeEventListener('focus',refresh)}
  },[session,tick])
  const mode:StoreAccessMode=!CUSTOMER_ACCESS_ENABLED?'verified':!session?'unauthenticated':result?.session!==session?'checking':result.failed?'error':result.verified?'verified':'unverified'
  return {mode,refresh:()=>setTick(n=>n+1)}
}
/** enabled：確認用QRを用意する。link：会員のいない端末から元の会員へつなぐ（引き継ぎ用QR。返ってくる会員番号は端末の仮の番号と違ってよい） */
export function useStoreRequest(enabled:boolean,link=false){
  const session=useCustomerAccessSession(),userId=getUserId()
  const [snapshot,setSnapshot]=useState<StoreRequestSnapshot|null>(null),[tick,setTick]=useState(0)
  useEffect(()=>{
    if(!CUSTOMER_ACCESS_ENABLED||!enabled)return
    let alive=true,checking=false,expires=0
    const expectedSession=session
    const owner={session,userId,revision:tick}
    const currentMember=()=>getCustomerSession()===expectedSession&&getUserId()===userId
    const show=(request:StoreRequest|null,error:string)=>setSnapshot({...owner,request,error})
    let pending:StoreRequest|null=null
    async function poll(){
      if(!alive||checking||!pending||!currentMember())return
      // 期限（5分）が切れたら、画面を見ている間は自動で新しいQRにする（切れたQRを店頭で見せて止まらないように・12/28）
      if(Date.now()>=expires){if(!document.hidden){alive=false;setSnapshot(null);setTick(n=>n+1)}return}
      checking=true
      try{
        const member=await callRpc<{pending?:boolean;user_id:string;name:string;session:string}>('customer_store_access_claim',{p_request_id:pending.id,p_proof:pending.proof})
        if(!alive)return
        if(!currentMember()){alive=false;return}
        if(member.pending){show(pending,'');return}
        if(!link&&member.user_id!==pending.user_id)throw Error('wrong_member')
        if(getCustomerSession()!==expectedSession){alive=false;return}
        adoptMember(member);alive=false
        window.dispatchEvent(new Event('ginjiro:store-verified'))
      }catch(error){if(import.meta.env.DEV)console.warn('store_claim_failed',error instanceof RpcError?error.code:'unexpected');if(alive&&currentMember())show(pending,'確認できませんでした。QRを更新して、もう一度お試しください。')}
      finally{checking=false}
    }
    void callRpc<StoreRequest>('customer_store_access_start',{p_user_id:userId,p_session:session}).then(r=>{
      if(!alive||!currentMember())return
      if(!validStoreRequest(r,userId))throw Error('invalid_request')
      pending=r;expires=Date.now()+r.expires_in*1000;show(r,'');void poll()
    }).catch(()=>{if(alive&&currentMember())show(null,'確認用QRを準備できませんでした。通信を確認して更新してください。')})
    const timer=window.setInterval(()=>void poll(),2500)
    const visible=()=>{if(!document.hidden)void poll()}
    document.addEventListener('visibilitychange',visible)
    return()=>{alive=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);setSnapshot(previous=>previous&&sameStoreRequestOwner(previous,owner)?null:previous)}
  },[enabled,link,userId,session,tick])
  const current=currentStoreRequest(snapshot,{session,userId,revision:tick},CUSTOMER_ACCESS_ENABLED&&enabled)
  return {...current,refresh:()=>{setSnapshot(null);setTick(n=>n+1)}}
}
/** 引き継ぎ：新しい端末を、元の会員のまま（会員番号・予約・チケットを動かさず）つなぐ */
export function linkStoreRequest(requestId:string,userId:string,staffName:string){
  return callStaffRpc<{ok:boolean}>('staff_link_store_request',{p_request_id:requestId,p_user_id:userId,p_staff_name:staffName})
}
export function approveStoreAccess(requestId:string,userId:string,staffName:string){
  return callStaffRpc<{ok:boolean}>('staff_approve_store_access',{p_request_id:requestId,p_user_id:userId,p_staff_name:staffName})
}
