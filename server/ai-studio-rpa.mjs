import {chromeJob} from './chrome-uia.mjs'

const url = 'https://aistudio.google.com/prompts/new_chat'
const login = 'Войдите в Google в отдельном окне Chrome и обновите настройки.'
const modelName = /model|модель|модели/i
const response = 'ms-chat-turn .model-response, ms-model-response, [data-turn-role="model"], ms-chat-turn .model-turn'
const editor = 'ms-prompt-input-wrapper textarea:visible, ms-prompt-input textarea:visible, textarea[aria-label*="prompt" i]:visible, textarea[placeholder*="prompt" i]:visible, ms-prompt-input-wrapper [contenteditable=true]:visible'

// Read accessible labels, including Angular Material controls. Never infer defaults.
async function inspect(page) {
  const panel = page.locator('ms-run-settings:visible, ms-run-settings-panel:visible, [aria-label="Run settings" i]:visible, [aria-label="Настройки запуска" i]:visible').filter({has:page.locator('input,select,mat-select,[role=switch],button')}).first()
  if (!await panel.count()) throw Error('Панель настроек AI Studio не распознана.')
  const extra=panel.locator('[aria-expanded=false]').filter({hasText:/advanced settings|дополнительные настройки/i}).first()
  if(await extra.isVisible()){await extra.click();await page.waitForTimeout(300)}
  if(await panel.locator('input[type=password]:visible, input[type=file]:visible').count())
    throw Error('В настройках есть неподдерживаемые поля. Запуск остановлен.')
  const controls = panel.locator('select:visible, mat-select:visible, [role=combobox]:visible, [role=switch]:visible, input:visible, textarea:visible, [role=slider]:visible, button[aria-pressed]:visible, button[aria-haspopup=listbox]:visible')
  const unknown = panel.locator('button:visible, [role=button]:visible, [role=radio]:visible, [role=checkbox]:visible, [role=listbox]:visible, [role=tab]:visible, [contenteditable=true]:visible, input:visible, select[multiple]:visible')

  if(await unknown.evaluateAll(nodes=>nodes.some(el=>!el.matches(
    'input:is([type=checkbox],[type=range],[type=number],[type=text],:not([type])), [role=switch], [role=combobox], button[aria-pressed], button[aria-haspopup=listbox], ms-model-selector button, button[aria-label*="model" i], button[aria-label*="модел" i]'
  ) && !(el.matches('button[aria-expanded=true]') && /advanced settings|дополнительные настройки/i.test(el.innerText)))))
    throw Error('Неизвестный контрол настроек AI Studio. Запуск остановлен.')
  const rows = await controls.evaluateAll(nodes => nodes.map(el => {
    const label = el.getAttribute('aria-label') || el.labels?.[0]?.innerText ||
      el.getAttribute('aria-labelledby')?.split(' ').map(id => document.getElementById(id)?.innerText).join(' ') ||
      el.closest('mat-form-field, label')?.querySelector('mat-label,span')?.innerText || el.name || ''
    const kind = el.matches('input[type=checkbox],[role=switch],[aria-pressed]') ? 'check' :
      el.matches('select,mat-select,[role=combobox],[aria-haspopup=listbox]') ? 'select' :
      el.matches('input[type=range],input[type=number],[role=slider]') ? 'number' : 'text'
    const value = kind === 'check' ? String(el.checked ?? (el.getAttribute('aria-checked') || el.getAttribute('aria-pressed'))) :
      el.selectedOptions?.[0]?.textContent?.trim() ?? el.getAttribute('aria-valuenow') ?? el.value ?? el.innerText.trim()
    return { label:label.trim(), kind, value, disabled:el.matches(':disabled,[aria-disabled=true]'),
      options:el.options ? Array.from(el.options,o=>o.text.trim()) : [], native:el.tagName==='SELECT' }
  }))
  const fields = rows.map((row,i)=>({...row,node:controls.nth(i)}))
  if (!fields.some(x=>modelName.test(x.label))) {
    const node = panel.locator('ms-model-selector button:visible, button[aria-label*="model" i]:visible, button[aria-label*="модел" i]:visible').first()
    if (await node.count()) fields.unshift({node,label:'Model',kind:'select',value:(await node.innerText()).trim(),options:[]})
  }
  const model = fields.find(x=>modelName.test(x.label) && x.kind==='select')
  if (!model?.value || fields.filter(x=>modelName.test(x.label) && x.kind==='select').length!==1) throw Error('Не удалось определить модель AI Studio.')
  if (new Set(fields.map(x=>x.label)).size!==fields.length || fields.some(x=>!x.label || (x.kind==='check' && !['true','false'].includes(x.value))))
    throw Error('Есть неоднозначные поля AI Studio. Запуск остановлен.')
  return [model,...fields.filter(x=>x!==model)]
}

async function menu(page, field) {
  await field.node.click()
  const items = page.locator('[role=option]:visible, [role=menuitem]:visible, mat-dialog-container ms-model-card:visible')
  await items.first().waitFor()
  return items
}

async function change(page, field, value) {
  if (field.disabled) throw Error('Недоступно поле «'+field.label+'».')
  if (field.kind==='check') await field.node.click()
  else if (field.native) await field.node.selectOption({label:value})
  else if (field.kind==='select') {
    const items = await menu(page,field)
    const matches = (await items.allInnerTexts()).map((t,i)=>t.trim()===value?i:-1).filter(i=>i>=0)
    if(matches.length!==1) throw Error('Вариант недоступен — '+field.label)
    await items.nth(matches[0]).click()
  } else {
    await field.node.fill(value)
    await field.node.blur()
  }
  await page.waitForTimeout(450)
}

export async function reconcile(page, wanted, discover=false) {
  let fields = await inspect(page)
  if (wanted.length && wanted[0].label!==fields[0].label) throw Error('Изменилась модель. Обновите настройки.')
  for (const setting of discover ? wanted.slice(0,1) : wanted) {
    const field = fields.find(x=>x.label===setting.label && x.kind===setting.kind)
    if(!field) throw Error('Не найдено поле «'+setting.label+'».')
    if(field.value!==setting.value) {
      await change(page,field,setting.value)
      fields=await inspect(page)
    }
  }
  if(discover && wanted.length && fields[0].value!==wanted[0].value) throw Error('AI Studio не подтвердил смену модели.')
  if(discover) {
    for(const f of fields) if(f.kind==='select' && !f.native && !f.disabled) {
      const items=await menu(page,f)
      f.options=(await items.allInnerTexts()).map(t=>t.trim())
      await page.keyboard.press('Escape')
      await items.first().waitFor({state:'hidden',timeout:2000})
    }
  } else {
    fields=await inspect(page)
    if(fields.length!==wanted.length || fields.some((f,i)=>['label','value','kind','disabled'].some(k=>f[k]!==wanted[i][k])))
      throw Error('AI Studio не подтвердил настройки. Обновите их перед запуском.')
  }
  return fields.map(({node,...data})=>data)
}

export function createRpaDriver(directory, providedContext) {
  if(!providedContext)return chromeJob
  // Playwright is confined to injected local fixtures.
  return async ({settings,files,text,signal,mode,submitted})=>{
    const context=providedContext
    signal.throwIfAborted()
    const page=await context.newPage().catch(()=>{throw Error('Не удалось открыть страницу AI Studio.')})
    page.setDefaultTimeout(7000)
    if(signal.aborted){await page.close();signal.throwIfAborted()}
    const close=()=>page.close().catch(()=>{})
    signal.addEventListener('abort',close,{once:true})
    let keep=false
    try {
      await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000})
      if(mode==='connect'){keep=true;return}
      if(new URL(page.url()).hostname==='accounts.google.com') throw Error(login)
      const input=page.locator(editor).first()
      await input.waitFor({timeout:18000}).catch(()=>{})
      if(new URL(page.url()).origin!=='https://aistudio.google.com') throw Error(login)
      if(!await input.isVisible()) throw Error('Редактор AI Studio недоступен. Проверьте вход и доступ к модели.')
      const settingsButton=page.getByRole('button',{name:/^(run settings|настройки запуска)$/i}).first()
      if(await settingsButton.isVisible() && await settingsButton.getAttribute('aria-expanded')!=='true' &&
        !await page.locator('ms-run-settings:visible,ms-run-settings-panel:visible').count()) await settingsButton.click()
      if(mode==='discover') return await reconcile(page,settings,true)
      await reconcile(page,settings)
      const attachments=page.locator('ms-prompt-input-wrapper img,ms-prompt-input img')
      if(await attachments.count()) throw Error('В редакторе уже есть вложения.')
      if(files.length){
        const upload=page.locator('input[type=file][accept*="image"],input[type=file][multiple]').first()
        await upload.setInputFiles(files)
        // A local preview alone does not prove that the upload succeeded.
        await page.waitForFunction(count=>document.querySelectorAll('ms-prompt-input-wrapper [data-upload-state="complete"] img,ms-prompt-input [data-upload-state="complete"] img').length===count,files.length,{timeout:30000})
          .catch(()=>{throw Error('AI Studio не подтвердил загрузку референсов. Запуск остановлен.')})
      }
      await input.fill(text)
      const run=page.getByRole('button',{name:/^(run|запустить|выполнить)$/i})
      await run.waitFor()
      await reconcile(page,settings)
      if(new URL(page.url()).origin!=='https://aistudio.google.com')throw Error(login)
      if(await input.evaluate(el=>el.value??el.innerText)!==text || await page.locator(response).count()) throw Error('Не удалось проверить чистоту чата и текст.')
      if(!await attachments.evaluateAll((images,names)=>images.length===names.length && images.every((img,i)=>
        img.complete && img.naturalWidth>0 && img.closest('[data-upload-state="complete"]')?.getAttribute('data-file-name')===names[i]
      ),files.map(f=>f.name))) throw Error('AI Studio не подтвердил загрузку референсов. Запуск остановлен.')
      if(!await run.isEnabled()) throw Error('Кнопка запуска AI Studio недоступна.')
      signal.throwIfAborted()
      submitted()
      await run.click()
      const answer=page.locator(response).last()
      await answer.waitFor({timeout:120000})
      await page.waitForTimeout(1200)
      await page.getByRole('button',{name:/^(stop|остановить)/i}).first().waitFor({state:'hidden',timeout:120000})
      await run.waitFor({timeout:30000})
      if(!await answer.locator('img:visible').count())await answer.locator('img:visible').first().waitFor({timeout:15000}).catch(()=>{})
      const images=answer.locator('img:visible')
      const outputs=[]
      for(const img of await images.all()){
        if(!await img.evaluate(el=>el.decode().then(()=>el.naturalWidth>=128 && el.naturalHeight>=128))) continue
        const data=await img.evaluate(async el=>{
          const blob=await (await fetch(el.currentSrc)).blob()
          if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>30000000) throw Error()
          return new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(blob)})
        })
        outputs.push(data)
      }
      const message=(await answer.innerText()).trim()
      if(!outputs.length) throw Error('Изображение не получено. '+message.slice(0,350))
      return {outputs,message}
    } catch(e) {
      if(e.name==='TimeoutError'||/locator\.|page\.|browserContext\.|^Error:/.test(e.message)) throw Error('Не удалось проверить интерфейс AI Studio или дождаться ответа.')
      throw e
    } finally { signal.removeEventListener('abort',close);if(!keep) await close() }
  }
}
