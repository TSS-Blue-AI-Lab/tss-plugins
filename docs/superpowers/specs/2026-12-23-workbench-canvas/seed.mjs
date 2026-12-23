// Builds a mock .secaudit store through the plugin's own ingest + transition code, in a new temp folder.
// node seed.mjs [empty|long]  prints the project path, for server.mjs --project <path>. Made-up data only.
import { mkdir, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const SK=new URL('../../../../plugins/secaudit/skills',import.meta.url).href
const { emptyStore, ingestRun, applyTransition } = await import(SK+'/issues/scripts/issue-store.mjs')
const { writeMarker } = await import(SK+'/run/scripts/run-paths.mjs')
const { classifyFinding, ALL_HUNTERS } = await import(SK+'/secaudit-generate-artifacts/scripts/report-contract.mjs')
const root=join(await mkdtemp(join(tmpdir(),'workbench-')),'invoice-portal')
const D=(k,cls,path,line,title,severity,challengeReason,traceVerdict,traceEvidence,impact,remediation,dynamicTest)=>({k,class:cls,path,line,title,severity,challengeVerdict:severity===undefined?'UNSURE':severity===null&&!traceVerdict?'NOT-A-DEFECT':'DEFECT',challengeReason,traceVerdict:traceVerdict??null,traceEvidence:traceEvidence??null,impact:impact??null,remediation:remediation??null,dynamicTest:dynamicTest??null})
const F=[
D('sqli','sqli','src/api/invoices/search.ts',48,'Invoice search concatenates the sort column into raw SQL','Critical','The sort query parameter is interpolated into ORDER BY without an allowlist. The query builder escapes values, not identifiers, so its protection does not apply here.','REACHABLE','GET /api/invoices/search\n  → searchInvoices(req.query)   src/api/invoices/routes.ts:22\n  → buildSearchQuery(filters)   src/api/invoices/search.ts:31\n  → db.raw(`… ORDER BY ${sort}`)   src/api/invoices/search.ts:48','Any signed-in user can read data from every tenant in the invoices database. The sort value changes the query itself, so an attacker can ask yes-or-no questions about any table and rebuild its contents one character at a time. No special role is needed.','Map the accepted sort keys to fixed column names and reject anything else with a 400 before the query is built.','Request the search route with a sort value that is not a column name and confirm the response is a 400, not a database error.'),
D('idor','idor','src/api/invoices/download.ts',27,'Invoice PDF download loads the invoice by ID and never checks that it belongs to the signed-in tenant','High','The handler loads the invoice by ID alone. The session tenant is available on the request but is never compared.','REACHABLE','GET /api/invoices/:id/pdf\n  → downloadPdf(req)   src/api/invoices/download.ts:19\n  → storage.read(invoice.blobKey)   src/api/invoices/download.ts:27','A user in one tenant can download invoices that belong to another tenant by changing the ID in the address. Invoices contain supplier bank details, amounts and contact names.','Add the session tenant to the lookup and return 404 when no invoice matches both.'),
D('ssrf','ssrf','src/integrations/webhooks/deliver.ts',63,'Webhook delivery follows redirects to internal addresses','High','The URL is checked once at registration. Redirects are followed at delivery time without a second check.','NEEDS-PROOF','POST /api/webhooks\n  → registerWebhook(url)   src/integrations/webhooks/register.ts:40\n  → deliver(event)   src/integrations/webhooks/deliver.ts:63','A tenant administrator could reach services on the internal network from the worker.','Disable redirects for webhook delivery, or validate the resolved address on every hop.','Register a webhook whose endpoint redirects to a loopback address on a test environment and confirm that the worker refuses it.'),
D('upload','fileupload','src/api/attachments/upload.ts',35,'Attachment type is taken from the client-supplied header',undefined,'The stored content type comes from the request. Whether the download route forces an attachment disposition depends on CDN configuration that is not in this repository.'),
D('jwt','jwt','src/auth/token.ts',18,'Token verification accepts any algorithm in the header','High','`verify` is called without an `algorithms` option, so the token header decides which algorithm is used.','REACHABLE','Every authenticated route\n  → requireSession   src/auth/middleware.ts:12\n  → verifyToken(token)   src/auth/token.ts:18','A forged token could be accepted as a valid session.','Pin the accepted algorithm in the verify call and add a test with a token that uses another one.'),
D('xss','xss','src/web/components/InvoiceNote.tsx',22,'Invoice note renders supplier HTML without sanitising','Medium','The note reaches `dangerouslySetInnerHTML`. No sanitiser runs on import or on render.','REACHABLE','Supplier import\n  → parseNote(row)   src/import/parse.ts:77\n  → <InvoiceNote html>   src/web/components/InvoiceNote.tsx:22','A supplier file can run script in the session of the reviewer who opens the invoice.','Render the note as text, or sanitise it on import with a fixed list of allowed tags.'),
D('path','pathtraversal','src/export/archive.ts',54,'Export file name is joined to the archive path unchecked','Medium','`path.join` normalises `..` segments instead of rejecting them, so the result can leave the export folder.','REACHABLE','POST /api/exports\n  → createExport(name)   src/api/exports/create.ts:33\n  → writeArchive(join(root, name))   src/export/archive.ts:54','A user with export rights can overwrite files that the export worker can write.','Resolve the final path and refuse it when it is outside the export folder.'),
D('auth','missingauth','src/api/admin/reindex.ts',9,'Search reindex route has no role check','Low','The route sits behind the session middleware but not behind the administrator guard that its siblings use.','REACHABLE','POST /api/admin/reindex\n  → reindex()   src/api/admin/reindex.ts:9','Any signed-in user can start an expensive reindex job.','Apply the administrator guard that the other admin routes use.'),
D('logic','businesslogic','src/billing/credit-notes.ts',88,'Credit note total can exceed the original invoice','Medium','The check compares each line, not the sum across earlier credit notes for the same invoice.','REACHABLE','POST /api/credit-notes\n  → createCreditNote(input)   src/billing/credit-notes.ts:88','Repeated credit notes can refund more than was invoiced.','Check the running total for the invoice inside the same transaction that writes the credit note.'),
D('secret','hardcodedsecrets','src/web/config/maps.ts',4,'Map provider key is shipped in the client bundle',null,'The key is a publishable browser key and is restricted by referrer. It is meant to be public.'),
D('xxe','xxe','src/import/ubl-parser.ts',31,'UBL import parser may resolve external entities',null,'The parser version in the lockfile does not support external entities, and the DTD option is off.'),
D('ssti','ssti','src/email/render.ts',41,'Email template name comes from the request',null,'The template name does select a file, but only from a fixed map.','UNREACHABLE','The only caller passes a constant template name; no external entry point reaches this argument.'),
]
// What the trace step writes since the attack path has its own field. The others keep the old text.
const st=(step,at=null)=>({step,at})
const PATHS={
sqli:{attackPath:[st('GET /api/invoices/search (any signed-in user)'),st('searchInvoices passes req.query on without checking it','src/api/invoices/routes.ts:22'),st('buildSearchQuery copies filters.sort into the query options','src/api/invoices/search.ts:31'),st('`db.raw` places the sort value directly in ORDER BY, where values cannot be escaped','src/api/invoices/search.ts:48')]},
idor:{attackPath:[st('GET /api/invoices/:id/pdf (any signed-in user)'),st('downloadPdf loads the invoice by the ID in the address','src/api/invoices/download.ts:19'),st('the session tenant is on the request but is not compared with the invoice'),st('`storage.read` returns the PDF of any tenant','src/api/invoices/download.ts:27')]},
ssrf:{traceEvidence:'A tenant administrator registers a webhook address through POST /api/webhooks, and it is checked once at that moment (`src/integrations/webhooks/register.ts:40`). At delivery time the worker follows redirects without checking the new address (`src/integrations/webhooks/deliver.ts:63`). Whether the production network lets the worker reach internal services cannot be seen in the code.'},
jwt:{attackPath:[st('Every route behind the session check'),st('requireSession reads the bearer token','src/auth/middleware.ts:12'),st('`verify` accepts the algorithm named in the token header','src/auth/token.ts:18')],condition:'the public key of the identity provider is known to the attacker',alsoAt:['src/auth/refresh.ts:27','src/realtime/handshake.ts:44']},
}
for(const f of F) Object.assign(f,PATHS[f.k]??{})
const obs=(f,runId,over={})=>{const {k,...r}=f;const o={...r,severity:r.severity??null,...over};return {observationId:k+'_'+runId.slice(0,8),runId,...o,fingerprint:'anchor1:'+k,fingerprintKind:'anchor',bucket:classifyFinding(o).bucket}}
const R=[['20261126T081412Z-7c1e','2026-11-26T08:14:12Z',['idor','jwt','logic','auth','secret']],
['20261209T134055Z-b83f','2026-12-09T13:40:55Z',['idor','jwt','xss','path','logic','auth','secret','xxe']],
['20261221T091730Z-4a92','2026-12-21T09:17:30Z',['sqli','idor','ssrf','upload','xss','path','jwt','secret','xxe','ssti']]]
let s=emptyStore(); const tr=(k,action,utc)=>{const i=s.issues.find(i=>i.fingerprints[0]==='anchor1:'+k);s={...applyTransition(s,{issueId:i.id,action,revision:s.revision,utc}).store,revision:s.revision+1}}
// Minutes and hunters of each audit, as on the canvas. The run of 22 December has no report, so no facts.
const FACTS={[R[0][0]]:{minutes:18,hunters:['idor','missingauth','jwt','hardcodedsecrets','businesslogic']},[R[1][0]]:{minutes:31,hunters:['idor','missingauth','jwt','xss','pathtraversal','hardcodedsecrets','businesslogic','xxe']},[R[2][0]]:{minutes:42,hunters:ALL_HUNTERS}}
const facts=([runId,createdUtc])=>FACTS[runId]?{hunters:FACTS[runId].hunters,scope:[],publishedUtc:new Date(Date.parse(createdUtc)+FACTS[runId].minutes*60e3).toISOString()}:{}
const run=([runId,createdUtc,ks])=>{s=ingestRun(s,{status:'ok',runId,createdUtc,...facts([runId,createdUtc]),observations:ks.map(k=>obs(F.find(f=>f.k===k),runId))}).store;s={...s,revision:s.revision+1}}
if(process.argv[2]!=='empty'){
run(R[0]); tr('jwt','confirm','2026-11-26T10:02:00Z'); tr('auth','confirm','2026-11-26T10:05:00Z'); tr('logic','confirm','2026-11-26T10:11:00Z'); tr('auth','done','2026-12-02T15:20:00Z'); 
run(R[1]); tr('logic','done','2026-12-11T09:30:00Z'); tr('path','confirm','2026-12-10T08:44:00Z'); 
run(R[2]); tr('xss','false-positive','2026-12-21T14:03:00Z')
// auth reopened by run 2 (still seen) then fixed again
tr('auth','done','2026-12-12T11:00:00Z')
}
// Texts as long as real audits write them, plus many refuted findings. The markup must show as text.
if(process.argv[2]==='long'){
const words=(text,n)=>text.repeat(Math.ceil(n/text.length)).slice(0,n)
const longPath=words('src/a-folder-name-that-never-ends/',176)+'x.ts'
const LONG=[
{...D('long1','sqli',longPath,1204,words('The report export joins a filter from the address into the query text ',203),'Critical',words('The filter arrives from the address and is joined into the query. <img src=x onerror=alert(1)> stays text. ',4000),'REACHABLE',null,words('Any signed-in user can read all reports. ',600),words('Pass the filter as a bound value. ',400)),attackPath:Array.from({length:12},(_,i)=>st('step '+(i+1)+' hands `filters.value` on without checking it',i?longPath+':'+i*100:null)),condition:words('the export feature is switched on for the tenant, ',300),alsoAt:[longPath+':7','src/b.ts:9']},
{...D('long2','newclass','src/c.ts',3,words('Averyveryverylongnamewithoutspaces',120),'Low','`'+longPath+'` is one long word','NEEDS-PROOF','One plain sentence.','x','y','z'),traceReason:'It depends on the proxy.'},
...Array.from({length:133},(_,i)=>D('ref'+i,['xss','ssrf','crypto'][i%3],'src/generated/file-'+i+'.ts',i+1,'Refuted candidate number '+(i+1),null,i%4?'The value is a constant.':words('The value comes from a fixed list that the user cannot change. ',700))),
]
F.push(...LONG)
const long=['20261223T080000Z-10ab','2026-12-23T08:00:00Z',LONG.map(f=>f.k)]
FACTS[long[0]]={minutes:72,hunters:ALL_HUNTERS}
R.push(long); run(long)
}
await mkdir(join(root,'.secaudit'),{recursive:true})
await writeFile(join(root,'.secaudit/issues.json'),JSON.stringify(s,null,2))
if(process.argv[2]!=='empty') for(const [runId,createdUtc] of [...R,['20261222T160248Z-e05d','2026-12-22T16:02:48Z']]){const d=join(root,'.secaudit/runs',runId);await mkdir(d,{recursive:true});await writeMarker(d,{runId,createdUtc,scope:[],state:'published'})}
console.log(s.issues.map(i=>[i.id,i.humanState,i.suppressedBy,i.severity,i.fingerprints[0]].join(' ')).join('\n'))
console.log(root)
