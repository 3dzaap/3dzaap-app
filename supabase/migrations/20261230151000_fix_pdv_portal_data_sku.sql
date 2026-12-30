-- Corrige erro 42703 ("column p.sku does not exist") na RPC get_pdv_portal_data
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
