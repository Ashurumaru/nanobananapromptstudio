import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from 'playwright-core'
import {openStore} from './store.mjs'
import {createApp} from './app.mjs'
import {reconcile} from './ai-studio-rpa.mjs'

test('browser re-reads controls after model change and rejects UI drift',async t=>{
  let browser
  try {browser=await chromium.launch({channel:'chrome'})}catch(e){return t.skip('Chrome unavailable')}
  t.after(()=>browser.close())
  const p=await browser.newPage()
  await p.setContent(`<ms-run-settings style="display:block">
    <select aria-label="Model" onchange="document.querySelector('input').value=4"><option>A</option><option>B</option></select>
    <input type="number" aria-label="Count" value="1"><input aria-label="Enabled" type="checkbox">
    </ms-run-settings>`)
  const settings=await reconcile(p,[],true)
  assert.deepEqual(settings.map(f=>f.value),['A','1','false'])
  settings[0].value='B'
  settings[1].value='2'
  settings[2].value='true'
  assert.deepEqual(await reconcile(p,settings),settings)
  await p.locator('input').first().evaluate(el=>el.onblur=()=>el.value='9')
  settings[1].value='3'
  await assert.rejects(reconcile(p,settings),/не подтвердил/)
  await p.locator('ms-run-settings').evaluate(el=>el.insertAdjacentHTML('beforeend','<button>Unknown setting</button>'))
  await assert.rejects(reconcile(p,[],true),/Неизвестный/)
  await p.locator('button').evaluate(el=>el.remove())
  await p.locator('select').evaluate(el=>el.remove())
  await assert.rejects(reconcile(p,settings),/модель/)
})

test('AI snapshot, independent concurrent runs, queue, stale click, cancel and SQLite restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nb-ai-'))
  let store=openStore(dir)
  const date=new Date().toISOString()
  store.save({id:'c',createdAt:date,updatedAt:date,title:'Test',references:[{id:'r',name:'test.png',mimeType:'image/png'}],
    messages:[{role:'assistant',id:'m',promptEn:'original',promptRu:'текст',references:[{id:'r',role:'style'}],revision:0}]},[{id:'r',bytes:Buffer.from('ref')}])
  const started=[]
  let release
  const gate=new Promise(resolve=>release=resolve)
  const driver=async ({mode,text,files,settings,signal,submitted})=>{
    if(mode==='discover')return [{label:'Model',kind:'select',options:['A','B'],value:settings[0]?.value??'A'}]
    assert.equal(text,'original')
    assert.equal(files[0].buffer.toString(),'ref')
    started.push(settings[0].value)
    submitted()
    await Promise.race([gate,once(signal,'abort')])
    return {outputs:['data:image/png;base64,'+Buffer.from(settings[0].value).toString('base64')]}
  }
  const server=createApp({store,driver}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.close();store.close();await rm(dir,{recursive:true,force:true})})
  const url='http://127.0.0.1:'+server.address().port+'/api/ai'
  async function api(id='',data){
    const res=await fetch(url+(id?'/'+id:''),data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
    if(!res.ok)throw Error(String(res.status))
    return res.json()
  }
  const read=async i=>(await api()).tabs[i]
  const act=(tab,mode,values)=>api(tab.id,{mode,rev:tab.rev,values})
  const first=await api('',{chat:'c',message:'m',revision:0,lang:'en'})
  const chat=store.get('c')
  chat.messages[0].promptEn='new'
  store.save(chat)
  await act(first,'discover')
  const a=await read(0)
  assert.equal(a.version,1)
  const edited=await act(await api('',{copy:a.id}),'edit',['B'])
  await assert.rejects(act(edited,'run'),/400/)
  await act(edited,'discover')
  const b=await read(1)
  const c=await api('',{copy:a.id})
  await act(a,'run')
  await assert.rejects(act(a,'run'),/400/)
  await act(b,'run')
  await act(c,'run')
  assert.deepEqual(started,['A','B'])
  assert.equal((await read(2)).jobs[0].state,'queued')
  await act(await read(2),'cancel')
  await act(await read(0),'cancel')
  release()
  await delay(50)
  assert.equal((await read(0)).jobs[0].state,'cancelled')
  assert.equal((await read(2)).jobs[0].state,'cancelled')
  const image=(await read(1)).jobs[0].images[0]
  assert.equal(await (await fetch(new URL(image,url))).text(),'B')
  await act(await read(1),'run')
  await delay(50)
  store.close()
  store=openStore(dir)
  const saved=JSON.parse(store.db.prepare('select data from ai_tabs where id=?').get(b.id).data)
  assert.equal(saved.jobs.length,3)
  assert.equal(saved.jobs[1].images[0],image)
  assert.equal(saved.settings[0].value,'B')
  assert.equal(saved.jobs[0].testDriver,true)
  saved.jobs.unshift({mode:'run',state:'submitted',sent:true})
  store.db.prepare('UPDATE ai_tabs SET data=? WHERE id=?').run(JSON.stringify(saved),b.id)
  createApp({store,driver})
  const recovered=JSON.parse(store.db.prepare('SELECT data FROM ai_tabs WHERE id=?').get(b.id).data)
  assert.equal(recovered.jobs[0].state,'error')
  assert.equal(recovered.jobs[0].sent,true)
  assert.deepEqual(started,['A','B','B'])
})

test('browser jobs submit in separate local fixture pages and only collect their own image',async t=>{
  const {createRpaDriver}=await import('./ai-studio-rpa.mjs')
  const {default:sharp}=await import('sharp')
  let browser
  try {browser=await chromium.launch({channel:'chrome'})}catch{return t.skip('Chrome unavailable')}
  t.after(()=>browser.close())
  const context=await browser.newContext()
  const images=await Promise.all(['red','blue'].map(async background=>'data:image/png;base64,'+
    (await sharp({create:{width:150,height:150,channels:3,background}}).png().toBuffer()).toString('base64')))
  await context.route('**/*',route=>route.fulfill({contentType:'text/html',body:`
    <ms-run-settings style="display:block"><select aria-label="Model"><option>A</option><option>B</option></select></ms-run-settings>
    <button>Run settings</button><ms-prompt-input-wrapper><span data-upload-state="complete" data-file-name="ref.png"><textarea></textarea><input type="file" multiple accept="image/*"
      onchange="this.after(Object.assign(document.createElement('img'),{src:window.URL.createObjectURL(this.files[0])}))"></span></ms-prompt-input-wrapper>
    <button onclick="submitJob()">Run</button>
    <script>function submitJob(){
      const i=document.querySelector('select').selectedIndex
      const answer=document.createElement('div')
      answer.dataset.turnRole='model'
      answer.textContent=document.querySelector('textarea').value
      answer.append(Object.assign(new Image(),{src:${JSON.stringify(images)}[i]}))
      document.body.append(answer)
    }</script>`}))
  const driver=createRpaDriver(null,context)
  const signal=AbortSignal.timeout(20000)
  const settings=await driver({mode:'discover',settings:[],signal})
  let submitted=0
  const responses=await Promise.all(['A','B'].map((value,i)=>driver({
    mode:'run',signal,text:'prompt '+value,settings:[{...settings[0],value}],
    files:[{name:'ref.png',mimeType:'image/png',buffer:Buffer.from(images[i].split(',')[1],'base64')}],
    submitted(){submitted++}
  })))
  await assert.rejects(driver({mode:'run',signal,text:'wrong ref',settings,
    files:[{name:'other.png',mimeType:'image/png',buffer:Buffer.from(images[0].split(',')[1],'base64')}],
    submitted(){submitted++}
  }),/загрузку референсов/)
  assert.equal(submitted,2)
  assert.deepEqual(responses,[{outputs:[images[0]],message:'prompt A'},{outputs:[images[1]],message:'prompt B'}])
  assert.equal(context.pages().length,0)
})

