-- Adiciona colunas para rastrear quando um link de orçamento é visualizado pelo cliente
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS has_unread_quote_view boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quote_viewed_at timestamptz;

-- RPC segura (SECURITY DEFINER) para marcar o orçamento como visualizado no portal público
CREATE OR REPLACE FUNCTION public.mark_quote_viewed(p_share_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_share_token IS NULL OR p_share_token = '' THEN
    RETURN;
  END IF;

  UPDATE public.orders
  SET
    has_unread_quote_view = true,
    quote_viewed_at = now()
  WHERE share_token = p_share_token
    AND (is_quote = true OR status IN ('orcamento', 'validacao'));
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_quote_viewed(text) TO anon, authenticated;
