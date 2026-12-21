# Presupuestos de IA de LUSTI

El presupuesto es acumulado por proveedor y se puede ampliar. Los US$20 iniciales son una configuración editable, no un límite permanente del producto. LUSTI no compra saldo automáticamente ni conoce el saldo de la cuenta del proveedor.

## Activación

1. En el SQL Editor del proyecto Supabase correspondiente, ejecuta `supabase/migrations/20261221_deepseek_budget.sql` y después `supabase/migrations/20261222_configurable_ai_budgets.sql`.
2. Ajusta el límite inicial al presupuesto que quieras destinar a LUSTI. Si ya ejecutaste la primera migración, ejecuta solamente la segunda.
3. Despliega esta versión en Vercel. Si falta la migración o Supabase no responde, las consultas pagadas se bloquean.
4. Comprueba una consulta gratuita y una pagada breve desde LUSTI. La consulta pagada consume saldo real.

## Ampliar el presupuesto

Las cantidades se expresan en microdólares. Un dólar equivale a 1 000 000 microdólares. El límite es acumulado, por lo que ampliar el presupuesto no borra el consumo anterior.

```sql
select provider, limit_microusd / 1000000.0 as limite_usd,
       committed_microusd / 1000000.0 as comprometido_usd
from public.ai_spend_budgets;

-- Ejemplo: añadir US$50 al presupuesto acumulado de DeepSeek.
update public.ai_spend_budgets set limit_microusd = limit_microusd + 50000000
where provider = 'deepseek';
```

Las reservas sin conciliar figuran en `ai_spend_reservations` con `settled_microusd` nulo. Comprueba la facturación del proveedor antes de liberarlas.

## Precios y otros proveedores

`ai_model_prices` guarda los precios máximos por millón de tokens y un margen en puntos básicos. El valor 12500 añade un 25 %. Se conserva el precio usado al reservar para conciliar cada solicitud. Revisa los precios cuando cambien las tarifas del proveedor.

Para incorporar otro proveedor pago se necesita integrar su API en `backend/ai_provider.py`, registrar su presupuesto y precios en las tablas, y usar `reserve_budget` y `settle_budget` para sus llamadas. Añadir una fila por sí sola no conecta una API nueva.

LUSTI controla únicamente las llamadas que pasan por su backend. El cálculo es conservador, pero depende de los precios configurados y del reporte de uso. No controla otros consumos de la cuenta del proveedor.

Precios de referencia [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/).
