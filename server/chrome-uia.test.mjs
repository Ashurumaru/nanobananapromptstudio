import test from 'node:test'
import assert from 'node:assert/strict'
import {imageModels,inspect,observeUntil,chromeJob,inventory,verifyMedia,generatedDownload,withWindow,uiAction,stopValues,collect,verifyResultRefs,prepareTogether} from './chrome-uia.mjs'
import sharp from 'sharp'
import {viewerDownload} from './chrome-uia.mjs'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {openStore} from './store.mjs'
import {createApp} from './app.mjs'

const url='https://aistudio.google.com/prompts/new_chat?model=gemini-3-pro-image'
const tree=`1 поле Address and search bar, Value: ${url}
2 элемент вкладки Google AI Studio
3 документ Google AI Studio, Value: ${url}
4 поле Enter a prompt`

test('UIA waits for document, rejects changed tab, login, challenge and quota',()=>{
  assert.deepEqual(inspect('1 панель [disabled]'),[])
  assert.equal(inspect(tree).length,2)
  assert.throws(()=>inspect(tree+'\n5 элемент вкладки Other'),{code:'mismatch'})
  assert.throws(()=>inspect(tree.replace(url,'https://accounts.google.com/login')),{code:'login'})
  assert.throws(()=>inspect(tree+'\n5 заголовок Verify you are human'),{code:'access'})
  assert.throws(()=>inspect(tree+'\n5 оповещение Too many requests. Retry in 2 minutes'),{code:'quota',retryMs:120000})
  assert.throws(()=>inspect(tree+'\n5 текстовый 429 Retry-After: 61'),{code:'quota',retryMs:61000})
  assert.throws(()=>inventory(inspect(tree)),{code:'mismatch'})
})

test('canonical new chat URL must agree with the document',()=>{
  const clean=url.split('?')[0]
  assert.equal(inspect(tree.replaceAll(url,clean)).length,2)
  const image='Unlabeled graphic nb-test.png. To get missing image descriptions, open the context menu.'
  assert.equal(inspect(tree+'\n5 '+image).at(-1).name,'graphic nb-test.png')
  assert.equal(inspect(tree+'\n5 Unlabeled graphic nb-test.png').at(-1).name,'graphic nb-test.png')
  assert.throws(()=>inspect(tree.replace(url,clean)),{code:'mismatch'})
  assert.throws(()=>inspect(tree.replaceAll(url,clean+'?model=other')),{code:'mismatch'})
})

test('parallel windows retain ownership while only UI actions serialize',async()=>{
  const ids=['11','22'],order=[],signal=new AbortController().signal
  const submit=Promise.withResolvers(),response=Promise.withResolvers()
  const first=withWindow(ids,async id=>{
    assert.equal(id,'11')
    await uiAction(signal,async()=>{order.push('start');await submit.promise;order.push('sent')})
    await response.promise
  })
  const second=withWindow(ids,async id=>{
    assert.equal(id,'22')
    await uiAction(signal,()=>order.push('second'))
    await assert.rejects(withWindow(ids,()=>{}),{code:'window'})
    response.resolve()
  })
  submit.resolve()
  await Promise.all([first,second])
  assert.deepEqual(order,['start','sent','second'])
  await assert.rejects(withWindow(ids,()=>uiAction(signal,()=>{throw Error('failed')})),/failed/)
  assert.equal(await withWindow(ids,id=>uiAction(signal,()=>id)),'11')
})

test('paired preflight waits outside the mutex and releases a surviving peer',async()=>{
  const signal=new AbortController().signal
  for(const fail of [true,false]){
    const gate=Promise.withResolvers(),order=[]
    const a=prepareTogether(signal,async ready=>{
      await gate.promise
      order.push('a ready')
      await ready()
      order.push('a sent')
    })
    const b=prepareTogether(signal,async ready=>{
      gate.resolve()
      await uiAction(signal,()=>order.push('b ready'))
      if(fail)throw Error('preflight')
      await ready()
      order.push('b sent')
    })
    const result=await Promise.allSettled([a,b])
    assert.equal(result[0].status,'fulfilled')
    assert.equal(result[1].status,fail?'rejected':'fulfilled')
    assert.ok(order.indexOf('a sent')>order.indexOf('b ready'))
  }
})

test('a different window response cannot pass the reference check',()=>{
  const rows=[{name:'graphic nb-a.png'},{name:'graphic Generated Image May 5.jpg'}]
  verifyResultRefs(rows,['nb-a.png'])
  assert.throws(()=>verifyResultRefs(rows,['nb-b.png']),{code:'mismatch'})
  assert.throws(()=>verifyResultRefs(rows,[]),{code:'mismatch'})
})

test('stop chips need an exact paired remove button and an empty pending field',()=>{
  const rows=['поле Add stop sequence','сетка данных End Tokens','группа','текстовый A','кнопка Remove A','группа','заголовок Output length'].map(name=>({name}))
  assert.deepEqual(stopValues(rows),['A'])
  assert.throws(()=>stopValues(rows.filter(r=>!r.name.includes('Remove'))),{code:'mismatch'})
  rows[0].name+=', Value: pending'
  assert.throws(()=>stopValues(rows),{code:'mismatch'})
})

test('same-minute downloads use only the fresh file and reject ambiguity',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nb-download-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const stem='Generated Image May 5, 2026 - 1_05PM',file=stem+'.jpg'
  const second=await mkdtemp(join(tmpdir(),'nb-download-'))
  t.after(()=>rm(second,{recursive:true,force:true}))
  const make=(folder,suffix,background)=>sharp({create:{width:128,height:128,channels:3,background}}).jpeg().toFile(join(folder,stem+suffix+'.jpg'))
  const signal=new AbortController().signal
  await Promise.all([make(dir,'','blue'),make(second,'','red')])
  const [first,result]=await Promise.all([dir,second].map(folder=>collect(file,new Set(),signal,folder)))
  assert.notEqual(first.outputs[0],result.outputs[0])
  const rgb=await sharp(Buffer.from(result.outputs[0].split(',')[1],'base64')).raw().toBuffer()
  assert.ok(rgb[0]>240&&rgb[2]<10)
  await make(dir,' (1)','red')
  await assert.rejects(collect(file,new Set(),signal,dir),{code:'mismatch'})
  const title=stem.replace('_',':')+'.jpg'
  const rows=['группа '+title+' Download Close','кнопка Download','кнопка Close','graphic '+title].map(name=>({name}))
  assert.equal(viewerDownload(rows,file),rows[1])
  assert.throws(()=>viewerDownload(rows,'wrong.jpg'),{code:'mismatch'})
})

test('Save As matches only the dialog UUID, refuses stale files and rejects excess references',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nb-result-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const id='00000000-1111-2222-3333-444444444444.jpg',signal=new AbortController().signal
  await sharp({create:{width:128,height:128,channels:3,background:'blue'}}).jpeg().toFile(join(dir,id))
  assert.equal((await collect(id,new Set(),signal,dir)).outputs.length,1)
  await assert.rejects(collect(id,new Set([id]),signal,dir),{code:'mismatch'})
  await assert.rejects(collect('../'+id,new Set(),signal,dir),{code:'mismatch'})
  for(const [mimeType,count] of [['image/jpeg',2],['image/png',3],['image/webp',2],['image/gif',1]])
    await assert.rejects(chromeJob({files:Array(count).fill({mimeType,buffer:Buffer.alloc(1)})}),{code:'upload'})
})

test('only completed, individually verified editor media count as references',()=>{
  const rows=(...media)=>['graphic data storage 001','поле Enter a prompt',...media,'кнопка Insert images or files'].map(name=>({name}))
  const item=name=>['graphic '+name,'текстовый '+name,'текстовый 259 tokens','кнопка Remove media']
  verifyMedia(rows())
  const a=item('a.png'),b=item('b.png')
  verifyMedia(rows(...a,...b),['a.png','b.png'])
  for(const media of [a.slice(0,2),a.filter(s=>!s.includes('tokens')),b,[...a,...b]]){
    assert.throws(()=>verifyMedia(rows(...media),['a.png']),{code:'mismatch'})
  }
  assert.throws(()=>verifyMedia(rows(...a)),{code:'mismatch'})
})

test('download targets the generated JPEG and never the input thumbnail',()=>{
  const controls=['кнопка Download','кнопка View full image']
  const rows=[...controls,'graphic nb.png',...controls,'graphic Generated Image May 5, 2026 - 1:05PM.jpg',
    'панель инструментов Response actions'].map((name,id)=>({name,id}))
  const result=generatedDownload(rows)
  assert.equal(result.button.id,3)
  assert.equal(result.filename,'Generated Image May 5, 2026 - 1_05PM.jpg')
  assert.throws(()=>generatedDownload(rows.filter(r=>r.id!==3)),{code:'mismatch'})
  assert.throws(()=>generatedDownload([...rows,...rows]),{code:'mismatch'})
})

test('only observations recover, cancellation and access refusal stop immediately',async()=>{
  const events=[],control=new AbortController()
  let calls=0
  const read=()=>{
    if(++calls===1)throw Object.assign(Error(),{code:'connection'})
    return calls===3
  }
  assert.equal(await observeUntil(read,control.signal,3000,'editor',(_,e)=>events.push(e)),true)
  assert.deepEqual(events.map(e=>e.retry),[true,true,false])
  await assert.rejects(observeUntil(()=>inspect(tree+'\n5 заголовок Access denied'),control.signal,3000,'editor'),{code:'access'})
  control.abort()
  await assert.rejects(observeUntil(read,control.signal,3000,'editor'),{name:'AbortError'})
  assert.equal(calls,3)
  await assert.rejects(chromeJob({files:[{}]}),{code:'upload'})
})

test('quota after submit persists across restart, duplicate submit is rejected and logs bounded',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nb-quota-'))
  let store=openStore(dir),server,calls=0
  t.after(async()=>{server.close();store.close();await rm(dir,{recursive:true,force:true})})
  const driver=async({submitted,log})=>{
    calls++
    for(let i=0;i<64;i++)log('observe',{attempt:i})
    submitted()
    assert.throws(submitted,/Повторная/)
    throw Object.assign(Error('quota'),{code:'quota',public:true,retryMs:90000})
  }
  async function start(){
    server=createApp({store,driver}).listen(0,'127.0.0.1')
    await once(server,'listening')
    return 'http://127.0.0.1:'+server.address().port+'/api/ai'
  }
  let base=await start()
  const date=new Date().toISOString()
  store.save({id:'c',createdAt:date,updatedAt:date,title:'Test',references:[],messages:[]})
  const tab={id:'a',chat:'c',text:'private',refs:[],rev:0,detectedModel:'A',settings:[{value:'A'}],jobs:[]}
  store.db.prepare('INSERT INTO ai_tabs VALUES(?,?,?)').run('a','c',JSON.stringify(tab))
  const run=rev=>fetch(base+'/a',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'run',rev})})
  assert.equal((await run(0)).status,200)
  await new Promise(resolve=>server.close(resolve))
  store.close()
  store=openStore(dir)
  base=await start()
  const {tabs,pausedUntil}=await (await fetch(base)).json()
  assert.ok(pausedUntil>Date.now()+75000)
  const job=tabs[0].jobs[0]
  assert.equal(job.sent,true)
  assert.equal(job.events.length,48)
  assert.equal(job.events.at(-1).errorClass,'quota')
  assert.ok(!JSON.stringify(job.events).includes('private'))
  assert.equal((await run(tabs[0].rev)).status,400)
  assert.equal(calls,1)
})

test('model picker reports observed image models and rejects missing or ambiguous Pro',()=>{
  const pro={name:'кнопка Nano Banana Pro gemini-3-pro-image Gemini 3 Pro Image'}
  const other={name:'кнопка Nano Banana 2 gemini-3.1-flash-image Gemini 3.1 Flash Image'}
  assert.deepEqual(imageModels([other,pro]),['gemini-3.1-flash-image','gemini-3-pro-image'])
  assert.throws(()=>imageModels([other]),{code:'mismatch'})
  assert.throws(()=>imageModels([pro,pro]),{code:'mismatch'})
})