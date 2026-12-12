import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import sharp from 'sharp'
import {openStore} from './store.mjs'
import {createApp} from './app.mjs'

// Explicit opt-in only. Uses two real generations and two dedicated, blank
// Pro windows opened automatically. The SQLite database is temporary.
test('real Studio jobs save separate responses and report observed model states',{skip:process.env.NB82_TEST!=='parallel'},async t=>{
  assert.ok(!process.env.STUDIO_CHROME_WINDOW_ID)
  const dir=await mkdtemp(join(tmpdir(),'nb82-')),store=openStore(dir)
  const refs=['png','png'].map((fmt,i)=>({id:'r'+i,name:'color.'+fmt,mimeType:'image/'+fmt,url:'/api/chats/c/references/r'+i+'/file'}))
  const files=await Promise.all(refs.map(async({id,mimeType},i)=>({id,bytes:await sharp({create:{width:256,height:256,channels:3,background:i?'#15aa45':'#ed371c'}}).toFormat(mimeType.slice(6)).toBuffer()})))
  const date=new Date().toISOString()
  store.save({id:'c',createdAt:date,updatedAt:date,title:'Test',references:refs,
    messages:refs.map(({id},i)=>({role:'assistant',id:'m'+i,promptEn:'Generate a simple studio photo of a toy airplane painted the reference color on white.',references:[{id,role:'style'}],revision:0}))},files)
  const server=createApp({store}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();store.close()})
  const base='http://127.0.0.1:'+server.address().port
  console.log(dir,base)
  async function api(id='',data){
    const res=await fetch(base+'/api/ai'+(id?'/'+id:''),data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
    assert.equal(res.status,200)
    return res.json()
  }
  async function run(tab,mode){
    await api(tab.id,{mode,rev:tab.rev})
    let last
    for(;;){
      tab=(await api()).tabs.find(x=>x.id===tab.id)
      const j=tab.jobs[0], e=j.events?.at(-1)
      if(last!==e?.at)console.log(tab.id,j.state,e?.step,e?.expected,e?.result,e?.errorClass,j.error)
      last=e?.at
      if(['done','error','cancelled'].includes(j.state))break
      await delay(800)
    }
    const job=tab.jobs[0]
    assert.equal(job.state,'done')
    if(mode==='discover')return tab
    const path=job.images[0],res=await fetch(base+path)
    assert.equal(res.status,200)
    const b=Buffer.from(await res.arrayBuffer())
    const row=store.db.prepare('select * from ai_images where id=? and tab=?').get(path.split('/').pop(),tab.id)
    assert.ok(b.equals(row.bytes))
    const {format,width,height}=await sharp(b).metadata()
    assert.equal(format,'jpeg')
    await writeFile(join(dir,tab.id+'.jpg'),b)
    console.log(tab.id,path,b.length,width,height,'SQLite OK')
    const rgb=await sharp(b).resize(64,64,{fit:'fill'}).removeAlpha().raw().toBuffer()
    let red=0,green=0
    for(let i=0;i<rgb.length;i+=3){
      if(rgb[i]>rgb[i+1]+35)red++
      if(rgb[i+1]>rgb[i]+35)green++
    }
    assert.ok(tab.message==='m0'?red>green:green>red)
    return job.events
  }
  const tabs=[]
  for(const i of [0,1]){
    const tab=await run(await api('',{chat:'c',message:'m'+i,revision:0,lang:'en'}),'discover')
    const values=tab.settings.map(f=>f.value)
    values[2]=i?'4:3':'1:1'
    await api(tab.id,{mode:'edit',rev:tab.rev,values})
    tabs.push((await api()).tabs.find(x=>x.id===tab.id))
  }
  const results=await Promise.allSettled(tabs.map(t=>run(t,'run')))
  assert.ok(results.every(r=>r.status==='fulfilled'))

  const jobs=(await api()).tabs.map(t=>t.jobs[0])
  assert.equal(new Set(jobs.map(j=>j.binding.window)).size,2)
  for(const job of jobs){
    console.log(job.binding.window,job.events.filter(e=>['submit','model','done'].includes(e.step)||e.expected==='ответ модели').map(e=>[e.step,e.at,e.result]))
    assert.equal(job.events.filter(e=>e.step==='submit').length,1)
  }
})