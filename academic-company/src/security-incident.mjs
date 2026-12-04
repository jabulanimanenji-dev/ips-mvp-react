import {createHash} from 'node:crypto';
import {exactField} from './case-lifecycle.mjs';

export const incidentChoices=Object.freeze({
 incident_internal_access:['access_review','Restricted access and preserved the access trail'],
 incident_wrong_recipient:['delivery_stopped','Stopped further case delivery and preserved the delivery trail'],
 incident_impersonation:['trusted_channel','Moved case handling to the verified workspace and preserved the report'],
 incident_privacy_exposure:['exposure_restricted','Restricted further exposure and preserved the relevant record']
});
export const isIncident=category=>Object.hasOwn(incidentChoices,category);
export const incidentState=t=>t.securityIncident?.status||'';
export const openIncident=(report,at)=>({
 status:'reported',trail:[{kind:'reported',at,reportSha256:createHash('sha256')
  .update(JSON.stringify([report.id,report.subject,report.replies.at(-1)])).digest('hex')}]
});
export const incidentFence=t=>({'securityIncident.status':incidentState(t),
 assignedAt:exactField(t,'assignedAt'),reopenCount:exactField(t,'reopenCount')});
export const incidentContainment=(category,body)=>{
 const [action]=incidentChoices[category]||[],note=typeof body?.note==='string'?body.note.trim():'';
 return action&&body?.action===action&&body?.recordChecked===true&&note.length>=24&&note.length<=1800?{action,note}:null;
};
export const incidentDecision=body=>{
 const result=body?.incidentResult,notice=body?.incidentNotice;
 const note=typeof body?.incidentDecisionNote==='string'?body.incidentDecisionNote.trim():'';
 const permitted=({not_substantiated:['not_required_in_review'],contained:['not_required_in_review','referred_to_authorized_owner']})[result];
 return Array.isArray(permitted)&&permitted.includes(notice)&&note.length>=24&&note.length<=1800?{result,notice,note}:null;
};
