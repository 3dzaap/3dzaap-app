-- ==============================================================================
-- 3DZAAP - Grupos de PDV, vínculo automático com Cliente e visibilidade por grupo
-- ==============================================================================

-- 1. Tabela de Grupos de PDV (ex.: Empresas de Festa, Clínicas Odontológicas)
CREATE TABLE IF NOT EXISTS public.pdv_groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.pdv_groups ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'pdv_groups' AND policyname = 'Users can manage their own pdv_groups'
    ) THEN
        CREATE POLICY "Users can manage their own pdv_groups"
            ON public.pdv_groups FOR ALL
            USING ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) )
            WITH CHECK ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pdv_groups_company ON public.pdv_groups(company_id);

-- 2. Vincular PDV a um Grupo e a um Cliente
ALTER TABLE public.pdvs
    ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.pdv_groups(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pdvs_group ON public.pdvs(group_id);
CREATE INDEX IF NOT EXISTS idx_pdvs_client ON public.pdvs(client_id);

-- 3. Tabela de visibilidade de produtos por grupo de PDV
CREATE TABLE IF NOT EXISTS public.product_group_visibility (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES public.pdv_groups(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(product_id, group_id)
);

ALTER TABLE public.product_group_visibility ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'product_group_visibility' AND policyname = 'Users can manage their own product_group_visibility'
    ) THEN
        CREATE POLICY "Users can manage their own product_group_visibility"
            ON public.product_group_visibility FOR ALL
            USING ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) )
            WITH CHECK ( company_id IN (SELECT company_id FROM public.memberships WHERE user_id = auth.uid()) );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_prod_group_vis_product ON public.product_group_visibility(product_id);
CREATE INDEX IF NOT EXISTS idx_prod_group_vis_group ON public.product_group_visibility(group_id);

-- 4. Atualizar RPC get_pdv_portal_data para considerar visibilidade por grupo do PDV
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
    SELECT id, company_id, name, logo_url, payment_mode, profit_margin_percent, commission_rate, portal_pin, group_id, client_id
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

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id',               p.id,
        'name',             p.name,
        'description',      p.description,
        'price',            COALESCE(p.sale_price, 0),
        'image_url',        p.image_url,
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
        OR (
          v_pdv.group_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.product_group_visibility pgv
            WHERE pgv.product_id = p.id
              AND pgv.group_id = v_pdv.group_id
          )
        )
      );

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
        'group_id',              v_pdv.group_id,
        'client_id',             v_pdv.client_id,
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
