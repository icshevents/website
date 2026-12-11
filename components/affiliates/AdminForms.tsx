'use client';

import { useActionState, useEffect, useState, type ReactNode } from 'react';
import { affiliateAction } from '@/app/admin/affiliates/actions';
import { enableAuthenticator, signIn } from '@/app/admin/affiliates/access/actions';

export function AdminAction({ action,id,label,children,confirm }: {action:string;id?:string;label:string;children?:ReactNode;confirm?:string}) {
  const [result,submit,pending]=useActionState(affiliateAction,{});
  const [visible,setVisible]=useState(false);
  useEffect(()=>{if(result.bank)setVisible(true);},[result]);
  return <form action={submit} className="affiliate-form" onSubmit={event=>{if(confirm&&!window.confirm(confirm))event.preventDefault();}}>
    <input type="hidden" name="action" value={action}/>{id&&<input type="hidden" name="id" value={id}/>} {children}
    <button type="submit" className="button outline" disabled={pending}>{pending?'Saving…':label}</button>
    {result.message&&<p role={result.ok?'status':'alert'} className="affiliate-action-status">{result.message}</p>}
    {result.bank&&visible&&<div className="notice" role="status"><p>{result.bank.holder}</p><p>Sort code {result.bank.sortCode.replace(/(..)(..)(..)/,'$1-$2-$3')}</p><p>Account number {result.bank.account}</p>
      <button type="button" className="button outline" onClick={()=>setVisible(false)}>Hide bank details</button></div>}
  </form>;
}
export function AffiliateLogin() {
  const [state,submit,pending]=useActionState(signIn,{message:''});
  return <form action={submit} className="panel affiliate-form"><label>Email address<input name="email" type="email" autoComplete="username" required/></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required/></label><button className="button" disabled={pending}>{pending?'Signing in…':'Sign in'}</button>
    {state.message&&<p role="alert">{state.message}</p>}
  </form>;
}
export function FinanceAuthenticator({enrolled}:{enrolled:boolean}) {
  const [state,submit,pending]=useActionState(enableAuthenticator,{});
  const verify=enrolled||Boolean(state.factor);
  return <form action={submit} className="panel affiliate-form">
    {state.secret&&<p>Add an account named ICSH Affiliate Hub in your authenticator app using this setup key. <strong>{state.secret}</strong></p>}
    {verify ? <><input type="hidden" name="factor" value={state.factor??''}/><label>Authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" /></label></> :
      <input type="hidden" name="setup" value="yes"/>}
    <button className="button" disabled={pending}>{pending?'Please wait…':verify?'Verify authenticator':'Set up authenticator'}</button>
    {state.message&&<p role="alert">{state.message}</p>}
  </form>;
}
