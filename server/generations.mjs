import {randomUUID} from 'node:crypto'
import {createRpaDriver} from './ai-studio-rpa.mjs'
import {recoverChrome} from './chrome-uia.mjs'

function saveImages(db,tab,job,result){
  job.message=result.message
  job.images=result.outputs.map(data=>{
    const [,mime,base64]=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(data)
    const id=randomUUID()
    db.prepare('INSERT INTO ai_images VALUES(?,?,?,?)').run(id,tab.id,mime,Buffer.from(base64,'base64'))
    return '/api/ai/images/'+id
  })
}

// Local reconciliation only. Never invoke the generation driver from here.
export async function recoverDownload(store,tabId,signal,verifiedLegacyNames){
  const {db}=store
  const read=()=>db.prepare('SELECT data FROM ai_tabs WHERE id=?').get(tabId)?.data
  const snapshot=read(),tab=JSON.parse(snapshot),job=tab.jobs[0]
  if(job.mode!=='run'||job.state!=='error'||!job.sent||job.images||job.testDriver||
    job.events.at(-1)?.errorClass!=='скачивание JPEG')throw Error('Нет подтверждённого ответа для скачивания.')
  const window=job.binding?.window??job.events.find(e=>e.step==='window')?.window
  const names=job.binding?.names??verifiedLegacyNames
  if(names?.length!==tab.refs.length||!tab.refs.every((r,i)=>names[i].endsWith('.'+(r.mimeType==='image/jpeg'?'jpg':r.mimeType.slice(6)))))throw Error('Проверьте референсы.')
  const result=await recoverChrome({window,names,text:tab.text,settings:job.settings,signal})
  signal.throwIfAborted()
  db.exec('BEGIN IMMEDIATE')
  try{
    if(read()!==snapshot)throw Error('Вкладка изменилась.')
    saveImages(db,tab,job,result)
    job.state='done'
    delete job.error
    job.events=[...job.events.slice(-47),{step:'recovered',at:Date.now(),result:'verified'}]
    tab.rev++
    db.prepare('UPDATE ai_tabs SET data=? WHERE id=?').run(JSON.stringify(tab),tabId)
    db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
}

const live = job => ['queued','running','submitted'].includes(job?.state)
export function generations(app,{store,getChat,findAssistant,checkRevision,invalid,driver:injected}) {
  const driver=injected??createRpaDriver(store.directory)
  const {db}=store
  db.exec(`CREATE TABLE IF NOT EXISTS ai_tabs(id TEXT PRIMARY KEY,chat TEXT REFERENCES chats(id) ON DELETE CASCADE,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_images(id TEXT PRIMARY KEY,tab TEXT REFERENCES ai_tabs(id) ON DELETE CASCADE,mime TEXT,bytes BLOB);`)
  app.use('/api/ai',(req,res,next)=>{
    if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host) invalid('Откройте AI Studio из локального редактора.')
    if(req.method==='POST'&&!req.is('application/json'))invalid('Используйте JSON.')
    next()
  })
  const list=()=>db.prepare('SELECT data FROM ai_tabs ORDER BY rowid').all().map(row=>JSON.parse(row.data))
  const read=id=>JSON.parse(db.prepare('SELECT data FROM ai_tabs WHERE id=?').get(id)?.data??'null')
  const put=(tab,progress=false)=>{
    if(!progress)tab.rev++
    db.prepare('UPDATE ai_tabs SET data=? WHERE id=?').run(JSON.stringify(tab),tab.id)
  }
  for(const tab of list()) if(live(tab.jobs[0])){
    Object.assign(tab.jobs[0],{state:'error',error:'Сервер перезапущен. Перед повтором проверьте историю AI Studio.'})
    put(tab)
  }
  const queue=[], active=new Map()
  const limit=Math.min(injected?4:2,Math.max(1,parseInt(process.env.STUDIO_AI_PARALLEL,10)||2))
  db.exec('CREATE TABLE IF NOT EXISTS ai_pause(id INTEGER PRIMARY KEY,until_ms INTEGER)')
  const pause=()=>db.prepare('SELECT until_ms FROM ai_pause WHERE id=1').get()?.until_ms??0
  function report(tab,job,step,details={}){
    const event={at:Date.now(),tab:tab.id,job:job.id,step,attempt:1,...details}
    job.events=[...(job.events??[]).slice(-47),event]
    for(const old of tab.jobs.slice(10))delete old.events
  }
  function pump(){
    while(active.size<limit && queue.length){
      const tab=read(queue.shift())
      if(tab?.jobs[0]?.state!=='queued') continue
      const job=tab.jobs[0], control=new AbortController()
      active.set(tab.id,control)
      if(pause()>Date.now()){
        active.delete(tab.id)
        job.state='error'
        job.error='Лимит Google. Запуск приостановлен до '+new Date(pause()).toLocaleString('ru')
        put(tab)
        continue
      }
      const started=Date.now()
      report(tab,job,'start',{expected:job.mode})
      const timer=setTimeout(()=>control.abort('timeout'),(job.mode==='run'?540000:300000)+Math.min(tab.refs.length,4)*120000)
      job.state='running'
      put(tab)
      const {signal}=control
      Promise.resolve().then(()=>driver({
        tab:tab.id,signal,log:(step,details)=>{
          report(tab,job,step,details)
          if(step==='window')job.binding={window:details.window}
          if(['window','observe','model','inventory'].includes(step))put(tab,true)
        },mode:job.mode,settings:job.settings,text:tab.text,
        files:job.mode==='run'?tab.refs.map(ref=>({name:ref.name,mimeType:ref.mimeType,buffer:store.file(tab.chat,ref.id)})):[],
        submitted:binding=>{signal.throwIfAborted();if(job.sent)throw Error('Повторная отправка запрещена.')
          if(binding)job.binding=binding
          if(pause()>Date.now())throw Object.assign(Error('Лимит Google. Запуск приостановлен.'),{public:true,code:'paused'})
          report(tab,job,'submit',{expected:'response',retry:false})
          job.sent=true;job.state='submitted';put(tab)}
      })).then(result=>{
        signal.throwIfAborted()
        if(job.mode==='discover'){tab.detectedModel=result[0].value;tab.settings=result}
        else saveImages(db,tab,job,result)
        job.state='done'
        report(tab,job,'done',{duration:Date.now()-started})
      }).catch(e=>{
        if(e.code==='quota'){
          const until=Math.max(pause(),Date.now()+(e.retryMs||300000))
          db.prepare('INSERT OR REPLACE INTO ai_pause VALUES(1,?)').run(until)
        }
        report(tab,job,'failed',{errorClass:signal.reason||e.code||'unknown',duration:Date.now()-started,retry:false})
        job.state=signal.reason==='cancel'?'cancelled':'error'
        job.error=signal.reason==='timeout'?'Превышено время ожидания.':signal.aborted?'Остановлено.':(e.public?e.message:'Ошибка управления Chrome. Проверьте окно AI Studio.')+(e.code==='quota'?' Пауза до '+new Date(pause()).toLocaleString('ru'):'')
      }).finally(()=>{
        clearTimeout(timer)
        active.delete(tab.id)
        put(tab)
        pump()
      })
    }
  }
  app.delete('/api/chats/:id',(req,res,next)=>{
    if(list().some(t=>t.chat===req.params.id&&live(t.jobs[0]))) invalid('Сначала остановите генерации этого чата.')
    next()
  })
  app.get('/api/ai',(_,res)=>res.json({tabs:list(),limit,pausedUntil:pause()}))
  app.get('/api/ai/images/:id',(req,res)=>{
    const row=db.prepare('SELECT * FROM ai_images WHERE id=?').get(req.params.id)
    if(!row)return res.sendStatus(404)
    res.type(row.mime).send(Buffer.from(row.bytes))
  })
  app.post('/api/ai',(req,res)=>{
    if(req.body.copy){
      const old=read(req.body.copy)
      if(!old) invalid('Вкладка удалена.')
      const tab={...old,id:randomUUID(),jobs:[],rev:0}
      db.prepare('INSERT INTO ai_tabs VALUES(?,?,?)').run(tab.id,tab.chat,JSON.stringify(tab))
      return res.json(tab)
    }
    const {chat:id,message,revision,lang}=req.body
    const chat=getChat(id), source=findAssistant(chat,message)
    checkRevision(source,revision)
    if(!['en','ru'].includes(lang))invalid('Неизвестный язык.')
    const tab={id:randomUUID(),chat:id,message,revision,lang,rev:0,version:chat.messages.filter(m=>m.role==='assistant').indexOf(source)+1,
      text:lang==='en'?source.promptEn:source.promptRu,refs:(source.references??[]).map(({id,role})=>{
        const {name,mimeType,url}=chat.references.find(r=>r.id===id)
        return {id,role,name,mimeType,url}
      }),settings:[],jobs:[]}
    db.prepare('INSERT INTO ai_tabs VALUES(?,?,?)').run(tab.id,id,JSON.stringify(tab))
    res.json(tab)
  })
  app.post('/api/ai/:id',(req,res)=>{
    const tab=read(req.params.id)
    const {mode,rev,values}=req.body
    if(!tab || tab.rev!==rev) invalid('Вкладка изменилась. Обновите данные.')
    const last=tab.jobs[0]
    if(mode==='cancel' && live(last)){
      if(active.has(tab.id)) active.get(tab.id).abort('cancel')
      else {last.state='cancelled';put(tab)}
    }else{
      if(live(last)) invalid('Запуск уже выполняется.')
      if(mode==='close'){
        db.prepare('DELETE FROM ai_tabs WHERE id=?').run(tab.id)
        return res.json({})
      }
      if(!['run','discover','edit'].includes(mode)) invalid('Недоступная операция.')
      if(mode==='edit'){
        if(!Array.isArray(values)||values.length!==tab.settings.length)invalid('Проверьте настройки.')
        tab.settings.forEach((f,i)=>{
          const v=values[i]
          if(typeof v!=='string'||(v!==f.value && (f.disabled || (f.kind==='select'&&!f.options.includes(v))))) invalid('Недоступное значение.')
          f.value=v
        })
      }else{
        if(mode==='run' && (!tab.settings.length || tab.settings[0].value!==tab.detectedModel))invalid('Сначала получите настройки.')
        if(pause()>Date.now())invalid('Лимит Google. Пауза до '+new Date(pause()).toLocaleString('ru'))
        tab.jobs.unshift({id:randomUUID(),mode,testDriver:Boolean(injected),state:'queued',settings:tab.settings,at:new Date().toISOString()})
        queue.push(tab.id)
      }
      put(tab)
      pump()
    }
    res.json(read(tab.id))
  })
}
