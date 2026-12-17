-- ==============================================================================
-- 3DZAAP - Migração: Portal de Pedidos POV v2 (Kits, Margem, Logo, Visibilidade)
-- Corre este script no Supabase SQL Editor.
-- Seguro para re-execução (IF NOT EXISTS / CREATE OR REPLACE).
-- ==============================================================================

-- 1. Expandir tabela public.pdvs (Logo, Regra de Pagamento, Margem de Lucro do POV)
ALTER TABLE public.pdvs
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT DEFAULT 'POSTPAID',
  ADD COLUMN IF NOT EXISTS profit_margin_percent NUMERIC(5,2) DEFAULT 0.00;

-- Garantir valores válidos em payment_mode
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_pdvs_payment_mode'
  ) THEN
    ALTER TABLE public.pdvs
      ADD CONSTRAINT chk_pdvs_payment_mode CHECK (payment_mode IN ('PREPAID', 'POSTPAID'));
  END IF;
END $$;

-- 2. Expandir tabela public.products (Escopo de Visibilidade e Imagem)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS visibility_scope TEXT DEFAULT 'ALL',
  ADD COLUMN IF NOT EXISTS image_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_visibility_scope'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT chk_products_visibility_scope CHECK (visibility_scope IN ('ALL', 'SPECIFIC'));
  END IF;
END $$;

-- 3. Tabela de relacionamento N:N entre Produtos e POVs
CREATE TABLE IF NOT EXISTS public.product_pov_visibility (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    pov_id UUID NOT NULL REFERENCES public.pdvs(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_product_pov_visibility UNIQUE (product_id, pov_id)
);

ALTER TABLE public.product_pov_visibility ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own product_pov_visibility" ON public.product_pov_visibility;
CREATE POLICY "Users can manage their own product_pov_visibility"
    ON public.product_pov_visibility FOR ALL
    USING  ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) )
    WITH CHECK ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) );

CREATE INDEX IF NOT EXISTS idx_ppv_company ON public.product_pov_visibility(company_id);
CREATE INDEX IF NOT EXISTS idx_ppv_product ON public.product_pov_visibility(product_id);
CREATE INDEX IF NOT EXISTS idx_ppv_pov     ON public.product_pov_visibility(pov_id);

-- 4. Expandir tabela public.pdv_requests para suportar Pedidos de Kits + Extrato POV
ALTER TABLE public.pdv_requests
  ADD COLUMN IF NOT EXISTS final_client_name TEXT,
  ADD COLUMN IF NOT EXISTS final_client_contact TEXT,
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS kit_quantity INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cost_total NUMERIC(12,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS payment_mode_snapshot TEXT DEFAULT 'POSTPAID',
  ADD COLUMN IF NOT EXISTS pov_margin_percent_snapshot NUMERIC(5,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS pov_estimated_profit NUMERIC(12,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- ==============================================================================
-- 5. Funções RPC com SECURITY DEFINER para o Portal do POV
-- ==============================================================================

-- 5a. Ler dados completos do Portal POV (Logo, Margem, Catálogo Filtrado, Pedidos/Extrato)
CREATE OR REPLACE FUNCTION get_pdv_portal_data(p_token UUID, p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pdv     RECORD;
    v_catalog JSONB;
    v_orders  JSONB;
BEGIN
    SELECT id, company_id, name, logo_url, payment_mode, profit_margin_percent, commission_rate, portal_pin
    INTO   v_pdv
    FROM   public.pdvs
    WHERE  portal_token = p_token
      AND  status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    IF v_pdv.portal_pin != p_pin THEN
        RAISE EXCEPTION 'invalid_pin';
    END IF;

    -- Catálogo filtrado: produtos da empresa com visibility_scope = 'ALL'
    -- ou explicitamente associados a este POV em product_pov_visibility
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id',               p.id,
        'name',             p.name,
        'sku',              p.sku,
        'description',      p.description,
        'price',            COALESCE(p.price, 0),
        'image_url',        COALESCE(p.image_url, p.thumbnail_url),
        'visibility_scope', p.visibility_scope
    ) ORDER BY p.name), '[]'::jsonb)
    INTO v_catalog
    FROM public.products p
    WHERE p.company_id = v_pdv.company_id
      AND (
        COALESCE(p.visibility_scope, 'ALL') = 'ALL'
        OR EXISTS (
          SELECT 1
          FROM public.product_pov_visibility ppv
          WHERE ppv.product_id = p.id
            AND ppv.pov_id = v_pdv.id
        )
      );

    -- Histórico de pedidos do POV (para acompanhamento de status e extrato)
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id',                          r.id,
        'type',                        r.type,
        'status',                      r.status,
        'items',                       r.items,
        'kit_quantity',                r.kit_quantity,
        'final_client_name',           r.final_client_name,
        'final_client_contact',        r.final_client_contact,
        'delivery_date',               r.delivery_date,
        'cost_total',                  r.cost_total,
        'payment_mode_snapshot',       r.payment_mode_snapshot,
        'pov_margin_percent_snapshot', r.pov_margin_percent_snapshot,
        'pov_estimated_profit',        r.pov_estimated_profit,
        'notes',                       r.notes,
        'created_at',                  r.created_at,
        'updated_at',                  r.updated_at
    ) ORDER BY r.created_at DESC), '[]'::jsonb)
    INTO v_orders
    FROM public.pdv_requests r
    WHERE r.pdv_id = v_pdv.id;

    RETURN jsonb_build_object(
        'pdv_id',                v_pdv.id,
        'company_id',            v_pdv.company_id,
        'name',                  v_pdv.name,
        'logo_url',              v_pdv.logo_url,
        'payment_mode',          COALESCE(v_pdv.payment_mode, 'POSTPAID'),
        'profit_margin_percent', COALESCE(v_pdv.profit_margin_percent, 0),
        'commission_rate',       v_pdv.commission_rate,
        'catalog',               v_catalog,
        'orders',                v_orders
    );
END;
$$;

GRANT EXECUTE ON FUNCTION get_pdv_portal_data(UUID, TEXT) TO anon;

-- 5b. Atualizar margem de lucro (%) do POV pelo próprio portal
CREATE OR REPLACE FUNCTION update_pov_margin(p_token UUID, p_pin TEXT, p_margin NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pdv RECORD;
BEGIN
    SELECT id, portal_pin
    INTO   v_pdv
    FROM   public.pdvs
    WHERE  portal_token = p_token
      AND  status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    IF v_pdv.portal_pin != p_pin THEN
        RAISE EXCEPTION 'invalid_pin';
    END IF;

    IF p_margin < 0 OR p_margin > 1000 THEN
        RAISE EXCEPTION 'invalid_margin';
    END IF;

    UPDATE public.pdvs
    SET profit_margin_percent = ROUND(p_margin, 2),
        updated_at = NOW()
    WHERE id = v_pdv.id;

    RETURN jsonb_build_object(
        'success', true,
        'profit_margin_percent', ROUND(p_margin, 2)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION update_pov_margin(UUID, TEXT, NUMERIC) TO anon;

-- 5c. Submeter Pedido de Kits pelo Portal do POV
-- p_items esperado: [{ "product_id": "uuid", "quantity_per_kit": 2 }]
CREATE OR REPLACE FUNCTION submit_pov_kit_order(
    p_token                UUID,
    p_pin                  TEXT,
    p_items                JSONB,
    p_kit_quantity         INTEGER,
    p_final_client_name    TEXT,
    p_final_client_contact TEXT,
    p_delivery_date        DATE,
    p_notes                TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pdv            RECORD;
    v_item           JSONB;
    v_prod           RECORD;
    v_qty_per_kit    INTEGER;
    v_unit_price     NUMERIC(10,2);
    v_cost_per_kit   NUMERIC(12,2) := 0.00;
    v_cost_total     NUMERIC(12,2) := 0.00;
    v_margin         NUMERIC(5,2);
    v_profit         NUMERIC(12,2);
    v_initial_status TEXT;
    v_order_id       UUID;
    v_enriched_items JSONB := '[]'::jsonb;
BEGIN
    SELECT id, company_id, portal_pin, payment_mode, profit_margin_percent
    INTO   v_pdv
    FROM   public.pdvs
    WHERE  portal_token = p_token
      AND  status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    IF v_pdv.portal_pin != p_pin THEN
        RAISE EXCEPTION 'invalid_pin';
    END IF;

    IF p_kit_quantity IS NULL OR p_kit_quantity < 1 THEN
        RAISE EXCEPTION 'invalid_kit_quantity';
    END IF;

    -- Calcular custo real usando o preço oficial da tabela products (nunca confiar no cliente)
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty_per_kit := COALESCE((v_item->>'quantity_per_kit')::INTEGER, 0);
        IF v_qty_per_kit < 1 THEN
            CONTINUE;
        END IF;

        SELECT id, name, sku, COALESCE(price, 0) AS price
        INTO   v_prod
        FROM   public.products
        WHERE  id = (v_item->>'product_id')::UUID
          AND  company_id = v_pdv.company_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'product_not_found';
        END IF;

        v_unit_price   := v_prod.price;
        v_cost_per_kit := v_cost_per_kit + (v_unit_price * v_qty_per_kit);

        v_enriched_items := v_enriched_items || jsonb_build_object(
            'product_id',       v_prod.id,
            'product_name',     v_prod.name,
            'sku',              v_prod.sku,
            'quantity_per_kit', v_qty_per_kit,
            'total_quantity',   v_qty_per_kit * p_kit_quantity,
            'unit_price',       v_unit_price
        );
    END LOOP;

    IF jsonb_array_length(v_enriched_items) = 0 THEN
        RAISE EXCEPTION 'empty_order';
    END IF;

    v_cost_total := ROUND(v_cost_per_kit * p_kit_quantity, 2);
    v_margin     := COALESCE(v_pdv.profit_margin_percent, 0);
    v_profit     := ROUND(v_cost_total * (v_margin / 100.0), 2);

    IF COALESCE(v_pdv.payment_mode, 'POSTPAID') = 'PREPAID' THEN
        v_initial_status := 'awaiting_payment';
    ELSE
        v_initial_status := 'pending';
    END IF;

    INSERT INTO public.pdv_requests (
        company_id,
        pdv_id,
        type,
        status,
        items,
        kit_quantity,
        final_client_name,
        final_client_contact,
        delivery_date,
        cost_total,
        payment_mode_snapshot,
        pov_margin_percent_snapshot,
        pov_estimated_profit,
        notes
    )
    VALUES (
        v_pdv.company_id,
        v_pdv.id,
        'kit_order',
        v_initial_status,
        v_enriched_items,
        p_kit_quantity,
        p_final_client_name,
        p_final_client_contact,
        p_delivery_date,
        v_cost_total,
        COALESCE(v_pdv.payment_mode, 'POSTPAID'),
        v_margin,
        v_profit,
        p_notes
    )
    RETURNING id INTO v_order_id;

    RETURN jsonb_build_object(
        'success',              true,
        'order_id',             v_order_id,
        'status',               v_initial_status,
        'cost_total',           v_cost_total,
        'pov_estimated_profit', v_profit
    );
END;
$$;

GRANT EXECUTE ON FUNCTION submit_pov_kit_order(UUID, TEXT, JSONB, INTEGER, TEXT, TEXT, DATE, TEXT) TO anon;
