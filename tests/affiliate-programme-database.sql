-- Run only in a disposable database after the website and affiliate migrations.
begin;
do $$
declare admin_id uuid:=gen_random_uuid(); finance_id uuid:=gen_random_uuid(); a uuid; b uuid; code uuid;
  t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); expired uuid:=gen_random_uuid(); bank uuid; batch uuid; payment uuid; other_batch uuid;
  app uuid:=gen_random_uuid(); app2 uuid:=gen_random_uuid(); app3 uuid:=gen_random_uuid(); app4 uuid:=gen_random_uuid(); claim uuid:=gen_random_uuid();
  f jsonb; payload jsonb; saved jsonb; period date; next_period date; paid timestamptz:=now();
  h text:=repeat('a',64); h2 text:=repeat('b',64); h3 text:=repeat('c',64); h4 text:=repeat('d',64);
begin
  if has_table_privilege('anon','public.icsh_affiliate_bank_details','select')
     or has_table_privilege('authenticated','public.icsh_affiliate_directory','select')
     or has_function_privilege('authenticated','public.icsh_affiliate_finance(uuid,uuid,text,jsonb)','execute') then
    raise exception 'Browser roles can access private affiliate data or operations';
  end if;
  insert into auth.users(id) values(admin_id),(finance_id);
  insert into public.icsh_affiliate_users values(admin_id,'administrator'),(finance_id,'finance');
  if (select enabled from public.icsh_affiliate_settings where id) then raise exception 'Installed with public activation enabled';end if;
  update public.icsh_affiliate_settings set enabled=true,public_visible=true,terms_approved=true,starts_at=now()-interval '1 day' where id;
  perform public.icsh_affiliate_issue_token(t,h,'affiliate@example.invalid');
  if public.icsh_affiliate_application(t,h2,'12345','affiliate@example.invalid','Example Affiliate','07700900001',current_date+50,'2027-01-01-v1')<>'invalid' then raise exception 'Incorrect token accepted';end if;
  if public.icsh_affiliate_application(t,h,'12345','affiliate@example.invalid','Example Affiliate','07700900001',current_date+50,'2027-01-01-v1')<>'pending' then raise exception 'Application failed';end if;
  if public.icsh_affiliate_application(t,h,'12345','affiliate@example.invalid','Example Affiliate','07700900001',current_date+50,'2027-01-01-v1')<>'invalid' then raise exception 'Application token was reused';end if;
  perform public.icsh_affiliate_issue_token(expired,h4,'affiliate@example.invalid');
  update public.icsh_affiliate_tokens set expires_at=now()-interval '1 second' where id=expired;
  if public.icsh_affiliate_application(expired,h4,'12345','affiliate@example.invalid','Example Affiliate','07700900001',current_date+50,'2027-01-01-v1')<>'invalid' then raise exception 'Expired token accepted';end if;
  select id into a from public.icsh_affiliates where email='affiliate@example.invalid';
  insert into public.icsh_affiliates(bigin_member_id,email,full_name,mobile,terms_version) values('67890','other@example.invalid','Other Affiliate','07700900002','2027-01-01-v1') returning id into b;
  perform public.icsh_affiliate_manage(admin_id,b,'reject','{"note":"Fictional test applicant"}');
  begin
    perform public.icsh_affiliate_manage(admin_id,a,'approve',jsonb_build_object('active',false,'code','ICSH-REF-CHECK'));
    raise exception 'Inactive affiliate approved';
  exception when invalid_parameter_value then null;end;
  perform public.icsh_affiliate_manage(admin_id,a,'approve',jsonb_build_object('active',true,'expiry',current_date+50,'code','ICSH-REF-CHECK','tokenId',t2,'tokenHash',h2));
  select id into code from public.icsh_affiliate_codes where affiliate_id=a and not active;
  if code is null or (select status from public.icsh_affiliates where id=b)<>'rejected' then raise exception 'Application decision or inactive code failed';end if;
  if not public.icsh_affiliate_submit_bank(t2,h2,'affiliate@example.invalid','crypted-test-fixture','0024') then raise exception 'Bank submission failed';end if;
  if public.icsh_affiliate_submit_bank(t2,h2,'affiliate@example.invalid','crypted-test-fixture','0024') then raise exception 'Bank link replay accepted';end if;
  select id into bank from public.icsh_affiliate_bank_details where affiliate_id=a;
  begin
    perform public.icsh_affiliate_manage(admin_id,a,'verify_bank',jsonb_build_object('bankId',bank));
    raise exception 'Non-finance administrator verified banking details';
  exception when insufficient_privilege then null;end;
  perform public.icsh_affiliate_manage(admin_id,a,'activate',jsonb_build_object('active',true,'expiry',current_date+50));
  f:=jsonb_build_object('affiliateId',a,'codeId',code,'originalFee',2000,'discount',200,'discountRate',1000,'commissionRate',1000,'validationDays',14);
  payload:=jsonb_build_object('kind','new','email','referred@example.invalid','mobile','07700900003','firstName','New','lastName','Member','referral',f);
  begin
    perform public.icsh_affiliate_save_membership(app,h,h2,jsonb_set(payload,'{email}','"affiliate@example.invalid"'),'standard',1800,'awaiting_payment','live');
    raise exception 'Self-referral was accepted';
  exception when sqlstate 'P2100' then null;end;
  begin
    perform public.icsh_affiliate_save_membership(app,h,h2,jsonb_set(payload,'{kind}','"renewal"'),'standard',1800,'awaiting_payment','live');
    raise exception 'Excluded renewal was accepted';
  exception when sqlstate 'P2100' then null;end;
  begin
    perform public.icsh_affiliate_save_membership(app,h,h2,payload,'student',1800,'awaiting_payment','live');
    raise exception 'Student referral was accepted';
  exception when sqlstate 'P2100' then null;end;
  begin
    perform public.icsh_affiliate_save_membership(app,h,h2,payload,'standard',1799,'awaiting_payment','live');
    raise exception 'Altered checkout price was accepted';
  exception when sqlstate 'P2100' then null;end;
  saved:=public.icsh_affiliate_save_membership(app,h,h2,payload,'standard',1800,'awaiting_payment','live');
  if saved->>'created'<>'true' then raise exception 'No saved referral';end if;
  saved:=public.icsh_affiliate_save_membership(app,h,h2,payload,'standard',1800,'awaiting_payment','live');
  if saved->>'created'<>'false' then raise exception 'Duplicate referral';end if;
  perform public.icsh_affiliate_manage(admin_id,a,'deactivate','{}');
  begin
    perform public.icsh_affiliate_save_membership(app2,h3,h4,jsonb_set(payload,'{email}','"disabled@example.invalid"'),'standard',1800,'awaiting_payment','live');
    raise exception 'Inactive code was accepted';
  exception when sqlstate 'P2100' then null;end;
  perform public.icsh_affiliate_manage(admin_id,a,'activate',jsonb_build_object('active',true,'expiry',current_date+50));
  if (public.icsh_membership_payment_prepare(app,'acct_AffiliateTest','live')->>'amount')::integer<>1800 then raise exception 'Wrong checkout amount';end if;
  perform public.icsh_membership_payment_record(app,'acct_AffiliateTest','live','cs_live_affiliateFixture','evt_FailureAffiliate','checkout.session.async_payment_failed','failed',1800);
  if exists(select 1 from public.icsh_affiliate_commissions where application_id=app) then raise exception 'Failed payment created commission';end if;
  perform public.icsh_membership_payment_record(app,'acct_AffiliateTest','live','cs_live_affiliateFixture','evt_PaidAffiliate','checkout.session.completed','paid',1800,'pi_Affiliate','ch_Affiliate',paid);
  perform public.icsh_membership_payment_record(app,'acct_AffiliateTest','live','cs_live_affiliateFixture','evt_PaidAffiliate','checkout.session.completed','paid',1800,'pi_Affiliate','ch_Affiliate',paid);
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app)<>'pending_verification' then raise exception 'Commission not awaiting Bigin activation';end if;
  perform public.icsh_membership_activation_claim(app,'acct_AffiliateTest',claim);
  perform public.icsh_membership_activation_bind(app,claim,'123457');
  perform public.icsh_membership_activation_finish(app,claim,'active');
  if (select earned_pence from public.icsh_affiliate_commissions where application_id=app)<>180 then raise exception 'Expected £1.80 commission';end if;
  if (select count(*) from public.icsh_affiliate_mail where event_key='referral:'||app)<>1 then raise exception 'Commission email was not queued exactly once';end if;
  period:=(date_trunc('month',now() at time zone 'Europe/London')-interval '2 months')::date;
  next_period:=(period+interval '1 month')::date;
  update public.icsh_affiliate_commissions set eligible_at=period+20 where application_id=app;
  batch:=public.icsh_affiliate_finance(finance_id,null,'prepare',jsonb_build_object('period',period));
  if exists(select 1 from public.icsh_affiliate_payments where batch_id=batch) then raise exception 'Unverified bank details allowed in batch';end if;
  perform public.icsh_affiliate_manage(finance_id,a,'verify_bank',jsonb_build_object('bankId',bank));
  perform public.icsh_affiliate_finance(finance_id,null,'prepare',jsonb_build_object('period',period));
  if exists(select 1 from public.icsh_affiliate_payments where batch_id=batch) then raise exception 'Commission at the exclusive cutoff should carry forward';end if;
  update public.icsh_affiliate_commissions set eligible_at=period+19 where application_id=app;
  perform public.icsh_affiliate_finance(finance_id,null,'prepare',jsonb_build_object('period',period));
  perform public.icsh_affiliate_finance(finance_id,batch,'submit_batch','{}');
  perform public.icsh_affiliate_finance(finance_id,batch,'approve_batch','{}');
  select id into payment from public.icsh_affiliate_payments where batch_id=batch and status='scheduled' and amount_pence=180;
  if payment is null then raise exception 'Eligible batch item not scheduled';end if;
  begin
    perform public.icsh_affiliate_finance(finance_id,payment,'confirm_transfer',jsonb_build_object('actualDate',current_date,'reference','AFFILIATE-TEST'));
    raise exception 'Payment recorded without a transfer reservation';
  exception when invalid_parameter_value then null;end;
  perform public.icsh_affiliate_manage(finance_id,a,'require_bank_update',jsonb_build_object('bankId',bank));
  begin
    perform public.icsh_affiliate_finance(finance_id,payment,'start_transfer','{}');
    raise exception 'Transfer started after its bank details needed re-verification';
  exception when invalid_parameter_value then null;end;
  perform public.icsh_affiliate_manage(finance_id,a,'verify_bank',jsonb_build_object('bankId',bank));
  perform public.icsh_affiliate_finance(finance_id,payment,'start_transfer','{}');
  perform public.icsh_affiliate_finance(finance_id,payment,'confirm_transfer',jsonb_build_object('actualDate',current_date,'reference','AFFILIATE-TEST'));
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app)<>'paid' then raise exception 'Confirmed transfer not reflected';end if;
  other_batch:=public.icsh_affiliate_finance(finance_id,null,'prepare',jsonb_build_object('period',next_period));
  if exists(select 1 from public.icsh_affiliate_payments where batch_id=other_batch) then raise exception 'Paid commission scheduled twice';end if;
  perform public.icsh_membership_payment_record(app,'acct_AffiliateTest','live','cs_live_affiliateFixture','evt_PartialAffiliate','charge.refunded','partially_refunded',1800,'pi_Affiliate','ch_Affiliate',paid,300);
  if (select earned_pence from public.icsh_affiliate_commissions where application_id=app)<>150 or (select amount from public.icsh_affiliate_balances(now()) where application_id=app)<>-30 then raise exception 'Partial refund did not adjust paid balance';end if;
  perform public.icsh_membership_payment_record(app,'acct_AffiliateTest','live','cs_live_affiliateFixture','evt_DisputeAffiliate','charge.dispute.created','disputed',1800,'pi_Affiliate','ch_Affiliate',paid,300);
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app)<>'on_hold' then raise exception 'Dispute did not hold unpaid balance';end if;
  perform public.icsh_affiliate_record_dispute(app,'dp_Fixture','pi_Affiliate','ch_Affiliate','lost',1500);
  perform public.icsh_affiliate_record_dispute(app,'dp_Fixture','pi_Affiliate','ch_Affiliate','lost',1500);
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app)<>'reversed' or (select qualified from public.icsh_affiliate_referral_report where application_id=app) then raise exception 'Chargeback did not reverse commission';end if;
  f:=f||'{"originalFee":1500,"discount":150}';
  payload:=payload||jsonb_build_object('email','pensioner@example.invalid','mobile','07700900004','referral',f);
  perform public.icsh_affiliate_save_membership(app3,h3,h4,payload,'pensioner',1350,'awaiting_payment','live');
  if (public.icsh_membership_payment_prepare(app3,'acct_AffiliateTest','live')->>'amount')::integer<>1350 then raise exception 'Incorrect pensioner checkout';end if;
  perform public.icsh_membership_payment_record(app3,'acct_AffiliateTest','live','cs_live_pensionerFixture','evt_PaidPensioner','checkout.session.completed','paid',1350,'pi_Pensioner','ch_Pensioner',paid);
  perform public.icsh_membership_activation_claim(app3,'acct_AffiliateTest',claim);
  perform public.icsh_membership_activation_bind(app3,claim,'123458');
  perform public.icsh_membership_activation_finish(app3,claim,'active');
  if (select earned_pence from public.icsh_affiliate_commissions where application_id=app3)<>135 then raise exception 'Expected £1.35 commission';end if;
  perform public.icsh_membership_payment_record(app3,'acct_AffiliateTest','live','cs_live_pensionerFixture','evt_DisputePensioner','charge.dispute.created','disputed',1350,'pi_Pensioner','ch_Pensioner',paid);
  perform public.icsh_affiliate_record_dispute(app3,'dp_Pensioner','pi_Pensioner','ch_Pensioner','won',1350);
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app3)<>'unpaid' then raise exception 'Won dispute did not release commission';end if;
  perform public.icsh_membership_payment_record(app3,'acct_AffiliateTest','live','cs_live_pensionerFixture','evt_RefundPensioner','charge.refunded','refunded',1350,'pi_Pensioner','ch_Pensioner',paid,1350);
  if (select commission_status from public.icsh_affiliate_referral_report where application_id=app3)<>'reversed' then raise exception 'Full refund did not reverse commission';end if;

  perform public.icsh_membership_application_save(app4,h2,h3,payload-'referral'||'{"email":"standard@example.invalid","mobile":"07700900005"}','standard',2000,'awaiting_payment','live');
  if (public.icsh_membership_payment_prepare(app4,'acct_AffiliateTest','live')->>'amount')::integer<>2000 then raise exception 'Existing non-affiliate checkout changed';end if;
end $$;
rollback;
