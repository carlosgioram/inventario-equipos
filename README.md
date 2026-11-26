# Inventario de equipos de medición

Sistema sencillo para registrar, consultar y actualizar el inventario de equipos de medición de laboratorio (termómetros, láseres, balanzas, etc.) que vende un negocio pequeño al mayoreo.

Permite saber, por modelo, **cuántos equipos hay disponibles y cuántos vendidos**, con su número de serie y precio de venta.

## Ejemplo de uso

1. Escanear el código de barras de la caja (o escribirlo).
2. Si el modelo ya existe (p. ej. *Termómetro Fluke 62 MAX*), solo se pide el **número de serie**.
3. Con la serie `5CD123`: *"Guardado: Termómetro Fluke 62 MAX, serie 5CD123"*.
4. En la lista del modelo: *"5 disponibles, 2 vendidos"*; se marcan los vendidos con la casilla.

## Reglas de negocio

1. El código de barras identifica al **modelo** y se repite en todos sus equipos.
2. El número de serie es **único** por equipo en todo el inventario.
3. Al escanear un código existente no se crea un modelo nuevo: se pide solo la serie.
4. Una serie repetida se rechaza con un mensaje claro.
5. Estatus permitidos: `Disponible` (por defecto) y `Vendido`.
6. El precio de venta pertenece al modelo y es editable; no se guarda precio por equipo.
7. El precio de compra es opcional y se guarda por equipo.
8. No se puede eliminar un modelo que tenga equipos; primero se eliminan sus equipos.
9. Moneda: pesos mexicanos (MXN), con formato `$1,234.00`.
10. Los conteos de disponibles y vendidos se calculan a partir de los equipos.
11. Toda eliminación pide confirmación.
12. El inventario se puede exportar e importar en CSV como respaldo.

## Fuera de alcance de la v1

Historial de precios, precio por equipo al venderse, etiquetas, facturación, clientes, varios usuarios y fotos.

## Seguridad

Nunca se suben credenciales, claves ni datos reales al repositorio.
