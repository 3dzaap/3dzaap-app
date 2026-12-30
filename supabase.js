// supabase.js — Camada de dados 3DZAAP  v2.3.0-shipping
// Correcções: Suporte a Expedição (Transportadora/Rastreio),
// Mappers alinhados e Activity Log completo.
// ============================================================
console.info('[3DZAAP] supabase.js v2.3.0-shipping inicializado (Tracking Support ACTIVE).');

const SUPABASE_URL  = 'https://yjggsndxatezgqljlhxb.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlqZ2dzbmR4YXRlemdxbGpsaHhiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM1MjE0MTgsImV4cCI6MjA4OTA5NzQxOH0.zVzA2siKsix8tOK44H5U-cZK1Wdd_4u_sY1g2JgGYUA';

// Utility to handle localStorage in Safari Private / Restricted environments
const SafeStorage = {
  getItem: (key) => {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  },
  setItem: (key, val) => {
    try { localStorage.setItem(key, val); } catch (e) { }
  },
  removeItem: (key) => {
    try { localStorage.removeItem(key); } catch (e) { }
  }
};

const _sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON, {
  auth: {
    storage: SafeStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true
  }
});

// Listener global para UX: Se a sessão expirar ou for inválida, força o logout suave
_sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || event === 'USER_DELETED') {
    // Redireciona para o login apenas se não estiver já na página de login
    if (!window.location.pathname.includes('auth.html') && !window.location.pathname.includes('index.html') && !window.location.pathname.includes('pdv_portal.html')) {
      alert("A tua sessão expirou por motivos de segurança. Por favor, faz login novamente.");
      window.location.href = 'auth.html';
    }
  }
});

let _companyId    = null;   // UUID da empresa
let _companyCache = null;   // objecto completo — evita queries repetidas

const PLANS_ANNUAL      = ['starter_ano', 'pro_ano', 'business_ano'];
const TRIAL_DAYS        = 7;

// ============================================================
// AUTH
// ============================================================
const Auth = {

  async register(params) {
    // 1. Criar utilizador
    const { data: authData, error: authErr } = await _sb.auth.signUp({
      email: params.email,
      password: params.pass,
      options: { data: { fname: params.fname, lname: params.lname } }
    });
    if (authErr) throw authErr;

    const userId = authData.user?.id;
    if (!userId) throw new Error('Utilizador não foi criado correctamente.');

    if (authData.session) {
      await _sb.auth.setSession(authData.session);
    }

    // 2. Se temos sessão (ou não precisa confirm), criar empresa
    if (authData.session) {
      const company = await Auth.completeOnboarding({ ...params, userId });
      return { user: authData.user, company, needsEmailConfirm: false };
    }

    return { user: authData.user, company: null, needsEmailConfirm: true };
  },

  /**
   * Cria a empresa para um utilizador já autenticado (Email confirmado ou Social)
   */
  async completeOnboarding({ userId, companyName, slug, country, plan, config, signature, logo, initFilament, initPrinter, affiliateRef }) {
    if (!userId) {
      const { data: { user } } = await _sb.auth.getUser();
      userId = user?.id;
    }
    if (!userId) throw new Error('Utilizador não autenticado.');

    // FIRST: Check if the user has a pending invite for their email
    const { data: inviteData, error: inviteErr } = await _sb.rpc('accept_invite_by_email', {
      p_user_id: userId
    });
    
    let company = null;

    if (!inviteErr && inviteData?.success) {
      // User accepted an invite via email, load the company they joined
      _companyId = inviteData.company_id;
      const { data: loadedCompany } = await _sb.from('companies').select('*').eq('id', _companyId).single();
      if(loadedCompany) company = loadedCompany;
    } else {
      // Normal flow: create a new company
      const cleanSlug = (slug || companyName || 'empresa').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

      config = config || {};
      if (country) config.country = country;
      if (affiliateRef) config.affiliateRef = affiliateRef;

      const { data: rpcData, error: rpcErr } = await _sb
        .rpc('create_company_for_user', {
          p_user_id:   userId,
          p_name:      companyName || 'Minha Empresa',
          p_slug:      cleanSlug,
          p_plan:      plan || 'trial',
          p_config:    config || {},
          p_signature: signature || null,
          p_logo_url:  logo || null
        });

      if (!rpcErr && rpcData?.length) {
        company = rpcData[0];
      } else {
        const trialEndsAt = new Date();
        trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DAYS);

        const { data: ins, error: insErr } = await _sb
          .from('companies')
          .insert({
            owner_id:       userId,
            name:           companyName || 'Minha Empresa',
            slug:           cleanSlug,
            plan:           plan || 'trial',
            config:         config || {},
            signature:      signature || null,
            logo_url:       logo || null,
            trial_ends_at:  trialEndsAt.toISOString()
          })
          .select()
          .single();
        if (insErr) throw new Error('Erro ao criar empresa: ' + insErr.message);
        company = ins;
      }
    }

    _companyId    = company.id;
    _companyCache = company;

    // Initial Data
    if (initFilament?.name) {
      await _sb.from('filaments').insert({
        company_id: _companyId,
        name: initFilament.name,
        price: 25, total: 1, inUse: 0, alerta: 0.5, color: '#3B8FD4'
      });
    }
    if (initPrinter?.name) {
      await _sb.from('printers').insert({
        company_id: _companyId,
        name: initPrinter.name,
        status: 'disponivel', custo_hora: 0.5
      });
    }

    return company;
  },

  async checkSlugAvailability(slug) {
    if (!slug || slug.length < 2) return false;
    try {
      const { data, error } = await _sb
        .from('companies')
        .select('id')
        .eq('slug', slug)
        .limit(1)
        .maybeSingle();
      if (error) {
        console.warn('[3DZAAP] Falha ao verificar slug:', error.message);
        return true; // Graceful fallback
      }
      return !data; // Se data existe, o slug está ocupado (not available)
    } catch(e) {
      console.warn('[3DZAAP] Erro ao verificar slug:', e);
      return true;
    }
  },

  async login(email, pass) {
    const { data, error } = await _sb.auth.signInWithPassword({ email, password: pass });
    if (error) throw error;
    _companyId    = null;
    _companyCache = null;
    await Auth._loadCompany();
    return data;
  },

  async loginWithGoogle() {
    const { data, error } = await _sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        queryParams: { access_type: 'offline', prompt: 'consent' },
        redirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;
    return data;
  },

  async logout() {
    await _sb.auth.signOut();
    _companyId    = null;
    _companyCache = null;
    window.location.href = 'auth.html';
  },

  async _loadCompany(forceRefresh = false, passedUser = null) {
    if (!forceRefresh && _companyCache) return _companyCache;

    let user = passedUser;
    if (!user) {
      const { data: { session } } = await _sb.auth.getSession();
      user = session?.user;
    }

    if (!user) {
      const { data: { user: freshUser }, error: userErr } = await _sb.auth.getUser();
      if (userErr || !freshUser) {
        console.info('[3DZAAP] Nenhum utilizador autenticado encontrado.');
        return null;
      }
      user = freshUser;
    }

    let company = null;
    let role    = 'owner';

    try {
      // 1. Tentar via Memberships (utilizadores convidados ou membros)
      const { data: mem, error: memErr } = await _sb
        .from('memberships')
        .select('role, companies(id, name, slug, plan, config, signature, logo_url, trial_ends_at)')
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();

      if (!memErr && mem?.companies) {
        company = Array.isArray(mem.companies) ? mem.companies[0] : mem.companies;
        role    = mem.role || 'member';
      }
    } catch (err) {
      console.warn('[3DZAAP] Falha ao ler memberships:', err.message);
    }

    // 2. Tentar via Companies (donos de empresa)
    if (!company) {
      try {
        const { data: owned, error: ownedErr } = await _sb
          .from('companies')
          .select('id, name, slug, plan, config, signature, logo_url, trial_ends_at')
          .eq('owner_id', user.id)
          .limit(1)
          .maybeSingle();

        if (!ownedErr && owned) {
          company = owned;
          role    = 'owner';
        }
      } catch (err) {
        console.warn('[3DZAAP] Falha ao ler empresas próprias:', err.message);
      }
    }

    if (!company) {
      console.info('[3DZAAP] Utilizador sem empresa associada:', user.id);
      return null;
    }

    _companyId    = company.id;
    _companyCache = { ...company, role };
    console.info('[3DZAAP] Empresa carregada:', company.name, `(${role})`);
    return _companyCache;
  },

  async getSession() {
    const { data: { session } } = await _sb.auth.getSession();
    if (!session) return null;
    const company = _companyCache || await Auth._loadCompany();
    const user    = session.user;

    // ── SUPER ADMIN CHECK ────────────────────────────────────
    // Purely database-driven check via super_admins table.
    let isSuperAdmin = false;
    try {
      const { data: saRow, error } = await _sb
        .from('super_admins')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!error) isSuperAdmin = !!saRow;
    } catch(_) {}

    // ── COMPANY GUARD ────────────────────────────────────────
    // Se o utilizador não tem empresa associada e não é super admin,
    // retorna null para forçar redirecionamento para auth/onboarding.
    if (!company && !isSuperAdmin) {
      console.info('[3DZAAP] Utilizador sem empresa associada — sessão inválida para o app.', user.id);
      return null;
    }

    return {
      user_id:     user.id,
      email:       user.email,
      fname:       user.user_metadata?.fname || '',
      lname:       user.user_metadata?.lname || '',
      companyName: company?.name  || '',
      plan:        company?.plan  || 'trial',
      config:      company?.config || {},
      signature:   company?.signature || company?.config?.signature || null,
      logo_url:    company?.logo_url  || company?.config?.logo || null,
      companyId:   company?.id,
      role:        company?.role || 'owner',
      trialEndsAt: company?.trial_ends_at || null,
      isSuperAdmin,
    };
  },


  async requireAuth() {
    const sess = await Auth.getSession();
    if (!sess) {
      window.location.href = 'auth.html';
      return false;
    }

    // ── TRIAL EXPIRY CHECK ────────────────────────────────────
    // Se trial expirou, só permite acesso às páginas de upgrade e settings.
    const company = _companyCache;
    if (company && company.plan === 'trial' && company.trial_ends_at) {
      const expired = new Date(company.trial_ends_at) < new Date();
      if (expired) {
        const currentPage = window.location.pathname.split('/').pop() || 'index.html';
        const allowedPages = ['settings.html', 'auth.html', 'terms.html', 'privacy.html', 'index.html'];
        if (!allowedPages.includes(currentPage)) {
          // Redirecionar para settings com tab de assinatura aberta
          window.location.href = 'settings.html?tab=assinatura&reason=trial_expired';
          return false;
        }
      }
    }

    // ── AUTO-TRACK MODULE ─────────────────────────────────────
    const currentPageStr = window.location.pathname.split('/').pop() || 'index.html';
    if (typeof DB !== 'undefined' && DB.trackModuleUsage && !['auth.html', 'index.html', 'terms.html', 'privacy.html', 'admin.html', 'wiki.html', 'tools.html', 'onboarding.html'].includes(currentPageStr)) {
      const moduleName = currentPageStr.replace('.html', '');
      DB.trackModuleUsage(moduleName);
    }

    return true;
  },

  async updateCompany(fields) {
    if (!_companyId) await Auth._loadCompany();
    if (!_companyId) throw new Error('Company not loaded');
    const { error } = await _sb
      .from('companies')
      .update(fields)
      .eq('id', _companyId);
    if (error) throw error;
    _companyCache = null;
    await Auth._loadCompany();
  },

  // ── USER PROFILE ──────────────────────────────────────────
  async updateUserName(fname, lname) {
    const { error } = await _sb.auth.updateUser({
      data: { fname: fname.trim(), lname: lname.trim() }
    });
    if (error) throw error;
  },

  // ── SUPER ADMIN MANAGEMENT ───────────────────────────────
  async setSuperAdmin(userId, email, grantedByEmail) {
    const { error } = await _sb.from('super_admins').upsert(
      { user_id: userId, email, granted_by: grantedByEmail, granted_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
  },

  async revokeSuperAdmin(userId) {
    const { error } = await _sb.from('super_admins').delete().eq('user_id', userId);
    if (error) throw error;
  },

  async getSuperAdmins() {
    const { data, error } = await _sb.from('super_admins').select('*').order('granted_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
};

// ============================================================
// DB — Helpers e Operações
// ============================================================
async function _ensureCompany() {
  if (!_companyId) await Auth._loadCompany();
  if (!_companyId) throw new Error('Empresa não encontrada. Faz login novamente.');
}

function _isLocalId(id) {
  if (!id) return true;
  return typeof id === 'number' || /^\d{10,}$/.test(String(id));
}

const DB = {

  // ── TRACKING ──────────────────────────────────────────────
  async trackModuleUsage(moduleName) {
    try {
      const { data: { session } } = await _sb.auth.getSession();
      const userId = session?.user?.id;
      if (!userId || !_companyId) return;

      await _sb.from('user_activity').upsert(
        {
          user_id:         userId,
          company_id:      _companyId,
          module:          moduleName,
          last_visited_at: new Date().toISOString(),
          visit_count:     1,
        },
        {
          onConflict: 'user_id,company_id,module',
          ignoreDuplicates: false
        }
      );
      // Increment visit_count via a raw update (upsert doesn't support expressions)
      await _sb.rpc('increment_module_visit', { p_user_id: userId, p_company_id: _companyId, p_module: moduleName })
        .then(() => {}) // Fire-and-forget — RPC may not exist yet, ignore errors
        .catch(() => {});
    } catch (_) {
      // Fail silently — tracking is non-critical
    }
  },

  // ── FILAMENTS ───────────────────────────────────────────────

  async getFilaments() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('filaments')
      .select('*')
      .eq('company_id', _companyId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data.map(_mapFilamentFromDB);
  },

  async saveFilament(filament) {
    await _ensureCompany();
    const row = _mapFilamentToDB(filament);
    const isNew = !filament.id || _isLocalId(filament.id);

    if (!isNew) {
      const { data, error } = await _sb
        .from('filaments').update(row)
        .eq('id', filament.id).eq('company_id', _companyId)
        .select().single();
      if (error) throw error;
      return _mapFilamentFromDB(data);
    } else {
      const { data, error } = await _sb
        .from('filaments').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) throw error;
      return _mapFilamentFromDB(data);
    }
  },

  async deleteFilament(id) {
    await _ensureCompany();
    const { error } = await _sb.from('filaments').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  async saveAllFilaments(filaments) {
    await _ensureCompany();
    // Para salvamento em lote (importação), o ideal seria uma transação.
    // Como padrão de segurança, fazemos o delete e insert em sequência.
    const { error: delErr } = await _sb.from('filaments').delete().eq('company_id', _companyId);
    if (delErr) throw new Error('Falha ao limpar filamentos existentes: ' + delErr.message);
    
    if (!filaments.length) return;
    const rows = filaments.map(f => ({ ..._mapFilamentToDB(f), company_id: _companyId }));
    const { error } = await _sb.from('filaments').insert(rows);
    if (error) throw new Error('Falha ao inserir novos filamentos: ' + error.message);
  },

  // ── ORDERS ──────────────────────────────────────────────────

  async getOrders(filter = 'active') {
    await _ensureCompany();

    if (filter === 'active') {
      const { data, error } = await _sb.from('orders')
        .select('*')
        .eq('company_id', _companyId)
        .in('status', ['orcamento', 'modelagem', 'validacao', 'aprovado', 'fila', 'printing', 'enviado', '']) // null/empty fallbacks
        .order('order_numeric', { ascending: false });

      if (error) throw error;
      return (data || []).map(_mapOrderFromDB);
    }

    let query = _sb.from('orders').select('*').eq('company_id', _companyId);

    if (filter === 'month') {
      const date = new Date();
      const firstDay = new Date(date.getFullYear(), date.getMonth(), 1).toISOString();
      query = query.gte('created_at', firstDay);
    }
    // filter === 'all' sem restrições

    const { data, error } = await query.order('order_numeric', { ascending: false });
    if (error) throw error;
    return data.map(_mapOrderFromDB);
  },

  async getLastOrderNumber() {
    await _ensureCompany();
    const { data } = await _sb
      .from('orders').select('order_numeric')
      .eq('company_id', _companyId)
      .order('order_numeric', { ascending: false })
      .limit(1).single();
    return data?.order_numeric || 0;
  },

  async saveOrder(order) {
    await _ensureCompany();
    
    // Check if it's a new order without a number (e.g. from Calculator)
    const isNew = !order.id || _isLocalId(order.id);

    const row = _mapOrderToDB(order);
    
    console.group('[3DZAAP] Diagnóstico de Gravação');
    console.log('ID do Pedido:', order.id || 'Novo Pedido');
    console.log('Transportadora (Input):', order.shippingService);
    console.log('Código Rastreio (Input):', order.trackingCode);
    console.log('Payload Final (DB):', row);
    console.groupEnd();

    if (!isNew) {
      const { data, error } = await _sb
        .from('orders').update(row)
        .eq('id', order.id).eq('company_id', _companyId)
        .select().single();
      if (error) {
        console.error('[3DZAAP] Erro ao actualizar pedido:', error);
        if (error.code === 'PGRST204' || (error.message && (error.message.includes('shipping_service') || error.message.includes('tracking_code')))) {
          console.warn('[3DZAAP] Colunas de shipping em falta no DB. A tentar gravar sem elas...');
          const rowRetry = { ...row };
          delete rowRetry.shipping_service;
          delete rowRetry.tracking_code;
          const retry = await _sb.from('orders').update(rowRetry).eq('id', order.id).eq('company_id', _companyId).select().single();
          if (retry.error) throw retry.error;
          return _mapOrderFromDB(retry.data);
        }
        throw error;
      }
      return _mapOrderFromDB(data);
    } else {
      // Set default expiration for new orders if not provided (7 days)
      if (!row.expires_at) {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        row.expires_at = d.toISOString();
      }
      const { data, error } = await _sb
        .from('orders').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) {
        console.error('[3DZAAP] Erro ao inserir pedido:', error);
        if (error.code === 'PGRST204' || (error.message && (error.message.includes('shipping_service') || error.message.includes('tracking_code')))) {
          console.warn('[3DZAAP] Colunas de shipping em falta no insert. A tentar sem elas...');
          const rowRetry = { ...row };
          delete rowRetry.shipping_service;
          delete rowRetry.tracking_code;
          const retry = await _sb.from('orders').insert({ ...rowRetry, company_id: _companyId }).select().single();
          if (retry.error) throw retry.error;
          return _mapOrderFromDB(retry.data);
        }
        throw error;
      }
      return _mapOrderFromDB(data);
    }
  },

  async hasUnreadOrders() {
    if (!_companyId) await Auth._loadCompany();
    if (!_companyId) return false;
    const { data } = await _sb
      .from('orders')
      .select('id')
      .eq('company_id', _companyId)
      .eq('has_unread_client_update', true)
      .limit(1);
    return data && data.length > 0;
  },

  async getUnreadOrdersCount() {
    if (!_companyId) await Auth._loadCompany();
    if (!_companyId) return 0;
    const { count } = await _sb
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', _companyId)
      .eq('has_unread_client_update', true);
    return count || 0;
  },

  async deleteOrder(id) {
    await _ensureCompany();
    const { error } = await _sb.from('orders').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  async saveAllOrders(ordersList) {
    await _ensureCompany();
    const { error: delErr } = await _sb.from('orders').delete().eq('company_id', _companyId);
    if (delErr) throw new Error('Falha ao limpar pedidos existentes: ' + delErr.message);
    
    if (!ordersList.length) return;
    const rows = ordersList.map(o => ({ ..._mapOrderToDB(o), company_id: _companyId }));
    const { error } = await _sb.from('orders').insert(rows);
    if (error) throw new Error('Falha ao inserir novos pedidos: ' + error.message);
  },

  // ── CUSTOMER PORTAL & TRACKING (Public) ─────────────────────
  
  async getTrackingInfo(shareToken) {
    if (!shareToken) throw new Error('Token de partilha não fornecido.');
    
    // Fetch order + company info for the receipt view
    const { data: row, error } = await _sb
      .from('orders')
      .select(`
        *,
        companies (
          name, 
          plan,
          config, 
          signature,
          logo_url
        )
      `)
      .eq('share_token', shareToken)
      .single();

    if (error || !row) throw new Error('Pedido ou Orçamento não encontrado.');
    
    // Check expiration for tracking link
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      throw new Error('portal.err_expired_desc'); // We throw the i18n key to handle in portal or friendly message
    }
    
    const order = _mapOrderFromDB(row);
    const company = row.companies || {};
    const config = company.config || {};
    
    return { 
      order, 
      companyName: company.name || '3DZAAP',
      companyPlan: company.plan || 'trial',
      companyConfig: config,
      logoUrl: company.logo_url || config.logoUrl || '', // DB logo_url first, then config fallback
      signature: company.signature || null
    };
  },

  async respondToQuote(shareToken, action, optionsOrPassphrase) {
    if (!shareToken) throw new Error('Token de partilha necessário.');
    
    // Maintain backwards compatibility: if it's a string, it's a passphrase. If object, it's options.
    const options = typeof optionsOrPassphrase === 'object' ? optionsOrPassphrase : { passphrase: optionsOrPassphrase };
    const { passphrase, selectedItems } = options;

    // First verify passphrase if provided in the data
    const { data: check, error: checkErr } = await _sb
      .from('orders')
      .select('id, passphrase, expires_at, status, is_quote, items')
      .eq('share_token', shareToken)
      .single();
      
    if (checkErr || !check) throw new Error('Documento não encontrado.');
    
    // Check expiration for quotes
    if (check.is_quote && check.expires_at) {
      if (new Date(check.expires_at) < new Date()) {
        throw new Error('Este orçamento já expirou.');
      }
    }

    if (passphrase && check.passphrase && check.passphrase !== passphrase) {
      throw new Error('Palavra-passe incorrecta.');
    }

    let newStatus = 'aprovado';
    if (action === 'decline') {
      newStatus = 'declined';
    } else if (action === 'approve') {
      // Logic for two-step approval
      if (check.status === 'orcamento') newStatus = 'modelagem';
      else newStatus = 'aprovado';
    }

    const updateFields = { 
      status: newStatus,
      updated_at: new Date().toISOString(),
      has_unread_client_update: true
    };
    
    if (selectedItems) {
      updateFields.items = selectedItems;
      // Recalculate price if needed? 
      // Assuming frontend handles price or we just rely on items array.
    }
    
    // If approved at final stage or initial budget, it might no longer be just a "quote"
    if (action === 'approve' && newStatus === 'aprovado') updateFields.is_quote = false;

    const { data: updatedData, error } = await _sb
      .from('orders')
      .update(updateFields)
      .eq('share_token', shareToken)
      .select('id');

    if (error) {
      if ((error.message && error.message.includes('has_unread_client_update')) || error.code === 'PGRST204') {
        console.warn('[3DZAAP] Coluna has_unread_client_update não existe no DB. Tentando sem ela.');
        delete updateFields.has_unread_client_update;
        const retry = await _sb.from('orders').update(updateFields).eq('share_token', shareToken).select('id');
        if (retry.error) throw retry.error;
        if (!retry.data || retry.data.length === 0) throw new Error('Erro de permissão: Orçamento não atualizado (RLS bloqueou).');
      } else {
        throw error;
      }
    } else if (!updatedData || updatedData.length === 0) {
      throw new Error('Erro de permissão: Orçamento não atualizado (RLS bloqueou).');
    }
    
    return { status: newStatus };
  },

  async markQuoteViewed(shareToken) {
    if (!shareToken) return;
    try {
      const { error: rpcError } = await _sb.rpc('mark_quote_viewed', {
        p_share_token: shareToken
      });
      if (!rpcError) return;

      // Fallback para update direto caso a RPC ainda não exista no DB
      const { error } = await _sb
        .from('orders')
        .update({
          has_unread_quote_view: true,
          quote_viewed_at: new Date().toISOString()
        })
        .eq('share_token', shareToken);

      if (error && error.code !== 'PGRST204') {
        console.warn('[3DZAAP] Não foi possível marcar orçamento como visualizado:', error.message);
      }
    } catch (e) {
      console.warn('[3DZAAP] Erro ao marcar orçamento como visualizado:', e);
    }
  },

  // ── EXPENSES ────────────────────────────────────────────────

  async getExpenses() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('expenses').select('*')
      .eq('company_id', _companyId)
      .order('date', { ascending: false });
    if (error) throw error;
    return data.map(_mapExpenseFromDB);
  },

  async saveExpense(expense) {
    await _ensureCompany();
    const row   = _mapExpenseToDB(expense);
    const isNew = !expense.id || _isLocalId(expense.id);

    if (!isNew) {
      const { data, error } = await _sb
        .from('expenses').update(row)
        .eq('id', expense.id).eq('company_id', _companyId)
        .select().single();
      if (error) throw error;
      return _mapExpenseFromDB(data);
    } else {
      const { data, error } = await _sb
        .from('expenses').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) throw error;
      return _mapExpenseFromDB(data);
    }
  },

  async deleteExpense(id) {
    await _ensureCompany();
    const { error } = await _sb.from('expenses').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  async saveAllExpenses(expensesList) {
    await _ensureCompany();
    const { error: delErr } = await _sb.from('expenses').delete().eq('company_id', _companyId);
    if (delErr) throw new Error('Falha ao limpar despesas existentes: ' + delErr.message);
    
    if (!expensesList.length) return;
    const rows = expensesList.map(e => ({ ..._mapExpenseToDB(e), company_id: _companyId }));
    const { error } = await _sb.from('expenses').insert(rows);
    if (error) throw new Error('Falha ao inserir novas despesas: ' + error.message);
  },

  // ── PRINTERS ────────────────────────────────────────────────

  async getPrinters() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('printers').select('*')
      .eq('company_id', _companyId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data.map(_mapPrinterFromDB);
  },

  async savePrinter(printer) {
    await _ensureCompany();
    const row   = _mapPrinterToDB(printer);
    const isNew = !printer.id || _isLocalId(printer.id);

    if (!isNew) {
      const { data, error } = await _sb
        .from('printers').update(row)
        .eq('id', printer.id).eq('company_id', _companyId)
        .select().single();
      if (error) throw error;
      return _mapPrinterFromDB(data);
    } else {
      const { data, error } = await _sb
        .from('printers').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) throw error;
      return _mapPrinterFromDB(data);
    }
  },

  async deletePrinter(id) {
    await _ensureCompany();
    const { error } = await _sb.from('printers').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  async saveAllPrinters(printersList) {
    await _ensureCompany();
    const { error: delErr } = await _sb.from('printers').delete().eq('company_id', _companyId);
    if (delErr) throw new Error('Falha ao limpar impressoras existentes: ' + delErr.message);
    
    if (!printersList.length) return [];
    const rows = printersList.map(p => ({ ..._mapPrinterToDB(p), company_id: _companyId }));
    const { data, error } = await _sb.from('printers').insert(rows).select();
    if (error) throw new Error('Falha ao inserir novas impressoras: ' + error.message);
    return data.map(_mapPrinterFromDB);
  },

  // ── PRINTER MODELS (CATALOG) ────────────────────────────────
  async getPrinterModels() {
    // MÉTODO GLOBAL — NÃO CHAMA _ensureCompany
    const { data, error } = await _sb
      .from('printer_models').select('*')
      .order('brand', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  // ── ACTIVITY LOG ────────────────────────────────────────────

  async getLog() {
    if (!_companyId) await Auth._loadCompany();
    if (!_companyId) return [];
    const { data } = await _sb
      .from('activity_log').select('*')
      .eq('company_id', _companyId)
      .order('created_at', { ascending: false })
      .limit(100);
    return data || [];
  },

  async addLog(message, type = 'inf') {
    if (!_companyId) return;
    await _sb.from('activity_log')
      .insert({ company_id: _companyId, message, type })
      .then(r => r.error && console.info('[3DZAAP] activity_log:', r.error.message));
  },

  async clearLog() {
    if (!_companyId) return;
    await _sb.from('activity_log').delete().eq('company_id', _companyId);
  },

  // ── TEAM ────────────────────────────────────────────────────

  async getMembers() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('memberships')
      .select('id, role, joined_at, user_id')
      .eq('company_id', _companyId)
      .order('joined_at');
    if (error) throw error;
    return data || [];
  },

  async updateMemberRole(membershipId, role) {
    await _ensureCompany();
    const { error } = await _sb
      .from('memberships').update({ role })
      .eq('id', membershipId).eq('company_id', _companyId);
    if (error) throw error;
  },

  async removeMember(membershipId) {
    await _ensureCompany();
    const { error } = await _sb
      .from('memberships').delete()
      .eq('id', membershipId).eq('company_id', _companyId);
    if (error) throw error;
  },

  async getInvites() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('invites').select('id, email, role, expires_at, accepted_at, created_at')
      .eq('company_id', _companyId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async createInvite(email, role = 'member') {
    await _ensureCompany();
    const { data: { user } } = await _sb.auth.getUser();
    const { data, error } = await _sb
      .from('invites')
      .insert({ company_id: _companyId, email, role, invited_by: user.id })
      .select('id, email, role, token, expires_at')
      .single();
    if (error) throw error;
    return data;
  },

  async cancelInvite(inviteId) {
    await _ensureCompany();
    const { error } = await _sb.from('invites').delete().eq('id', inviteId).eq('company_id', _companyId);
    if (error) throw error;
  },

  async acceptInvite(token) {
    const { data, error } = await _sb.rpc('accept_invite', { p_token: token });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    _companyId    = null;
    _companyCache = null;
    await Auth._loadCompany();
    return data;
  },

  // ── CLIENTS ─────────────────────────────────────────────────

  async getClients() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('clients').select('*')
      .eq('company_id', _companyId)
      .order('name', { ascending: true });
    if (error) throw error;
    return data.map(_mapClientFromDB);
  },

  async saveClient(client) {
    await _ensureCompany();
    const row   = _mapClientToDB(client);
    const isNew = !client.id || _isLocalId(client.id);

    if (!isNew) {
      const { data, error } = await _sb
        .from('clients').update(row)
        .eq('id', client.id).eq('company_id', _companyId)
        .select().single();
      if (error) throw error;
      return _mapClientFromDB(data);
    } else {
      const { data, error } = await _sb
        .from('clients').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) throw error;
      return _mapClientFromDB(data);
    }
  },

  async deleteClient(id) {
    await _ensureCompany();
    const { error } = await _sb.from('clients').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  // ── PRODUCTS ────────────────────────────────────────────────

  async getProducts() {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('products').select('*')
      .eq('company_id', _companyId)
      .order('name', { ascending: true });
    if (error) throw error;
    return data.map(_mapProductFromDB);
  },

  async saveProduct(product) {
    await _ensureCompany();
    const row   = _mapProductToDB(product);
    const isNew = !product.id || _isLocalId(product.id);

    if (!isNew) {
      const { data, error } = await _sb
        .from('products').update(row)
        .eq('id', product.id).eq('company_id', _companyId)
        .select().single();
      if (error) throw error;
      return _mapProductFromDB(data);
    } else {
      const { data, error } = await _sb
        .from('products').insert({ ...row, company_id: _companyId })
        .select().single();
      if (error) throw error;
      return _mapProductFromDB(data);
    }
  },

  async deleteProduct(id) {
    await _ensureCompany();
    const { error } = await _sb.from('products').delete().eq('id', id).eq('company_id', _companyId);
    if (error) throw error;
  },

  // ── MATERIAL CATALOG (GLOBAL LOOKUP) ──────────────────────
  async getMaterialCatalog() {
    // Busca global pública de metadados de materiais — agora ordenados alfabeticamente
    const [types, variations, brands] = await Promise.all([
      _sb.from('material_catalog_types').select('material_class, name').order('name'),
      _sb.from('material_catalog_variations').select('material_class, name').order('name'),
      _sb.from('material_catalog_brands').select('material_class, name').order('name')
    ]);
    
    const catalog = {
      fdm:   { types: [], variations: [], brands: [] },
      resin: { types: [], variations: [], brands: [] }
    };

    if (types.data) types.data.forEach(t => catalog[t.material_class]?.types.push(t.name));
    if (variations.data) variations.data.forEach(v => catalog[v.material_class]?.variations.push(v.name));
    if (brands.data) brands.data.forEach(b => catalog[b.material_class]?.brands.push(b.name));

    return catalog;
  },

  async uploadProductThumbnail(file) {
    if(!_sb) throw new Error('Supabase não inicializado.');
    if(!_companyId) throw new Error('Sem company_id');
    const ext = file.name.split('.').pop();
    const fname = `thumb_${Date.now()}_${Math.floor(Math.random()*1000)}.${ext}`;
    const path = `${_companyId}/${fname}`;
    
    const { data, error } = await _sb.storage.from('product_thumbnails').upload(path, file, { upsert: true });
    if(error) throw error;
    
    const { data: urlData } = _sb.storage.from('product_thumbnails').getPublicUrl(path);
    return urlData.publicUrl;
  },

  async uploadPovLogo(file) {
    if(!_sb) throw new Error('Supabase não inicializado.');
    if(!_companyId) throw new Error('Sem company_id');
    const ext = file.name.split('.').pop();
    const fname = `pov_logo_${Date.now()}_${Math.floor(Math.random()*1000)}.${ext}`;
    const path = `${_companyId}/${fname}`;

    const { error } = await _sb.storage.from('product_thumbnails').upload(path, file, { upsert: true });
    if(error) throw error;

    const { data: urlData } = _sb.storage.from('product_thumbnails').getPublicUrl(path);
    return urlData.publicUrl;
  },

  async getProductPovVisibility(productId) {
    await _ensureCompany();
    const { data, error } = await _sb
      .from('product_pov_visibility')
      .select('pov_id')
      .eq('company_id', _companyId)
      .eq('product_id', productId);
    if (error) throw error;
    return (data || []).map(r => r.pov_id);
  },

  async setProductPovVisibility(productId, visibilityScope, povIds = []) {
    await _ensureCompany();
    const scope = visibilityScope === 'SPECIFIC' ? 'SPECIFIC' : 'ALL';
    const { error: updErr } = await _sb
      .from('products')
      .update({ visibility_scope: scope })
      .eq('id', productId)
      .eq('company_id', _companyId);
    if (updErr) throw updErr;

    const { error: delErr } = await _sb
      .from('product_pov_visibility')
      .delete()
      .eq('product_id', productId)
      .eq('company_id', _companyId);
    if (delErr) throw delErr;

    if (scope === 'SPECIFIC' && povIds.length > 0) {
      const rows = povIds.map(povId => ({
        company_id: _companyId,
        product_id: productId,
        pov_id: povId,
      }));
      const { error: insErr } = await _sb.from('product_pov_visibility').insert(rows);
      if (insErr) throw insErr;
    }
  },
};

// ============================================================
// MAPPERS
// ============================================================

function _parseBrand(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  const sep = val.includes('||') ? '||' : ',';
  return val.split(sep).map(s => s.trim()).filter(Boolean);
}

function _mapFilamentFromDB(row) {
  return {
    id:             row.id,
    materialClass:  row.material_class || 'fdm',
    material_class: row.material_class || 'fdm',
    colorHex:       row.color_hex  || '',
    colorName:      row.color_name || '',
    color:          row.color_name || '',
    type:           row.type,
    variation:      row.variation  || '',
    brand:          _parseBrand(row.brand),
    rollSize:       row.roll_size  || '1kg',
    total:          parseInt(row.total || 0),
    inUse:          parseInt(row.in_use || 0),
    newRolls:       Math.max(0, parseInt(row.total || 0) - parseInt(row.in_use || 0)),
    price:          parseFloat(row.price || 0),
    alerta:         parseInt(row.alerta || 0),
    notes:          row.notes || '',
    packId:         row.pack_id || null,
    kgRemaining:    row.kg_remaining  ?? null,
    emptyConfirmed: row.empty_confirmed || false,
    emptyByOrder:   row.empty_by_order || null,
    emptyAt:        row.empty_at       || null,
    createdAt:      row.created_at,
    updatedAt:      row.updated_at,
  };
}

function _mapFilamentToDB(f) {
  const brandStr = Array.isArray(f.brand)
    ? f.brand.filter(Boolean).join('||')
    : (typeof f.brand === 'string' ? f.brand.replace(/,\s*/g, '||') : '');

  return {
    material_class:  f.materialClass || f.material_class || 'fdm',
    color_hex:       f.colorHex || f.color_hex || '',
    color_name:      f.colorName || f.color_name || f.color || '',
    type:            f.type,
    variation:       f.variation  || null,
    brand:           brandStr     || null,
    roll_size:       f.rollSize   || f.roll_size || '1kg',
    total:           parseInt(f.total) || 0,
    in_use:          parseInt(f.inUse ?? f.in_use) || 0,
    price:           parseFloat(f.price) || 0,
    alerta:          parseInt(f.alerta)  || 0,
    notes:           f.notes || null,
    pack_id:         f.packId || f.pack_id || null,
    kg_remaining:    f.kgRemaining ?? f.kg_remaining ?? null,
    empty_confirmed: f.emptyConfirmed ?? f.empty_confirmed ?? false,
    empty_by_order:  f.emptyByOrder  ?? f.empty_by_order  ?? null,
    empty_at:        f.emptyAt       ?? f.empty_at        ?? null,
  };
}

function _mapOrderFromDB(row) {
  const status = row.status || row.order_status;
  const pay    = row.payment_status || row.paymentStatus;
  return {
    id:            row.id,
    orderNumber:   row.order_number,
    orderNumeric:  row.order_numeric,
    clientName:    row.client_name,
    clientEmail:   row.client_email  || '',
    clientPhone:   row.client_phone  || '',
    clientNif:     row.client_nif    || '',
    clientAddress: row.client_address|| '',
    items:         row.items         || [],
    description:   row.description   || '',
    total:         parseFloat(row.total || 0),
    status:        (status === 'null' || !status) ? 'orcamento' : status,
    paymentStatus: (pay === 'null' || !pay) ? 'pendente' : pay,
    createdAt:     row.created_at,
    dueDate:       row.due_date      || '',
    paymentDate:   row.payment_date  || '',
    notes:         row.notes         || '',
    printerId:     row.printer_id    || null,
    estPrintHours: row.est_print_hours ? parseFloat(row.est_print_hours) : null,
    printSessions: Array.isArray(row.print_sessions) ? row.print_sessions : (row.print_sessions ? JSON.parse(row.print_sessions) : []),
    shareToken:    row.share_token,
    passphrase:    row.passphrase,
    expiresAt:     row.expires_at,
    isQuote:       row.is_quote || false,
    hasUnreadClientUpdate: row.has_unread_client_update || false,
    hasUnreadQuoteView:    row.has_unread_quote_view || false,
    quoteViewedAt:         row.quote_viewed_at || null,
    shippingService: row.shipping_service || '',
    trackingCode:  row.tracking_code || '',
    updatedAt:     row.updated_at,
    pdvRequestId:  row.pdv_request_id || null,
    config:        row.config        || {},
  };
}

function _mapOrderToDB(o) {
  const row = {
    client_name:     o.clientName,
    client_email:    o.clientEmail  || null,
    client_phone:    o.clientPhone  || null,
    client_nif:      o.clientNif    || null,
    client_address:  o.clientAddress|| null,
    items:           o.items        || [],
    description:     o.description  || '',
    total:           parseFloat(o.total) || 0,
    status:          (o.status === 'null' || !o.status) ? 'orcamento' : o.status,
    payment_status:  (o.paymentStatus === 'null' || !o.paymentStatus) ? 'pendente' : o.paymentStatus,
    due_date:        o.dueDate      || null,
    payment_date:    o.paymentDate  || null,
    notes:           o.notes        || null,
    printer_id:      o.printerId    || null,
    est_print_hours: o.estPrintHours || null,
    print_sessions:  o.printSessions || [],
    share_token:     o.shareToken   || null,
    passphrase:      o.passphrase   || null,
    expires_at:      o.expiresAt    || null,
    is_quote:        o.isQuote      || false,
    shipping_service: o.shippingService || null,
    tracking_code:   o.trackingCode    || null,
  };
  
  // Optional columns (Let DB triggers/defaults handle these if new)
  if (o.orderNumber)  row.order_number  = o.orderNumber;
  if (o.orderNumeric) row.order_numeric = parseInt(o.orderNumeric || 0);
  if (o.shareToken)   row.share_token   = o.shareToken;
  if (o.passphrase)   row.passphrase    = o.passphrase;
  if (o.createdAt)    row.created_at    = o.createdAt;
  if (o.hasUnreadClientUpdate !== undefined) row.has_unread_client_update = o.hasUnreadClientUpdate;
  if (o.hasUnreadQuoteView !== undefined)    row.has_unread_quote_view = o.hasUnreadQuoteView;
  if (o.quoteViewedAt !== undefined)         row.quote_viewed_at = o.quoteViewedAt;
  if (o.pdvRequestId) row.pdv_request_id = o.pdvRequestId;
  
  return row;
}

function _mapExpenseFromDB(row) {
  return {
    id:          row.id,
    date:        row.date,
    value:       parseFloat(row.value || 0),
    category:    row.category,
    description: row.description,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
  };
}

function _mapExpenseToDB(e) {
  return {
    date:        e.date,
    value:       parseFloat(e.value) || 0,
    category:    e.category,
    description: e.description,
  };
}

function _mapPrinterFromDB(row) {
  return {
    id:                 row.id,
    brand:              row.brand || '',
    model:              row.model || '',
    customName:         row.custom_name || null,
    printerType:        row.printer_type || 'fdm',
    status:             row.status || 'operacional',
    price:              parseFloat(row.price || 0) || null,
    lifeHours:          parseInt(row.life_hours || 5000),
    hoursUsed:          parseInt(row.hours_used || 0),
    purchaseDate:       row.purchase_date  || null,
    warrantyUntil:      row.warranty_until || null,
    maintIntervalHours: parseInt(row.maint_interval_hours || 0) || null,
    lastMaintHours:     parseInt(row.last_maint_hours || 0),
    maintenances:       Array.isArray(row.maintenances) ? row.maintenances : [],
    mmsSystem:          row.mms_system || null,
    mmsQty:             parseInt(row.mms_qty || 1),
    notes:              row.notes || null,
    imageUrl:           row.image_url || null,
    powerPrint:         parseInt(row.power_print) || null,
    powerStandby:       parseInt(row.power_standby) || null,
    powerMax:           parseInt(row.power_max) || null,
    catalogId:          row.catalog_id || null,
    createdAt:          row.created_at,
    updatedAt:          row.updated_at,
  };
}

function _mapPrinterToDB(p) {
  return {
    brand:                p.brand,
    model:                p.model,
    custom_name:          p.customName          || null,
    printer_type:         p.printerType         || 'fdm',
    status:               p.status              || 'operacional',
    price:                p.price               || null,
    life_hours:           parseInt(p.lifeHours) || 5000,
    hours_used:           parseInt(p.hoursUsed) || 0,
    purchase_date:        p.purchaseDate        || null,
    warranty_until:       p.warrantyUntil       || null,
    maint_interval_hours: p.maintIntervalHours  || null,
    last_maint_hours:     parseInt(p.lastMaintHours) || 0,
    maintenances:         Array.isArray(p.maintenances) ? p.maintenances : [],
    mms_system:           p.mmsSystem           || null,
    mms_qty:              p.mmsQty              || null,
    notes:                p.notes               || null,
    image_url:            p.imageUrl            || null,
    power_print:          p.powerPrint          || null,
    power_standby:        p.powerStandby        || null,
    power_max:            p.powerMax            || null,
    catalog_id:           p.catalogId           || null,
  };
}

function _mapClientFromDB(row) {
  return {
    id:        row.id,
    name:      row.name,
    nif:       row.nif,
    email:     row.email,
    phone:     row.phone,
    address:   row.address,
    notes:     row.notes,
    metadata:  row.metadata || {},
    createdAt: row.created_at,
  };
}

function _mapClientToDB(c) {
  return {
    name:    c.name,
    nif:     c.nif     || null,
    email:   c.email   || null,
    phone:   c.phone   || null,
    address: c.address || null,
    notes:   c.notes   || null,
    metadata: c.metadata || null,
  };
}

function _mapProductFromDB(row) {
  return {
    id:              row.id,
    name:            row.name,
    description:     row.description,
    salePrice:       parseFloat(row.sale_price || 0),
    imageUrl:        row.image_url || row.thumbnail_url || null,
    visibilityScope: row.visibility_scope || 'ALL',
    config:          row.config || {},
    createdAt:       row.created_at,
  };
}

function _mapProductToDB(p) {
  return {
    name:             p.name,
    description:      p.description || null,
    sale_price:       parseFloat(p.salePrice) || 0,
    image_url:        p.imageUrl || null,
    visibility_scope: p.visibilityScope || 'ALL',
    config:           p.config || {},
  };
}

// ============================================================
// MIGRAÇÃO
// ============================================================
const Migration = {

  async importFromLocalStorage() {
    const results = { filaments: 0, orders: 0, expenses: 0 };
    try {
      const fils = JSON.parse(localStorage.getItem('filaments') || '[]');
      if (fils.length) { await DB.saveAllFilaments(fils); results.filaments = fils.length; }
    } catch(e) { console.warn('[3DZAAP] Filaments migration error:', e); }
    try {
      const ords = JSON.parse(localStorage.getItem('orders') || '[]');
      if (ords.length) { await DB.saveAllOrders(ords); results.orders = ords.length; }
    } catch(e) { console.warn('[3DZAAP] Orders migration error:', e); }
    try {
      const exps = JSON.parse(localStorage.getItem('expenses') || '[]');
      if (exps.length) { await DB.saveAllExpenses(exps); results.expenses = exps.length; }
    } catch(e) { console.warn('[3DZAAP] Expenses migration error:', e); }
    localStorage.setItem('3dzaap_migrated', '1');
    return results;
  },

  isMigrated() {
    return localStorage.getItem('3dzaap_migrated') === '1';
  },
};