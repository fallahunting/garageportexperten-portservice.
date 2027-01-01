import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
// Skickar protokoll och faktureringsunderlag (utan priser) till kontoret. Kundutskicket (send-service-report) berörs inte.
// Mottagaren är fast i koden, så funktionen kan aldrig mejla en kund.
const OFFICE="finspang@garageportexperten.se";
const LABELS:Record<string,string>={"":"Porttyp ej angiven","GE-BRANDPORT-01":"Brandport","GE-BRF-PORT":"Garageport","GE-GRIND-01":"Motordriven grind","GE-GSK-01":"Motordriven skjutgrind","GE-GSL-01":"Motordriven slaggrind","GE-IND-TAKSKJUT-MOTOR":"Takskjutport","GE-INVENTERING-01":"Porttyp ej fastställd","GE-LBH-01":"Hydraulisk lastbrygga","GE-LBM-01":"Mekanisk lastbrygga","GE-RUL-01":"Rullport","GE-SIDOSKJUT-01":"Sidoskjutport/skjutgrind","GE-SLP-01":"Slagport","GE-SNR-01":"Snabbrullport","GE-VIK-01":"Vikport","GE-VIP-01":"Vipport","GE-VILLA-SLAG-MAN":"Slagport, manuell","GE-VILLA-SLAG-MOTOR":"Slagport, motor","GE-VILLA-TAK-MAN":"Takskjutport, manuell","GE-VILLA-TAK-MOTOR":"Takskjutport, motor","GE-VILLA-VIK-MAN":"Vikport, manuell","GE-VILLA-VIK-MOTOR":"Vikport, motor","GE-VILLA-VIPP-MAN":"Vipport, manuell","GE-VILLA-VIPP-MOTOR":"Vipport, motor"};
const cors={"Access-Control-Allow-Origin":"https://gpe.palladiumfastigheter.se","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json;charset=utf-8",...cors}});
const bad=(message:string,status=400)=>json({ok:false,error:message},status);
// Standardtypsnittet klarar bara västeuropeiska tecken.
const safe=(v:unknown)=>String(v??"").replace(/[\u2010-\u2012\u2212]/g,"-").replace(/[\u00a0\u202f\s]+/g," ").replace(/[^\x20-\x7e\xa1-\xff\u2013\u2014\u2019\u201d\u2022]/g,"?").trim();
async function summaryPdf(b:any){
 const doc=await PDFDocument.create(),regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const navy=rgb(0.035,0.169,0.275),muted=rgb(0.4,0.46,0.51),line=rgb(0.8,0.85,0.88);
 const L=50,R=545;let page=doc.addPage([595,842]),y=785;
 const fit=(s:string,w:number,f:any,z:number)=>{s=safe(s);if(f.widthOfTextAtSize(s,z)<=w)return s;while(s&&f.widthOfTextAtSize(s+"...",z)>w)s=s.slice(0,-1);return s+"..."};
 const text=(s:unknown,x:number,o:any={})=>{const f=o.bold?bold:regular,z=o.size??11,t=fit(String(s??""),o.width??R-x,f,z);page.drawText(t,{x:o.right?x-f.widthOfTextAtSize(t,z):x,y,size:z,font:f,color:o.color??navy})};
 const rule=()=>page.drawLine({start:{x:L,y:y-7},end:{x:R,y:y-7},thickness:.7,color:line});
 text("Faktureringsunderlag",L,{bold:true,size:22});y-=18;text("Utförd service. Pris sätts i affärssystemet.",L,{color:muted});y-=36;
 for(const [k,v] of [["Kund",b.name],["Kundnummer",b.number||"Saknas"],["Adress",b.address||"Saknas"],["Kontakt",b.contact||"-"],["Servicedatum",b.date],["Montör",b.technician||"-"],["Uppdrags-ID",String(b.job_id).slice(0,8)]]){text(k,L,{color:muted});text(v,160,{bold:k==="Kund"});y-=19}
 y-=20;const head=()=>{text("Utförd service",L,{bold:true,width:380});text("Antal",R,{bold:true,right:true,width:80});rule();y-=25};head();
 for(const l of b.lines){if(y<90){page=doc.addPage([595,842]);y=785;head()}text(l.label,L,{width:400});text(l.quantity,R,{right:true,width:80});rule();y-=24}
 text("Totalt antal objekt",L,{bold:true,width:380});text(b.count,R,{bold:true,right:true,width:80});
 return new Uint8Array(await doc.save());
}
const b64=(bytes:Uint8Array)=>{let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)};
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return bad("POST krävs",405);
 const auth=req.headers.get("authorization")||"";
 if(!auth.startsWith("Bearer "))return bad("Inloggning krävs",401);
 const endpoint=Deno.env.get("SUPABASE_URL")!,publishable=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const {data:{user},error:authError}=await createClient(endpoint,publishable,{auth:{persistSession:false}}).auth.getUser(auth.slice(7));
 if(authError||!user||user.email?.toLowerCase()!=="martin.olsson@garageportexperten.se")return bad("Åtkomst nekad",403);
 let payload:any;try{payload=await req.json()}catch{return bad("Ogiltig JSON")}
 const jobId=payload?.job_id;
 if(typeof jobId!=="string"||!/^[a-z0-9-]{36}$/i.test(jobId))return bad("Ogiltigt service-ID");
 const mailUrl=Deno.env.get("GPE_MAIL_URL"),secret=Deno.env.get("GPE_MAIL_SECRET");
 if(!mailUrl||!secret||!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(mailUrl))return bad("Mailinställningar saknas",503);
 const db=createClient(endpoint,service,{auth:{persistSession:false}});
 const {data:job}=await db.from("service_jobs").select("status,pdf_path,customer_id,service_date,finished_by").eq("id",jobId).eq("org_id","demo-organization").maybeSingle();
 if(!job||job.status!=="completed")return bad("Servicen är inte avslutad",409);
 const {data:customer}=await db.from("customers").select("name,external_customer_no,address,contact").eq("id",job.customer_id).maybeSingle();
 const {data:tech}=await db.from("profiles").select("display_name").eq("user_id",job.finished_by).maybeSingle();
 const {data:links,error:linkErr}=await db.from("job_equipment").select("equipment(template_id)").eq("job_id",jobId).limit(1000);
 if(!customer||linkErr||!links?.length)return bad("Uppdragets uppgifter kunde inte läsas",500);
 const counts=new Map<string,number>();
 for(const x of links as any[]){const t=x.equipment?.template_id||"",label=LABELS[t]??t;counts.set(label,(counts.get(label)||0)+1)}
 const b={job_id:jobId,name:customer.name,number:customer.external_customer_no,address:customer.address,contact:customer.contact,date:job.service_date,technician:tech?.display_name,count:links.length,lines:[...counts].map(([label,quantity])=>({label,quantity})).sort((x,y)=>y.quantity-x.quantity||x.label.localeCompare(y.label,"sv"))};
 await db.from("service_office_mail").upsert({job_id:jobId,org_id:"demo-organization"},{onConflict:"job_id",ignoreDuplicates:true});
 const {data:m}=await db.from("service_office_mail").select("*").eq("job_id",jobId).maybeSingle();
 if(!m)return bad("Utskicket kunde inte förberedas",500);
 if(m.protocol_sent_at&&m.summary_sent_at)return bad("Kontoret har redan fått båda mejlen",409);
 if(m.status==="sending"&&Date.now()-Date.parse(m.attempted_at||0)<120000)return bad("Utskick pågår redan",409);
 const {data:claimed}=await db.from("service_office_mail").update({status:"sending",attempts:m.attempts+1,attempted_at:new Date().toISOString(),error:null}).eq("job_id",jobId).eq("attempts",m.attempts).select("job_id").maybeSingle();
 if(!claimed)return bad("Utskick pågår redan",409);
 const title=safe(b.name)+" "+b.date;
 const fileName=title.replace(/[^A-Za-zÅÄÖåäöÉé0-9 _-]/g,"").replace(/\s+/g,"_")+".pdf";
 const send=async(subject:string,body:string,pdf:Uint8Array,filename:string)=>{
  const encoded=b64(pdf),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  try{
   // Eget ID per mejl, så att spärren mot dubbletter i Apps Script aldrig krockar med kundens utskick.
   const res=await fetch(mailUrl,{method:"POST",headers:{"content-type":"text/plain;charset=utf-8"},body:JSON.stringify({token:secret,secret,job_id:crypto.randomUUID(),to:OFFICE,recipient:OFFICE,subject,body,pdf_base64:encoded,pdfBase64:encoded,filename}),signal:controller.signal,redirect:"follow"});
   const reply=await res.json().catch(()=>null);
   if(!res.ok||reply?.ok!==true||reply?.sent!==true)throw Error();
  }finally{clearTimeout(timer)}
 };
 const save=async(patch:Record<string,unknown>)=>{const {error}=await db.from("service_office_mail").update(patch).eq("job_id",jobId);if(error)throw Error()};
 let step="Serviceprotokollet";
 try{
  if(!m.protocol_sent_at){
   if(!job.pdf_path||!job.pdf_path.startsWith("demo-organization/"+jobId+"/"))throw Error();
   const {data:pdf}=await db.storage.from("service-protocols").download(job.pdf_path);
   if(!pdf||pdf.size>8*1024*1024)throw Error();
   await send("Serviceprotokoll - "+title,"Service är utförd hos "+safe(b.name)+".\nMontör: "+safe(b.technician||"-")+"\nAntal objekt: "+b.count+"\n\nProtokollet är bifogat.",new Uint8Array(await pdf.arrayBuffer()),"Serviceprotokoll_"+fileName);
   await save({protocol_sent_at:new Date().toISOString()});
  }
  step="Faktureringsunderlaget";
  if(!m.summary_sent_at){
   await send("Faktureringsunderlag - "+title,"Kund: "+safe(b.name)+"\nKundnummer: "+safe(b.number||"Saknas")+"\nServicedatum: "+b.date+"\nMontör: "+safe(b.technician||"-")+"\n\n"+b.lines.map(l=>l.quantity+" st "+safe(l.label)).join("\n")+"\n\nTotalt: "+b.count+" objekt\n\nUnderlaget är också bifogat som PDF.",await summaryPdf(b),"Faktureringsunderlag_"+fileName);
   await save({summary_sent_at:new Date().toISOString()});
  }
  await save({status:"sent"});
  return json({ok:true,sent:true,recipient:OFFICE});
 }catch{
  const reason=step+" kunde inte skickas till kontoret";
  console.error("send-office-report",jobId,reason);
  await save({status:"failed",error:reason}).catch(()=>{});
  return bad(reason+". Det går att försöka igen.",502);
 }
});
