// ============================================
// КОНФИГУРАЦИЯ FIREBASE
// ============================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCZ4qwPCmBiNmLfD6ZSP4tTK8LK4t0xGNQ",
  authDomain: "wishlist-5f47b.firebaseapp.com",
  projectId: "wishlist-5f47b",
  storageBucket: "wishlist-5f47b.firebasestorage.app",
  messagingSenderId: "24490779725",
  appId: "1:24490779725:web:40b4dcb60dbcaee99fe804"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ============================================
// КОНФИГУРАЦИЯ ПРИЛОЖЕНИЯ
// ============================================
const DEFAULT_CATEGORIES = [
  { id: 'cat_1', name: 'Спорт', subgroups: [] },
  { id: 'cat_2', name: 'Повседневное', subgroups: [] },
  { id: 'cat_3', name: 'Техника', subgroups: [] }
];

const AppState = {
  currentUser: null,
  currentUserId: null, // Firebase UID
  categories: [],
  currentCategory: null,
  init() {
    this.currentUser = null;
    this.currentUserId = null;
    this.categories = [];
    this.currentCategory = null;
  }
};

// ============================================
// УТИЛИТЫ
// ============================================
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function formatPrice(price) {
  return new Intl.NumberFormat('ru-RU').format(price) + ' ₽';
}

function getCurrentYear() {
  return new Date().getFullYear();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ============================================
// ХРАНИЛИЩЕ (FIRESTORE)
// ============================================
const StorageManager = {
  async load(userId) {
    if (!userId) return [];
    const docRef = doc(db, "users", userId, "data", "wishlist");
    const docSnap = await getDoc(docRef);
    
    if (docSnap.exists()) {
      return docSnap.data().categories || [];
    }
    // Первый вход - создаём документ с дефолтными категориями
    await this.save(userId, DEFAULT_CATEGORIES);
    return DEFAULT_CATEGORIES;
  },

  async save(userId, categories) {
    if (!userId) return;
    const docRef = doc(db, "users", userId, "data", "wishlist");
    await setDoc(docRef, {
      categories,
      lastUpdated: new Date().toISOString()
    }, { merge: true });
  }
};

// ============================================
// АВТОРИЗАЦИЯ
// ============================================
const AuthManager = {
  async login(email, password) {
    try {
      const userCred = await signInWithEmailAndPassword(auth, email, password);
      return { success: true, uid: userCred.user.uid, email: userCred.user.email };
    } catch (error) {
      return { success: false, error: this.parseAuthError(error.code) };
    }
  },

  async register(email, password) {
    try {
      const userCred = await createUserWithEmailAndPassword(auth, email, password);
      return { success: true, uid: userCred.user.uid, email: userCred.user.email };
    } catch (error) {
      return { success: false, error: this.parseAuthError(error.code) };
    }
  },

  async logout() {
    await signOut(auth);
  },

  parseAuthError(code) {
    const errors = {
      'auth/invalid-credential': 'Неверный email или пароль',
      'auth/user-not-found': 'Пользователь не найден',
      'auth/wrong-password': 'Неверный пароль',
      'auth/email-already-in-use': 'Этот email уже зарегистрирован',
      'auth/weak-password': 'Пароль должен содержать минимум 6 символов',
      'auth/network-request-failed': 'Ошибка сети. Проверьте интернет'
    };
    return errors[code] || 'Произошла ошибка авторизации';
  },

  getCurrentUserName() {
    return auth.currentUser ? auth.currentUser.email.split('@')[0] : 'Гость';
  }
};

// ============================================
// UI - ЗАГРУЗКА И УВЕДОМЛЕНИЯ
// ============================================
function showLoading(show) {
  document.getElementById('loadingOverlay').classList.toggle('hidden', !show);
}

function showNotification(message, type = 'success') {
  const notification = document.getElementById('notification');
  notification.textContent = message;
  notification.className = `notification ${type}`;
  notification.offsetHeight; // форсируем reflow
  notification.classList.add('show');
  setTimeout(() => notification.classList.remove('show'), 3000);
}

// ============================================
// UI - МОДАЛЬНЫЕ ОКНА
// ============================================
const ModalManager = {
  open(id) { document.getElementById(id).classList.add('active'); },
  close(id) { 
    const m = document.getElementById(id);
    m.classList.remove('active');
    m.querySelector('form')?.reset();
  },
  closeAll() { document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active')); }
};

// ============================================
// МЕНЕДЖЕРЫ ДАННЫХ (Категории, Подгруппы, Вещи)
// ============================================
const CategoryManager = {
  getAll() { return AppState.categories; },
  getById(id) { return AppState.categories.find(c => c.id === id) || null; },
  
  async create(name) {
    const cat = { id: generateId(), name: name.trim(), subgroups: [] };
    AppState.categories.push(cat);
    await this._save();
    return cat;
  },
  
  async update(id, name) {
    const cat = this.getById(id);
    if (cat) { cat.name = name.trim(); await this._save(); return true; }
    return false;
  },
  
  async delete(id) {
    const idx = AppState.categories.findIndex(c => c.id === id);
    if (idx !== -1) { AppState.categories.splice(idx, 1); await this._save(); return true; }
    return false;
  },

  calculateTotal(catId) {
    const cat = this.getById(catId);
    if (!cat) return 0;
    return cat.subgroups.reduce((sum, sg) => sum + sg.items.reduce((s, i) => s + (parseFloat(i.price)||0), 0), 0);
  },

  _save() { return StorageManager.save(AppState.currentUserId, AppState.categories); }
};

const SubgroupManager = {
  getById(sgId, catId) {
    const cat = CategoryManager.getById(catId);
    return cat?.subgroups.find(s => s.id === sgId) || null;
  },
  
  async create(catId, name) {
    const cat = CategoryManager.getById(catId);
    if (!cat) return null;
    const sg = { id: generateId(), name: name.trim(), items: [] };
    cat.subgroups.push(sg);
    await CategoryManager._save();
    return sg;
  },
  
  async update(sgId, catId, name) {
    const sg = this.getById(sgId, catId);
    if (sg) { sg.name = name.trim(); await CategoryManager._save(); return true; }
    return false;
  },
  
  async delete(sgId, catId, deleteItems = false) {
    const cat = CategoryManager.getById(catId);
    if (!cat) return false;
    const idx = cat.subgroups.findIndex(s => s.id === sgId);
    if (idx === -1) return false;

    const sg = cat.subgroups[idx];
    if (sg.items.length > 0 && !deleteItems) {
      let gen = cat.subgroups.find(s => s.name === 'Общее');
      if (!gen) {
        gen = { id: generateId(), name: 'Общее', items: [] };
        cat.subgroups.push(gen);
      }
      gen.items.push(...sg.items);
    }
    cat.subgroups.splice(idx, 1);
    await CategoryManager._save();
    return true;
  },

  calculateTotal(sgId, catId) {
    const sg = this.getById(sgId, catId);
    return sg ? sg.items.reduce((s, i) => s + (parseFloat(i.price)||0), 0) : 0;
  }
};

const ItemManager = {
  getById(itemId, sgId, catId) {
    const sg = SubgroupManager.getById(sgId, catId);
    return sg?.items.find(i => i.id === itemId) || null;
  },
  
  async create(catId, sgId, name, price) {
    const cat = CategoryManager.getById(catId);
    if (!cat) return null;
    
    let target = sgId ? SubgroupManager.getById(sgId, catId) : null;
    if (!target) {
      target = cat.subgroups.find(s => s.name === 'Общее');
      if (!target) {
        target = { id: generateId(), name: 'Общее', items: [] };
        cat.subgroups.push(target);
      }
    }
    
    const item = { id: generateId(), name: name.trim(), price: Math.max(0, parseFloat(price)||0) };
    target.items.push(item);
    await CategoryManager._save();
    return item;
  },
  
  async update(itemId, sgId, catId, name, price) {
    const item = this.getById(itemId, sgId, catId);
    if (item) {
      item.name = name.trim();
      item.price = Math.max(0, parseFloat(price)||0);
      await CategoryManager._save();
      return true;
    }
    return false;
  },
  
  async delete(itemId, sgId, catId) {
    const sg = SubgroupManager.getById(sgId, catId);
    if (!sg) return false;
    const idx = sg.items.findIndex(i => i.id === itemId);
    if (idx !== -1) { sg.items.splice(idx, 1); await CategoryManager._save(); return true; }
    return false;
  }
};

// ============================================
// UI - РЕНДЕРИНГ
// ============================================
const UIRenderer = {
  updateUserDisplay() {
    const el = document.getElementById('currentUser');
    const logoutBtn = document.getElementById('logoutBtn');
    if (auth.currentUser) {
      el.textContent = AuthManager.getCurrentUserName();
      el.classList.add('authenticated');
      logoutBtn.classList.remove('hidden');
    } else {
      el.textContent = 'Не авторизован';
      el.classList.remove('authenticated');
      logoutBtn.classList.add('hidden');
    }
  },

  renderCategories() {
    const container = document.getElementById('categoriesList');
    if (!auth.currentUser) {
      container.innerHTML = '<div class="empty-state">Войдите, чтобы увидеть свой вишлист</div>';
      return;
    }
    const cats = CategoryManager.getAll();
    if (cats.length === 0) {
      container.innerHTML = '<div class="empty-state">Нет категорий. Создайте первую!</div>';
      return;
    }
    container.innerHTML = '';
    cats.forEach(cat => {
      const total = CategoryManager.calculateTotal(cat.id);
      const card = document.createElement('div');
      card.className = 'category-card';
      card.innerHTML = `
        <div class="category-info-main">
          <div class="category-name">${escapeHtml(cat.name)}</div>
          <div class="category-sum">${formatPrice(total)}</div>
        </div>
        <div class="category-actions-icons">
          <button class="icon-btn edit" data-action="edit" data-id="${cat.id}">✏️</button>
          <button class="icon-btn delete" data-action="delete" data-id="${cat.id}">🗑️</button>
        </div>
      `;
      card.addEventListener('click', (e) => {
        if (!e.target.closest('.icon-btn')) navigateToCategory(cat.id);
      });
      card.querySelector('[data-action="edit"]').onclick = (e) => { e.stopPropagation(); openEditCategoryModal(cat.id); };
      card.querySelector('[data-action="delete"]').onclick = (e) => { e.stopPropagation(); confirmDeleteCategory(cat.id); };
      container.appendChild(card);
    });
  },

  renderCategoryPage() {
    if (!AppState.currentCategory) return;
    const cat = CategoryManager.getById(AppState.currentCategory);
    if (!cat) return;
    
    document.getElementById('categoryTitle').textContent = cat.name;
    document.getElementById('categoryTotal').textContent = 'Общая сумма: ' + formatPrice(CategoryManager.calculateTotal(cat.id));
    
    const container = document.getElementById('subgroupsList');
    container.innerHTML = '';
    if (cat.subgroups.length === 0) {
      container.innerHTML = '<div class="empty-state">Нет подгрупп. Создайте первую!</div>';
      return;
    }
    
    cat.subgroups.forEach(sg => {
      const total = SubgroupManager.calculateTotal(sg.id, cat.id);
      const el = document.createElement('div');
      el.className = 'subgroup expanded';
      el.dataset.id = sg.id;
      el.innerHTML = `
        <div class="subgroup-header">
          <div class="subgroup-title-wrapper">
            <span class="subgroup-name">${escapeHtml(sg.name)}</span>
          </div>
          <span class="subgroup-sum">${formatPrice(total)}</span>
          <div class="subgroup-actions">
            <button class="icon-btn edit" data-action="edit-sg">✏️</button>
            <button class="icon-btn delete" data-action="delete-sg">🗑️</button>
          </div>
        </div>
        <div class="subgroup-content">
          <div class="items-list">
            ${sg.items.length === 0 ? '<div class="empty-state">Нет вещей</div>' : 
              sg.items.map(i => `
                <div class="item" data-item-id="${i.id}">
                  <div class="item-info"><div class="item-name">${escapeHtml(i.name)}</div></div>
                  <span class="item-price">${formatPrice(i.price)}</span>
                  <div class="item-actions">
                    <button class="icon-btn edit" data-action="edit-item">✏️</button>
                    <button class="icon-btn delete" data-action="delete-item">🗑️</button>
                  </div>
                </div>`).join('')}
          </div>
          <button class="action-btn secondary add-item-btn" style="margin-top:12px;width:100%">+ Добавить вещь</button>
        </div>
      `;
      el.querySelector('.subgroup-header').addEventListener('click', e => {
        if (!e.target.closest('.icon-btn')) el.classList.toggle('expanded');
      });
      el.querySelector('[data-action="edit-sg"]').onclick = (e) => { e.stopPropagation(); openEditSubgroupModal(sg.id); };
      el.querySelector('[data-action="delete-sg"]').onclick = (e) => { e.stopPropagation(); confirmDeleteSubgroup(sg.id); };
      el.querySelector('.add-item-btn').onclick = () => openAddItemModal(sg.id);
      el.querySelectorAll('[data-action="edit-item"]').forEach(b => b.onclick = (e) => {
        e.stopPropagation(); openEditItemModal(el.querySelector('.item').dataset.itemId, sg.id);
      });
      el.querySelectorAll('[data-action="delete-item"]').forEach(b => b.onclick = (e) => {
        e.stopPropagation(); confirmDeleteItem(el.querySelector('.item').dataset.itemId, sg.id);
      });
      container.appendChild(el);
    });
  }
};

// ============================================
// НАВИГАЦИЯ
// ============================================
function navigateToHome() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('homePage').classList.add('active');
  AppState.currentCategory = null;
  UIRenderer.renderCategories();
}

function navigateToCategory(catId) {
  AppState.currentCategory = catId;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('categoryPage').classList.add('active');
  UIRenderer.renderCategoryPage();
}

// ============================================
// ОБРАБОТЧИКИ МОДАЛОК
// ============================================
function openEditCategoryModal(id) {
  const cat = CategoryManager.getById(id);
  if (!cat) return;
  document.getElementById('categoryModalTitle').textContent = 'Редактировать категорию';
  document.getElementById('categoryId').value = id;
  document.getElementById('categoryNameInput').value = cat.name;
  ModalManager.open('categoryModal');
}

function openAddCategoryModal() {
  document.getElementById('categoryModalTitle').textContent = 'Новая категория';
  document.getElementById('categoryId').value = '';
  document.getElementById('categoryNameInput').value = '';
  ModalManager.open('categoryModal');
}

function confirmDeleteCategory(id) {
  const cat = CategoryManager.getById(id);
  if (!cat) return;
  document.getElementById('confirmMessage').textContent = `Удалить "${cat.name}"?`;
  document.getElementById('confirmBtn').onclick = async () => {
    showLoading(true);
    await CategoryManager.delete(id);
    ModalManager.close('confirmModal');
    UIRenderer.renderCategories();
    showNotification('Категория удалена');
    showLoading(false);
  };
  ModalManager.open('confirmModal');
}

function openEditSubgroupModal(id) {
  const sg = SubgroupManager.getById(id, AppState.currentCategory);
  if (!sg) return;
  document.getElementById('subgroupModalTitle').textContent = 'Редактировать подгруппу';
  document.getElementById('subgroupId').value = id;
  document.getElementById('subgroupNameInput').value = sg.name;
  ModalManager.open('subgroupModal');
}

function openAddSubgroupModal() {
  document.getElementById('subgroupModalTitle').textContent = 'Новая подгруппа';
  document.getElementById('subgroupId').value = '';
  document.getElementById('subgroupNameInput').value = '';
  ModalManager.open('subgroupModal');
}

function confirmDeleteSubgroup(id) {
  const sg = SubgroupManager.getById(id, AppState.currentCategory);
  if (!sg) return;
  if (sg.items.length > 0) {
    ModalManager.open('deleteSubgroupModal');
    window.pendingDeleteSgId = id;
  } else {
    document.getElementById('confirmMessage').textContent = `Удалить "${sg.name}"?`;
    document.getElementById('confirmBtn').onclick = async () => {
      showLoading(true);
      await SubgroupManager.delete(id, AppState.currentCategory, true);
      ModalManager.close('confirmModal');
      UIRenderer.renderCategoryPage();
      showNotification('Удалено');
      showLoading(false);
    };
    ModalManager.open('confirmModal');
  }
}

function openEditItemModal(itemId, sgId) {
  const item = ItemManager.getById(itemId, sgId, AppState.currentCategory);
  if (!item) return;
  document.getElementById('itemModalTitle').textContent = 'Редактировать вещь';
  document.getElementById('itemId').value = itemId;
  document.getElementById('itemSubgroupId').value = sgId;
  document.getElementById('itemNameInput').value = item.name;
  document.getElementById('itemPriceInput').value = item.price;
  ModalManager.open('itemModal');
}

function openAddItemModal(sgId = null) {
  document.getElementById('itemModalTitle').textContent = 'Новая вещь';
  document.getElementById('itemId').value = '';
  document.getElementById('itemSubgroupId').value = sgId || '';
  document.getElementById('itemNameInput').value = '';
  document.getElementById('itemPriceInput').value = '';
  ModalManager.open('itemModal');
}

function confirmDeleteItem(itemId, sgId) {
  const item = ItemManager.getById(itemId, sgId, AppState.currentCategory);
  if (!item) return;
  document.getElementById('confirmMessage').textContent = `Удалить "${item.name}"?`;
  document.getElementById('confirmBtn').onclick = async () => {
    showLoading(true);
    await ItemManager.delete(itemId, sgId, AppState.currentCategory);
    ModalManager.close('confirmModal');
    UIRenderer.renderCategoryPage();
    showNotification('Вещь удалена');
    showLoading(false);
  };
  ModalManager.open('confirmModal');
}

// ============================================
// ИНИЦИАЛИЗАЦИЯ СОБЫТИЙ
// ============================================
function initEventListeners() {
  document.getElementById('profileBtn').onclick = () => ModalManager.open('authModal');
  document.getElementById('logoutBtn').onclick = async () => {
    showLoading(true);
    await AuthManager.logout();
    showLoading(false);
  };
  
  document.getElementById('addCategoryBtn').onclick = () => {
    if (!auth.currentUser) { showNotification('Сначала войдите в систему', 'error'); ModalManager.open('authModal'); return; }
    openAddCategoryModal();
  };
  document.getElementById('backBtn').onclick = navigateToHome;
  document.getElementById('addSubgroupBtn').onclick = openAddSubgroupModal;
  document.getElementById('addItemDirectBtn').onclick = () => openAddItemModal();

  document.querySelectorAll('.modal-close, [data-modal]').forEach(b => b.onclick = () => ModalManager.close(b.dataset.modal));
  document.querySelectorAll('.modal').forEach(m => m.onclick = (e) => { if (e.target === m) m.classList.remove('active'); });

  // Авторизация
  document.getElementById('authForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginInput').value.trim();
    const pass = document.getElementById('passwordInput').value;
    const res = await AuthManager.login(email, pass);
    if (!res.success) document.getElementById('authError').textContent = res.error;
    else { showNotification(`Добро пожаловать, ${res.email.split('@')[0]}!`); ModalManager.close('authModal'); }
  };

  // Регистрация
  document.getElementById('registerForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('regEmailInput').value.trim();
    const pass = document.getElementById('regPasswordInput').value;
    const res = await AuthManager.register(email, pass);
    if (!res.success) document.getElementById('regError').textContent = res.error;
    else { showNotification('Регистрация успешна! Данные сохранены.'); ModalManager.close('authModal'); }
  };

  document.getElementById('switchToRegister').onclick = () => {
    document.getElementById('authForm').classList.add('hidden');
    document.getElementById('registerForm').classList.remove('hidden');
    document.getElementById('authModalTitle').textContent = 'Регистрация';
  };
  document.getElementById('switchToLogin').onclick = () => {
    document.getElementById('registerForm').classList.add('hidden');
    document.getElementById('authForm').classList.remove('hidden');
    document.getElementById('authModalTitle').textContent = 'Вход в систему';
  };

  // Формы категорий/подгрупп/вещей
  document.getElementById('categoryForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('categoryId').value;
    const name = document.getElementById('categoryNameInput').value.trim();
    if (!name) { document.getElementById('categoryError').textContent = 'Введите название'; return; }
    showLoading(true);
    if (id) { await CategoryManager.update(id, name); showNotification('Обновлено'); }
    else { await CategoryManager.create(name); showNotification('Создано'); }
    ModalManager.close('categoryModal'); UIRenderer.renderCategories(); showLoading(false);
  };

  document.getElementById('subgroupForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('subgroupId').value;
    const name = document.getElementById('subgroupNameInput').value.trim();
    if (!name) { document.getElementById('subgroupError').textContent = 'Введите название'; return; }
    showLoading(true);
    if (id) { await SubgroupManager.update(id, AppState.currentCategory, name); showNotification('Обновлено'); }
    else { await SubgroupManager.create(AppState.currentCategory, name); showNotification('Создано'); }
    ModalManager.close('subgroupModal'); UIRenderer.renderCategoryPage(); showLoading(false);
  };

  document.getElementById('itemForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('itemId').value;
    const sgId = document.getElementById('itemSubgroupId').value;
    const name = document.getElementById('itemNameInput').value.trim();
    const price = document.getElementById('itemPriceInput').value;
    if (!name) { document.getElementById('itemError').textContent = 'Введите название'; return; }
    if (price < 0) { document.getElementById('itemError').textContent = 'Цена не может быть отрицательной'; return; }
    showLoading(true);
    if (id) { await ItemManager.update(id, sgId, AppState.currentCategory, name, price); showNotification('Обновлено'); }
    else { await ItemManager.create(AppState.currentCategory, sgId || null, name, price); showNotification('Добавлено'); }
    ModalManager.close('itemModal'); UIRenderer.renderCategoryPage(); showLoading(false);
  };

  // Удаление подгруппы с вещами
  document.getElementById('moveItemsBtn').onclick = async () => {
    showLoading(true);
    await SubgroupManager.delete(window.pendingDeleteSgId, AppState.currentCategory, false);
    ModalManager.close('deleteSubgroupModal'); UIRenderer.renderCategoryPage();
    showNotification('Вещи перенесены'); showLoading(false);
  };
  document.getElementById('deleteItemsBtn').onclick = async () => {
    showLoading(true);
    await SubgroupManager.delete(window.pendingDeleteSgId, AppState.currentCategory, true);
    ModalManager.close('deleteSubgroupModal'); UIRenderer.renderCategoryPage();
    showNotification('Удалено полностью'); showLoading(false);
  };

  document.addEventListener('keydown', e => { if (e.key === 'Escape') ModalManager.closeAll(); });
}

// ============================================
// ИНИЦИАЛИЗАЦИЯ ПРИЛОЖЕНИЯ
// ============================================
document.getElementById('currentYear').textContent = getCurrentYear();

// Слушаем состояние авторизации Firebase
onAuthStateChanged(auth, async (user) => {
  showLoading(true);
  if (user) {
    AppState.currentUserId = user.uid;
    AppState.currentUser = user.email;
    AppState.categories = await StorageManager.load(user.uid);
  } else {
    AppState.init();
    AppState.categories = [];
  }
  UIRenderer.updateUserDisplay();
  UIRenderer.renderCategories();
  showLoading(false);
});

initEventListeners();
console.log('🎁 Вишлист с Firebase загружен');