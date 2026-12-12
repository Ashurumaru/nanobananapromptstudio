import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {readdir,readFile,lstat} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import sharp from 'sharp'

const execute=promisify(execFile)
const model='gemini-3-pro-image'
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
    return m?[{id:m[1],name:m[2]}]:[]
  })
  const address=one(rows,/Address and search bar, Value:/).name.split('Value: ')[1]
  if(/^(https:\/\/)?accounts\.google\.com\//.test(address))fail('login','Войдите в Google вручную в обычном Chrome, затем обновите настройки.')
  check((after?/^(https:\/\/)?aistudio\.google\.com\/prompts\//.test(address):address.replace(/^https:\/\//,'')===url.slice(8)))
  one(rows,/^элемент вкладки /)
  const start=rows.findIndex(r=>/^документ .*Value: https:\/\/aistudio\.google\.com\/prompts\//.test(r.name))
  if(start<0)return []
  const page=rows.slice(start)
  if(has(page,/^(текстовый|заголовок|оповещение|состояние) .*?(captcha|verify you are human|access denied|unusual traffic|permission denied|access blocked)/i))
    fail('access','Google ограничил доступ. Проверьте Chrome вручную.')
  const quota=page.find(r=>/^(текстовый|заголовок|оповещение|состояние) .*?(quota exceeded|exceeded.*quota|rate limit|too many requests|resource exhausted|\b429\b)/i.test(r.name))
  if(quota){
    const sec=Number(/(?:retry-after:?|retry in)\s*(\d+)(?:s| seconds|$)/i.exec(quota.name)?.[1])
    fail('quota','Лимит Google. Автоматического повтора не будет.',{retryMs:sec>0?sec*1000:300000})
  }
  return page
}

const specs=[
  ['Temperature','счетчик'],['Aspect ratio','поле со списком','Auto 1:1 9:16 16:9 3:4 4:3 3:2 2:3 5:4 4:5 21:9'],
  ['Resolution','поле со списком','1K 2K 4K'],['Maximum output tokens','счетчик'],['Top P','счетчик']
]
export function inventory(rows){
  one(rows,/^кнопка Nano Banana Pro gemini-3-pro-image /)
  one(rows,/^заголовок Generate images with Nano Banana Pro$/)
  one(rows,/^поле Add stop sequence$/)
  one(rows,/^switch Grounding with Google Search$/)
  const panel=rows.slice(rows.indexOf(one(rows,/^заголовок Run settings$/))+1)
  const end=panel.findIndex(r=>/^группа cdk-live-announcer/.test(r.name))
  check(end>0)
  for(const {name} of panel.slice(0,end)){
    check(/^(группа|текстовый)( |$)|^заголовок (Temperature|Aspect ratio|Resolution|Output length|Top P)$|^кнопка (Get code|Reset default settings|Close run settings panel|Nano Banana Pro gemini-3-pro-image .*|System instructions|Expand or collapse (tools|advanced settings))$|^поле Add stop sequence$|^switch Grounding with Google Search$|^ползунок (Temperature|Top P), Value: /.test(name)
      || specs.some(([label,role])=>name.startsWith(role+' '+label+', Value: ')))
  }
  const fields=[{label:'Model',kind:'select',options:[model],value:model}]
  for(const [label,role,choices] of specs){
    const row=one(rows,new RegExp('^'+role+' '+label+', Value: '))
    const value=row.name.split(', Value: ')[1]
    const options=choices?.split(' ')
    check(options?options.includes(value):/^\d+(\.\d+)?$/.test(value))
    if(['Top P','Temperature'].includes(label))check(one(rows,new RegExp('^ползунок '+label+', Value: ')).name.endsWith('Value: '+value))
    fields.push({label,kind:options?'select':'number',value,...(options?{options}:{})})
  }
  fields.push({label:'Grounding with Google Search',kind:'check',value:String(has(rows,/^кнопка Remove Grounding with Google Search$/))})
  return fields
}

async function observeUntil(read,signal,ms,code){
  const end=Date.now()+ms
  let backoff=250
  do{
    signal.throwIfAborted()
    const result=await read()
    if(result)return result
    await delay(backoff,null,{signal})
    backoff=Math.min(2500,backoff*2)
  }while(Date.now()<end)
  fail(code,'Не дождались состояния «'+code+'». Проверьте Chrome, вход в AI Studio и папку загрузок.')
}

export async function collect(filename,before,signal,dir=join(homedir(),'Downloads')){
  check(/^Generated Image [A-Za-z0-9 ,_-]+\.jpg$/.test(filename))
  const stem=filename.slice(0,-4)
  const file=await observeUntil(async()=>{
    const names=(await readdir(dir)).filter(n=>!before.has(n)&&n.startsWith(stem)&&/^( \(\d+\))?\.jpg$/.test(n.slice(stem.length)))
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

export async function chromeJob({signal,mode,settings=[],files=[],text,submitted,log=()=>{}}){
  if(files.length)fail('upload','Orca UIA не подтверждает выбор файла в Chrome. Задания с референсами остановлены до отправки.')
  let target=[],after=false
  async function call(command,args=[],input){
    signal.throwIfAborted()
    const start=Date.now()
    const cmd=['computer',command,'--app','chrome',...target,...args,'--json']
    if(command!=='list-windows')cmd.push('--no-screenshot')
    if(!['list-windows','get-app-state'].includes(command))cmd.push('--full-tree')
    const proc=execute(cli,cmd,{timeout:25000,signal,windowsHide:true,maxBuffer:2000000})
    proc.child.stdin.on('error',()=>{})
    proc.child.stdin.end(input)
    const result=await proc.catch(e=>e)
    signal.throwIfAborted()
    let data
    try{data=JSON.parse(result.stdout)}catch{}
    log(command,{duration:Date.now()-start,result:data?.ok?'ok':'failed'})
    if(!data?.ok)fail('connection','Нет связи с окном Chrome. Проверьте Orca, окно AI Studio и доступность UI Automation.')
    return data.result
  }
  const window=async()=>{
    const w=(await call('list-windows')).windows
    if(w.length!==1)fail('window','Откройте обычный Chrome и проверьте доступность окна.')
    return w[0]
  }
  const previous=await window()
  const path=(await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command','(Get-Process -Id '+Number(previous.app.pid)+').Path'],{windowsHide:true,signal})).stdout.trim()
  check(/\\chrome\.exe$/i.test(path))
  await execute(path,['--new-window',url],{windowsHide:true,signal,timeout:10000})
  const current=await observeUntil(async()=>{
    const w=await window()
    return w.app.pid===previous.app.pid&&w.id!==previous.id&&/AI Studio/.test(w.title)&&w
  },signal,20000,'новое окно AI Studio')
  target=['--window-id',String(current.id)]
  const read=async()=>inspect((await call('get-app-state')).snapshot.treeText,after)
  let rows=await observeUntil(async()=>{
    const page=await read()
    return has(page,/^поле Enter a prompt$/)&&has(page,/^заголовок Run settings$/)&&page
  },signal,30000,'редактор и настройки')
  async function action(row,command='click',args=[],input){
    check(rows.includes(row))
    const result=await call(command,['--element-index',row.id,...args],input)
    rows=inspect(result.snapshot.treeText,after)
  }
  if(!has(rows,/^счетчик Top P,/))await action(one(rows,/^кнопка Expand or collapse advanced settings$/))
  let actual=inventory(rows)
  log('inventory',{result:'verified',controls:actual.length})
  if(mode==='connect'||mode==='discover')return actual
  check(settings.length===actual.length)
  for(const [i,want] of settings.entries()){
    const field=actual[i]
    check(field.label===want.label&&field.kind===want.kind)
    if(field.value===want.value)continue
    check(i>0)
    log('apply',{control:field.label})
    if(field.kind==='select'){
      check(field.options.includes(want.value))
      await action(one(rows,new RegExp('^поле со списком '+field.label+',')),'perform-secondary-action',['--action','Expand'])
      await action(one(rows,new RegExp('^параметр '+want.value+'$')))
    }else if(field.kind==='check')await action(one(rows,/^switch Grounding with Google Search$/),'perform-secondary-action',['--action','Toggle'])
    else{
      check(/^\d+(\.\d+)?$/.test(want.value))
      await action(one(rows,new RegExp('^счетчик '+field.label+',')),'set-value',['--value-stdin'],want.value)
    }
    actual=inventory(rows)
    check(actual[i].value===want.value)
  }
  check(text.trim()&&!has(rows,/^graphic |^кнопка Rerun this turn/))
  await action(one(rows,/^поле Enter a prompt$/),'set-value',['--value-stdin'],text)
  rows=await read()
  check(one(rows,/^поле Enter a prompt/).name==='поле Enter a prompt, Value: '+text)
  check(!has(rows,/^graphic |^кнопка Rerun this turn/))
  check(inventory(rows).every((f,i)=>f.value===settings[i].value))
  log('preflight',{result:'verified'})
  const run=one(rows,/^кнопка Run(?: Ctrl)?$/)
  submitted()
  after=true
  await action(run)
  const ready=()=>has(rows,/^graphic Generated Image /)&&has(rows,/^панель инструментов Response actions$/)&&!has(rows,/^кнопка Stop$/)
  if(!ready())await observeUntil(async()=>{rows=await read();return ready()},signal,125000,'ответ модели')
  const filename=one(rows,/^graphic Generated Image /).name.slice(8).replaceAll(':','_')
  const before=new Set(await readdir(join(homedir(),'Downloads')))
  await action(one(rows,/^кнопка Download$/))
  return collect(filename,before,signal)
}

