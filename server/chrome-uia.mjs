import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {homedir,tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {readdir,readFile,lstat} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import sharp from 'sharp'

const execute=promisify(execFile)
const model='gemini-3-pro-image'
const references={max:4,limits:{'image/png':2,'image/jpeg':1,'image/webp':1}}
const url='https://aistudio.google.com/prompts/new_chat?model='+model
const cli=process.env.ORCA_CLI_COMMAND || join(process.env.LOCALAPPDATA||'', 'Programs/orca/resources/bin/orca.exe')
const mismatch='Не удалось однозначно проверить интерфейс Nano Banana Pro. Проверьте окно Chrome и обновите настройки.'
function fail(code,message,extra={}){throw Object.assign(Error(message),{code,public:true,...extra})}
const check=ok=>{if(!ok)fail('mismatch',mismatch)}
const one=(rows,re)=>{
  const found=rows.filter(r=>re.test(r.name))
  check(found.length===1)
  return found[0]
}
const has=(rows,re)=>rows.some(r=>re.test(r.name))
export function inspect(tree,after=false){
  const rows=tree.split(/\r?\n/).flatMap(line=>{
    const m=/^\s*(\d+) (.+?)(?:, Secondary Actions: .*)?$/.exec(line)
    const name=m?.[2].replace(/^Unlabeled (graphic .+?)(?:\. To get missing image descriptions, open the context menu\.)?$/,'$1')
    return m?[{id:m[1],name}]:[]
  })
  const bar=/^(?:поле |поле со списком |edit )?(?:Address and search bar|Адресная строка и строка поиска), Value: /
  if(!has(rows,bar))return []
  const address=one(rows,bar).name.replace(bar,'')
  if(/^(https:\/\/)?accounts\.google\.com\//.test(address))fail('login','Войдите в Google вручную в обычном Chrome, затем обновите настройки.')
  const canonical=address.startsWith('https://')?address:'https://'+address
  check(after?/^https:\/\/aistudio\.google\.com\/prompts\//.test(canonical):[url,url.split('?')[0]].includes(canonical))
  if(!has(rows,/^элемент вкладки /))return []
  one(rows,/^элемент вкладки /)
  const start=rows.findIndex(r=>/^документ .*Value: https:\/\/aistudio\.google\.com\/prompts\//.test(r.name))
  if(start<0)return []
  const page=rows.slice(start)
  if(!after)check(page[0].name.endsWith('Value: '+canonical))
  if(has(page,/^(?:кнопка|ссылка) Sign in$/i))fail('login','Войдите в AI Studio в обычном Chrome.')
  if(has(page,/^(текстовый|заголовок|оповещение|состояние) .*?(captcha|verify you are human|access denied|unusual traffic|permission denied|access blocked)/i))
    fail('access','Google ограничил доступ. Проверьте Chrome вручную.')
  const quota=page.find(r=>/^(текстовый|заголовок|оповещение|состояние) .*?(quota exceeded|exceeded.*quota|rate limit|too many requests|resource exhausted|\b429\b)/i.test(r.name))
  if(quota){
    const hint=/(?:retry-after:?|retry in)\s*(\d+(?:\.\d+)?)\s*(seconds?|s|minutes?|min|hours?|h)?\b/i.exec(quota.name)
    const sec=Number(hint?.[1])*(/^m/i.test(hint?.[2])?60:/^h/i.test(hint?.[2])?3600:1)
    fail('quota','Лимит Google. Автоматического повтора не будет.',{retryMs:sec>0?sec*1000:300000})
  }
  return page
}

const specs=[
  ['Temperature','счетчик'],['Aspect ratio','поле со списком','Auto 1:1 9:16 16:9 3:4 4:3 3:2 2:3 5:4 4:5 21:9'],
  ['Resolution','поле со списком','1K 2K 4K'],['Maximum output tokens','счетчик'],['Top P','счетчик']
]
export function stopValues(rows){
  one(rows,/^поле Add stop sequence$/)
  const start=rows.indexOf(one(rows,/^(группа|сетка данных) End Tokens$/))
  const end=rows.indexOf(one(rows,/^заголовок Output length$/))
  check(end>start)
  const entries=rows.slice(start+1,end).filter(r=>r.name!=='группа')
  const values=[]
  for(let i=0;i<entries.length;i+=2){
    const v=entries[i].name.replace(/^текстовый /,'')
    check(v&&entries[i].name==='текстовый '+v&&entries[i+1]?.name==='кнопка Remove '+v)
    values.push(v)
  }
  check(values.length||rows[start].name==='группа End Tokens')
  return values
}

export function imageModels(rows){
  const models=rows.flatMap(({name})=>{
    const id=/^кнопка Nano Banana .*?\b(gemini-[a-z0-9.-]+) Gemini /.exec(name)?.[1]
    return id?[id]:[]
  })
  check(models.includes(model)&&new Set(models).size===models.length)
  return models
}

export function inventory(rows,system=''){
  one(rows,/^кнопка Nano Banana Pro gemini-3-pro-image /)
  one(rows,/^заголовок Generate images with Nano Banana Pro$/)
  const stops=stopValues(rows)
  one(rows,/^switch Grounding with Google Search$/)
  const panel=rows.slice(rows.indexOf(one(rows,/^заголовок Run settings$/))+1)
  const end=panel.findIndex(r=>/^группа cdk-live-announcer/.test(r.name))
  check(end>0)
  for(const {name} of panel.slice(0,end)){
    check(/^(группа|текстовый)( |$)|^заголовок (Temperature|Aspect ratio|Resolution|Output length|Top P)$|^кнопка (Get code|Reset default settings|Close run settings panel|Nano Banana Pro gemini-3-pro-image .*|System instructions|Expand or collapse (tools|advanced settings))$|^поле Add stop sequence$|^switch Grounding with Google Search$|^ползунок (Temperature|Top P), Value: /.test(name)
      || name==='сетка данных End Tokens'||stops.some(v=>name==='кнопка Remove '+v)
      || specs.some(([label,role])=>name.startsWith(role+' '+label+', Value: ')))
  }
  const fields=[{label:'Model',kind:'select',options:[model],value:model,references}]
  for(const [label,role,choices] of specs){
    const row=one(rows,new RegExp('^'+role+' '+label+', Value: '))
    const value=row.name.split(', Value: ')[1]
    const options=choices?.split(' ')
    check(options?options.includes(value):/^\d+(\.\d+)?$/.test(value))
    if(['Top P','Temperature'].includes(label))check(one(rows,new RegExp('^ползунок '+label+', Value: ')).name.endsWith('Value: '+value))
    fields.push({label,kind:options?'select':'number',value,...(options?{options}:{})})
  }
  fields.push({label:'Grounding with Google Search',kind:'check',value:String(has(rows,/^кнопка Remove Grounding with Google Search$/))})
  fields.push({label:'System instructions',kind:'text',value:system})
  fields.push({label:'Stop sequences (JSON)',kind:'text',value:JSON.stringify(stops)})
  return fields
}

export async function observeUntil(read,signal,ms,code,log=()=>{}){
  const end=Date.now()+ms
  let backoff=250,attempt=0,errors=0
  do{
    signal.throwIfAborted()
    const start=Date.now()
    let result,errorClass
    try{
      result=await read()
      errors=0
    }catch(e){
      if(e.code!=='connection'||++errors>3)throw e
      errorClass=e.code
    }
    signal.throwIfAborted()
    log('observe',{expected:code,attempt:++attempt,duration:Date.now()-start,errorClass,retry:!result&&Date.now()<end,result:result?'verified':'pending'})
    if(result)return result
    await delay(Math.max(0,Math.min(backoff,end-Date.now())),null,{signal})
    backoff=Math.min(2500,backoff*2)
  }while(Date.now()<end)
  fail(code,'Не дождались состояния «'+code+'». Проверьте Chrome, вход в AI Studio и папку загрузок.')
}

export async function collect(filename,before,signal,dir=join(homedir(),'Downloads')){
  const blob=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.jpg$/.test(filename)
  check(blob||/^Generated Image [A-Za-z0-9 ,_-]+\.jpg$/.test(filename))
  if(blob)check(!before.has(filename))
  const stem=filename.slice(0,-4)
  const file=await observeUntil(async()=>{
    const names=(await readdir(dir)).filter(n=>!before.has(n)&&(blob?n===filename:n.startsWith(stem)&&/^( \(\d+\))?\.jpg$/.test(n.slice(stem.length))))
    check(names.length<=1)
    return names[0]
  },signal,20000,'скачивание JPEG')
  const path=join(dir,file),stat=await lstat(path)
  check(stat.isFile()&&stat.size<30000000)
  const bytes=await readFile(path)
  const meta=await sharp(bytes).metadata()
  check(meta.format==='jpeg'&&meta.width>=128&&meta.height>=128)
  return {outputs:['data:image/jpeg;base64,'+bytes.toString('base64')]}
}

// Chromium hosts its native picker in a separate process. Orca lists its
// controls under the browser HWND but cannot address the edit by index.
const picker=String.raw`
$ErrorActionPreference='Stop'
$root=[IntPtr][int64]$env:NB_HWND
$file=$env:NB_REF
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class StudioOwner{
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindowEx(IntPtr hwnd,IntPtr prev,string cls,string title);
[DllImport("user32.dll")]public static extern IntPtr GetDlgItem(IntPtr hwnd,int id);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetClassName(IntPtr hwnd,System.Text.StringBuilder buf,int len);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr wp,string lp);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr wp,System.Text.StringBuilder lp);

[DllImport("user32.dll")]public static extern IntPtr GetLastActivePopup(IntPtr hwnd);
[DllImport("user32.dll")]public static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
}
'@
$dlg=[StudioOwner]::GetLastActivePopup($root)
$owner=[StudioOwner]::GetWindow($dlg,4);[uint32]$procId=0
$null=[StudioOwner]::GetWindowThreadProcessId($dlg,[ref]$procId)
function ClassOf($h){$b=[Text.StringBuilder]::new(256)
$null=[StudioOwner]::GetClassName($h,$b,256)
$b.ToString()}
function ReadControl($h){$b=[Text.StringBuilder]::new(512)
$null=[StudioOwner]::SendMessage($h,13,512,$b)
$b.ToString()}
$saving=$env:NB_ACTION -eq 'save'
if($saving){
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  function ChildById($parent,$id){
    $filter=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$id)
    $items=$parent.FindAll([Windows.Automation.TreeScope]::Descendants,$filter)
    if($items.Count -ne 1){throw 'ambiguous control'}
    $items[0]
  }
  $dialog=[Windows.Automation.AutomationElement]::FromHandle($dlg)
  $panel=ChildById $dialog 'FileNameControlHost'
  $edit=[IntPtr](ChildById $panel '1001').Current.NativeWindowHandle
}else{
  $ex=[StudioOwner]::GetDlgItem($dlg,1148)
  if($ex -eq [IntPtr]::Zero -or (ClassOf $ex) -ne 'ComboBoxEx32'){throw 'missing file combo'}
  $combo=[StudioOwner]::FindWindowEx($ex,0,"ComboBox",$null)
  if($combo -eq [IntPtr]::Zero){throw 'missing file combo'}
  $edit=[StudioOwner]::FindWindowEx($combo,0,"Edit",$null)
}
$open=[StudioOwner]::GetDlgItem($dlg,1)
$ok=if($saving){@('Сохранить','Save')}else{@('Открыть','Open')}
$initial=if($saving){'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.jpe?g)?$'}else{'^(nb-ref-[a-zA-Z0-9]{6})?$'}
[uint32]$browser=0
$null=[StudioOwner]::GetWindowThreadProcessId($root,[ref]$browser)
if($browser -ne [int]$env:NB_PID -or $owner -ne $root -or (ClassOf $dlg) -ne '#32770' -or
   (Get-Process -Id $procId).ProcessName -ne 'chrome' -or
   (Get-Process -Id $procId).Path -ne (Get-Process -Id $browser).Path -or
   (ClassOf $edit) -ne 'Edit' -or
   (ClassOf $open) -ne 'Button' -or (ReadControl $open).Replace('&','') -notin $ok -or
   (ReadControl $edit) -notmatch $initial -or (Test-Path -LiteralPath $file) -eq $saving){throw 'unexpected dialog'}
if($saving){
  $expected=(ReadControl $edit)
  if(($expected -replace '\.jpg$','') -cne [IO.Path]::GetFileNameWithoutExtension($file)){throw 'wrong blob'}
}else{
  $expected=$file
  $null=[StudioOwner]::SendMessage($edit,12,0,$file)
}
if((ReadControl $edit) -cne $expected -or [StudioOwner]::GetLastActivePopup($root) -ne $dlg -or
   [StudioOwner]::GetWindow($dlg,4) -ne $root){throw 'readback'}
$null=[StudioOwner]::SendMessage($open,245,0,[string]'')
`

async function selectFile(hwnd,pid,file,signal,operation='open'){
  try{
    await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(picker,'utf16le').toString('base64')],{
      env:{...process.env,NB_ACTION:operation,NB_HWND:hwnd,NB_PID:String(pid),NB_REF:file},signal,timeout:12000,windowsHide:true
    })
  }catch{
    signal.throwIfAborted()
    fail(operation==='save'?'download':'upload','Не подтверждён диалог Chrome или путь к файлу. Проверьте окно вручную.')
  }
}

export function verifyMedia(rows,names=[]){
  const editor=rows.slice(rows.indexOf(one(rows,/^поле Enter a prompt(?:, Value: |$)/)),rows.indexOf(one(rows,/^кнопка Insert images or files$/)))
  check(editor.length>0&&!has(rows,/^кнопка Rerun this turn|^graphic Generated Image /))
  const images=editor.filter(r=>r.name.startsWith('graphic '))
  check(images.length===names.length&&editor.filter(r=>r.name==='кнопка Remove media').length===names.length)
  for(const [i,name] of names.entries()){
    check(images[i].name==='graphic '+name)
    const part=editor.slice(editor.indexOf(images[i]),images[i+1]?editor.indexOf(images[i+1]):undefined)
    check(part.some(r=>r.name==='текстовый '+name)&&has(part,/^текстовый [1-9][\d,]* tokens$/)&&has(part,/^кнопка Remove media$/))
  }
}

export function verifyResultRefs(rows,names){
  const refs=rows.filter(r=>r.name.startsWith('graphic nb-'))
  check(refs.length===names.length&&refs.every((r,i)=>r.name==='graphic '+names[i]))
}

export function generatedDownload(rows){
  const image=one(rows,/^graphic Generated Image /)
  const index=rows.indexOf(image)
  // Input references have their own Download buttons. Match only the
  // toolbar immediately adjacent to the generated response.
  check(rows[index+1]?.name==='панель инструментов Response actions')
  check(rows[index-1]?.name==='кнопка View full image')
  const button=rows[index-2]
  check(button?.name==='кнопка Download')
  return {button,filename:image.name.slice(8).replaceAll(':','_')}
}

export function viewerDownload(rows,filename){
  const image=one(rows,/^graphic Generated Image /).name.slice(8)
  check(image.replaceAll(':','_')===filename)
  check(rows.some(r=>r.name==='группа '+image+' Download Close'))
  const button=one(rows,/^кнопка Download$/)
  check(rows[rows.indexOf(button)+1]?.name==='кнопка Close')
  return button
}

const occupied=new Set()
const preparing=new Set()
// A fast editor can otherwise finish inference while its peer is still
// uploading. Wait outside the UI lock, and release on cancellation/failure.
export async function prepareTogether(signal,work){
  const ready=Promise.withResolvers()
  preparing.add(ready)
  const release=()=>{preparing.delete(ready);ready.resolve()}
  signal.addEventListener('abort',release,{once:true})
  try{
    return await work(async()=>{
      const peer=[...preparing].find(p=>p!==ready)
      release()
      if(peer){
        const timer=new AbortController()
        try{await Promise.race([peer.promise,delay(55000,null,{signal:AbortSignal.any([signal,timer.signal])})])}
        finally{timer.abort()}
      }
      signal.throwIfAborted()
    })
  }finally{release();signal.removeEventListener('abort',release)}
}

export async function withWindow(ids,job){
  const id=ids.find(id=>!occupied.has(id))
  if(!id)fail('window','Для параллельного запуска откройте второе отдельное окно AI Studio.')
  occupied.add(id)
  try{return await job(id)}finally{occupied.delete(id)}
}

// Only UI mutations compete. Observation and model inference stay independent.
let tail=Promise.resolve()
export function uiAction(signal,work){
  const next=tail.then(()=>{signal.throwIfAborted();return work()})
  tail=next.catch(()=>{})
  return next
}

// Snapshot only top-level Chrome handles. No tab enumeration or document reads.
async function studioWindows(signal,pid){
  const script=`
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ChromeFrames {
  delegate bool Callback(IntPtr h,IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Callback f,IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder b,int n);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder b,int n);
  public static void List(uint pid){
    EnumWindows((h,d)=>{
      uint p;
      GetWindowThreadProcessId(h,out p);
      if(p!=pid || !IsWindowVisible(h))return true;
      var b=new StringBuilder(512);
      GetClassName(h,b,512);
      if(b.ToString()!="Chrome_WidgetWin_1")return true;
      GetWindowText(h,b,512);
      Console.WriteLine(h.ToInt64()+" "+(b.ToString().EndsWith("Google AI Studio - Google Chrome",StringComparison.Ordinal)?"studio":"other"));
      return true;
    },IntPtr.Zero);
  }
}
"@
    [ChromeFrames]::List(${pid})`
  check(Number.isSafeInteger(pid)&&pid>0)
  const {stdout}=await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{signal,windowsHide:true,timeout:12000})
  return new Map(stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>line.split(' ')))
}

// Orca treeText folds line breaks. Read only the target edit's ValuePattern
// from this browser HWND, returning UTF-8 independently of console locale.
async function readEdit(id,pid,signal,prompt=false){
  check(/^\d+$/.test(id)&&Number.isSafeInteger(pid))
  const script=`
    $ErrorActionPreference='Stop'
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $w=[Windows.Automation.AutomationElement]::FromHandle([IntPtr][int64]${id})
    if($w.Current.ProcessId -ne ${pid}){throw 'window'}
    $filter=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,'${prompt?'Enter a prompt':'System instructions'}')
    $fields=@($w.FindAll([Windows.Automation.TreeScope]::Descendants,$filter) | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Edit})
    if($fields.Count -ne 1){throw 'edit'}
    $v=$fields[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
    [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($v)))`
  const {stdout}=await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{signal,windowsHide:true,timeout:15000})
  return Buffer.from(stdout.trim(),'base64').toString('utf8').replaceAll('\r\n','\n')
}

const drafts=new Map()
async function allocate(call,signal,pid,tab,log){
  const before=await studioWindows(signal,pid)
  const draft=drafts.get(tab)
  if(draft&&before.get(draft)==='studio'&&!occupied.has(draft))return draft
  const state=async id=>(await call(id,'get-app-state')).snapshot.treeText
  let source,seed
  for(const [handle,kind] of before){
    if(kind!=='studio')continue
    const tree=await state(handle)
    if(tree.match(/элемент вкладки /g)?.length!==1)continue
    if(!inspect(tree,true).length)continue
    source=handle
    seed=tree
    break
  }
  if(!source)fail('window','Откройте Google AI Studio в отдельном окне Chrome.')
  const menu=/(\d+) кнопка Chrome, Secondary Actions: Expand/.exec(seed)
  check(menu)
  const opened=await call(source,'click',['--element-index',menu[1],'--restore-window'])
  const item=/(\d+) элемент меню (New window|Новое окно)/i.exec(opened.snapshot.treeText)
  check(item&&inspect(opened.snapshot.treeText,true).length)
  await call(source,'click',['--element-index',item[1],'--restore-window'])
  const id=await observeUntil(async()=>{
    const added=[...(await studioWindows(signal,pid)).keys()].filter(h=>!before.has(h))
    check(added.length<=1)
    return added[0]
  },signal,15000,'новое окно Chrome',log)
  const tree=await state(id)
  const bar=/\b(\d+) поле (?:Address and search bar|Адресная строка и строка поиска)(?:, Secondary Actions: .*)?$/m.exec(tree)
  check(bar&&tree.match(/элемент вкладки /g)?.length===1&&/элемент вкладки (New Tab|Новая вкладка)/i.test(tree))
  const entered=await call(id,'set-value',['--element-index',bar[1],'--value',url,'--restore-window'])
  const filled=entered.snapshot.treeText
  check(filled.includes('Value: '+url)&&filled.match(/элемент вкладки /g)?.length===1)
  await call(id,'press-key',['--key','Return','--restore-window'])
  return id
}
export function recoverChrome({window,names,text,settings,signal,log}){
  check(/^\d+$/.test(window)&&names.length&&names.every(n=>/^nb-[a-f0-9-]{36}\.(png|jpg|webp)$/.test(n)))
  return withWindow([window],id=>runWindow({signal,mode:'recover',files:names,text,settings,log},id))
}

export async function chromeJob(job){
  if(job.files?.length>references.max||job.files?.some(f=>!Buffer.isBuffer(f.buffer)||
      !(job.files.filter(x=>x.mimeType===f.mimeType).length<=references.limits[f.mimeType])))
    fail('upload','Подтверждена загрузка до двух PNG, одного JPEG и одного WebP.')
  const listed=process.env.STUDIO_CHROME_WINDOW_ID
  if(listed&&!/^[1-9]\d*(,[1-9]\d*)*$/.test(listed))fail('window','Укажите HWND окон Chrome через запятую.')
  if(!listed)return job.mode==='run'?prepareTogether(job.signal,ready=>runWindow({...job,ready})):runWindow(job)
  const ids=listed.split(',')
  return withWindow(ids,id=>job.mode==='run'
    ?prepareTogether(job.signal,ready=>runWindow({...job,ready},id))
    :runWindow(job,id))
}

async function runWindow({tab,signal,mode,settings=[],files=[],text,submitted,ready:prepared,log=()=>{}},id){
  let target=[],after=false,pid,observedAt=0
  const app=()=>pid?'pid:'+pid:'chrome'
  async function call(command,args=[],input){
    signal.throwIfAborted()
    const start=Date.now()
    const cmd=['computer',command,'--app',app(),...target,...args,'--json']
    if(command!=='list-windows')cmd.push('--no-screenshot')
    if(!['list-windows','get-app-state'].includes(command))cmd.push('--full-tree')
    const proc=execute(cli,cmd,{timeout:40000,signal,windowsHide:true,maxBuffer:2000000})
    proc.child.stdin.on('error',()=>{})
    proc.child.stdin.end(input)
    const result=await proc.catch(e=>e)
    signal.throwIfAborted()
    let data
    try{data=JSON.parse(result.stdout)}catch{}
    log(command,{duration:Date.now()-start,result:data?.ok?'ok':'failed',errorClass:data?.error?.code})
    if(data?.error?.code==='app_not_found')fail('closed','Откройте обычный Chrome, войдите в AI Studio и обновите настройки.')
    if(!data?.ok)fail('connection','Нет связи с окном Chrome. Проверьте Orca, окно AI Studio и доступность UI Automation.')
    if(target.length){
      observedAt=Date.now()
      const snapshot=data.result.snapshot
      check(String(snapshot.window.id)===target[1]&&snapshot.app.pid===pid)
    }
    return data.result
  }
  const main=(await call('list-windows')).windows[0]
  if(!main?.app?.pid)fail('window','Откройте Chrome с пустым чатом AI Studio.')
  pid=main.app.pid
  const owned=!id
  if(owned)id=await uiAction(signal,async()=>{
    const selected=await allocate((h,...args)=>{
      target=['--window-id',h]
      return call(...args)
    },signal,pid,tab,log)
    check(!occupied.has(selected))
    occupied.add(selected)
    drafts.delete(tab)
    return selected
  })
  try{return await processPage()}finally{if(owned)occupied.delete(id)}
  async function processPage(){
  target=['--window-id',id]
  log('window',{window:target[1]})
  const read=async()=>inspect((await call('get-app-state')).snapshot.treeText,after)
  let rows
  if(mode==='recover'){
    after=true
    rows=await read()
    check(rows.some(r=>r.name==='текстовый '+text))
    check(rows.some(r=>r.name==='поле со списком Aspect ratio, Value: '+settings[2].value))
    check(!has(rows,/^кнопка Stop$/))
    return download(files)
  }
  rows=await observeUntil(async()=>{
    const page=await read()
    if(has(page,/^заголовок Run settings$/)&&has(page,/^группа Model selection$/)&&!has(page,/^кнопка Nano Banana Pro gemini-3-pro-image /))
      fail('model','Эта модель не поддерживается. Выберите Nano Banana Pro (gemini-3-pro-image).')
    return has(page,/^поле Enter a prompt$/)&&has(page,/^заголовок Run settings$/)&&has(page,/^кнопка Nano Banana Pro gemini-3-pro-image /)&&page
  },signal,60000,'редактор и настройки',log)
  const action=(row,...args)=>uiAction(signal,async()=>{
    // A peer may have held a native dialog while this action was queued.
    // Re-resolve the element by its exact accessible name in that case.
    if(Date.now()-observedAt>3000){
      rows=await read()
      const current=rows.filter(r=>r.name===row.name)
      check(current.length===1)
      row=current[0]
    }
    await perform(row,...args)
  })
  async function perform(row,command='click',args=[],input){
    check(rows.includes(row))
    const result=await call(command,['--element-index',row.id,...args],input)
    rows=inspect(result.snapshot.treeText,after)
    if(!after&&!rows.length)rows=await observeUntil(async()=>{
      const page=await read()
      return page.length&&page
    },signal,10000,'документ AI Studio',log)
  }
  if(!has(rows,/^счетчик Top P,/)){
    await action(one(rows,/^кнопка Expand or collapse advanced settings$/))
    if(!has(rows,/^счетчик Top P,/))rows=await observeUntil(async()=>{
      const page=await read()
      return has(page,/^счетчик Top P,/)&&page
    },signal,10000,'расширенные настройки',log)
  }
  verifyMedia(rows)
  async function instructions(wanted){
    await action(one(rows,/^кнопка System instructions$/))
    const input=()=>one(rows,/^поле System instructions(?:, Value: |$)/)
    const value=async()=>{
      input()
      return readEdit(id,pid,signal)
    }
    let current=await value()
    if(wanted!==undefined&&wanted!==current){
      if(!owned)fail('instructions','Изменение инструкции разрешено только в новом окне приложения.')
      // Never edit a named preset. Select a fresh instruction even when
      // the previous preset happened to have an empty body.
      if(current||!has(rows,/^поле со списком \+ Create new instruction,/)){
        await action(one(rows,/^поле со списком /),'perform-secondary-action',['--action','Expand'])
        await action(one(rows,/^параметр Create new instruction$/))
        check(await value()==='')
      }
      check(!wanted.includes('\0'))
      if(wanted)await action(input(),'set-value',['--value-stdin'],wanted)
      current=await value()
      check(current===wanted)
    }
    await action(one(rows,/^кнопка Close panel$/))
    return current
  }
  let system=await instructions()
  let actual=inventory(rows,system)
  log('inventory',{result:'verified',controls:actual.length})
  if(mode==='connect'||mode==='discover'){
    await action(one(rows,/^кнопка Nano Banana Pro gemini-3-pro-image /))
    const available=imageModels(rows)
    await action(one(rows,/^кнопка Close panel$/))
    actual=inventory(rows,system)
    actual[0].unsupportedModels=available.filter(m=>m!==model)
    if(owned&&tab){
      drafts.set(tab,id)
      if(drafts.size>64)drafts.delete(drafts.keys().next().value)
    }
    return actual
  }
  if(settings.length!==actual.length)fail('schema','Обновите настройки AI Studio перед запуском.')
  if(settings[0].value!==model)fail('model','Поддерживается только Nano Banana Pro.')
  let stops
  try{stops=JSON.parse(settings.at(-1).value)}catch{}
  if(!Array.isArray(stops)||stops.length>5||stops.some(v=>typeof v!=='string'||!v.trim()||/[\r\n]/.test(v))||new Set(stops).size!==stops.length)
    fail('stops','Stop sequences — JSON-массив непустых уникальных строк (до 5).')
  settings.at(-1).value=JSON.stringify(stops)
  for(const [i,want] of settings.entries()){
    const field=actual[i]
    check(field.label===want.label&&field.kind===want.kind)
    if(field.value===want.value)continue
    check(i>0)
    log('apply',{control:field.label})
    if(field.label==='System instructions'){
      system=await instructions(want.value)
    }else if(field.label==='Stop sequences (JSON)'){
      for(const value of stopValues(rows)){
        await action(rows.find(r=>r.name==='кнопка Remove '+value))
        check(!stopValues(rows).includes(value))
      }
      for(const value of stops)await uiAction(signal,async()=>{
        rows=await read()
        verifyMedia(rows)
        one(rows,/^поле Enter a prompt$/)
        await perform(one(rows,/^поле Add stop sequence$/),'set-value',['--value-stdin','--restore-window'],value)
        check(one(rows,/^поле Add stop sequence,/).name==='поле Add stop sequence, Value: '+value)
        const result=await call('press-key',['--key','Return','--restore-window'])
        rows=inspect(result.snapshot.treeText)
        check(stopValues(rows).includes(value))
      })
    }else if(field.kind==='select'){
      check(field.options.includes(want.value))
      await action(one(rows,new RegExp('^поле со списком '+field.label+',')),'perform-secondary-action',['--action','Expand'])
      await action(one(rows,new RegExp('^параметр '+want.value+'$')))
    }else if(field.kind==='check')await action(one(rows,/^switch Grounding with Google Search$/),'perform-secondary-action',['--action','Toggle'])
    else{
      check(/^\d+(\.\d+)?$/.test(want.value))
      await action(one(rows,new RegExp('^счетчик '+field.label+',')),'set-value',['--value-stdin'],want.value)
    }
    actual=inventory(rows,system)
    check(actual[i].value===want.value)
  }
  check(text.trim())
  verifyMedia(rows)
  const names=[]
  for(const file of files){
    const format=file.mimeType.slice(6)
    check(['png','jpeg','webp'].includes(format)&&(await sharp(file.buffer).metadata()).format===format)
    const name='nb-'+randomUUID()+'.'+(format==='jpeg'?'jpg':format)
    const path=join(tmpdir(),name)
    await writeFile(path,file.buffer,{flag:'wx'})
    try{
      await uiAction(signal,async()=>{
        rows=await read()
        verifyMedia(rows,names)
        await perform(one(rows,/^кнопка Insert images or files$/),'perform-secondary-action',['--action','Expand'])
        const upload=one(rows,/^элемент меню Upload files$/)
        await call('click',['--element-index',upload.id,'--restore-window'])
        await observeUntil(async()=>{
          const tree=(await call('get-app-state')).snapshot.treeText
          return /Диалоговое окно (Открытие|Open)\r?\n/.test(tree)&&/поле (Имя файла|File name):,(?: Value: nb-ref-[a-zA-Z0-9]{6},)? Secondary Actions: SetValue/.test(tree)
        },signal,30000,'диалог Chrome',log)
        await selectFile(target[1],pid,path,signal)
      })
      names.push(name)
      rows=await observeUntil(async()=>{
        const page=await read()
        if(!page.length)return
        try{verifyMedia(page,names)}catch(e){if(e.code==='mismatch')return;throw e}
        return page
      },signal,45000,'подтверждение '+format,log)
      log('upload',{result:'verified',count:names.length})
    }finally{await rm(path,{force:true})}
  }
  check(await instructions()===system)
  await action(one(rows,/^поле Enter a prompt$/),'set-value',['--value-stdin'],text)
  await prepared()
  await uiAction(signal,async()=>{
    rows=await read()
    const editor=one(rows,/^поле Enter a prompt, Value: /)
    if(/[\r\n]/.test(text))check(await readEdit(id,pid,signal,true)===text.replaceAll('\r\n','\n'))
    else check(editor.name==='поле Enter a prompt, Value: '+text)
    verifyMedia(rows,names)
    check(inventory(rows,system).every((f,i)=>f.value===settings[i].value))
    log('preflight',{result:'verified'})
    const run=one(rows,/^кнопка Run(?: Ctrl)?$/)
    submitted({window:id,pid,names})
    after=true
    await perform(run)
  })
  const ready=()=>has(rows,/^graphic Generated Image /)&&has(rows,/^панель инструментов Response actions$/)&&!has(rows,/^кнопка Stop$/)
  const observeResponse=()=>{
    if(has(rows,/^кнопка Stop$/))log('model',{window:id,result:'running'})
    return ready()
  }
  if(!observeResponse())await observeUntil(async()=>{rows=await read();return observeResponse()},signal,125000,'ответ модели',log)
  return download(names)
  async function download(names){
    const expected=generatedDownload(rows).filename
    verifyResultRefs(rows,names)
    const {blob,before}=await uiAction(signal,async()=>{
        rows=await read()
        verifyResultRefs(rows,names)
        const {filename,button}=generatedDownload(rows)
        check(filename===expected)
        await perform(rows[rows.indexOf(button)+1],'click',['--restore-window'])
        viewerDownload(rows,filename)
        await perform(one(rows,/^graphic Generated Image /),'click',['--mouse-button','right','--restore-window'])
        const save=one(rows,/^элемент меню (Save image as|Сохранить картинку как)…$/)
        await call('click',['--element-index',save.id,'--restore-window'])
        const blob=await observeUntil(async()=>{
          const tree=(await call('get-app-state')).snapshot.treeText
          if(!/Диалоговое окно (Сохранение|Save As)\r?\n/.test(tree)||!/элемент списка JPEG Image,/.test(tree))return
          const match=/поле (?:Имя файла|File name):, Value: ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\.jpg)?, Secondary Actions/.exec(tree)
          if(match)return match[1]+'.jpg'
        },signal,25000,'диалог сохранения JPEG',log)
        const dir=join(homedir(),'Downloads')
        const before=new Set(await readdir(dir))
        check(!before.has(blob))
        await selectFile(id,pid,join(dir,blob),signal,'save')
        return {blob,before}
      })
    return collect(blob,before,signal)
  }
}

}