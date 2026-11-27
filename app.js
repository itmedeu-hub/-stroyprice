
(() => {
  const cfg = window.STROYPRICE_CONFIG || {};
  const $ = id => document.getElementById(id);

  const state = {
    user: null,
    categories: [],
    materials: [],
    selected: 'all',
    editId: null,
    mode: 'material',
    channel: null,
    busy: false
  };

  let supabaseClient;

  function notify(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');

    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => {
      el.classList.remove('show');
    }, 3500);
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  function configured() {
    return Boolean(
      cfg.SUPABASE_URL &&
      cfg.SUPABASE_ANON_KEY &&
      !cfg.SUPABASE_URL.includes('ВСТАВЬТЕ') &&
      !cfg.SUPABASE_ANON_KEY.includes('ВСТАВЬТЕ')
    );
  }

  function authMessage(message) {
    $('authMessage').textContent = message;
  }

  function showAuth() {
    $('authScreen').classList.remove('hidden');
    $('app').classList.add('hidden');
  }

  function showApp() {
    $('authScreen').classList.add('hidden');
    $('app').classList.remove('hidden');
  }

  async function signInOrUp(signUp = false) {
    const email = $('email').value.trim();
    const password = $('password').value;

    if (!email || !password) {
      authMessage('Введите email и пароль.');
      return;
    }

    $('authSubmit').disabled = true;

    try {
      const fn = signUp ? 'signUp' : 'signInWithPassword';
      const { data, error } = await supabaseClient.auth[fn]({
        email,
        password
      });

      if (error) throw error;

      if (signUp && !data.session) {
        authMessage('Аккаунт создан. Проверьте почту, подтвердите email, затем войдите.');
      } else {
        authMessage('Успешно.');
      }
    } catch (error) {
      authMessage(error.message || 'Не удалось выполнить вход.');
    } finally {
      $('authSubmit').disabled = false;
    }
  }

  async function loadData() {
    const [cats, items] = await Promise.all([
      supabaseClient
        .from('categories')
        .select('id,name,created_at')
        .order('created_at'),

      supabaseClient
        .from('materials')
        .select('id,category_id,name,cost_price,sale_price,unit,created_at')
        .order('created_at')
    ]);

    if (cats.error) throw cats.error;
    if (items.error) throw items.error;

    state.categories = cats.data || [];
    state.materials = items.data || [];

    render();
  }

  function render() {
    const list = $('categoryList');

    const all = `
      <button class="cat-btn ${state.selected === 'all' ? 'active' : ''}" data-cat="all">
        <span>Все материалы</span>
        <span class="cat-count">${state.materials.length}</span>
      </button>
    `;

    list.innerHTML = all + state.categories.map(category => `
      <button class="cat-btn ${state.selected === category.id ? 'active' : ''}" data-cat="${esc(category.id)}">
        <span>${esc(category.name)}</span>
        <span class="cat-count">${state.materials.filter(material => material.category_id === category.id).length}</span>
      </button>
    `).join('');

    list.querySelectorAll('[data-cat]').forEach(button => {
      button.onclick = () => {
        state.selected = button.dataset.cat;
        render();
        closeSidebar();
      };
    });

    const selectedCategory = state.categories.find(
      category => category.id === state.selected
    );

    $('currentTitle').textContent = selectedCategory
      ? selectedCategory.name
      : 'Все материалы';

    $('currentSubtitle').textContent = selectedCategory
      ? 'Материалы выбранной категории'
      : 'Ваши материалы и цены в одном месте';

    const query = $('search').value.trim().toLocaleLowerCase('ru');

    const rows = state.materials.filter(material => {
      const matchesCategory =
        state.selected === 'all' ||
        material.category_id === state.selected;

      const matchesSearch =
        !query ||
        [
          material.name,
          material.cost_price,
          material.sale_price,
          material.unit
        ].join(' ').toLocaleLowerCase('ru').includes(query);

      return matchesCategory && matchesSearch;
    });

    $('materialCount').textContent = `${rows.length} материалов`;

    $('materials').innerHTML = rows.length
      ? rows.map(material => `
          <article class="material-card">
            <div class="material-info">
              <div class="material-name">${esc(material.name)}</div>

              <div class="prices">
                <div>
                  <span class="price-label">СЕБЕСТОИМОСТЬ</span>
                  <span class="price-value">${esc(material.cost_price)} ₸</span>
                </div>

                <div class="sale">
                  <span class="price-label">ЦЕНА ПРОДАЖИ</span>
                  <span class="price-value">${esc(material.sale_price)} ₸</span>
                  ${material.unit ? `<span class="unit">${esc(material.unit)}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="card-actions">
              <button class="icon-action" data-edit="${esc(material.id)}">Изменить</button>
              <button class="icon-action" data-delete="${esc(material.id)}">Удалить</button>
            </div>
          </article>
        `).join('')
      : `
          <div class="empty">
            <b>${query ? 'Ничего не найдено' : 'Здесь пока нет материалов'}</b>
            ${query
              ? 'Попробуйте изменить поисковый запрос'
              : 'Добавьте материал, чтобы сохранить его название и цены.'}
          </div>
        `;

    $('materials').querySelectorAll('[data-edit]').forEach(button => {
      button.onclick = () => openMaterial(button.dataset.edit);
    });

    $('materials').querySelectorAll('[data-delete]').forEach(button => {
      button.onclick = () => deleteMaterial(button.dataset.delete);
    });
  }

  function openDialog(mode, id = null) {
    state.mode = mode;
    state.editId = id;

    const isCategory = mode === 'category';

    $('dialogTitle').textContent = isCategory
      ? 'Новая категория'
      : id
        ? 'Изменить материал'
        : 'Новый материал';

    $('materialFields').classList.toggle('hidden', isCategory);
    $('categoryFields').classList.toggle('hidden', !isCategory);

    // ВАЖНО: отключаем скрытые поля, чтобы браузер
    // не блокировал отправку формы из-за required.
    $('materialName').disabled = isCategory;
    $('costPrice').disabled = isCategory;
    $('salePrice').disabled = isCategory;
    $('unit').disabled = isCategory;

    $('materialName').required = !isCategory;
    $('costPrice').required = !isCategory;
    $('salePrice').required = !isCategory;

    $('categoryName').disabled = !isCategory;
    $('categoryName').required = isCategory;

    if (isCategory) {
      $('categoryName').value = '';
    } else {
      const material = state.materials.find(item => item.id === id);

      $('materialName').value = material?.name || '';
      $('costPrice').value = material?.cost_price || '';
      $('salePrice').value = material?.sale_price || '';
      $('unit').value = material?.unit || '';
    }

    $('editorDialog').showModal();
  }

  function openMaterial(id = null) {
    if (
      state.selected === 'all' &&
      !id &&
      state.categories.length === 0
    ) {
      notify('Сначала создайте категорию.');
      return;
    }

    openDialog('material', id);
  }

  async function saveEditor(event) {
    event.preventDefault();

    if (state.busy) return;

    state.busy = true;

    const saveButton = $('editorForm').querySelector('button[type="submit"]');
    saveButton.disabled = true;

    try {
      if (state.mode === 'category') {
        const name = $('categoryName').value.trim();

        if (!name) {
          notify('Введите название категории.');
          return;
        }

        const { data, error } = await supabaseClient
          .from('categories')
          .insert({
            user_id: state.user.id,
            name
          })
          .select()
          .single();

        if (error) throw error;

        state.categories.push(data);
        state.selected = data.id;

      } else {
        const name = $('materialName').value.trim();
        const cost = $('costPrice').value.trim();
        const sale = $('salePrice').value.trim();
        const unit = $('unit').value.trim();

        if (!name || !cost || !sale) {
          notify('Заполните название и обе цены.');
          return;
        }

        const categoryId = state.editId
          ? state.materials.find(item => item.id === state.editId)?.category_id
          : state.selected === 'all'
            ? state.categories[0]?.id
            : state.selected;

        if (!categoryId) {
          throw new Error('Выберите категорию.');
        }

        const payload = {
          user_id: state.user.id,
          category_id: categoryId,
          name,
          cost_price: cost,
          sale_price: sale,
          unit
        };

        const result = state.editId
          ? await supabaseClient
              .from('materials')
              .update(payload)
              .eq('id', state.editId)
              .select()
              .single()
          : await supabaseClient
              .from('materials')
              .insert(payload)
              .select()
              .single();

        if (result.error) throw result.error;

        if (state.editId) {
          const index = state.materials.findIndex(
            item => item.id === state.editId
          );

          if (index !== -1) {
            state.materials[index] = result.data;
          }
        } else {
          state.materials.push(result.data);
        }
      }

      $('editorDialog').close();
      render();
      notify('Сохранено успешно.');

    } catch (error) {
      console.error('Ошибка сохранения:', error);
      notify(error.message || 'Ошибка сохранения.');
    } finally {
      state.busy = false;
      saveButton.disabled = false;
    }
  }

  async function deleteMaterial(id) {
    if (!confirm('Удалить этот материал?')) return;

    const { error } = await supabaseClient
      .from('materials')
      .delete()
      .eq('id', id);

    if (error) {
      notify(error.message);
      return;
    }

    state.materials = state.materials.filter(
      material => material.id !== id
    );

    render();
    notify('Материал удалён.');
  }

  async function deleteCategory(id) {
    const count = state.materials.filter(
      material => material.category_id === id
    ).length;

    if (count) {
      notify('Сначала удалите или переместите материалы из категории.');
      return;
    }

    if (!confirm('Удалить эту категорию?')) return;

    const { error } = await supabaseClient
      .from('categories')
      .delete()
      .eq('id', id);

    if (error) {
      notify(error.message);
      return;
    }

    state.categories = state.categories.filter(
      category => category.id !== id
    );

    state.selected = 'all';
    render();
    notify('Категория удалена.');
  }

  function subscribe() {
    if (state.channel) {
      supabaseClient.removeChannel(state.channel);
    }

    state.channel = supabaseClient
      .channel('stroyprice-live-' + state.user.id)

      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'categories',
          filter: `user_id=eq.${state.user.id}`
        },
        () => loadData().catch(error => notify(error.message))
      )

      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'materials',
          filter: `user_id=eq.${state.user.id}`
        },
        () => loadData().catch(error => notify(error.message))
      )

      .subscribe(status => {
        $('connectionState').textContent =
          status === 'SUBSCRIBED'
            ? 'Синхронизация включена'
            : status === 'CHANNEL_ERROR'
              ? 'Нет связи'
              : 'Подключение…';
      });
  }

  async function startSession(session) {
    state.user = session.user;
    showApp();

    try {
      await loadData();
      subscribe();
    } catch (error) {
      console.error('Ошибка загрузки:', error);
      notify(error.message || 'Не удалось загрузить данные.');
    }
  }

  function closeSidebar() {
    $('sidebar').classList.remove('open');
    $('scrim').classList.remove('show');
  }

  function wire() {
    $('authForm').onsubmit = event => {
      event.preventDefault();
      signInOrUp(false);
    };

    $('signupBtn').onclick = () => signInOrUp(true);

    $('addMaterialBtn').onclick = () => openMaterial();

    $('addCategorySide').onclick =
      $('addCategoryTop').onclick = () => openDialog('category');

    $('editorForm').onsubmit = saveEditor;

    $('closeDialog').onclick =
      $('cancelDialog').onclick = () => $('editorDialog').close();

    $('search').oninput = render;

    $('menuBtn').onclick = () => {
      $('sidebar').classList.add('open');
      $('scrim').classList.add('show');
    };

    $('scrim').onclick = closeSidebar;

    $('logoutBtn').onclick = async () => {
      if (state.channel) {
        await supabaseClient.removeChannel(state.channel);
      }

      await supabaseClient.auth.signOut();

      state.categories = [];
      state.materials = [];
      state.user = null;

      showAuth();
    };

    $('categoryList').addEventListener('contextmenu', event => {
      const button = event.target.closest('[data-cat]');

      if (button && button.dataset.cat !== 'all') {
        event.preventDefault();

        if (confirm('Удалить категорию?')) {
          deleteCategory(button.dataset.cat);
        }
      }
    });
  }

  async function init() {
    wire();

    if (!configured()) {
      showAuth();
      $('authSubmit').disabled = true;
      $('signupBtn').disabled = true;

      authMessage(
        'Сначала подключите проект Supabase: заполните SUPABASE_URL и SUPABASE_ANON_KEY в файле config.js.'
      );

      return;
    }

    if (!window.supabase) {
      authMessage('Не загрузилась библиотека подключения. Проверьте интернет.');
      return;
    }

    supabaseClient = window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    );

    const {
      data: { session }
    } = await supabaseClient.auth.getSession();

    if (session) {
      await startSession(session);
    } else {
      showAuth();
    }

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (session) {
        startSession(session);
      } else {
        showAuth();
      }
    });
  }

  init();
})();
