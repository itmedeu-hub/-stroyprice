(() => {
  const cfg = window.STROYPRICE_CONFIG || {};
  const $ = id => document.getElementById(id);
  const state = { user:null, categories:[], materials:[], selected:'all', editId:null, mode:'material', channel:null, busy:false };
  let supabaseClient;

  function notify(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(notify.t);notify.t=setTimeout(()=>el.classList.remove('show'),2400)}
  function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function configured(){return cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_URL.includes('ВСТАВЬТЕ') && !cfg.SUPABASE_ANON_KEY.includes('ВСТАВЬТЕ')}
  function authMessage(msg){$('authMessage').textContent=msg}
  function showAuth(){ $('authScreen').classList.remove('hidden'); $('app').classList.add('hidden') }
  function showApp(){ $('authScreen').classList.add('hidden'); $('app').classList.remove('hidden') }

  async function signInOrUp(signUp=false){
    const email=$('email').value.trim(), password=$('password').value;
    if(!email||!password){authMessage('Введите email и пароль.');return}
    $('authSubmit').disabled=true;
    try{
      const fn=signUp?'signUp':'signInWithPassword';
      const {data,error}=await supabaseClient.auth[fn]({email,password});
      if(error)throw error;
      if(signUp && !data.session) authMessage('Аккаунт создан. Проверьте почту, подтвердите email, затем войдите.');
      else authMessage('Успешно.');
    }catch(e){authMessage(e.message||'Не удалось выполнить вход.')}
    finally{$('authSubmit').disabled=false}
  }

  async function loadData(){
    const [cats,items]=await Promise.all([
      supabaseClient.from('categories').select('id,name,created_at').order('created_at'),
      supabaseClient.from('materials').select('id,category_id,name,cost_price,sale_price,unit,created_at').order('created_at')
    ]);
    if(cats.error)throw cats.error;if(items.error)throw items.error;
    state.categories=cats.data||[];state.materials=items.data||[];render();
  }
  function render(){
    const list=$('categoryList');
    const all=`<button class="cat-btn ${state.selected==='all'?'active':''}" data-cat="all"><span>Все материалы</span><span class="cat-count">${state.materials.length}</span></button>`;
    list.innerHTML=all+state.categories.map(c=>`<button class="cat-btn ${state.selected===c.id?'active':''}" data-cat="${esc(c.id)}"><span>${esc(c.name)}</span><span class="cat-count">${state.materials.filter(m=>m.category_id===c.id).length}</span></button>`).join('');
    list.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{state.selected=b.dataset.cat;render();closeSidebar()});
    const selectedCat=state.categories.find(c=>c.id===state.selected);
    $('currentTitle').textContent=selectedCat?selectedCat.name:'Все материалы';
    $('currentSubtitle').textContent=selectedCat?'Материалы выбранной категории':'Ваши материалы и цены в одном месте';
    const q=$('search').value.trim().toLocaleLowerCase('ru');
    const rows=state.materials.filter(m=>(state.selected==='all'||m.category_id===state.selected)&&(!q||[m.name,m.cost_price,m.sale_price,m.unit].join(' ').toLocaleLowerCase('ru').includes(q)));
    $('materialCount').textContent=`${rows.length} материалов`;
    $('materials').innerHTML=rows.length?rows.map(m=>`<article class="material-card"><div class="material-info"><div class="material-name">${esc(m.name)}</div><div class="prices"><div><span class="price-label">СЕБЕСТОИМОСТЬ</span><span class="price-value">${esc(m.cost_price)} ₸</span></div><div class="sale"><span class="price-label">ЦЕНА ПРОДАЖИ</span><span class="price-value">${esc(m.sale_price)} ₸</span>${m.unit?`<span class="unit">${esc(m.unit)}</span>`:''}</div></div></div><div class="card-actions"><button class="icon-action" data-edit="${m.id}">Изменить</button><button class="icon-action" data-delete="${m.id}">Удалить</button></div></article>`).join(''):`<div class="empty"><b>${q?'Ничего не найдено':'Здесь пока нет материалов'}</b>${q?'Попробуйте изменить поисковый запрос':'Добавьте материал, чтобы сохранить его название и цены.'}</div>`;
    $('materials').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openMaterial(b.dataset.edit));
    $('materials').querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>deleteMaterial(b.dataset.delete));
  }
  function openDialog(mode,id=null){
    state.mode=mode;state.editId=id;
    const isCat=mode==='category';
    $('dialogTitle').textContent=isCat?'Новая категория':id?'Изменить материал':'Новый материал';
    $('materialFields').classList.toggle('hidden',isCat);$('categoryFields').classList.toggle('hidden',!isCat);
    if(isCat){$('categoryName').value='';}
    else{
      const m=state.materials.find(x=>x.id===id);
      $('materialName').value=m?.name||'';$('costPrice').value=m?.cost_price||'';$('salePrice').value=m?.sale_price||'';$('unit').value=m?.unit||'';
    }
    $('editorDialog').showModal();
  }
  function openMaterial(id=null){if(state.selected==='all'&&!id&&state.categories.length===0){notify('Сначала создайте категорию.');return}openDialog('material',id)}
  async function saveEditor(e){
    e.preventDefault();
    try{
      if(state.mode==='category'){
        const name=$('categoryName').value.trim();if(!name)return;
        const {data,error}=await supabaseClient.from('categories').insert({user_id:state.user.id,name}).select().single();if(error)throw error;
        state.categories.push(data);state.selected=data.id;
      }else{
        const name=$('materialName').value.trim(),cost=$('costPrice').value.trim(),sale=$('salePrice').value.trim(),unit=$('unit').value.trim();
        if(!name||!cost||!sale)return;
        const categoryId=state.editId?state.materials.find(m=>m.id===state.editId)?.category_id:(state.selected==='all'?state.categories[0].id:state.selected);
        if(!categoryId)throw new Error('Выберите категорию.');
        const payload={user_id:state.user.id,category_id:categoryId,name,cost_price:cost,sale_price:sale,unit};
        const result=state.editId?await supabaseClient.from('materials').update(payload).eq('id',state.editId).select().single():await supabaseClient.from('materials').insert(payload).select().single();
        if(result.error)throw result.error;
        if(state.editId){const i=state.materials.findIndex(m=>m.id===state.editId);state.materials[i]=result.data}else state.materials.push(result.data);
      }
      $('editorDialog').close();render();notify('Сохранено');
    }catch(err){notify(err.message||'Ошибка сохранения')}
  }
  async function deleteMaterial(id){
    if(!confirm('Удалить этот материал?'))return;
    const {error}=await supabaseClient.from('materials').delete().eq('id',id);
    if(error){notify(error.message);return}
    state.materials=state.materials.filter(m=>m.id!==id);render();notify('Материал удалён');
  }
  async function deleteCategory(id){
    const count=state.materials.filter(m=>m.category_id===id).length;
    if(count){notify('Сначала удалите или переместите материалы из категории.');return}
    if(!confirm('Удалить эту категорию?'))return;
    const {error}=await supabaseClient.from('categories').delete().eq('id',id);
    if(error){notify(error.message);return}
    state.categories=state.categories.filter(c=>c.id!==id);state.selected='all';render();
  }
  function subscribe(){
    if(state.channel)supabaseClient.removeChannel(state.channel);
    state.channel=supabaseClient.channel('stroyprice-live-'+state.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'categories',filter:`user_id=eq.${state.user.id}`},()=>loadData().catch(e=>notify(e.message)))
      .on('postgres_changes',{event:'*',schema:'public',table:'materials',filter:`user_id=eq.${state.user.id}`},()=>loadData().catch(e=>notify(e.message)))
      .subscribe(status=>{$('connectionState').textContent=status==='SUBSCRIBED'?'Синхронизация включена':status==='CHANNEL_ERROR'?'Нет связи':'Подключение…'});
  }
  async function startSession(session){
    state.user=session.user;showApp();
    try{await loadData();subscribe()}catch(e){notify(e.message||'Не удалось загрузить данные')}
  }
  function closeSidebar(){$('sidebar').classList.remove('open');$('scrim').classList.remove('show')}
  function wire(){
    $('authForm').onsubmit=e=>{e.preventDefault();signInOrUp(false)};
    $('signupBtn').onclick=()=>signInOrUp(true);
    $('addMaterialBtn').onclick=()=>openMaterial();
    $('addCategorySide').onclick=$('addCategoryTop').onclick=()=>openDialog('category');
    $('editorForm').onsubmit=saveEditor;
    $('closeDialog').onclick=$('cancelDialog').onclick=()=>$('editorDialog').close();
    $('search').oninput=render;
    $('menuBtn').onclick=()=>{$('sidebar').classList.add('open');$('scrim').classList.add('show')};
    $('scrim').onclick=closeSidebar;
    $('logoutBtn').onclick=async()=>{if(state.channel)await supabaseClient.removeChannel(state.channel);await supabaseClient.auth.signOut();state.categories=[];state.materials=[];showAuth()};
    $('categoryList').addEventListener('contextmenu',e=>{const b=e.target.closest('[data-cat]');if(b&&b.dataset.cat!=='all'){e.preventDefault();if(confirm('Удалить категорию?'))deleteCategory(b.dataset.cat)}});
  }
  async function init(){
    wire();
    if(!configured()){showAuth();$('authSubmit').disabled=true;$('signupBtn').disabled=true;authMessage('Сначала подключите проект Supabase: заполните SUPABASE_URL и SUPABASE_ANON_KEY в файле config.js. Инструкция — в README.');return}
    if(!window.supabase){authMessage('Не загрузилась библиотека подключения. Проверьте интернет.');return}
    supabaseClient=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    const {data:{session}}=await supabaseClient.auth.getSession();
    if(session)await startSession(session);else showAuth();
    supabaseClient.auth.onAuthStateChange((_event,session)=>{if(session)startSession(session);else showAuth()});
  }
  init();
})();