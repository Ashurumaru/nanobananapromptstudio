import React,{useEffect,useRef,useState} from 'react'
import {SidebarTrigger} from './ui/Sidebar'
import {api} from './api'

const states={queued:'В очереди',running:'Проверяем AI Studio',submitted:'Ожидаем ответ',done:'Готово',error:'Ошибка',cancelled:'Отменено'}
const busy=tab=>['queued','running','submitted'].includes(tab?.jobs[0]?.state)
export function useGenerations(){
  const [data,setData]=useState({tabs:[]})
  const [id,select]=useState(null)
  const [error,fail]=useState('')
  const seq=useRef(0)
  async function refresh(){
    const n=++seq.current
    const next=await api.ai()
    if(seq.current===n)setData(next)
  }
  const polling=data.tabs.some(busy)
  useEffect(()=>{
    refresh().catch(e=>fail(e.message))
    if(polling){
      const timer=setInterval(()=>refresh().catch(e=>fail(e.message)),1250)
      return ()=>clearInterval(timer)
    }
  },[polling])
  async function create(snapshot){
    const tab=await api.ai('',snapshot)
    await refresh()
    select(tab.id)
  }
  const tab=data.tabs.find(t=>t.id===id)
  return {...data,tab,select,create,refresh,error,fail}
}

export function GenerationTabs({studio,back}){
  if(!studio.tabs.length)return null
  return <nav className="ai-tabs" aria-label="Рабочие вкладки">
    {studio.tab&&<SidebarTrigger/>}
    <button aria-pressed={!studio.tab} onClick={back}>Промпт</button>
    {studio.tabs.map((t,i)=><button key={t.id} title={t.text.slice(0,120)} aria-pressed={studio.tab?.id===t.id}
      onClick={()=>studio.select(t.id)}>AI {i+1} · v{t.version}.{t.revision} {t.lang.toUpperCase()} {busy(t)?'…':''}</button>)}
  </nav>
}

export function Generation({studio,duplicate}){
  const {tab:t,refresh,fail,error}=studio
  const [waiting,setWaiting]=useState(false)
  const journal='ai-settings-'+t.id
  function readValues(){
    try{
      const cached=JSON.parse(sessionStorage.getItem(journal))
      if(cached?.rev===t.rev)return cached.values
    }catch{}
    return t.settings.map(f=>f.value)
  }
  const [values,setValues]=useState(readValues)
  const lock=useRef(false)
  useEffect(()=>{setValues(readValues())},[t.rev])
  const changed=t.settings.some((f,i)=>f.value!==values[i])
  const working=busy(t)
  const modelChanged=t.settings.length>0&&values[0]!==t.detectedModel
  const refs=t.settings[0]?.references
  const unsupported=t.refs.length>0&&(!refs?.limits||t.refs.length>refs.max||
    t.refs.some(r=>t.refs.filter(x=>x.mimeType===r.mimeType).length>(refs.limits[r.mimeType]??0)))
  const pendingEdit=useRef(null)
  pendingEdit.current=changed&&!working&&!waiting?()=>act('edit'):null
  useEffect(()=>()=>{pendingEdit.current?.()},[])
  async function act(mode){
    if(lock.current)return
    if(mode==='close'&&!confirm('Удалить вкладку вместе со всеми её результатами?'))return
    if(mode==='run'&&t.jobs.some(j=>j.sent && j.state!=='done')&&!confirm('Предыдущая отправка могла списать квоту. Запустить ещё раз?'))return
    lock.current=true
    setWaiting(true)
    fail('')
    try{
      if(mode==='duplicate')await duplicate()
      else await api.ai('/'+t.id,{mode,rev:t.rev,values})
      if(mode==="edit"||mode==="close")sessionStorage.removeItem(journal)
      await refresh()
    }catch(e){fail(e.message);await refresh().catch(()=>{})}
    finally{lock.current=false;setWaiting(false)}
  }
  useEffect(()=>{
    if(!changed || working)return
    const timer=setTimeout(()=>act('edit'),500)
    return ()=>clearTimeout(timer)
  },[values,changed,working])
  function field(f,i){
    const props={value:values[i]??f.value,disabled:f.disabled||working||waiting||(i>0&&modelChanged),onChange:e=>{
      const next=[...values];next[i]=e.target.value
      try{sessionStorage.setItem(journal,JSON.stringify({rev:t.rev,values:next}))}catch{}
      setValues(next)
    }}
    return <label key={f.label}>{f.label}{f.disabled?' · недоступно':''}
      {f.kind==='select'||f.kind==='check'?<select {...props}>
        {[...new Set(f.kind==='check'?['true','false']:[f.value,...f.options])].map(v=><option key={v} value={v}>{v==='true'?'Вкл.':v==='false'?'Выкл.':v}</option>)}
      </select>:f.label==='System instructions'?<textarea {...props} rows={4}/>:<input {...props} type={f.kind}/>}
    </label>
  }
  return <main className="ai-page">
    <section>
      <h2>AI Studio · v{t.version}.{t.revision} · {t.lang.toUpperCase()}</h2>
      <p className="ai-text">{t.text}</p>
      <div>{t.refs.map((r,i)=><figure key={r.id}><img width="66" src={r.url} alt={r.name}/><figcaption>{i+1} · {r.role}</figcaption></figure>)}</div>
      <div className="ai-actions">
        <button disabled={waiting||changed} onClick={()=>act('duplicate')}>Ещё вариант</button>
        <button disabled={working||waiting} onClick={()=>act('close')}>Удалить вкладку</button>
      </div>
      <h2>Настройки</h2>
      <p>Откройте AI Studio в отдельном окне Chrome с одной вкладкой чата. Orca для Windows создаст окна Nano Banana Pro и может вывести их на передний план. Не переключайте вкладки до завершения.</p>
      {unsupported&&<p role="alert">{refs?.limits?'Поддерживается до двух PNG, одного JPEG и одного WebP.':'Обновите настройки для проверки поддержки референсов.'}</p>}
      {studio.pausedUntil>Date.now()&&<p role="status">Лимит Google. Пауза до {new Date(studio.pausedUntil).toLocaleString('ru')}.</p>}
      <div className="ai-actions">
        <button disabled={waiting||working||changed} onClick={()=>act('discover')}>Обновить настройки</button>
      </div>
      {t.settings.map(field)}
      {t.settings[0]?.unsupportedModels?.length>0&&<details><summary>Другие модели в AI Studio · запуск недоступен</summary><p>{t.settings[0].unsupportedModels.join(", ")}</p></details>}
      {modelChanged&&<p role="status">Обновите настройки для выбранной модели.</p>}
      <div className="ai-actions">
        <button className="ai-primary" disabled={waiting||working||changed||unsupported||modelChanged||!t.settings.length} onClick={()=>act('run')}>
          {changed?'Сохранение…':t.jobs.some(j=>j.mode==='run')?'Повторить':'Запустить'}</button>
        {working&&<button disabled={waiting} onClick={()=>act('cancel')}>Отменить</button>}
      </div>
      {error&&<p role="alert">{error} {changed&&<button onClick={()=>act('edit')}>Повторить сохранение</button>}</p>}
    </section>
    <section><h2>Результаты</h2><p>Одновременно выполняется до {studio.limit} задач. JPEG сохраняется в папке Downloads и в этой вкладке.</p>
      {t.jobs.map(j=><article key={j.id}>
        <strong role="status">{j.testDriver && 'Тестовый драйвер · '}{j.mode==='run'?'Генерация':'Настройки'} · {states[j.state]}</strong>
        <p>{new Date(j.at).toLocaleString('ru')} · {j.id.slice(0,8)}{j.binding?.window && ` · Chrome #${j.binding.window}`}</p>
        {j.events?.length>0&&<details><summary>Журнал задания</summary>{j.events.map((event,i)=><div key={i}>{new Date(event.at).toLocaleTimeString('ru')} · {event.step} · {[event.control,event.expected,event.errorClass,event.result,event.attempt>1&&'попытка '+event.attempt,event.retry&&'повтор проверки'].filter(Boolean).join(' · ')} {event.duration!=null&&event.duration+' мс'}</div>)}</details>}
        {j.error&&<p role="alert">{j.error} {j.sent&&'Запрос мог быть принят Google. Проверьте историю перед повтором.'}</p>}
        {j.mode==='run'&&<details><summary>Параметры запуска</summary>{j.settings.map(f=><p key={f.label}>{f.label} — {f.value}</p>)}</details>}
        {j.images?.map(src=><a href={src} key={src} download><img src={src} alt="Скачать результат"/></a>)}{j.message}
      </article>)}
    </section>
  </main>
}
