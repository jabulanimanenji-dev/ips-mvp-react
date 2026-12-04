/* Fictional post-delivery work accounting and truthful non-settlement billing. */
export function financeStages(c){
 const stage=(label,actor,run,witnesses=[])=>({label,actor,run,witnesses});
 const approved='Fictional Finance confirmed the duration against the recorded editorial review outcome.';
 const rejected='Fictional Finance rejected the duplicate-scope estimate; it does not represent documented work.';
 const note='Fictional Finance confirmed that the accepted quote is nonpayable and no invoice, receipt, refund or payment exists.';
 const issue='Fictional Student requests a written explanation of the nonpayable quotation and why no receipt or refund is available.';
 const same=(rows,predicate)=>rows.find(x=>x.commissionId===c.commissionId&&predicate(x));
 const logs=async()=>await c.api('/finance/work-logs');
 const disputes=async()=>await c.api('/finance/disputes');
 const billing=async()=>{
  const d=await c.api('/finance/my-billing'), r=same(d.records,x=>x.quoteId===c.quoteId);
  if(!r||r.paymentStatus!=='not_collected'||r.invoiceNumber!==null||r.receiptIssued||
    d.paymentsEnabled!==false||!d.noReceipts)throw Error('Nonpayable billing state not proven');
  return r;
 };
 const act=(type,id)=>c.click('[data-action="'+type+'"][data-id="'+id+'"]');
 const waitLog=(id,status,reason)=>c.wait(async()=>same((await logs()).logs,
  x=>x.id===id&&x.status===status&&x.decisionNote===reason),20000,'exact work log '+status);
 return [
  stage('Specialist records exact worked time, separately from the written fee','Specialist',async()=>{
   await c.go('specialist');await c.tab('worklogs');
   const f=await c.api('/finance/my-compensation');
   if(f.payoutsEnabled!==false||!same(f.proposals,x=>x.status==='accepted'&&x.proposedFeeMinor===9500))
    throw Error('Accepted fee is not preserved on the exact commissioned job');
   const briefA='Fictional documented editorial review, checked citations and returned written observations.';
   const briefB='Fictional unsupported time estimate for a separate Finance rejection demonstration.';
   await c.submit('work-log',{commissionId:c.commissionId,workDate:c.date(0),minutes:35,summary:briefA});
   c.financeLogA=(await c.wait(async()=>same((await logs()).logs,x=>x.status==='submitted'&&x.minutes===35&&x.summary===briefA))).id;
   await c.submit('work-log',{commissionId:c.commissionId,workDate:c.date(0),minutes:80,summary:briefB});
   c.financeLogB=(await c.wait(async()=>same((await logs()).logs,x=>x.status==='submitted'&&x.minutes===80&&x.summary===briefB))).id;
   if(c.financeLogA===c.financeLogB)throw Error('Work log identity not unique');
  },['F03','F05']),
  stage('Finance Staff can inspect work but cannot approve it','Finance Staff',async()=>{
   await c.go('staff-finance');await c.tab('finance');
   const w=await logs();
   if(!w.logs.some(x=>x.id===c.financeLogA&&x.status==='submitted')||w.payoutsEnabled!==false)
    throw Error('Finance Staff cannot inspect the exact pending work');
   if(document.querySelector('[data-action="worklog-review"][data-id="'+c.financeLogA+'"]'))
    throw Error('Finance Staff received a manager-only decision control');
  }),
  stage('Finance Manager approves documented time and rejects an unsupported record','Finance Manager',async()=>{
   await c.go('manager-finance');await c.tab('finance');
   await act('worklog-review',c.financeLogA);await c.submit('worklog-decision',{decision:'approve',note:approved});
   await waitLog(c.financeLogA,'approved',approved);
   await act('worklog-review',c.financeLogB);await c.submit('worklog-decision',{decision:'reject',note:rejected});
   await waitLog(c.financeLogB,'rejected',rejected);
   const d=await c.api('/finance/overview');
   if(d.paymentsEnabled!==false||d.totals.collectedAmountMinor||d.totals.issuedReceipts||d.totals.executedPayoutMinor)
    throw Error('A financial settlement or payout was implied by time review');
  },['F07','F08','F14']),
  stage('Student sees the nonpayable billing record and submits a written concern','Student',async()=>{
   await c.go('student');await c.tab('billing');await billing();
   await c.submit('billing-dispute',{commissionId:c.commissionId,reason:issue});
   c.financeDisputeId=(await c.wait(async()=>same((await disputes()).disputes,x=>x.status==='open'&&x.reason===issue))).id;
  },['F01','F02','F09']),
  stage('Finance resolves the exact concern without charging or refunding anything','Finance Manager',async()=>{
   await c.go('manager-finance');await c.tab('finance');
   await act('finance-dispute-open',c.financeDisputeId);
   await c.submit('billing-review',{decision:'resolved_without_settlement',note});
   await c.wait(async()=>same((await disputes()).disputes,x=>x.id===c.financeDisputeId&&
    x.status==='resolved_without_settlement'&&x.decisionNote===note&&x.assignedTo===c.accountId));
  },['F09']),
  stage('Student reads the written Finance outcome; Specialist sees both decisions and no payout','Student → Specialist',async()=>{
   await c.go('student');await c.tab('billing');await billing();
   if((await disputes()).refundsEnabled!==false)throw Error('A refund tool was enabled in the review');
   await c.wait(()=>[...document.querySelectorAll('#workbody .record')].some(x=>
    x.textContent.includes(c.financeDisputeId)&&x.textContent.includes(note)),20000,'private written billing outcome');
   await c.go('specialist');await c.tab('worklogs');
   await waitLog(c.financeLogA,'approved',approved);await waitLog(c.financeLogB,'rejected',rejected);
   await c.wait(()=>[...document.querySelectorAll('#workbody .record')].some(x=>
    x.textContent.includes(c.financeLogB)&&x.textContent.includes(rejected)),20000,'visible Specialist Finance decision');
   if((await logs()).payoutsEnabled!==false)throw Error('Specialist payout control was enabled');
  },['F09','F14'])
 ];
}
