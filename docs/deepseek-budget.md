# Presupuesto de DeepSeek

LUSTI reserva presupuesto antes de llamar a DeepSeek. Cuando recibe el uso de tokens, ajusta la reserva con una estimación conservadora. Si la respuesta o la conciliación falla, la reserva permanece comprometida. Si Supabase no está disponible o falta la migración, LUSTI bloquea las llamadas pagadas.

## Activación

1. En el SQL Editor del proyecto Supabase correspondiente, ejecuta `supabase/migrations/20261221_deepseek_budget.sql`.
2. Revisa el límite inicial en `ai_spend_budgets`. La migración establece US$20 para el consumo futuro de LUSTI. Ajusta el límite si el saldo disponible es menor.
3. Despliega el código de esta versión en el proyecto de Vercel conectado a ese Supabase.
4. Comprueba una consulta gratuita y una consulta pagada corta desde la aplicación. La consulta pagada genera consumo real.

## Consultar y ajustar

```sql
select provider, limit_microusd / 1000000.0 as limite_usd,
       committed_microusd / 1000000.0 as comprometido_usd
from public.ai_spend_budgets where provider = 'deepseek';

-- Ejemplo para fijar un límite de US$15.
update public.ai_spend_budgets set limit_microusd = 15000000
where provider = 'deepseek';
```

Las reservas sin conciliar aparecen en `ai_spend_reservations` con `settled_microusd` nulo. No las liberes sin comprobar si DeepSeek cobró la solicitud. El presupuesto es acumulado y no se reinicia automáticamente.

## Alcance

El cálculo usa los precios máximos publicados de entrada sin caché y salida, más un margen del 25 %. Revisa `backend/deepseek_budget.py` cuando DeepSeek cambie sus precios. El límite controla solicitudes realizadas por LUSTI y no puede controlar otros usos de la misma cuenta. No sustituye el saldo ni la facturación del proveedor.

Fuente de precios: https://api-docs.deepseek.com/quick_start/pricing/
